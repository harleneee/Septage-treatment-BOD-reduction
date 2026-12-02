"""Verification tests. Expected values were computed by hand from the raw
concentrations in data/plants.csv (see implementation_plan_v2.md, section 4)."""
import math
from dataclasses import replace

import numpy as np
import pytest

from septage import data
from septage import model as m

ETA_B = (0.0, 1 - 121 / 700, 1 - 7.7 / 121, 0.0)


@pytest.fixture(scope="module")
def plants():
    return data.load_plants()


@pytest.fixture(scope="module")
def settings():
    return data.load_settings()


@pytest.fixture(scope="module")
def baliwag(plants, settings):
    return data.params_for("Baliwag", plants, settings)


# ---------------------------------------------------------------- basic model

def test_paper_example_hand_calculation():
    # textbook-style conceptual example: 1000 -> 1000 -> 800 -> 150 -> 50 mg/L (95 % overall)
    p = m.Params(influent_bod=1000, removal=(0, 0.2, 0.8125, 2 / 3), limit=50)
    assert m.simulate(p)["BOD out (mg/L)"].tolist() == pytest.approx([1000, 800, 150, 50])
    s = m.summary(p)
    assert s["overall_removal_pct"] == pytest.approx(95.0)
    assert s["meets_limit"] is True  # 50.00000000000001 counts as meeting 50 mg/L


def test_loop_matches_closed_form():
    for removal in [(0.1, 0.5, 0.9, 0.5), (0, 0.65, 0.8, 0), (0.05, 0.35, 0.92, 0.60)]:
        p = m.Params(influent_bod=2000, removal=removal)
        assert m.verify(p)["match"] and m.verify(p, kinetic=True)["match"]
        assert m.closed_form(p) == pytest.approx(2000 * np.prod([1 - r for r in removal]))


def test_absent_stage_passes_through():
    df = m.simulate(m.Params(influent_bod=700, removal=ETA_B, present=(False, True, True, False)))
    assert df.loc[0, "BOD out (mg/L)"] == df.loc[0, "BOD in (mg/L)"] == 700
    assert df.loc[3, "BOD out (mg/L)"] == df.loc[3, "BOD in (mg/L)"]
    assert df.loc[0, "Unit"] == df.loc[3, "Unit"] == "not present"


def test_exactly_four_stages():
    with pytest.raises(ValueError, match="exactly 4"):
        m.Params(removal=(0.1, 0.2))
    with pytest.raises(ValueError):
        m.Params(removal=(0.1, 0.2, 1.5, 0.1))
    with pytest.raises(ValueError):
        m.Params(flow=0)


def test_meets_limit_tolerance():
    assert m.meets_limit(50.00000000000001, 50)
    assert not m.meets_limit(50.001, 50)


def test_percent_error_stays_signed():
    assert m.percent_error(110, 100) == pytest.approx(10.0)
    assert m.percent_error(90, 100) == pytest.approx(-10.0)
    assert m.rmse([1, 2, 3], [1, 2, 5]) == pytest.approx(math.sqrt(4 / 3))


# ---------------------------------------------------------------- presets / calibration

def test_baliwag_preset(baliwag):
    assert baliwag.removal == pytest.approx(ETA_B, rel=1e-15)
    assert baliwag.removal == pytest.approx((0, 0.827143, 0.936364, 0), abs=1e-6)
    assert baliwag.present == (False, True, True, False)
    assert m.simulate(baliwag)["BOD out (mg/L)"].tolist() == pytest.approx([700, 121, 7.7, 7.7], rel=1e-12)
    s = m.summary(baliwag)
    assert s["overall_removal_pct"] == pytest.approx(98.9) and s["meets_limit"]


def test_rounding_guard():
    # rounded rates do NOT reproduce Baliwag: this is why we calibrate from raw values
    assert m.closed_form(m.Params(influent_bod=700, removal=ETA_B)) == pytest.approx(7.7, rel=1e-12)
    assert m.closed_form(m.Params(influent_bod=700, removal=(0, 0.827, 0.936, 0))) == pytest.approx(7.7504)


def test_baliwag_loads(baliwag):
    df = m.simulate(baliwag)
    assert m.load_kg_day(700, 21) == pytest.approx(14.7)
    assert df["Load out (kg/day)"].tolist() == pytest.approx([14.7, 2.541, 0.1617, 0.1617])
    assert df["Load removed (kg/day)"].tolist() == pytest.approx([0, 12.159, 2.3793, 0])
    assert df["Load removed (kg/day)"].sum() + df["Load out (kg/day)"].iloc[-1] == pytest.approx(14.7)


