# Project Context and Change Log

**Project:** Simulating the Cleaning of Household Sewage: BOD Reduction from Septic Tanks to Treated Water
**Course:** BCS43 Computational Science (DLSU-D), group project
**Topic:** the Sewage Project, Chapter 14 of Gordon & Guilfoos (2017), *Introduction to Modeling and Simulation with MATLAB and Python*, narrowed to **septage** (household septic-tank waste) treatment.
**Professor's requirements:** the model must be grounded in real reference data. The output is an ACM-format paper, Sections 1–8.

This file explains what the model is, what each dataset is for, how the results follow from them, and what changed from the original version of this repo (commit `6bc0beb`).

---

## 1. The idea in one paragraph

The **structure** of the model (4 treatment stages, one equation) comes from theory: standard septage/wastewater treatment practice and the textbook's sewage project. The **data** comes afterwards and does two jobs. It fills in the numbers (the influent BOD and each stage's removal rate), and it tests whether the model behaves like real plants. **The data did not produce the 4 stages; the 4 stages are an assumption that the data is fitted into.** This follows the modelling cycle in Gordon & Guilfoos: conceptual model → equations → code → verification → validation → analysis.

---

## 2. The model

Four fixed stages, in order:

1. Screening & grit removal
2. Primary settling / solids separation
3. Biological treatment
4. Polishing & disinfection

**One formula for every stage of every plant:**

| Quantity | Formula |
|---|---|
| Stage outflow | `C_i = C_(i−1) × (1 − η_i)`, i = 1…4 |
| Removed per stage | `ΔC_i = C_(i−1) − C_i` |
| Final BOD | `C_eff = C0 × Π(1 − η_i)` |
| Overall removal | `R = (C0 − C_eff) / C0 × 100` |
| Load | `L = Q × C / 1000` (kg/day; Q in m³/day, C in mg/L) |
| Compliance | `C_eff ≤ C_std` = 50 mg/L (DENR DAO 2016-08, Class C) |

- **Absent stage:** a stage a plant doesn't have, or one measured together with the next stage, gets **η = 0**. It multiplies the BOD by 1, so the water passes through unchanged. There are no special cases.
- **Relaxed assumption (stage 3 only):** first-order kinetics replace the fixed η₃. CSTR: `η₃ = kτ/(1 + kτ)`; PFR: `η₃ = 1 − e^(−kτ)`; `τ = V/Q`.
  - k is calibrated so that τ = 24 h reproduces Baliwag's measured SBR removal: CSTR k = 14.71 /day, PFR k = 2.75 /day.
  - Only the product kτ is identified by the data. τ itself is a typical SBR value (9–30 h, U.S. EPA 2002, EPA/625/R-00/008).
- **Calibration:** `η_i = 1 − C_i / C_(previous measured point)`. It is computed from the raw concentrations and rounded only for display. Rounded rates would give 7.75 mg/L instead of 7.7 for Baliwag.
- **Sensitivity:** each η is moved by −5, −2, −1, +1, +2, +5 percentage points and clipped to [0, 0.999]; clipped runs are flagged. Stages with η = 0 are reported as "not present". Stages are ranked by the normalized sensitivity `S_i = −η_i / (1 − η_i)`.
  - *Why not other methods:* scaling η by (1 ± Δ) gives impossible values (93.6 % × 1.1 = 103 %). Scaling the pass-through fraction changes C_eff by exactly ±Δ for every stage, so it can't rank stages.

---

## 3. What each dataset is for

