"""BOD reduction model for septage treatment.

Four fixed stages: screening/grit -> primary settling/solids separation ->
biological -> polishing/disinfection. Every stage of every plant uses the same
formula, C_i = C_(i-1) * (1 - eta_i); a stage a plant does not have gets
eta = 0 (the water passes through unchanged). The only alternative formula is
the first-order kinetic option for the biological stage (stage 3).

Units: concentration mg/L, flow m3/day, volume m3, k in 1/day, load kg/day.
(mg/L * m3/day = g/day, so kg/day = mg/L * m3/day / 1000.)
"""
from __future__ import annotations

import math
from dataclasses import dataclass, replace

import numpy as np
import pandas as pd

STAGE_NAMES = [
    "Screening & grit removal",
    "Primary settling / solids separation",
    "Biological treatment",
    "Polishing & disinfection",
]
N_STAGES = len(STAGE_NAMES)
BIO = 2  # index of the biological stage (the one the kinetic option replaces)

# DENR DAO 2016-08, Class C BOD limit (mg/L). The value used by the app and the
# report comes from data/settings.json; this is only the fallback default.
DAO_2016_08_BOD_LIMIT = 50.0

# Floating-point round-off tolerance for the limit check: a chain that lands on
# 50.00000000000001 mg/L must still count as meeting a 50 mg/L limit.
LIMIT_TOL = 1e-9


def meets_limit(c: float, limit: float) -> bool:
    """Compliance test shared by the model summary and the animation."""
    return bool(c <= limit + LIMIT_TOL)


@dataclass(frozen=True)
class Params:
    influent_bod: float = 1000.0  # mg/L
    flow: float = 21.0  # m3/day
    removal: tuple = (0.0, 0.5, 0.9, 0.0)  # fractional removal per stage (exactly 4)
    limit: float = DAO_2016_08_BOD_LIMIT  # mg/L
    # Kinetic (biological stage) parameters
    k: float = 1.5  # first-order rate constant, 1/day
    volume: float = 21.0  # reactor volume, m3  (V = Q * tau)
    reactor: str = "cstr"  # "cstr" or "pfr"
    # Labels only (never used in the math): does the plant have this stage, and
    # what does it call the unit?
    present: tuple = (True, True, True, True)
    unit_names: tuple = ("", "", "", "")

    def __post_init__(self):
        object.__setattr__(self, "removal", tuple(float(r) for r in self.removal))
        object.__setattr__(self, "present", tuple(bool(x) for x in self.present))
        object.__setattr__(self, "unit_names", tuple(str(x) for x in self.unit_names))
        if len(self.removal) != N_STAGES:
            raise ValueError(f"removal needs exactly {N_STAGES} values")
        if len(self.present) != N_STAGES or len(self.unit_names) != N_STAGES:
            raise ValueError(f"present and unit_names need exactly {N_STAGES} values")
        if any(not 0 <= r <= 1 for r in self.removal):
            raise ValueError("removal fractions must be in [0, 1]")
        if self.influent_bod < 0 or self.flow <= 0:
            raise ValueError("influent_bod must be >= 0 and flow > 0")
        if self.k < 0 or self.volume < 0:
            raise ValueError("k and volume must be >= 0")
        if self.reactor not in ("cstr", "pfr"):
            raise ValueError("reactor must be 'cstr' or 'pfr'")

    @property
    def hrt(self) -> float:
        """Hydraulic retention time (days) = V / Q."""
        return self.volume / self.flow

    @property
    def tau_hours(self) -> float:
        return self.hrt * 24.0


def unit_label(p: Params, i: int) -> str:
    """The plant's own name for stage i, or 'not present'."""
    if not p.present[i]:
        return "not present"
    return p.unit_names[i] or STAGE_NAMES[i]


def volume_for(flow_m3_day: float, tau_hours: float) -> float:
    """Reactor volume (m3) that gives retention time tau at flow Q: V = Q * tau."""
    return flow_m3_day * tau_hours / 24.0


def load_kg_day(conc_mg_l: float, flow_m3_day: float) -> float:
    return conc_mg_l * flow_m3_day / 1000.0


def kinetic_removal(p: Params) -> float:
    """Fractional removal in the biological stage from first-order kinetics.

    CSTR: Ce = C0 / (1 + k*tau)      PFR: Ce = C0 * exp(-k*tau)
    """
    kt = p.k * p.hrt
    remaining = 1.0 / (1.0 + kt) if p.reactor == "cstr" else float(np.exp(-kt))
    return 1.0 - remaining


