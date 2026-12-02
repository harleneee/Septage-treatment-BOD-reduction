"""FastAPI backend for the SeptiClear simulator.

A thin wrapper around the existing model (septage/model.py) and data layer
(septage/data.py). It adds no math of its own: every number it returns comes
from the same functions the tests and run_report.py use.

Run (from the repo root):
    uvicorn api.main:app --reload --port 8000
"""
from __future__ import annotations

import io
import math
from dataclasses import replace
from typing import Literal, Optional

from fastapi import FastAPI, HTTPException
from fastapi.responses import HTMLResponse, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from septage.presets import PLANT_NOTES
from septage import animation as anim
from septage import data
from septage import model as m

app = FastAPI(title="SeptiClear API", version="0.1.0")

# The Vite dev server (port 5173) calls this API from the browser.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


def _plants():
    return data.load_plants()


def _settings():
    return data.load_settings()


def _records(df):
    """DataFrame -> list of dicts with snake_case keys the frontend can use."""
    rename = {
        "Stage": "stage", "Unit": "unit", "Present": "present",
        "Removal fraction": "removal_fraction", "BOD in (mg/L)": "bod_in_mg_l",
        "BOD out (mg/L)": "bod_out_mg_l", "BOD removed (mg/L)": "bod_removed_mg_l",
        "Load out (kg/day)": "load_out_kg_day", "Load removed (kg/day)": "load_removed_kg_day",
        "Cumulative removal (%)": "cumulative_removal_pct",
    }
    return df.rename(columns=rename).to_dict("records")


# ---------------------------------------------------------------- endpoints

@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/config")
def config():
    """Everything the UI needs to build its controls: stages, limit, retention-time
    range, and each preset's parameters with sources."""
    plants, settings = _plants(), _settings()
    presets = []
    for name in data.plant_names(plants, roles=("calibration", "verification")):
        pr = data.preset(plants, name)
        flow = data.plant_parameters(name)
        presets.append({
            "plant": name, "role": pr["role"], "type": pr["type"], "source": pr["source"],
            "c0_mg_l": pr["c0"], "removal": list(pr["removal"]), "present": list(pr["present"]),
            "unit_names": list(pr["unit_names"]),
            "flow_m3_day": flow["flow_m3_day"], "flow_source": flow["flow_source"],
            "flow_basis": flow.get("flow_basis", ""),
            "note": PLANT_NOTES.get(pr["role"], ""),
        })
    return {
        "stages": list(m.STAGE_NAMES),
        "kinetic_stage_index": m.BIO,
        "limit_mg_l": settings["limit_mg_l"],
        "limit_source": settings.get("_sources", {}).get("limit_mg_l", ""),
        "tau_hours": settings["tau_hours"],
        "tau_source": settings.get("_sources", {}).get("tau_hours", ""),
        "reactor_default": settings["reactor_default"],
        "baseline_plant": settings["baseline_plant"],
        "kinetic_plant": settings["kinetic_plant"],
        "presets": presets,
    }


class SimulateRequest(BaseModel):
    plant: str = Field(..., description="Preset name, e.g. 'Baliwag'")
    c0_mg_l: Optional[float] = Field(None, ge=0)
    flow_m3_day: Optional[float] = Field(None, gt=0)
    removal: Optional[list[float]] = Field(None, min_length=4, max_length=4)
    limit_mg_l: Optional[float] = Field(None, gt=0)
    kinetic: bool = False
    reactor: Optional[Literal["cstr", "pfr"]] = None
    tau_hours: Optional[float] = Field(None, gt=0)
    custom: bool = False  # manual values: drop the plant's unit names and "not present" labels