| Data | Role | Question it answers | Values (BOD, mg/L) |
|---|---|---|---|
| **Baliwag Septage Treatment Plant**, ADB (2016), *A Guide to Sanitation Safety Planning in the Philippines*, Table 2.8 | **Main calibration (baseline)** | What are realistic removal rates? | 700 → 121 → 7.7 |
| **Singh et al. (2023)**, *Adv. Environ. Technol.* 9(4), Table 3 | Second calibration | Does the same 4-stage model describe a different real plant? | 2395.6 → 722.5 → 79.4 → 41.87 |
| **Maynilad Project 7**, World Bank (2006), Vol. 12, Table 4.3-1 | Code verification only (design values) | Does the code compute correctly? | 2752 → 963 → 193 (septage plant only) |
| **Pausta et al. (2023)**, *Sustainability* 15(13), Tables 1 & 4 | External benchmark | Does the calibrated model give realistic output for a plant it has never seen? | 1,325 / 1,459 → 12 (overall only) |
| **Dagat-Dagatan** monthly raw septage, World Bank (2006), Vol. 12, Table 4.1.3-1 | C0 variability | How strong is real Metro Manila septage? | 1,655 – 4,063 (average 2,752), Apr 2005 – Feb 2006 |
| Ontario MECP Table 19-1; ADB (2016) Table 2.6 | C0 sweep range | What range of septage strength should be tested? | 400 – 8,000 (ADB Veterans facility 5,000 – 8,000) |
| DENR DAO 2016-08 | Compliance criterion | What counts as clean enough? | 50 mg/L (Class C) |
| Baltazar et al. (2021), *Eng* 2(1) | Flow | What is the plant's flow? | 30 m³/day at 70 % utilization → Q = 21 m³/day |
| U.S. EPA (2002), EPA/625/R-00/008 | Retention time | What retention times are realistic for an SBR? | τ = 9 – 30 h |

**Not used:** Antonio (2011, Dumaguete) was dropped. It gives only a design influent, and its pond system doesn't match the stage structure.

### How each plant fits into the 4 stages

| Preset | 1. Screening | 2. Primary / solids separation | 3. Biological | 4. Polishing |
|---|---|---|---|---|
| **Baliwag** (baseline) | — (η = 0) | Trash removal & solid separation, 82.7 % | Sequencing batch reactor, 93.6 % | — (η = 0) |
| Singh | — (η = 0) | Sludge drying bed, 69.8 % | Vertical-flow wetland, 89.0 % | Horizontal-flow wetland, 47.3 % |
| Maynilad (verification) | — (η = 0) | Pre-aerated septage equalization, 65.0 % | Septage SBR, 80.0 % | — (η = 0) |
| Pausta (benchmark) | overall only, not staged | | | |

- **Every reference plant's units fit into the 4 stages with nothing left over.** That supports the 4-stage assumption (figure: `output/stage_map.png`).
- **Baliwag stage 1 is lumped, not missing.** Trash removal was measured together with solid separation, so its effect is inside η₂.
- **Baliwag stage 4 is truly absent.** The SBR effluent goes straight to reuse.
- **Maynilad's sewage-side steps were dropped:** mixing with sewage (193 → 109, which is dilution, not treatment), sewage equalization (109) and the sewage SBR (22). They belong to a different plant. Maynilad's septage effluent (193 mg/L) was designed to go on to sewage treatment, so the 50 mg/L limit doesn't apply to it.

### Why Baliwag is the baseline
It is the only source that is all of these:
- Philippine;
- a real, full-scale plant (not lab-scale like Singh, and not design values like Maynilad);
- septage only (not mixed with sewage);
- measured between units, so η can be calculated.

Most results in the paper use Baliwag's values. The exceptions are verification (Maynilad) and the second-plant comparison (Singh).

---

## 4. Results (from `python run_report.py`)

