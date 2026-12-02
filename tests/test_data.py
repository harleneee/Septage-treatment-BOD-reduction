"""The data files load, hold the agreed values, and bad data is rejected."""
import json

import pandas as pd
import pytest

from septage import data
from septage import model as m


@pytest.fixture(scope="module")
def plants():
    return data.load_plants()


def test_settings_load():
    s = data.load_settings()
    assert s["stages"] == m.STAGE_NAMES and s["kinetic_stage"] == "Biological treatment"
    assert s["baseline_plant"] == "Baliwag" and s["kinetic_plant"] == "Baliwag"
    assert s["limit_mg_l"] == 50
    assert s["tau_hours"] == {"baseline": 24, "min": 9, "max": 30}
    assert s["sensitivity_delta_points"] == [-5, -2, -1, 1, 2, 5]
    assert s["eta_clip"] == [0.0, 0.999]


def test_plants_and_roles(plants):
    roles = plants.groupby("plant", sort=False)["role"].first().to_dict()
    assert roles == {"Baliwag": "calibration", "Singh": "calibration", "Maynilad": "verification",
                     "Pausta-Salikneta": "benchmark", "Pausta-SpTP": "benchmark"}
    assert data.plant_names(plants) == ["Baliwag", "Singh", "Maynilad"]


@pytest.mark.parametrize("name, c0, measured, present", [
    ("Baliwag", 700, {1: 121, 2: 7.7}, (False, True, True, False)),
    ("Singh", 2395.6, {1: 722.5, 2: 79.4, 3: 41.87}, (False, True, True, True)),
    ("Maynilad", 2752, {1: 963, 2: 193}, (False, True, True, False)),
])
def test_presets(plants, name, c0, measured, present):
    pr = data.preset(plants, name)
    assert pr["c0"] == c0 and pr["measured"] == measured and pr["present"] == present
    assert len(pr["removal"]) == 4 and all(pr["removal"][i] == 0 for i in range(4) if not present[i])


def test_maynilad_is_septage_plant_only(plants):
    rows = plants[plants["plant"] == "Maynilad"]
    assert list(rows["bod_mg_l"]) == [2752, 963, 193]  # sewage-side 109, 109, 22 dropped


def test_benchmark_cases(plants):
    c = data.benchmark_cases(plants)
    assert list(c["influent_bod_mg_l"]) == [1325, 1459] and list(c["observed_mg_l"]) == [12, 12]


def test_influent_series():
    s = data.load_influent_series(plant="Dagat-Dagatan")
    assert len(s) == 11
    assert s["bod_mg_l"].min() == 1655 and s["bod_mg_l"].max() == 4063
    assert s["bod_mg_l"].mean() == pytest.approx(2752.6, abs=0.05)  # printed average: 2,752
    assert s.loc[s["period"] == "2006-02", "bod_mg_l"].item() == 2628


def test_params_for_baseline(plants):
    p = data.params_for("Baliwag", plants, data.load_settings())
    assert p.influent_bod == 700 and p.flow == 21 and p.limit == 50
    assert p.volume == pytest.approx(21.0) and p.tau_hours == pytest.approx(24.0)
    assert p.k == pytest.approx(14.714285714, rel=1e-9)
    assert p.unit_names[2] == "Sequencing batch reactor"


@pytest.mark.parametrize("name, flow", [("Baliwag", 21.0), ("Singh", 0.03), ("Maynilad", 240.0)])
def test_preset_flow_uses_own_source(plants, name, flow):
    p = data.params_for(name, plants, data.load_settings())
    assert p.flow == flow
    assert p.volume == pytest.approx(flow)  # 24-hour model baseline
    assert data.plant_parameters(name)["flow_source"]


S1, S2, S3 = m.STAGE_NAMES[0], m.STAGE_NAMES[1], m.STAGE_NAMES[2]
GOOD = [
    ["s", "A", "calibration", "measured", "Influent", "in", 100],
    ["s", "A", "calibration", "measured", S2, "settler", 50],
    ["s", "A", "calibration", "measured", S3, "reactor", 10],
]


def _df(rows):
    return pd.DataFrame(rows, columns=data.PLANT_COLUMNS)


@pytest.mark.parametrize("change, msg", [
    (lambda r: r[2].__setitem__(4, S2), "twice"),                    # repeated stage
    (lambda r: (r[1].__setitem__(4, S3), r[2].__setitem__(4, S2)), "order"),  # out of order
    (lambda r: r[1].__setitem__(4, "Magic stage"), "stage"),         # unknown stage name
    (lambda r: r[1].__setitem__(4, "Influent"), "Influent"),         # two Influent rows
    (lambda r: r[2].__setitem__(4, "Final effluent"), "benchmark"),  # Final effluent in non-benchmark
    (lambda r: r[2].__setitem__(6, 200), "increases"),               # BOD increases
    (lambda r: r[1].__setitem__(6, 0), "> 0"),                       # BOD <= 0
    (lambda r: r[0].__setitem__(2, "guess"), "role"),                # unknown role
    (lambda r: r[1].__setitem__(0, "other source"), "source"),       # two sources
])
def test_bad_plants_rejected(change, msg):
    rows = [list(r) for r in GOOD]
    change(rows)
    with pytest.raises(data.DataError, match=msg):
        data.validate_plants(_df(rows))


def test_good_minimal_plant_accepted():
    assert len(data.validate_plants(_df(GOOD))) == 3


def test_bad_settings_rejected(tmp_path):
    s = data.load_settings()
    del s["limit_mg_l"]
    f = tmp_path / "settings.json"
    f.write_text(json.dumps(s))
    with pytest.raises(data.DataError, match="limit_mg_l"):
        data.load_settings(f)
    s = data.load_settings()
    s["stages"] = s["stages"][:3]
    f.write_text(json.dumps(s))
    with pytest.raises(data.DataError, match="4 model stages"):
        data.load_settings(f)