def _params(req: SimulateRequest) -> m.Params:
    """Params for a request: the preset's values with any fields overridden
    (same rules as the Streamlit app's current_inputs())."""
    plants, settings = _plants(), _settings()
    if req.plant not in data.plant_names(plants, roles=("calibration", "verification")):
        raise HTTPException(404, f"unknown preset {req.plant!r}")
    overrides = {}
    if req.reactor is not None:
        overrides["reactor"] = req.reactor
    if req.flow_m3_day is not None:
        overrides["flow"] = req.flow_m3_day
    if req.tau_hours is not None:
        overrides["tau_hours"] = req.tau_hours
    try:
        p = data.params_for(req.plant, plants, settings, **overrides)
        field_overrides = {}
        if req.c0_mg_l is not None:
            field_overrides["influent_bod"] = req.c0_mg_l
        if req.removal is not None:
            field_overrides["removal"] = tuple(req.removal)
        if req.limit_mg_l is not None:
            field_overrides["limit"] = req.limit_mg_l
        if req.custom:
            field_overrides["present"] = (True,) * m.N_STAGES
            field_overrides["unit_names"] = ("",) * m.N_STAGES
        if field_overrides:
            p = replace(p, **field_overrides)
    except (ValueError, data.DataError) as e:
        raise HTTPException(422, str(e))
    return p


@app.post("/api/simulate")
def simulate(req: SimulateRequest):
    """Run the 4-stage model for a preset, with any fields overridden."""
    p = _params(req)

    return {
        "plant": req.plant,
        "kinetic": req.kinetic,
        "params": {
            "c0_mg_l": p.influent_bod, "flow_m3_day": p.flow, "removal": list(p.removal),
            "limit_mg_l": p.limit, "reactor": p.reactor, "k_per_day": p.k,
            "tau_hours": p.tau_hours, "volume_m3": p.volume,
        },
        "effective_removal": m.effective_removal(p, req.kinetic),
        "stages": _records(m.simulate(p, req.kinetic)),
        "summary": m.summary(p, req.kinetic),
        "verification": m.verify(p, req.kinetic),
    }


@app.post("/api/sensitivity")
def sensitivity(req: SimulateRequest):
    """One-at-a-time sensitivity (percentage-point changes per stage, settings.json)
    and the normalized sensitivity S_i ranking, for the requested inputs."""
    p = _params(req)
    settings = _settings()
    deltas, clip = settings["sensitivity_delta_points"], tuple(settings["eta_clip"])
    table = m.sensitivity(p, deltas, clip).rename(columns={
        "Stage": "stage", "Base removal": "base_removal", "Delta (points)": "delta_points",
        "New removal": "new_removal", "Clipped": "clipped", "Effluent BOD (mg/L)": "effluent_bod_mg_l",
        "Change (mg/L)": "change_mg_l", "Change (%)": "change_pct"})
    norm = m.normalized_sensitivity(p).rename(columns={
        "Rank": "rank", "Stage": "stage", "Unit": "unit", "Removal fraction": "removal_fraction",
        "S_i": "s_i", "dC/d eta (mg/L per unit eta)": "dc_deta"})
    return {
        "baseline_effluent_mg_l": m.closed_form(p),
        "deltas_points": list(deltas),
        "rows": table.to_dict("records"),
        "skipped": [{"stage": n, "reason": r} for n, r in m.skipped_stages(p)],
        "normalized": norm.to_dict("records"),
        "note": "Sensitivity uses the fixed removal rates (kinetic mode off).",
    }


class AnimationRequest(SimulateRequest):
    run_id: int = 0


@app.post("/api/animation", response_class=HTMLResponse)
def animation(req: AnimationRequest):
    """The existing treatment-train animation (septage/animation.html), filled with
    this run's model results by septage/animation.py. Nothing in the animation is
    changed; this is the same HTML the Streamlit app shows."""
    p = _params(req)
    payload = anim.payload_from_params(p, req.kinetic, req.run_id)
    return HTMLResponse(anim.build_html(payload))


def _series():
    settings = _settings()
    return data.load_influent_series(plant=settings.get("influent_series_plant", "Dagat-Dagatan"))


def _clean(records):
    """JSON cannot hold NaN/inf: turn them into None."""
    out = []
    for r in records:
        out.append({k: (None if isinstance(v, float) and not math.isfinite(v) else v) for k, v in r.items()})
    return out


