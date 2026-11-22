"""The animation payload must only repeat what the model computed."""
import json

import numpy as np
import pandas as pd
import pytest

from septage import animation as anim
from septage import data
from septage import model as m


@pytest.fixture(scope="module")
def plants():
    return data.load_plants()


@pytest.fixture(scope="module")
def settings():
    return data.load_settings()


CASES = [("Baliwag", False, "cstr"), ("Baliwag", True, "cstr"), ("Baliwag", True, "pfr"),
         ("Singh", False, "cstr"), ("Singh", True, "pfr"), ("Maynilad", False, "cstr")]


@pytest.mark.parametrize("plant, kinetic, reactor", CASES)
def test_payload_matches_model_output(plants, settings, plant, kinetic, reactor):
    p = data.params_for(plant, plants, settings, reactor=reactor)
    payload = anim.payload_from_params(p, kinetic)
    table = m.simulate(p, kinetic)

    assert len(payload["stages"]) == len(table) == 4
    for s, row in zip(payload["stages"], table.to_dict("records")):
        assert s["name"] == row["Stage"]
        assert s["present"] == row["Present"]
        assert s["removal_fraction"] == row["Removal fraction"]
        assert s["bod_in"] == row["BOD in (mg/L)"]
        assert s["bod_out"] == row["BOD out (mg/L)"]
        assert s["bod_removed"] == row["BOD removed (mg/L)"]
        assert s["load_removed"] == row["Load removed (kg/day)"]
        # labels use the same rounding as the app's table (DataFrame.round(2))
        assert float(s["bod_out_label"]) == np.round(row["BOD out (mg/L)"], 2)

    assert payload["c_eff"] == pytest.approx(m.closed_form(p, kinetic), rel=1e-12)
    summ = m.summary(p, kinetic)
    assert payload["passed"] == summ["meets_limit"]
    assert payload["overall_removal_pct"] == pytest.approx(summ["overall_removal_pct"])
    assert payload["load_out"] == pytest.approx(summ["effluent_load_kg_day"])
    if kinetic:
        assert payload["kinetics"]["tau"] == p.hrt and payload["kinetics"]["reactor"] == reactor
        assert payload["kinetics"]["tau_label"] == "24.0"
    else:
        assert payload["kinetics"] is None


def test_drawings_are_the_four_fixed_stages(plants, settings):
    for plant in ("Baliwag", "Singh", "Maynilad"):
        payload = anim.payload_from_params(data.params_for(plant, plants, settings), False)
        assert [s["kind"] for s in payload["stages"]] == ["screening", "settling", "biological", "polishing"]


def test_not_present_narration(plants, settings):
    s = anim.payload_from_params(data.params_for("Baliwag", plants, settings), False)["stages"]
    assert "not present at this plant" in s[0]["narration"] and "700.00 mg/L" in s[0]["narration"]
    assert "not present at this plant" in s[3]["narration"]
    assert "(Sequencing batch reactor)" in s[2]["narration"]
    assert "not present" not in s[1]["narration"]


def test_kinetic_narration_only_on_stage_3(plants, settings):
    payload = anim.payload_from_params(data.params_for("Baliwag", plants, settings), True)
    assert ["first-order kinetics" in s["narration"] for s in payload["stages"]] == [False, False, True, False]
    assert "τ = 24.0 h" in payload["stages"][2]["narration"]


def test_limit_tolerance_matches_summary():
    # 1000 -> 1000 -> 800 -> 150 -> 50.00000000000001 must count as meeting 50 mg/L everywhere
    p = m.Params(influent_bod=1000, removal=(0, 0.2, 0.8125, 2 / 3), limit=50)
    payload = anim.payload_from_params(p, False)
    assert payload["passed"] is True and m.summary(p)["meets_limit"] is True


def test_table_without_unit_columns_still_works():
    rows = []
    c = 1000.0
    for name, r in zip(m.STAGE_NAMES, (0.0, 0.2, 0.8125, 2 / 3)):
        rows.append({"Stage": name, "Removal fraction": r, "BOD in (mg/L)": c, "BOD out (mg/L)": c * (1 - r),
                     "BOD removed (mg/L)": c * r, "Load out (kg/day)": 0.0, "Load removed (kg/day)": 0.0})
        c *= 1 - r
    payload = anim.build_animation_payload(pd.DataFrame(rows), 1000.0, 50.0, 60.0)
    assert [s["kind"] for s in payload["stages"]] == ["screening", "settling", "biological", "polishing"]
    assert "no removal at this stage" in payload["stages"][0]["narration"]
    assert payload["c_eff_label"] == "50.00" and payload["passed"]
    assert "__PAYLOAD__" not in anim.build_html(payload)


def test_edge_cases_zero_full_and_huge():
    # 0 % stage passes water through; 100 % stage empties it; no division by zero
    p = m.Params(influent_bod=50000, removal=(0.0, 1.0, 0.5, 0.0))
    payload = anim.payload_from_params(p, False)
    s = payload["stages"]
    assert "no removal" in s[0]["narration"]
    assert s[0]["particles_in"] == s[0]["particles_out"] == anim.MAX_PARTICLES
    assert s[1]["particles_out"] == 0 and s[2]["particles_in"] == 0
    assert payload["c_eff"] == 0 and payload["passed"]
    json.dumps(payload)  # serialisable (no NaN/inf)
    # tiny but non-zero BOD keeps at least one particle
    assert anim.particle_count(30, 50000) == 1


def test_html_is_self_contained(plants, settings):
    html = anim.build_html(anim.payload_from_params(data.params_for("Baliwag", plants, settings), False))
    assert "http://" not in html.replace("http://www.w3.org/2000/svg", "")
    assert "https://" not in html and "<script src" not in html
    assert "requestAnimationFrame" in html
