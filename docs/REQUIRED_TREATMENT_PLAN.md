# Feature plan: Required-treatment calculator

> Hand this file to Claude Code. It describes one backend feature, its tests, and an optional UI line.
> The paper changes are NOT part of this task; they are done separately.

## 1. Goal

Answer the question: **"For a given raw septage strength, does a Baliwag-type plant pass at the
24-hour standard, and if not, how long must the septage stay in the biological tank to pass?"**

It flips the existing simulation around. Today the system says *pass* or *fail*. This feature says
*what it would take to pass*, using the 24-hour retention time (Baliwag's baseline) as the standard.

No new theory: it rearranges equations already in the model (closed form, CSTR and PFR kinetics).

## 2. Hard constraints

- Do **not** modify `septage/animation.html`, `septage/animation.py`, `app.py`, or `SeptiClear-landing/`.
- Do **not** commit, push, or switch branches. The repo has uncommitted work that must be left as is.
- Do not change any existing function's behaviour. Only add.
- Run the full test suite at the end; all existing tests (93) must still pass.

## 3. The math

Notation: stage shares (removal fractions) `eta = (eta1, eta2, eta3, eta4)`, biological stage is index 2
(`m.BIO`), limit `C_std = 50 mg/L`, standard retention time `tau_std = 24 h = 1 day`.

**Pass-through of the non-biological stages**

    P_other = product over i != BIO of (1 - eta_i)

**Treated water at the standard (24 h)**: identical to the fixed-share result, because k is calibrated at 24 h:

    C_eff_std = C0 * P_other * (1 - eta3_std)

**Required biological share to just meet the limit**

    eta3_req = 1 - C_std / (C0 * P_other)

- If `eta3_req <= 0`: the plant passes **without** biological treatment (required time = 0).

**Required retention time** (k in 1/day; convert days to hours with x 24)

    fully mixed (CSTR):  tau_req = eta3_req / ((1 - eta3_req) * k_cstr)
    plug flow   (PFR):   tau_req = -ln(1 - eta3_req) / k_pfr

**Extra hours over the standard**: `tau_req_h - 24` (negative means the standard is more than enough).

**Tank volume needed** at the plant's flow `Q` (m3/day): `V_req = Q * tau_req_h / 24`.

**Strongest septage that passes at the standard** (must equal the existing `c0_threshold`):

    C0_max_std = C_std / (P_other * (1 - eta3_std))

**Typical range flag**: compare `tau_req_h` with the EPA range in `settings.json` (`tau_hours.min` = 9,
`tau_hours.max` = 30): `"below range"`, `"within range"`, or `"above range"`.

## 4. Backend

### 4.1 `septage/model.py`: add one function

```python
def required_treatment(p: Params, c0: float, k_by_reactor: dict,
                       tau_std_hours: float = 24.0, tau_range_hours=(9.0, 30.0)) -> dict:
    """What it takes to pass: at the standard retention time, does raw septage of
    strength c0 meet the limit, and if not, what biological share and retention time
    (per reactor type) are needed? Uses the plant's fixed shares for the other stages."""
```

Return a dict (snake_case, JSON-ready):

```
{
  "c0_mg_l": ...,
  "limit_mg_l": ...,
  "tau_std_hours": 24.0,
  "effluent_at_std_mg_l": ...,        # C_eff_std
  "passes_at_std": bool,              # use meets_limit()
  "c0_max_at_std_mg_l": ...,          # C0_max_std (== c0_threshold)
  "eta3_std": ...,                    # the plant's biological share at 24 h
  "eta3_required": ...,               # may be <= 0
  "needs_biological": bool,           # eta3_required > 0
  "by_reactor": {
    "cstr": {"k_per_day": ..., "tau_required_hours": ..., "extra_hours": ...,
             "volume_required_m3": ..., "range": "below range|within range|above range"},
    "pfr":  { ...same keys... }
  }
}
```

Rules:
- Raise `ValueError` if the plant has no biological stage (`p.present[BIO]` is False).
- Raise `ValueError` if `c0 <= 0`.
- If `eta3_required <= 0`: `tau_required_hours = 0.0`, `extra_hours = -tau_std_hours`, range `"below range"`.
- Do not round inside the function; round only for display.
- Reuse existing helpers where possible (`meets_limit`, `c0_threshold`, `volume_for`).

### 4.2 `septage/data.py` (if needed)

`k_by_reactor` comes from the existing `calibrated_k(plants, settings, reactor)` for `"cstr"` and `"pfr"`.
The kinetic plant is Baliwag (`settings["kinetic_plant"]`).

### 4.3 `api/main.py`: add one endpoint

`POST /api/required-treatment`, body = the existing `SimulateRequest` (plant, c0_mg_l, flow, removal, limit, custom...).

- **Only allowed for the kinetic plant (Baliwag)**, because k is calibrated on Baliwag's tank.
  For Singh, Maynilad, or Custom started from them, return HTTP 422 with a clear message:
  "Required treatment uses k calibrated on Baliwag; select the Baliwag preset."
  (Custom values started from Baliwag are allowed.)
- Return the dict from `required_treatment`.
- Add it to the README endpoint list.

## 5. Tests (`tests/test_model.py` and `tests/test_api.py`)

Expected values (Baliwag shares: eta2 = 1 - 121/700, eta3 = 1 - 7.7/121, eta1 = eta4 = 0;
k_cstr = 14.714285714 /day, k_pfr = 2.754570217 /day; Q = 21 m3/day). Use `pytest.approx(rel=1e-6)` unless noted.

| C0 (mg/L) | effluent at 24 h | passes | eta3_required | CSTR hours | PFR hours | CSTR V (m3) | PFR V (m3) |
|---|---|---|---|---|---|---|---|
| 700 | 7.70 | True | 0.586777 | 2.32 (below range) | 7.70 (below range) | 2.03 | 6.74 |
| 4545.4545... | 50.00 | True (at limit) | 0.936364 | 24.00 | 24.00 | 21.00 | 21.00 |
| 5000 | 55.00 | False | 0.942149 | 26.56 | 24.83 | 23.24 | 21.73 |
| 8000 | 88.00 | False | 0.963843 | 43.48 (above range) | 28.93 (within range) | 38.04 | 25.31 |

Required tests:
1. **Table values** above (hours and volumes to 2 decimals, shares to 6 decimals).
2. **Round trip**: for C0 = 5000 and 8000, set the tank to the returned `tau_required_hours`
   (`volume = volume_for(Q, tau)`), run `closed_form(p, kinetic=True)` for each reactor, and assert the
   result is 50.0 mg/L (`rel=1e-9`).
3. **Consistency**: `c0_max_at_std_mg_l` equals `c0_threshold(p)` (= 4545.4545...), and
   `effluent_at_std_mg_l` equals `closed_form(p)` with fixed shares, for both reactors.
4. **No biological treatment needed**: C0 = 250 mg/L (below 50 / 0.172857 = 289.26) gives
   `needs_biological = False`, `tau_required_hours = 0.0` for both reactors.
5. **No biological stage**: a Params with `present[BIO] = False` raises `ValueError`.
6. **Bad input**: `c0 <= 0` raises `ValueError`.
7. **API**: Baliwag at 8000 returns 200 with the values above; Singh and Maynilad return 422.

## 6. Optional UI line (only after tests pass)

In the new web app (`web/`), Simulation tab, inside the existing "What changes when treatment time
changes?" panel (shown only when kinetics is on and the preset is Baliwag or Custom-from-Baliwag),
add one short line, for example:

> At the 24-hour standard this septage **fails** (88.0 mg/L). To pass, a plug-flow tank needs
> **28.9 h** (+4.9 h); a fully mixed tank needs **43.5 h** (+19.5 h, above the typical 9–30 h range).

Keep the existing glass style. Do not add new panels or charts.

## 7. Known limitations (for the paper, not code)

1. k is calibrated from a single Baliwag point at 24 h; times far from 24 h are estimates.
2. The separation stage is assumed to keep its 82.7% share even for much stronger septage.
3. The feature is limited to Baliwag, the plant k was calibrated on.
4. Baliwag's biological unit is a sequencing batch reactor; a batch's BOD falls over time like a
   plug-flow tank's, so the plug-flow result is the closer match to Baliwag's technology.

## 8. Done when

- `required_treatment` and `/api/required-treatment` exist, documented.
- All new tests pass, and the full suite (93 existing + new) passes.
- No changes to the files listed in section 2; nothing committed.