def effective_removal(p: Params, kinetic: bool = False) -> list:
    """Removal fractions actually used: in kinetic mode the biological stage
    uses first-order kinetics instead of its fixed fraction."""
    removal = list(p.removal)
    if kinetic:
        removal[BIO] = kinetic_removal(p)
    return removal


def simulate(p: Params, kinetic: bool = False) -> pd.DataFrame:
    """Stage-by-stage simulation through the 4 stages."""
    rows, c = [], p.influent_bod
    for i, (name, r) in enumerate(zip(STAGE_NAMES, effective_removal(p, kinetic))):
        c_in = c
        c = c_in * (1 - r)
        rows.append(
            {
                "Stage": name,
                "Unit": unit_label(p, i),
                "Present": p.present[i],
                "Removal fraction": r,
                "BOD in (mg/L)": c_in,
                "BOD out (mg/L)": c,
                "BOD removed (mg/L)": c_in - c,
                "Load out (kg/day)": load_kg_day(c, p.flow),
                "Load removed (kg/day)": load_kg_day(c_in - c, p.flow),
                "Cumulative removal (%)": 100 * (1 - c / p.influent_bod)
                if p.influent_bod > 0
                else 0.0,
            }
        )
    return pd.DataFrame(rows)


def closed_form(p: Params, kinetic: bool = False) -> float:
    """Effluent BOD from C_out = C0 * prod(1 - r_i)."""
    return p.influent_bod * float(np.prod(1 - np.array(effective_removal(p, kinetic))))


def verify(p: Params, kinetic: bool = False, tol: float = 1e-9) -> dict:
    sim = float(simulate(p, kinetic)["BOD out (mg/L)"].iloc[-1])
    cf = closed_form(p, kinetic)
    return {"simulated": sim, "closed_form": cf, "abs_diff": abs(sim - cf),
            "match": abs(sim - cf) <= tol * max(1.0, abs(cf))}


def summary(p: Params, kinetic: bool = False) -> dict:
    df = simulate(p, kinetic)
    out = float(df["BOD out (mg/L)"].iloc[-1])
    return {
        "effluent_bod_mg_l": out,
        "overall_removal_pct": float(df["Cumulative removal (%)"].iloc[-1]),
        "influent_load_kg_day": load_kg_day(p.influent_bod, p.flow),
        "effluent_load_kg_day": load_kg_day(out, p.flow),
        "limit_mg_l": p.limit,
        "meets_limit": meets_limit(out, p.limit),
    }


# ---------- calibration ----------

def calibrate(c0: float, measured: dict) -> tuple:
    """Removal fraction of each of the 4 stages from a measured chain.

    `measured` maps stage index (0-3) -> BOD leaving that stage (mg/L). Each
    listed stage gets eta = 1 - C / C_previous_listed; unlisted stages get 0.
    Unrounded; round only for display.
    """
    if c0 <= 0:
        raise ValueError("influent BOD must be > 0")
    if any(i not in range(N_STAGES) for i in measured):
        raise ValueError("stage index must be 0-3")
    eta, prev = [], float(c0)
    for i in range(N_STAGES):
        if i in measured:
            c = float(measured[i])
            if c <= 0:
                raise ValueError("BOD values must be > 0")
            if c > prev:
                raise ValueError("BOD increases along the chain (negative removal)")
            eta.append(1 - c / prev)
            prev = c
        else:
            eta.append(0.0)
    return tuple(eta)


def calibrate_k(eta: float, tau_days: float, reactor: str = "cstr") -> float:
    """First-order rate constant (1/day) that reproduces removal eta at retention time tau.

    CSTR: k = eta / ((1 - eta) * tau)      PFR: k = -ln(1 - eta) / tau
    """
    if not 0 <= eta < 1:
        raise ValueError("eta must be in [0, 1)")
    if tau_days <= 0:
        raise ValueError("tau must be > 0")
    if reactor == "cstr":
        return eta / ((1 - eta) * tau_days)
    if reactor == "pfr":
        return -math.log(1 - eta) / tau_days
    raise ValueError("reactor must be 'cstr' or 'pfr'")


