# Simulating the Cleaning of Household Sewage: BOD Reduction from Septic Tanks to Treated Water

BCS43 Computational Science · Bautista, De Castro, Desacola

Simulates BOD through four fixed treatment stages: screening & grit removal → primary settling /
solids separation → biological treatment → polishing & disinfection. The baseline preset is the
Baliwag Septage Treatment Plant (ADB 2016, Table 2.8): raw septage 700 → 121 → 7.7 mg/L.

See [docs/PROJECT_CONTEXT.md](docs/PROJECT_CONTEXT.md) for the project context: what each dataset is for, how the
results follow from them, the decision log, and what changed from the original version.

## Model
One formula for every stage of every plant:
- **Stage:** `C_i = C_{i-1}(1 - η_i)`, i = 1…4; removed per stage `ΔC_i = C_{i-1} - C_i`.
- **Final BOD:** `C_eff = C0 · Π(1 - η_i)`; overall removal `R = (C0 - C_eff)/C0 × 100`.
- **Load:** `L = Q · C / 1000` (kg/day). The preset flows are Baliwag 21 m³/day (estimated operating flow from 30 m³/day capacity at 70% utilization), Singh 0.03 m³/day (30 L/day lab dosing), and Maynilad 240 m³/day (septage design flow). See `data/plant_parameters.json` for sources. Maynilad's separate sewage design flow is 2,400 m³/day.
- **Compliance:** `C_eff ≤ C_std` = 50 mg/L (DENR DAO 2016-08, Class C).
- **Absent stage:** a stage a plant does not have, or one measured together with the next stage,
  gets η = 0 (water passes through unchanged). No special cases.
- **Extended (stage 3 only):** first-order kinetics with `τ = V/Q`, so `V = Q·τ`.
  CSTR: `η₃ = kτ/(1 + kτ)`; PFR: `η₃ = 1 − e^(−kτ)`. k is calibrated so that τ = 24 h reproduces
  Baliwag's SBR removal (93.6 %): CSTR k = 14.71 /day, PFR k = 2.75 /day. Only kτ is identified by
  the data; τ is a typical SBR value (9–30 h, U.S. EPA 2002). The kinetic extension is a Baliwag model scenario, not a sourced kinetic measurement for the other plants.
- **Calibration:** `η_i = 1 − C_i / C_(previous listed point)` from a published chain, unrounded
  (rounded rates would give 7.75 instead of 7.7 mg/L for Baliwag). Round only for display.
- **Sensitivity:** each stage's η moved by −5, −2, −1, +1, +2, +5 percentage points, clipped to
  [0, 0.999] (clipped runs flagged); stages with η = 0 are reported as "not present". Stages are
  ranked by `S_i = −η_i / (1 − η_i)` (Baliwag: biological −14.71, primary −4.79).
- **Influent sweep:** effluent vs raw-septage BOD (400–8,000 mg/L); failure threshold
  `C0* = C_std / Π(1 − η_i)` = 4,545 mg/L for Baliwag. Assumes removal fractions do not depend on load.
- **Benchmark:** percent error and RMSE of the Baliwag-calibrated model against Pausta et al. (2023).

## Presets (`data/plants.csv`)
Each dataset is a parameter set (C0, η₁…η₄) for the same model; every value stays adjustable in the app.

| Preset | Role | 1. Screening | 2. Primary / solids sep. | 3. Biological | 4. Polishing | Chain (mg/L) |
|---|---|---|---|---|---|---|
| **Baliwag** — ADB (2016), Table 2.8 | calibration (baseline) | — (0) | Trash removal & solid separation, 82.7 % | SBR, 93.6 % | — (0) | 700 → 121 → 7.7 |
| Singh et al. (2023), Table 3 | calibration | — (0) | Sludge drying bed, 69.8 % | Vertical flow wetland, 89.0 % | Horizontal flow wetland, 47.3 % | 2,395.6 → 722.5 → 79.4 → 41.87 |
| Maynilad — World Bank (2006), Vol. 12, Table 4.3-1 | verification (design) | — (0) | Pre-aerated equalization, 65.0 % | Septage SBR, 80.0 % | — (0) | 2,752 → 963 → 193 (septage plant only) |
| Pausta et al. (2023), Tables 1 & 4 | benchmark | overall only | | | | 1,325 / 1,459 → 12 |

Baliwag measured trash removal and solid separation as one step, placed in stage 2 (stage 1 = 0).
Maynilad's septage effluent (193 mg/L) was designed to go on to sewage treatment, so the 50 mg/L
limit does not apply to it; it is used only to check that the code reproduces a known chain.
Pausta's plant uses chemical treatment, so it is an external benchmark, not a strict validation.

**Format:** `source, plant, role, type, stage, unit_name, bod_mg_l`. `stage` is `Influent`, one of
the 4 stage names, or `Final effluent` (benchmark only); stages a plant does not have are not listed.
`unit_name` is the plant's own name for the unit (labels only).

**`influent_series.csv`**: `source, plant, period, bod_mg_l`. Dagat-Dagatan monthly raw septage,
Apr 2005 – Feb 2006 (World Bank 2006, Vol. 12, Table 4.1.3-1): 1,655 to 4,063 mg/L, average 2,752.

**`plant_parameters.json`**: each preset's flow and its source. **`settings.json`**: the 4 stage names, kinetic stage, baseline and kinetic plant, reference limit, τ range,
reactor default, sensitivity deltas, η clip range, C0 sweep, reference ranges, Monte Carlo options
(off by default), and the source of each value.

Loading validates every file (`septage/data.py`): unknown stages or roles, repeated or out-of-order
stages, BOD ≤ 0 or increasing BOD, and missing settings are rejected.

## Outputs (`python run_report.py` → `output/`)
`conceptual_model.png`, `stage_map.png`, `verification.csv`, `calibration.csv`,
`stages_baliwag_{fixed,kinetic}.csv`, `summary_baliwag.csv`, `stages_singh.csv`, `stages_maynilad.csv`,
`benchmark.csv`, `sensitivity_baliwag.csv`, `normalized_sensitivity_baliwag.csv`, `influent_sweep.csv`,
`c0_threshold.txt`, `influent_series_run.csv`, `kinetics_tau.csv`, and the matching figures.

## App
Pick a **Preset** in the sidebar (Baliwag by default, Singh, or Maynilad); it fills in C0 and η₁…η₄,
and every input stays adjustable. The main sidebar shows the plant and incoming BOD; treatment settings
and source notes are available in expanders. The Simulation tab shows stage BOD values immediately and
plays the animation on request. The Results tab shows the BOD profile and calculation check, with
supporting analyses in a collapsed section. The main simulation lists the selected plant's actual
treatment units and gives a worked stage calculation on request; load uses g/day for the lab-scale
Singh preset so its result does not round to zero.
For the Baliwag kinetic scenario, the sidebar exposes treatment time directly; the Simulation tab
compares the selected time with 24 hours and plots predicted treated BOD against time.

**Animation:** click **▶ Run simulation** to play a two-tier side view: households drain into their own
septic tanks (top; narrative only, no BOD values), a vacuum truck pumps one out and hauls the septage
to the facility, then the 4-stage treatment train below (`septage/animation.py` builds the data from
`model.simulate`; `septage/animation.html` draws it with plain SVG + JavaScript, no internet needed).
Water colour (log scale of BOD) and particle count follow the model's numbers; particles are illustrative.
Stages a preset does not have are narrated as "not present at this plant".

## Run
```
pip install -r requirements.txt
python -m pytest            # tests
python run_report.py        # tables + figures into ./output
streamlit run app.py        # interactive UI
```