def test_singh_preset(plants, settings):
    p = data.params_for("Singh", plants, settings)
    assert p.removal == pytest.approx((0, 0.698405, 0.890104, 0.472670), abs=1e-6)
    assert m.closed_form(p) == pytest.approx(41.87, rel=1e-12)
    assert m.summary(p)["overall_removal_pct"] == pytest.approx(98.25, abs=0.005)


def test_maynilad_verification(plants):
    pr = data.preset(plants, "Maynilad")
    assert pr["removal"] == pytest.approx((0, 0.650073, 0.799585, 0), abs=1e-6)
    v = m.verify_chain(pr["c0"], pr["measured"], pr["unit_names"])
    assert v["Match"].all()
    assert v["Simulated BOD (mg/L)"].tolist() == pytest.approx([2752, 963, 193, 193], rel=1e-12)
    assert v["Check"].tolist() == ["passes through", "matches source", "matches source", "passes through"]


def test_maynilad_overall_and_limit(plants, settings):
    p = data.params_for("Maynilad", plants, settings)
    s = m.summary(p)
    assert s["overall_removal_pct"] == pytest.approx(92.99, abs=0.005)  # source: "about 93 %"
    assert not s["meets_limit"]  # 193 mg/L: designed to go on to sewage treatment


@pytest.mark.parametrize("measured", [{1: 120, 2: 130}, {1: 0}, {5: 10}])
def test_calibrate_rejects_bad_chains(measured):
    with pytest.raises(ValueError):
        m.calibrate(100, measured)


# ---------------------------------------------------------------- kinetics (stage 3)

def test_calibrate_k():
    assert m.calibrate_k(ETA_B[2], 1.0, "cstr") == pytest.approx(14.714286, abs=1e-6)
    assert m.calibrate_k(ETA_B[2], 1.0, "pfr") == pytest.approx(2.754570, abs=1e-6)


@pytest.mark.parametrize("reactor", ["cstr", "pfr"])
def test_kinetic_round_trip_at_baseline_tau(plants, settings, reactor):
    p = data.params_for("Baliwag", plants, settings, reactor=reactor)
    assert m.kinetic_removal(p) == pytest.approx(ETA_B[2], rel=1e-12)
    assert m.effective_removal(p, kinetic=True)[m.BIO] == pytest.approx(ETA_B[2], rel=1e-12)
    assert m.closed_form(p, kinetic=True) == pytest.approx(7.7, rel=1e-12)


def test_kinetics_replace_only_stage_3():
    p = m.Params(removal=(0.1, 0.2, 0.3, 0.4), k=2.0, volume=100, flow=50)  # tau = 2 d
    r = m.effective_removal(p, kinetic=True)
    assert r[0] == 0.1 and r[1] == 0.2 and r[3] == 0.4
    assert r[2] == pytest.approx(1 - 1 / 5)
    assert m.kinetic_removal(replace(p, reactor="pfr")) == pytest.approx(1 - math.exp(-4))


def test_volume_from_tau():
    assert m.volume_for(21, 24) == pytest.approx(21.0)
    assert m.volume_for(21, 9) == pytest.approx(7.875)


def test_tau_sweep(plants, settings, baliwag):
    ks = {r: data.calibrated_k(plants, settings, r) for r in ("cstr", "pfr")}
    t = m.tau_sweep(baliwag, [9, 12, 18, 24, 30], ks)
    cstr = t[t["Reactor"] == "cstr"]["Effluent BOD (mg/L)"].tolist()
    pfr = t[t["Reactor"] == "pfr"]["Effluent BOD (mg/L)"].tolist()
    assert cstr == pytest.approx([18.56, 14.48, 10.05, 7.70, 6.24], abs=0.005)
    assert pfr == pytest.approx([43.07, 30.52, 15.33, 7.70, 3.87], abs=0.005)
    assert all(np.diff(cstr) < 0) and all(np.diff(pfr) < 0)


def test_longer_retention_lowers_bod_and_higher_flow_raises_it(baliwag):
    assert m.closed_form(replace(baliwag, volume=42), True) < m.closed_form(baliwag, True)
    assert m.closed_form(replace(baliwag, flow=42), True) > m.closed_form(baliwag, True)


# ---------------------------------------------------------------- sensitivity

def test_sensitivity_baliwag(baliwag, settings):
    s = m.sensitivity(baliwag, settings["sensitivity_delta_points"], tuple(settings["eta_clip"]))
    assert set(s["Stage"]) == {m.STAGE_NAMES[1], m.STAGE_NAMES[2]}  # eta = 0 stages skipped
    sep = s[s["Stage"] == m.STAGE_NAMES[1]]["Effluent BOD (mg/L)"].tolist()
    bio = s[s["Stage"] == m.STAGE_NAMES[2]]["Effluent BOD (mg/L)"].tolist()
    assert sep == pytest.approx([9.93, 8.59, 8.15, 7.25, 6.81, 5.47], abs=0.005)
    assert bio == pytest.approx([13.75, 10.12, 8.91, 6.49, 5.28, 1.65], abs=0.005)
    assert not s["Clipped"].any()
    assert m.skipped_stages(baliwag) == [(m.STAGE_NAMES[0], "not present"), (m.STAGE_NAMES[3], "not present")]