def verify_chain(c0: float, measured: dict, unit_names=("", "", "", ""), tol: float = 1e-9) -> pd.DataFrame:
    """Code verification: calibrate eta from a chain, run the model from C0, and
    check every stage. Present stages must reproduce the source value; absent
    stages (eta = 0) must pass the BOD through unchanged."""
    eta = calibrate(c0, measured)
    p = Params(influent_bod=c0, removal=eta, present=tuple(i in measured for i in range(N_STAGES)),
               unit_names=unit_names)
    rows = []
    for i, row in simulate(p).iterrows():
        if i in measured:
            src = float(measured[i])
            diff = abs(row["BOD out (mg/L)"] - src)
            check = "matches source"
        else:
            src = float("nan")
            diff = abs(row["BOD out (mg/L)"] - row["BOD in (mg/L)"])
            check = "passes through"
        rows.append({"Stage": row["Stage"], "Unit": row["Unit"], "Removal fraction": row["Removal fraction"],
                     "Source BOD (mg/L)": src, "Simulated BOD (mg/L)": row["BOD out (mg/L)"],
                     "Check": check, "Abs difference (mg/L)": diff,
                     "Match": bool(diff <= tol * max(1.0, row["BOD out (mg/L)"]))})
    return pd.DataFrame(rows)


# ---------- sensitivity ----------

def sensitivity(p: Params, deltas_points=(-5, -2, -1, 1, 2, 5), clip=(0.0, 0.999)) -> pd.DataFrame:
    """One-at-a-time sensitivity of effluent BOD to each stage's removal rate.

    Each eta_i is moved by an absolute number of percentage points and clipped to
    `clip`; clipped runs are flagged. Stages with eta = 0 are skipped (see
    `skipped_stages`).
    """
    lo, hi = clip
    base = closed_form(p)
    rows = []
    for i, name in enumerate(STAGE_NAMES):
        if p.removal[i] == 0:
            continue
        for d in deltas_points:
            raw = p.removal[i] + d / 100.0
            new_eta = min(hi, max(lo, raw))
            r = list(p.removal)
            r[i] = new_eta
            c = closed_form(replace(p, removal=tuple(r)))
            rows.append({
                "Stage": name,
                "Base removal": p.removal[i],
                "Delta (points)": d,
                "New removal": new_eta,
                "Clipped": not (lo <= raw <= hi),
                "Effluent BOD (mg/L)": c,
                "Change (mg/L)": c - base,
                "Change (%)": 100 * (c - base) / base if base > 0 else float("nan"),
            })
    return pd.DataFrame(rows)


def skipped_stages(p: Params) -> list:
    """Stages left out of the sensitivity table (eta = 0), with the reason."""
    return [(STAGE_NAMES[i], "not present" if not p.present[i] else "eta = 0")
            for i in range(N_STAGES) if p.removal[i] == 0]


def normalized_sensitivity(p: Params) -> pd.DataFrame:
    """Normalized sensitivity S_i = (dC/d eta_i) * eta_i / C = -eta_i / (1 - eta_i),
    ranked by |S_i| (largest = stage that most controls the effluent BOD)."""
    base = closed_form(p)
    rows = []
    for i, (name, e) in enumerate(zip(STAGE_NAMES, p.removal)):
        s = (-e / (1 - e) if e > 0 else 0.0) if e < 1 else float("nan")
        d = -base / (1 - e) if e < 1 else float("nan")
        rows.append({"Stage": name, "Unit": unit_label(p, i), "Removal fraction": e, "S_i": s,
                     "dC/d eta (mg/L per unit eta)": d})
    df = pd.DataFrame(rows)
    df = df.reindex(df["S_i"].abs().sort_values(ascending=False, kind="stable").index).reset_index(drop=True)
    df.insert(0, "Rank", range(1, len(df) + 1))
    return df


# ---------- forecasts across conditions ----------

def c0_threshold(p: Params, kinetic: bool = False) -> float:
    """Influent BOD at which the effluent just reaches the limit: C0* = limit / prod(1 - eta_i)."""
    passthrough = closed_form(replace(p, influent_bod=1.0), kinetic)
    return p.limit / passthrough if passthrough > 0 else float("inf")


def _tau_range_label(tau_hours: float, tau_range_hours) -> str:
    lo, hi = tau_range_hours
    if tau_hours < lo:
        return "below range"
    return "above range" if tau_hours > hi else "within range"


def _tau_for_removal(eta: float, k: float, reactor: str) -> float:
    """Retention time (hours) at which the biological stage removes eta:
    CSTR tau = eta / ((1 - eta) k),  PFR tau = -ln(1 - eta) / k."""
    if eta <= 0:
        return 0.0
    eta = min(eta, 1 - 1e-12)
    days = eta / ((1 - eta) * k) if reactor == "cstr" else -math.log(1 - eta) / k
    return days * 24.0