@app.post("/api/kinetics")
def kinetics(req: SimulateRequest):
    """Effluent BOD against retention time (Results tab), for both reactor types at
    their own calibrated k, plus the selected and baseline values for the current
    reactor (Simulation tab, "What changes when treatment time changes?")."""
    p = _params(req)
    plants, settings = _plants(), _settings()
    tau = settings["tau_hours"]
    ks = {rc: data.calibrated_k(plants, settings, rc) for rc in ("cstr", "pfr")}
    hours = [tau["min"] + 0.5 * i for i in range(int((tau["max"] - tau["min"]) / 0.5) + 1)]
    sweep = m.tau_sweep(p, hours, ks).rename(columns={
        "Reactor": "reactor", "k (1/day)": "k_per_day", "tau (h)": "tau_hours", "Volume (m3)": "volume_m3",
        "Biological removal": "biological_removal", "Effluent BOD (mg/L)": "effluent_bod_mg_l", "Meets limit": "meets_limit"})
    baseline = replace(p, volume=m.volume_for(p.flow, tau["baseline"]))
    return {
        "reactor": p.reactor, "k_per_day": p.k, "k_by_reactor": ks, "tau_hours": tau,
        "selected_tau_hours": p.tau_hours,
        "selected_effluent_mg_l": m.closed_form(p, kinetic=True),
        "baseline_effluent_mg_l": m.closed_form(baseline, kinetic=True),
        "kinetic_plant": settings["kinetic_plant"],
        "sweep": sweep.to_dict("records"),
    }


@app.post("/api/required-treatment")
def required_treatment(req: SimulateRequest):
    """What it takes to pass: the stage-3 retention time (per reactor type) that
    just meets the limit, compared with the current stage 3 and the 24-hour design. Only for the
    kinetic plant (Baliwag), because k is calibrated on its biological tank."""
    plants, settings = _plants(), _settings()
    if req.plant != settings["kinetic_plant"]:
        raise HTTPException(422, "Required treatment uses k calibrated on Baliwag; select the Baliwag preset.")
    p = _params(req)
    tau = settings["tau_hours"]
    ks = {rc: data.calibrated_k(plants, settings, rc) for rc in ("cstr", "pfr")}
    try:
        # Start from the stage 3 the user is looking at (custom share or kinetic tau).
        eta3_now = m.effective_removal(p, req.kinetic)[m.BIO]
        rng = (tau["min"], tau["max"])
        if req.kinetic:
            # Stage 3 runs at the retention time on the slider, with Baliwag's k.
            out = m.required_treatment(p, p.influent_bod, ks, tau_std_hours=tau["baseline"],
                                       tau_range_hours=rng, eta3_current=eta3_now)
            out["k_from"] = "baliwag"
        elif 0 < eta3_now < 1:
            # Kinetics off: the tank stays at the 24 h standard and the share on the
            # slider is how well it works in that time, so k is set from that share.
            ks_run = {rc: m.calibrate_k(eta3_now, tau["baseline"] / 24.0, rc) for rc in ks}
            out = m.required_treatment(p, p.influent_bod, ks_run, tau_std_hours=tau["baseline"],
                                       tau_range_hours=rng)
            out["k_from"] = "share"
        else:
            # A stage 3 that removes nothing has no rate, so no time can be given.
            out = m.required_treatment(p, p.influent_bod, ks, tau_std_hours=tau["baseline"],
                                       tau_range_hours=rng, eta3_current=eta3_now)
            out["k_from"] = "none"
    except ValueError as e:
        raise HTTPException(422, str(e))
    if not math.isfinite(out["c0_max_at_std_mg_l"]):
        out["c0_max_at_std_mg_l"] = None
    return out


