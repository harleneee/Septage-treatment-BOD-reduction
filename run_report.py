"""Run the full analysis; writes tables (CSV) and figures (PNG) to ./output.

Every input comes from ./data (plants.csv, influent_series.csv, settings.json).
Order follows the paper: verification, calibration, baseline, benchmark,
sensitivity, influent sweep, kinetics (and Monte Carlo if enabled).
"""
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import numpy as np
import pandas as pd

from septage import data
from septage import model as m
from septage import plots

OUT = Path(__file__).parent / "output"
OUT.mkdir(exist_ok=True)
pd.set_option("display.width", 200)
pd.set_option("display.max_columns", None)

plants, settings = data.load_plants(), data.load_settings()
series = data.load_influent_series(plant=settings.get("influent_series_plant", "Dagat-Dagatan"))
BASE = settings["baseline_plant"]
p = data.params_for(BASE, plants, settings)
TAU = settings["tau_hours"]


def save_csv(df, name, title):
    df.to_csv(OUT / name, index=False)
    print(f"\n=== {title} ===\n{df.round(4).to_string(index=False)}")


def save_fig(fig, name):
    fig.savefig(OUT / name, dpi=150, facecolor=fig.get_facecolor())  # keep each figure's own background
    matplotlib.pyplot.close(fig)


# 0. Paper diagrams: conceptual model (4 fixed stages, baseline values) and the
#    map of which unit of each plant fills each stage
save_fig(plots.plot_conceptual_model(p, BASE, kinetic=True, tau_baseline_h=TAU["baseline"]), "conceptual_model.png")
save_fig(plots.plot_stage_map(plants), "stage_map.png")

# 1. Code verification (design chains; absent stages must pass BOD through)
ver = []
for name in data.plant_names(plants, roles=("verification",)):
    pr = data.preset(plants, name)
    v = m.verify_chain(pr["c0"], pr["measured"], pr["unit_names"])
    v.insert(0, "Plant", name)
    ver.append(v)
    print(f"Verification {name}: {'all stages reproduced' if v['Match'].all() else 'MISMATCH'}")
save_csv(pd.concat(ver), "verification.csv", "Verification (design chains)")

# 2. Calibrated removal rates of every preset (4 stages each)
cal = []
for name in data.plant_names(plants, roles=("calibration", "verification")):
    pr = data.preset(plants, name)
    for st_name, unit, present, eta in zip(m.STAGE_NAMES, pr["unit_names"], pr["present"], pr["removal"]):
        cal.append({"Plant": name, "Role": pr["role"], "Stage": st_name,
                    "Unit": unit if present else "not present", "Removal fraction": eta,
                    "Removal (%) rounded": round(100 * eta, 1)})
save_csv(pd.DataFrame(cal), "calibration.csv", "Calibrated removal rates (unrounded; rounded for display)")

# 3. Baseline plant: stage tables, summary, figures (fixed and kinetic)
summ = []
for label, kin in (("fixed", False), ("kinetic", True)):
    df = m.simulate(p, kin)
    save_csv(df, f"stages_{BASE.lower()}_{label}.csv", f"{BASE} stage table ({label})")
    s = m.summary(p, kin)
    s.update({"mode": label, "closed_form_match": m.verify(p, kin)["match"]})
    summ.append(s)
    save_fig(plots.plot_profile(p, kin, title=f"BOD along the treatment train — {BASE} ({label})"),
             f"profile_{BASE.lower()}_{label}.png")
    save_fig(plots.plot_removed(p, kin), f"removed_{BASE.lower()}_{label}.png")
save_csv(pd.DataFrame(summ), f"summary_{BASE.lower()}.csv", f"{BASE} summary")

# Second calibration plant(s): stage table and profile
for name in data.plant_names(plants, roles=("calibration", "verification")):
    if name == BASE:
        continue
    q = data.params_for(name, plants, settings)
    save_csv(m.simulate(q), f"stages_{name.lower()}.csv", f"{name} stage table (loads at Q = {q.flow:g})")
    save_fig(plots.plot_profile(q, title=f"BOD along the treatment train — {name}"), f"profile_{name.lower()}.png")

# 4. External benchmark
btbl, bstats = m.benchmark(p, data.benchmark_cases(plants))
save_csv(btbl, "benchmark.csv", f"External benchmark ({BASE}-calibrated model)")
print(f"RMSE = {bstats['rmse']:.3f} mg/L, mean |% error| = {bstats['mean_abs_pct_error']:.2f} %")
save_fig(plots.plot_benchmark(btbl), "benchmark.png")

# 5. Sensitivity
deltas, clip = settings["sensitivity_delta_points"], tuple(settings["eta_clip"])
sens = m.sensitivity(p, deltas, clip)
save_csv(sens, f"sensitivity_{BASE.lower()}.csv", f"Sensitivity, {deltas} percentage points")
print(f"Clipped runs: {int(sens['Clipped'].sum())}")
save_csv(m.normalized_sensitivity(p), f"normalized_sensitivity_{BASE.lower()}.csv", "Normalized sensitivity S_i")
save_fig(plots.plot_sensitivity(p, deltas, clip), "sensitivity.png")

# 6. Influent sweep and failure threshold; measured monthly influent
sw = settings["c0_sweep"]
c0_star = m.c0_threshold(p)
sweep = m.influent_sweep(p, np.arange(sw["min"], sw["max"] + sw["step"], sw["step"]))
sweep.to_csv(OUT / "influent_sweep.csv", index=False)
(OUT / "c0_threshold.txt").write_text(f"C0* = {c0_star:.2f} mg/L (effluent reaches {p.limit:g} mg/L)\n")
print(f"\nC0* = {c0_star:.2f} mg/L")
stbl, sstats = m.series_run(p, series)
save_csv(stbl, "influent_series_run.csv", "Measured monthly influent")
print({k: (round(v, 2) if isinstance(v, float) else v) for k, v in sstats.items()})
save_fig(plots.plot_influent_sweep(sweep, p.limit, c0_star, stbl, settings.get("c0_reference_ranges", ())),
         "influent_sweep.png")

# 7. Kinetics: effluent vs retention time, CSTR vs PFR (each at its calibrated k)
ks = {r: data.calibrated_k(plants, settings, r) for r in ("cstr", "pfr")}
tau = m.tau_sweep(p, np.arange(TAU["min"], TAU["max"] + 0.5, 0.5), ks)
tau.to_csv(OUT / "kinetics_tau.csv", index=False)
marks = tau[tau["tau (h)"].isin([TAU["min"], 12, 18, TAU["baseline"], TAU["max"]])]
print("\n=== Kinetics (effluent BOD, mg/L) ===")
print(marks.pivot(index="tau (h)", columns="Reactor", values="Effluent BOD (mg/L)").round(2))
print("k:", {r: round(k, 4) for r, k in ks.items()})
save_fig(plots.plot_kinetics(tau, p.limit, TAU["baseline"]), "kinetics.png")

# 8. Monte Carlo (optional)
mc = settings.get("monte_carlo", {})
if mc.get("enabled"):
    res = m.monte_carlo(p, series["bod_mg_l"], mc["n"], mc["seed"])
    eff = res.pop("effluent")
    pd.DataFrame([res]).to_csv(OUT / "monte_carlo.csv", index=False)
    print("\nMonte Carlo:", res)
    save_fig(plots.plot_monte_carlo(eff, p.limit), "monte_carlo.png")

print(f"\nSaved outputs to {OUT}")