def required_treatment(p: Params, c0: float, k_by_reactor: dict,
                       tau_std_hours: float = 24.0, tau_range_hours=(9.0, 30.0),
                       eta3_current: float | None = None) -> dict:
    """What it takes to pass: at the standard retention time, does raw septage of
    strength c0 meet the limit, and if not, what biological share and retention time
    (per reactor type) are needed? Uses the plant's fixed shares for the other stages.

    P_other   = prod over i != BIO of (1 - eta_i)
    C_eff_std = c0 * P_other * (1 - eta3_std),  eta3_std = kinetic removal at tau_std
    eta3_req  = 1 - C_std / (c0 * P_other)
    tau_req   = eta3_req / ((1 - eta3_req) k)  (CSTR)   or   -ln(1 - eta3_req) / k  (PFR)

    eta3_current is the biological removal of the run being shown (a custom share,
    or kinetics at a chosen tau). Its equivalent retention time is the starting
    point, so extra_hours = tau_req - tau_current. If omitted, the run is taken to
    be the standard tank (tau_current = tau_std).
    """
    if not p.present[BIO]:
        raise ValueError("required treatment needs a plant with a biological stage")
    if c0 <= 0:
        raise ValueError("raw septage BOD must be > 0")
    tau_std_days = tau_std_hours / 24.0
    p_other = float(np.prod([1 - r for i, r in enumerate(p.removal) if i != BIO]))
    k_std = k_by_reactor[p.reactor]
    std = replace(p, influent_bod=float(c0), k=k_std, volume=volume_for(p.flow, tau_std_hours))
    eta3_std = kinetic_removal(std)
    effluent_std = c0 * p_other * (1 - eta3_std)
    pass_through_std = p_other * (1 - eta3_std)
    c0_max = p.limit / pass_through_std if pass_through_std > 0 else float("inf")

    passed_on = c0 * p_other  # c0 through every stage except the biological one
    eta3_req = 1 - p.limit / passed_on if passed_on > 0 else 0.0
    inlet_bio = c0 * float(np.prod([1 - r for r in p.removal[:BIO]]))  # BOD entering the biological stage
    needs_bio = eta3_req > 0
    eta3_cur = eta3_std if eta3_current is None else float(eta3_current)
    effluent_cur = c0 * p_other * (1 - eta3_cur)

    by_reactor = {}
    for reactor in ("cstr", "pfr"):
        k = k_by_reactor[reactor]
        if not needs_bio:
            tau_days = 0.0
        elif reactor == "cstr":
            tau_days = eta3_req / ((1 - eta3_req) * k)
        else:
            tau_days = -math.log(1 - eta3_req) / k
        tau_h = tau_days * 24.0
        tau_cur = tau_std_hours if eta3_current is None else _tau_for_removal(eta3_cur, k, reactor)
        by_reactor[reactor] = {
            "k_per_day": k,
            "tau_current_hours": tau_cur,
            "tau_required_hours": tau_h,
            "extra_hours": tau_h - tau_cur,
            "extra_vs_std_hours": tau_h - tau_std_hours,
            "volume_required_m3": volume_for(p.flow, tau_h),
            "range": _tau_range_label(tau_h, tau_range_hours),
        }
    return {
        "c0_mg_l": float(c0),
        "limit_mg_l": p.limit,
        "tau_std_hours": float(tau_std_hours),
        "tau_range_hours": [float(tau_range_hours[0]), float(tau_range_hours[1])],
        "effluent_at_std_mg_l": effluent_std,
        "passes_at_std": meets_limit(effluent_std, p.limit),
        "c0_max_at_std_mg_l": c0_max,
        "removal": list(p.removal),
        "bod_into_biological_mg_l": inlet_bio,
        "eta3_std": eta3_std,
        "eta3_required": eta3_req,
        "eta3_current": eta3_cur,
        "effluent_current_mg_l": effluent_cur,
        "passes_current": meets_limit(effluent_cur, p.limit),
        "needs_biological": needs_bio,
        "reactor": p.reactor,
        "by_reactor": by_reactor,
    }


def influent_sweep(p: Params, c0_values, kinetic: bool = False) -> pd.DataFrame:
    rows = []
    for c0 in c0_values:
        c = closed_form(replace(p, influent_bod=float(c0)), kinetic)
        rows.append({"Influent BOD (mg/L)": float(c0), "Effluent BOD (mg/L)": c,
                     "Meets limit": meets_limit(c, p.limit)})
    return pd.DataFrame(rows)