def test_sensitivity_zero_eta_on_a_present_stage_is_labelled_eta_0():
    p = m.Params(removal=(0, 0.5, 0.9, 0.0), present=(True, True, True, True))
    assert m.skipped_stages(p) == [(m.STAGE_NAMES[0], "eta = 0"), (m.STAGE_NAMES[3], "eta = 0")]


def test_sensitivity_clipping():
    p = m.Params(influent_bod=1000, removal=(0.02, 0.5, 0.998, 0.0))
    s = m.sensitivity(p, (-5, 5), (0.0, 0.999))
    lo = s[(s["Stage"] == m.STAGE_NAMES[0]) & (s["Delta (points)"] == -5)].iloc[0]
    hi = s[(s["Stage"] == m.STAGE_NAMES[2]) & (s["Delta (points)"] == 5)].iloc[0]
    assert lo["New removal"] == 0.0 and lo["Clipped"]
    assert hi["New removal"] == 0.999 and hi["Clipped"]
    assert s["Clipped"].sum() == 2


def test_normalized_sensitivity_baliwag(baliwag):
    n = m.normalized_sensitivity(baliwag)
    assert n["Stage"].tolist()[:2] == [m.STAGE_NAMES[2], m.STAGE_NAMES[1]]  # biological ranks first
    assert n["S_i"].tolist() == pytest.approx([-14.714286, -4.785124, 0, 0], abs=1e-6)


# ---------------------------------------------------------------- forecasts

def test_c0_threshold(baliwag, plants, settings):
    c0 = m.c0_threshold(baliwag)
    assert c0 == pytest.approx(4545.45, abs=0.005)
    sweep = m.influent_sweep(baliwag, [c0, 4063, 5000])
    assert sweep["Effluent BOD (mg/L)"].iloc[0] == pytest.approx(50.0)
    assert sweep["Meets limit"].tolist() == [True, True, False]
    assert m.c0_threshold(data.params_for("Singh", plants, settings)) == pytest.approx(2860.8, abs=0.05)


def test_benchmark_pausta(baliwag, plants):
    tbl, stats = m.benchmark(baliwag, data.benchmark_cases(plants))
    assert tbl["simulated (mg/L)"].tolist() == pytest.approx([14.575, 16.049])
    assert tbl["abs percent error (%)"].tolist() == pytest.approx([21.4583, 33.7417], abs=1e-4)
    assert stats["rmse"] == pytest.approx(3.3930, abs=1e-4)


def test_dagat_dagatan_series(baliwag):
    tbl, stats = m.series_run(baliwag, data.load_influent_series(plant="Dagat-Dagatan"))
    assert stats["n"] == 11 and stats["n_compliant"] == 11
    assert stats["max_effluent_mg_l"] == pytest.approx(44.693) and stats["max_effluent_period"] == "2005-09"
    assert tbl["Effluent BOD (mg/L)"].min() == pytest.approx(18.205)


def test_monte_carlo_is_reproducible(baliwag):
    vals = data.load_influent_series(plant="Dagat-Dagatan")["bod_mg_l"]
    a = m.monte_carlo(baliwag, vals, n=1000, seed=1)
    b = m.monte_carlo(baliwag, vals, n=1000, seed=1)
    assert a["mean_mg_l"] == b["mean_mg_l"] and a["pct_compliant"] == 100.0


# ---------- required treatment (what it takes to pass at the 24-hour standard) ----------

def _baliwag_rt():
    from septage import data
    plants, settings = data.load_plants(), data.load_settings()
    ks = {rc: data.calibrated_k(plants, settings, rc) for rc in ("cstr", "pfr")}
    return data.params_for("Baliwag", plants, settings), ks