| Question | Result |
|---|---|
| **RQ1** Represent the process | 4 sequential stages, one equation; every reference plant fits as a preset |
| **RQ2** BOD after each stage (Baliwag) | 700 → 700 → 121 → 7.7 → 7.7 mg/L; overall removal 98.9 %; load 14.7 → 0.16 kg/day; meets 50 mg/L |
| Verification | Loop = closed form (within 1e-9); Maynilad 2752 → 963 → 193 reproduced exactly; absent stages pass BOD through |
| **RQ3** Sensitivity | ±5 points: separation 9.93 / 5.47 mg/L, biological 13.75 / 1.65 mg/L. S_i: biological −14.71, separation −4.79, so **the biological stage dominates (about 3×)** |
| Forecast: failure threshold | **C0\* = 4,545 mg/L** for Baliwag. All 11 Dagat-Dagatan months comply (worst 44.7 mg/L, Sep 2005); septage at 5,000–8,000 mg/L would fail |
| Kinetic extension | At τ = 9 h: CSTR 18.6, PFR 43.1 mg/L. At τ = 30 h: CSTR 6.2, PFR 3.9 mg/L. Both reproduce 7.7 mg/L at 24 h |
| **RQ4** Benchmark (Pausta) | Predicted 14.6 and 16.0 vs 12 mg/L observed (21.5 % and 33.7 % error; RMSE 3.39 mg/L) |
| Singh comparison | The same model reproduces 41.87 mg/L. **98.3 % removal still leaves 41.9 mg/L**, so high percentage removal alone doesn't guarantee compliance; it depends on C0 |

**Discussion scenario (not a published plant):** Baliwag plus a Singh-like polishing stage (η₄ = 47.3 %) raises C0* from 4,545 to about 8,620 mg/L, which would cover the 5,000–8,000 mg/L range. Label this as a what-if, because it combines two plants.

**Suggested wording for the paper (Sections 2–3):**
> The treatment train was represented by four sequential stages following standard septage-treatment practice. Each stage removes a fixed fraction of BOD. Stage removal rates were calibrated from measured BOD at the Baliwag Septage Treatment Plant (ADB, 2016); a stage not present at a plant was assigned η = 0. The model was verified against Maynilad design values, compared with Singh et al. (2023), and benchmarked against Pausta et al. (2023).

---

## 5. Limitations to state in the paper

- **Weak septage:** Baliwag's raw septage (700 mg/L) is weak. Applying its removal fractions to stronger septage assumes removal does not depend on load. This affects C0*, the Dagat-Dagatan run and the Pausta benchmark.
- **Pausta is not the same process:** Pausta's plant is chemical (acid hydrolysis, struvite precipitation), so the comparison is a realism check, not a strict validation.
- **η = 0 means "not measured or not present",** not "this unit does nothing". Baliwag's screening is lumped into stage 2.
- **k and τ:** k is identified only together with the assumed τ (kτ).
- **Plant-specific flows:** Baliwag uses an estimated operating flow of 21 m³/day (30 m³/day capacity at 70% utilization); Singh reports 30 L/day (0.03 m³/day); Maynilad's Project 7 design specifies 240 m³/day for septage, separate from 2,400 m³/day of sewage. These are different kinds of values (estimate, lab dosing, design), recorded with sources in `data/plant_parameters.json`.
- **Singh's influent spread:** Singh's influent SD differs between its Table 2 (±304) and Table 3 (±1,196.4).
- **Conflicting septage strengths:** two Metro Manila sources disagree. Dagat-Dagatan measured 1,655–4,063 mg/L; ADB Table 2.6 reports 5,000–8,000 mg/L for another facility. Both are reported.
- **Monte Carlo:** resampling the 11 measured months always gives 100 % compliance, so the per-month table is reported instead (Monte Carlo is available but off in `settings.json`).

---

## 6. Decision log

1. **Analysis of the original repo.** It modelled an illustrative 4-stage plant with made-up defaults (2000 mg/L, η = 5/35/92/60 %), absolute ±5-point sensitivity, and a literature comparison that forced Maynilad's values into fixed stage names (giving a 76 % error).
2. **First decisions:**
   - data roles as in Section 3;
   - sensitivity in absolute percentage points with S_i (not η × (1 ± Δ), and not pass-through);
   - τ entered in hours, with V = Q × τ;
   - calibrate from raw values, round only for display;
   - Dumaguete dropped;
   - all numbers moved into data files.
