"""The API must return exactly the numbers the model computes (no new math)."""
import pytest
from fastapi.testclient import TestClient

from api.main import app

client = TestClient(app)


def run(**body):
    r = client.post("/api/simulate", json=body)
    assert r.status_code == 200, r.text
    return r.json()


def test_health():
    assert client.get("/api/health").json() == {"status": "ok"}


def test_config_lists_three_presets_with_own_flows():
    cfg = client.get("/api/config").json()
    flows = {p["plant"]: p["flow_m3_day"] for p in cfg["presets"]}
    assert flows == {"Baliwag": 21.0, "Singh": 0.03, "Maynilad": 240.0}
    assert cfg["limit_mg_l"] == 50 and len(cfg["stages"]) == 4


def test_baliwag_reproduces_7_7_and_passes():
    s = run(plant="Baliwag")["summary"]
    assert s["effluent_bod_mg_l"] == pytest.approx(7.7)
    assert s["overall_removal_pct"] == pytest.approx(98.9)
    assert s["meets_limit"] is True


def test_baliwag_at_5000_fails_at_55():
    s = run(plant="Baliwag", c0_mg_l=5000)["summary"]
    assert s["effluent_bod_mg_l"] == pytest.approx(55.0)
    assert s["meets_limit"] is False


def test_maynilad_chain_and_load():
    out = run(plant="Maynilad")
    assert [r["bod_out_mg_l"] for r in out["stages"]] == pytest.approx([2752, 963, 193, 193])
    assert out["summary"]["influent_load_kg_day"] == pytest.approx(660.48)
    assert out["summary"]["effluent_load_kg_day"] == pytest.approx(46.32)


def test_singh_ends_at_41_87():
    assert run(plant="Singh")["summary"]["effluent_bod_mg_l"] == pytest.approx(41.87)


@pytest.mark.parametrize("reactor", ["cstr", "pfr"])
def test_kinetic_at_baseline_tau_returns_7_7(reactor):
    s = run(plant="Baliwag", kinetic=True, reactor=reactor, tau_hours=24)["summary"]
    assert s["effluent_bod_mg_l"] == pytest.approx(7.7)


def test_kinetic_tau_12h_cstr():
    s = run(plant="Baliwag", kinetic=True, reactor="cstr", tau_hours=12)["summary"]
    assert s["effluent_bod_mg_l"] == pytest.approx(14.48, abs=0.01)


def test_flow_changes_load_not_concentration():
    a = run(plant="Baliwag")["summary"]
    b = run(plant="Baliwag", flow_m3_day=42)["summary"]
    assert b["effluent_bod_mg_l"] == pytest.approx(a["effluent_bod_mg_l"])
    assert b["influent_load_kg_day"] == pytest.approx(2 * a["influent_load_kg_day"])


def test_benchmark_matches_pausta():
    out = client.post("/api/benchmark", json={"plant": "Baliwag"}).json()
    cases = {c["plant"]: c for c in out["cases"]}
    assert cases["Pausta-Salikneta"]["simulated_mg_l"] == pytest.approx(14.575)
    assert cases["Pausta-SpTP"]["simulated_mg_l"] == pytest.approx(16.049)
    assert out["used_current_inputs"] is True


def test_benchmark_uses_baseline_for_other_presets():
    out = client.post("/api/benchmark", json={"plant": "Maynilad"}).json()
    assert out["used_current_inputs"] is False
    assert {c["plant"]: c["simulated_mg_l"] for c in out["cases"]}["Pausta-Salikneta"] == pytest.approx(14.575)


def test_bad_input_rejected():
    assert client.post("/api/simulate", json={"plant": "Nope"}).status_code == 404
    assert client.post("/api/simulate", json={"plant": "Baliwag", "removal": [0, 0, 1.5, 0]}).status_code == 422


def test_animation_is_the_existing_template_filled_with_model_results():
    import json, re
    from septage import animation as anim
    r = client.post("/api/animation", json={"plant": "Baliwag", "c0_mg_l": 5000, "run_id": 3})
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/html")
    html = r.text
    assert "__PAYLOAD__" not in html
    # Same HTML the Streamlit app builds from the same inputs
    template = anim.TEMPLATE.read_text(encoding="utf-8")
    assert html.startswith(template.split("__PAYLOAD__")[0])
    payload = json.loads(re.search(r"const P = (\{.*?\});", html, re.S).group(1))
    assert payload["c_eff"] == pytest.approx(55.0) and payload["passed"] is False and payload["run_id"] == 3