@pytest.mark.parametrize("c0, eff, passes, eta_req, h_cstr, h_pfr, v_cstr, v_pfr, r_cstr, r_pfr", [
    (700, 7.70, True, 0.586777, 2.32, 7.70, 2.03, 6.74, "below range", "below range"),
    (50 / ((121 / 700) * (7.7 / 121)), 50.00, True, 0.936364, 24.00, 24.00, 21.00, 21.00,
     "within range", "within range"),
    (5000, 55.00, False, 0.942149, 26.56, 24.83, 23.24, 21.73, "within range", "within range"),
    (8000, 88.00, False, 0.963843, 43.48, 28.93, 38.04, 25.31, "above range", "within range"),
])
def test_required_treatment_table(c0, eff, passes, eta_req, h_cstr, h_pfr, v_cstr, v_pfr, r_cstr, r_pfr):
    p, ks = _baliwag_rt()
    out = m.required_treatment(p, c0, ks)
    assert round(out["effluent_at_std_mg_l"], 2) == eff
    assert out["passes_at_std"] is passes
    assert round(out["eta3_required"], 6) == eta_req
    c, f = out["by_reactor"]["cstr"], out["by_reactor"]["pfr"]
    assert (round(c["tau_required_hours"], 2), round(f["tau_required_hours"], 2)) == (h_cstr, h_pfr)
    assert (round(c["volume_required_m3"], 2), round(f["volume_required_m3"], 2)) == (v_cstr, v_pfr)
    assert (c["range"], f["range"]) == (r_cstr, r_pfr)
    assert c["extra_hours"] == pytest.approx(c["tau_required_hours"] - 24.0)
    assert c["k_per_day"] == pytest.approx(14.714285714, rel=1e-6)
    assert f["k_per_day"] == pytest.approx(2.754570217, rel=1e-6)


@pytest.mark.parametrize("c0", [5000, 8000])
@pytest.mark.parametrize("reactor", ["cstr", "pfr"])
def test_required_treatment_round_trip(c0, reactor):
    p, ks = _baliwag_rt()
    tau = m.required_treatment(p, c0, ks)["by_reactor"][reactor]["tau_required_hours"]
    q = replace(p, influent_bod=c0, reactor=reactor, k=ks[reactor], volume=m.volume_for(p.flow, tau))
    assert m.closed_form(q, kinetic=True) == pytest.approx(50.0, rel=1e-9)


@pytest.mark.parametrize("reactor", ["cstr", "pfr"])
def test_required_treatment_consistent_with_model(reactor):
    p, ks = _baliwag_rt()
    p = replace(p, reactor=reactor, k=ks[reactor])
    out = m.required_treatment(p, 700, ks)
    assert out["c0_max_at_std_mg_l"] == pytest.approx(m.c0_threshold(p), rel=1e-9)
    assert out["c0_max_at_std_mg_l"] == pytest.approx(4545.4545454, rel=1e-9)
    assert out["effluent_at_std_mg_l"] == pytest.approx(m.closed_form(p), rel=1e-9)
    assert out["bod_into_biological_mg_l"] == pytest.approx(121.0)


def test_required_treatment_without_biological_need():
    p, ks = _baliwag_rt()
    out = m.required_treatment(p, 250, ks)  # 250 * 0.172857 = 43.2 mg/L < 50 already
    assert out["needs_biological"] is False and out["eta3_required"] <= 0
    for r in ("cstr", "pfr"):
        assert out["by_reactor"][r]["tau_required_hours"] == 0.0
        assert out["by_reactor"][r]["extra_hours"] == -24.0
        assert out["by_reactor"][r]["range"] == "below range"


def test_required_treatment_rejects_bad_input():
    p, ks = _baliwag_rt()
    with pytest.raises(ValueError):
        m.required_treatment(replace(p, present=(True, True, False, True)), 700, ks)
    for c0 in (0, -5):
        with pytest.raises(ValueError):
            m.required_treatment(p, c0, ks)


def test_required_treatment_starts_from_current_stage3():
    """A custom stage-3 share is the starting point: its equivalent time is reported,
    and extra_hours is measured from it, so a failing run never shows 'enough'."""
    from septage import data as d
    plants, settings = d.load_plants(), d.load_settings()
    p = d.params_for("Baliwag", plants, settings)
    ks = {rc: d.calibrated_k(plants, settings, rc) for rc in ("cstr", "pfr")}
    # Untouched Baliwag share (93.6 %) is the 24 h tank.
    base = m.required_treatment(p, 700.0, ks, eta3_current=p.removal[m.BIO])
    for rc in ("cstr", "pfr"):
        assert base["by_reactor"][rc]["tau_current_hours"] == pytest.approx(24.0, rel=1e-9)
    # Lowered share: the run fails, the hint asks for more time than it has.
    out = m.required_treatment(p, 2900.0, ks, eta3_current=0.3)
    assert not out["passes_current"]
    assert out["passes_at_std"]
    r = out["by_reactor"]["cstr"]
    assert r["extra_hours"] > 0
    assert r["tau_current_hours"] + r["extra_hours"] == pytest.approx(r["tau_required_hours"])
    assert r["extra_vs_std_hours"] < 0
    assert out["effluent_current_mg_l"] == pytest.approx(2900 * (121 / 700) * 0.7)