@app.post("/api/influent")
def influent(req: SimulateRequest):
    """Influent sweep: the raw-septage BOD at which the effluent reaches the limit
    (C0*), the sweep curve, and the measured Dagat-Dagatan months."""
    p = _params(req)
    settings = _settings()
    sw = settings["c0_sweep"]
    values = [sw["min"] + sw["step"] * i for i in range(int((sw["max"] - sw["min"]) / sw["step"]) + 1)]
    sweep = m.influent_sweep(p, values, req.kinetic)
    tbl, stats = m.series_run(p, _series(), req.kinetic)
    ren = {"Period": "period", "Influent BOD (mg/L)": "influent_bod_mg_l",
           "Effluent BOD (mg/L)": "effluent_bod_mg_l", "Meets limit": "meets_limit"}
    return {
        "c0_threshold_mg_l": m.c0_threshold(p, req.kinetic),
        "limit_mg_l": p.limit,
        "sweep": sweep.rename(columns=ren).to_dict("records"),
        "series_plant": settings.get("influent_series_plant", "Dagat-Dagatan"),
        "series_source": settings.get("_sources", {}).get("influent_series", ""),
        "series": tbl.rename(columns=ren).to_dict("records"),
        "series_stats": stats,
        "reference_ranges": settings.get("c0_reference_ranges", []),
    }


@app.post("/api/benchmark")
def benchmark(req: SimulateRequest):
    """External benchmark (Pausta). Same rule as the Streamlit app: the current
    inputs are used for the baseline plant or Custom; other presets use the
    baseline plant's calibrated model."""
    plants, settings = _plants(), _settings()
    use_current = req.custom or req.plant == settings["baseline_plant"]
    p = _params(req) if use_current else data.params_for(settings["baseline_plant"], plants, settings)
    tbl, stats = m.benchmark(p, data.benchmark_cases(plants), req.kinetic and use_current)
    tbl = tbl.rename(columns={"influent (mg/L)": "influent_mg_l", "observed (mg/L)": "observed_mg_l",
                              "simulated (mg/L)": "simulated_mg_l", "percent error (%)": "percent_error",
                              "abs percent error (%)": "abs_percent_error"})
    return {"used_current_inputs": use_current, "baseline_plant": settings["baseline_plant"],
            "cases": tbl.to_dict("records"), "stats": stats}


@app.get("/api/verification")
def verification():
    """Code verification: each verification plant's chain reproduced stage by stage."""
    plants = _plants()
    out = []
    for name in data.plant_names(plants, roles=("verification",)):
        pr = data.preset(plants, name)
        vt = m.verify_chain(pr["c0"], pr["measured"], pr["unit_names"]).rename(columns={
            "Stage": "stage", "Unit": "unit", "Removal fraction": "removal_fraction",
            "Source BOD (mg/L)": "source_bod_mg_l", "Simulated BOD (mg/L)": "simulated_bod_mg_l",
            "Check": "check", "Abs difference (mg/L)": "abs_difference_mg_l", "Match": "match"})
        out.append({"plant": name, "source": pr["source"], "type": pr["type"], "c0_mg_l": pr["c0"],
                    "all_match": bool(vt["match"].all()), "rows": _clean(vt.to_dict("records"))})
    return {"plants": out}


def _png(fig) -> Response:
    import matplotlib.pyplot as plt
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=160, bbox_inches="tight")
    plt.close(fig)
    return Response(buf.getvalue(), media_type="image/png")


@app.post("/api/figure/conceptual-model")
def figure_conceptual_model(req: SimulateRequest):
    """The conceptual-model figure from septage/plots.py, for the current inputs."""
    from septage import plots
    p = _params(req)
    label = f"Custom, from {req.plant}" if req.custom else req.plant
    return _png(plots.plot_conceptual_model(p, label, kinetic=True,
                                            tau_baseline_h=_settings()["tau_hours"]["baseline"]))


@app.get("/api/figure/stage-map")
def figure_stage_map():
    """The stage-map figure from septage/plots.py: which unit of each plant fills each stage."""
    from septage import plots
    return _png(plots.plot_stage_map(_plants()))