3. **First implementation (later replaced):** a flexible number of stages per plant (Baliwag 2, Singh 3, Maynilad 5), with a "kind" column and a special mixing step.
4. **Change of plan (final):** back to the **fixed 4 stages**, one formula everywhere, η = 0 for absent stages, datasets as **presets**, and Maynilad trimmed to the septage plant. This keeps the original structure and the kinetic stage at index 2.
5. **App usability:**
   - Baliwag is the default preset.
   - Each slider has a box you can type into.
   - A **Custom (manual values)** option was added. Editing C0 or any η switches to Custom automatically, so the app never claims edited values are a published plant's.

---

## 7. What changed compared with the original repo (`6bc0beb`)

**New files**
- `data/plants.csv`: published BOD chains, one row per point. Columns: `source, plant, role, type, stage, unit_name, bod_mg_l`. Absent stages are not listed.
- `data/influent_series.csv`: Dagat-Dagatan monthly raw septage.
- `data/settings.json`: stage names, kinetic stage, baseline and kinetic plant, limit, Q, τ range, reactor default, sensitivity deltas, η clip, C0 sweep, reference ranges, Monte Carlo options, and the source of each value.
- `septage/data.py`: loads and validates the data files and builds presets. It rejects unknown, repeated or out-of-order stages, BOD ≤ 0, increasing BOD, and missing settings.
- `tests/test_data.py`, `tests/test_plots.py`.
- `docs/PROJECT_CONTEXT.md` (this file).

**Removed**
- `data/literature_bod.csv`, replaced by `plants.csv`. This also dropped the Antonio/Dumaguete row.
- The old illustrative outputs in `output/`.

**Modified**
- **`septage/model.py`**
  - Kept: the 4 stages, the stage loop, the closed form, `verify`, `kinetic_removal` (stage 3) and the load formula.
  - Added:
    - `calibrate`, `calibrate_k`, `verify_chain`;
    - the new `sensitivity` with `skipped_stages` and `normalized_sensitivity`;
    - `c0_threshold`, `influent_sweep`, `series_run`, `tau_sweep`;
    - `benchmark` (replaces `compare_with_literature`), `monte_carlo`;
    - `meets_limit`;
    - `present` and `unit_names` labels on `Params`.
- **`septage/animation.py` and `animation.html`**
  - "Not present at this plant" narration for absent stages, and the plant's own unit names.
  - τ shown in hours.
  - **Bug fix:** the animation said "FAILS" while the metrics said "Meets" for 50.00000000000001 mg/L. Both now use the same tolerance.
- **`septage/plots.py`**
  - Charts mark absent stages.
  - New charts: sensitivity tornado with S_i, kinetics (CSTR vs PFR over 9–30 h), influent sweep with threshold and Dagat-Dagatan months, benchmark.
  - Paper diagrams: `conceptual_model.png` and `stage_map.png`.
- **`septage/presets.py`:** the paper example was removed from the UI (it is kept as a unit test). The file now lists the presets.
- **`app.py`**
  - A Preset dropdown (Baliwag, Singh, Maynilad, Custom).
  - The same inputs for every preset: C0, Q, η₁–η₄, C_std, k, τ, reactor.
  - A slider plus a typed box for η, τ and k.
  - Tabs: Animation, Stages, Kinetics, Sensitivity, Influent sweep, Benchmark, Verification.
- **`run_report.py`:** runs everything in the paper's order and writes the tables and figures to `output/`.
- **`README.md`:** rewritten for the model, the presets and the data format.
- **Tests:** 20 → 69. They check:
  - every expected value above;
  - the data validation rules;
  - that the animation payload equals the model output;
  - that the figures build.

---

## 8. Run

```
pip install -r requirements.txt
python -m pytest            # 69 tests
python run_report.py        # tables + figures into ./output
streamlit run app.py        # interactive UI (run from the repo folder so .streamlit/config.toml loads)
```