def test_custom_drops_plant_labels_but_keeps_numbers():
    a = run(plant="Baliwag")
    b = run(plant="Baliwag", custom=True)
    from septage.model import STAGE_NAMES
    assert [r["unit"] for r in b["stages"]] == STAGE_NAMES  # generic stage names, no "not present"
    assert b["summary"]["effluent_bod_mg_l"] == pytest.approx(a["summary"]["effluent_bod_mg_l"])


def test_sensitivity_matches_report_outputs():
    out = client.post("/api/sensitivity", json={"plant": "Baliwag"}).json()
    rows = {(r["stage"], r["delta_points"]): r for r in out["rows"]}
    assert rows[("Primary settling / solids separation", -5)]["effluent_bod_mg_l"] == pytest.approx(9.9273, abs=1e-3)
    assert rows[("Primary settling / solids separation", 5)]["effluent_bod_mg_l"] == pytest.approx(5.47, abs=0.01)
    assert rows[("Biological treatment", -5)]["effluent_bod_mg_l"] == pytest.approx(13.75, abs=0.01)
    assert rows[("Biological treatment", 5)]["effluent_bod_mg_l"] == pytest.approx(1.65, abs=0.01)
    s = {r["stage"]: r["s_i"] for r in out["normalized"]}
    assert s["Biological treatment"] == pytest.approx(-14.7143, abs=1e-3)
    assert s["Primary settling / solids separation"] == pytest.approx(-4.7851, abs=1e-3)
    assert out["normalized"][0]["stage"] == "Biological treatment"   # ranked first
    assert {x["stage"] for x in out["skipped"]} == {"Screening & grit removal", "Polishing & disinfection"}


def test_influent_threshold_and_dagat_dagatan_months():
    out = client.post("/api/influent", json={"plant": "Baliwag"}).json()
    assert out["c0_threshold_mg_l"] == pytest.approx(50 / 0.011)          # about 4,545 mg/L
    assert out["series_stats"]["n"] == 11 and out["series_stats"]["n_compliant"] == 11


@pytest.mark.parametrize("reactor", ["cstr", "pfr"])
def test_kinetics_sweep_hits_7_7_at_baseline(reactor):
    out = client.post("/api/kinetics", json={"plant": "Baliwag", "kinetic": True, "reactor": reactor, "tau_hours": 12}).json()
    at24 = [r for r in out["sweep"] if r["reactor"] == reactor and r["tau_hours"] == 24][0]
    assert at24["effluent_bod_mg_l"] == pytest.approx(7.7)
    assert out["baseline_effluent_mg_l"] == pytest.approx(7.7)
    expected = 14.48 if reactor == "cstr" else 30.52
    assert out["selected_effluent_mg_l"] == pytest.approx(expected, abs=0.01)


def test_verification_reproduces_maynilad():
    out = client.get("/api/verification").json()
    may = [x for x in out["plants"] if x["plant"] == "Maynilad"][0]
    assert may["all_match"] is True


def test_figures_are_png():
    for r in (client.post("/api/figure/conceptual-model", json={"plant": "Baliwag"}), client.get("/api/figure/stage-map")):
        assert r.status_code == 200 and r.content[:8] == b"\x89PNG\r\n\x1a\n"


def test_required_treatment_baliwag_8000():
    r = client.post("/api/required-treatment", json={"plant": "Baliwag", "c0_mg_l": 8000})
    assert r.status_code == 200, r.text
    d = r.json()
    assert round(d["effluent_at_std_mg_l"], 2) == 88.00 and d["passes_at_std"] is False
    assert round(d["eta3_required"], 6) == 0.963843
    assert round(d["by_reactor"]["cstr"]["tau_required_hours"], 2) == 43.48
    assert round(d["by_reactor"]["pfr"]["tau_required_hours"], 2) == 28.93
    assert round(d["by_reactor"]["cstr"]["volume_required_m3"], 2) == 38.04
    assert round(d["by_reactor"]["pfr"]["volume_required_m3"], 2) == 25.31
    assert d["by_reactor"]["cstr"]["range"] == "above range"


def test_required_treatment_custom_from_baliwag_allowed():
    r = client.post("/api/required-treatment", json={"plant": "Baliwag", "c0_mg_l": 8000, "custom": True})
    assert r.status_code == 200, r.text


@pytest.mark.parametrize("plant", ["Singh", "Maynilad"])
def test_required_treatment_other_plants_rejected(plant):
    r = client.post("/api/required-treatment", json={"plant": plant})
    assert r.status_code == 422
    assert "select the Baliwag preset" in r.text