def series_run(p: Params, series: pd.DataFrame, kinetic: bool = False) -> tuple:
    """Run the model on each measured influent value (columns: period, bod_mg_l).
    Returns (per-period table, stats)."""
    tbl = influent_sweep(p, series["bod_mg_l"], kinetic)
    tbl.insert(0, "Period", list(series["period"]))
    worst = tbl["Effluent BOD (mg/L)"].idxmax()
    stats = {
        "n": len(tbl),
        "n_compliant": int(tbl["Meets limit"].sum()),
        "pct_compliant": 100 * float(tbl["Meets limit"].mean()),
        "mean_influent_mg_l": float(tbl["Influent BOD (mg/L)"].mean()),
        "max_effluent_mg_l": float(tbl.loc[worst, "Effluent BOD (mg/L)"]),
        "max_effluent_period": str(tbl.loc[worst, "Period"]),
    }
    return tbl, stats


def tau_sweep(p: Params, tau_hours, k_by_reactor: dict) -> pd.DataFrame:
    """Effluent BOD vs retention time for each reactor type at its own k.
    Q stays fixed; V = Q * tau changes."""
    rows = []
    for reactor, k in k_by_reactor.items():
        for t in tau_hours:
            q = replace(p, reactor=reactor, k=k, volume=volume_for(p.flow, t))
            c = closed_form(q, kinetic=True)
            rows.append({"Reactor": reactor, "k (1/day)": k, "tau (h)": float(t),
                         "Volume (m3)": q.volume, "Biological removal": kinetic_removal(q),
                         "Effluent BOD (mg/L)": c, "Meets limit": meets_limit(c, p.limit)})
    return pd.DataFrame(rows)


def kinetic_grid(p: Params, hrts, flows=None) -> pd.DataFrame:
    """Effluent BOD (mg/L) vs retention time (days) and (optionally) flow rate.

    With a fixed volume, flow changes HRT; here we vary flow and set
    volume = hrt * flow so each (hrt, flow) pair is explicit.
    """
    flows = [p.flow] if flows is None else flows
    rows = []
    for q in flows:
        for t in hrts:
            q_p = replace(p, flow=q, volume=t * q)
            rows.append({"flow": q, "hrt": t, "effluent_bod": closed_form(q_p, kinetic=True)})
    return pd.DataFrame(rows)


def monte_carlo(p: Params, c0_values, n: int = 10000, seed: int = 0, kinetic: bool = False) -> dict:
    """Resample measured influent values (with replacement) and report the
    effluent distribution and the share of draws that meet the limit."""
    rng = np.random.default_rng(seed)
    draws = rng.choice(np.asarray(c0_values, float), size=n, replace=True)
    ceff = draws * closed_form(replace(p, influent_bod=1.0), kinetic)
    return {"n": n, "seed": seed, "mean_mg_l": float(ceff.mean()),
            "p5_mg_l": float(np.percentile(ceff, 5)), "p95_mg_l": float(np.percentile(ceff, 95)),
            "pct_compliant": 100 * float(np.mean(ceff <= p.limit + LIMIT_TOL)), "effluent": ceff}


# ---------- comparison with published data ----------

def percent_error(sim, obs):
    """Signed percent error; take abs() when reporting magnitudes."""
    sim, obs = np.asarray(sim, float), np.asarray(obs, float)
    return 100 * (sim - obs) / obs


def rmse(sim, obs):
    sim, obs = np.asarray(sim, float), np.asarray(obs, float)
    return float(np.sqrt(np.mean((sim - obs) ** 2)))


def benchmark(p: Params, cases: pd.DataFrame, kinetic: bool = False) -> tuple:
    """External benchmark: run the (calibrated) plant from each case's own influent
    BOD and compare the final effluent with the observed value.

    `cases` columns: plant, source, influent_bod_mg_l, observed_mg_l.
    Returns (per-case table, {'rmse': ..., 'mean_abs_pct_error': ...}).
    """
    out = []
    for row in cases.itertuples():
        s = closed_form(replace(p, influent_bod=float(row.influent_bod_mg_l)), kinetic)
        err = float(percent_error(s, row.observed_mg_l))
        out.append({"plant": row.plant, "source": row.source,
                    "influent (mg/L)": float(row.influent_bod_mg_l),
                    "observed (mg/L)": float(row.observed_mg_l), "simulated (mg/L)": s,
                    "percent error (%)": err, "abs percent error (%)": abs(err)})
    tbl = pd.DataFrame(out)
    stats = {"rmse": rmse(tbl["simulated (mg/L)"], tbl["observed (mg/L)"]),
             "mean_abs_pct_error": float(tbl["abs percent error (%)"].mean())}
    return tbl, stats
