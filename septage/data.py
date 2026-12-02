"""Load and validate the reference data files in ./data.

data/plants.csv          published BOD chains, one row per point (long format);
                         each row names one of the 4 fixed stages
data/influent_series.csv measured raw-septage BOD over time (C0 variability)
data/settings.json       stage names, limit, retention-time range,
                         sensitivity deltas, baseline plant

Every number the model uses comes from these files, so the data can change
without touching the Python code. A plant is a *preset*: C0 and eta_1..eta_4
for the same 4-stage model. Stages a plant does not list get eta = 0.
"""
from __future__ import annotations

import json
from dataclasses import replace
from pathlib import Path

import pandas as pd

from . import model as m

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
PLANTS_CSV = DATA_DIR / "plants.csv"
SERIES_CSV = DATA_DIR / "influent_series.csv"
SETTINGS_JSON = DATA_DIR / "settings.json"
PLANT_PARAMETERS_JSON = DATA_DIR / "plant_parameters.json"

ROLES = ("calibration", "verification", "benchmark")
TYPES = ("measured", "design")
INFLUENT, FINAL = "Influent", "Final effluent"
STAGE_VALUES = (INFLUENT, *m.STAGE_NAMES, FINAL)
PLANT_COLUMNS = ["source", "plant", "role", "type", "stage", "unit_name", "bod_mg_l"]
SERIES_COLUMNS = ["source", "plant", "period", "bod_mg_l"]
SETTINGS_KEYS = ["stages", "kinetic_stage", "baseline_plant", "kinetic_plant", "limit_mg_l",
                 "tau_hours", "reactor_default", "sensitivity_delta_points", "eta_clip", "c0_sweep"]


class DataError(ValueError):
    """A data file is missing a column or holds an invalid value."""


# ---------------------------------------------------------------- settings

def load_settings(path=None) -> dict:
    with open(path or SETTINGS_JSON, encoding="utf-8") as f:
        s = json.load(f)
    missing = [k for k in SETTINGS_KEYS if k not in s]
    if missing:
        raise DataError(f"settings.json is missing {missing}")
    if list(s["stages"]) != list(m.STAGE_NAMES):
        raise DataError(f"settings.json 'stages' must be the 4 model stages {m.STAGE_NAMES}")
    if s["kinetic_stage"] != m.STAGE_NAMES[m.BIO]:
        raise DataError(f"kinetic_stage must be {m.STAGE_NAMES[m.BIO]!r}")
    tau = s["tau_hours"]
    if not all(k in tau for k in ("baseline", "min", "max")) or not 0 < tau["min"] <= tau["baseline"] <= tau["max"]:
        raise DataError("tau_hours needs 0 < min <= baseline <= max")
    if s["reactor_default"] not in ("cstr", "pfr"):
        raise DataError("reactor_default must be 'cstr' or 'pfr'")
    lo, hi = s["eta_clip"]
    if not 0 <= lo < hi <= 1:
        raise DataError("eta_clip must satisfy 0 <= low < high <= 1")
    sweep = s["c0_sweep"]
    if not 0 < sweep["min"] < sweep["max"] or sweep["step"] <= 0:
        raise DataError("c0_sweep needs 0 < min < max and step > 0")
    if s["limit_mg_l"] <= 0:
        raise DataError("limit_mg_l must be > 0")
    return s


# ---------------------------------------------------------------- plants

def validate_plants(df: pd.DataFrame) -> pd.DataFrame:
    missing = [c for c in PLANT_COLUMNS if c not in df.columns]
    if missing:
        raise DataError(f"plants.csv is missing columns {missing}")
    for col, allowed in (("role", ROLES), ("type", TYPES), ("stage", STAGE_VALUES)):
        bad = sorted(set(df[col]) - set(allowed))
        if bad:
            raise DataError(f"plants.csv: unknown {col} {bad}; allowed {list(allowed)}")
    if (df["bod_mg_l"] <= 0).any():
        raise DataError("plants.csv: BOD values must be > 0")
    for name, g in df.groupby("plant", sort=False):
        for col in ("source", "role", "type"):
            if g[col].nunique() != 1:
                raise DataError(f"plants.csv: plant {name!r} has more than one {col}")
        stages = list(g["stage"])
        if stages.count(INFLUENT) != 1 or stages[0] != INFLUENT:
            raise DataError(f"plants.csv: plant {name!r} needs exactly one {INFLUENT!r} row, listed first")
        if len(set(stages)) != len(stages):
            raise DataError(f"plants.csv: plant {name!r} lists a stage twice")
        order = [STAGE_VALUES.index(s) for s in stages]
        if order != sorted(order):
            raise DataError(f"plants.csv: plant {name!r} stages are out of order")
        if len(stages) < 2:
            raise DataError(f"plants.csv: plant {name!r} needs an influent and at least one more row")
        if FINAL in stages and g["role"].iloc[0] != "benchmark":
            raise DataError(f"plants.csv: {FINAL!r} is only for benchmark plants ({name!r})")
        if (g["bod_mg_l"].diff().dropna() > 0).any():
            raise DataError(f"plants.csv: plant {name!r} BOD increases along the chain")
    return df


def load_plants(path=None) -> pd.DataFrame:
    """Read and validate plants.csv (rows keep the file's order)."""
    return validate_plants(pd.read_csv(path or PLANTS_CSV)).reset_index(drop=True)


def plant_names(plants: pd.DataFrame, roles=("calibration", "verification")) -> list:
    return list(dict.fromkeys(plants.loc[plants["role"].isin(roles), "plant"]))


def plant_parameters(name: str, path=None) -> dict:
    with open(path or PLANT_PARAMETERS_JSON, encoding="utf-8") as f:
        values = json.load(f)
    if name not in values:
        raise DataError(f"no plant parameters for {name!r}")
    result = values[name]
    if result.get("flow_m3_day", 0) <= 0 or not result.get("flow_source"):
        raise DataError(f"invalid flow parameters for {name!r}")
    return result


def preset(plants: pd.DataFrame, name: str) -> dict:
    """A plant as a 4-stage parameter set: C0, eta_1..eta_4 (0 for stages it does
    not list), which stages it has, and its own unit names."""
    g = plants[plants["plant"] == name]
    if g.empty:
        raise DataError(f"unknown plant {name!r}")
    first = g.iloc[0]
    by_stage = dict(zip(g["stage"], zip(g["bod_mg_l"], g["unit_name"])))
    c0 = float(by_stage[INFLUENT][0])
    measured = {i: float(by_stage[s][0]) for i, s in enumerate(m.STAGE_NAMES) if s in by_stage}
    return {
        "plant": name, "source": first["source"], "role": first["role"], "type": first["type"],
        "c0": c0, "measured": measured,
        "removal": m.calibrate(c0, measured) if measured else (0.0,) * m.N_STAGES,
        "present": tuple(i in measured for i in range(m.N_STAGES)),
        "unit_names": tuple(str(by_stage[s][1]) if s in by_stage else "" for s in m.STAGE_NAMES),
        "final_mg_l": float(by_stage[FINAL][0]) if FINAL in by_stage else None,
    }


def benchmark_cases(plants: pd.DataFrame, role: str = "benchmark") -> pd.DataFrame:
    """Influent and observed final effluent of each benchmark plant."""
    rows = []
    for name in plant_names(plants, roles=(role,)):
        pr = preset(plants, name)
        if pr["final_mg_l"] is None:
            raise DataError(f"benchmark plant {name!r} needs a {FINAL!r} row")
        rows.append({"plant": name, "source": pr["source"], "influent_bod_mg_l": pr["c0"],
                     "observed_mg_l": pr["final_mg_l"]})
    return pd.DataFrame(rows, columns=["plant", "source", "influent_bod_mg_l", "observed_mg_l"])


# ---------------------------------------------------------------- influent series

def load_influent_series(path=None, plant=None) -> pd.DataFrame:
    df = pd.read_csv(path or SERIES_CSV, dtype={"period": str})
    missing = [c for c in SERIES_COLUMNS if c not in df.columns]
    if missing:
        raise DataError(f"influent_series.csv is missing columns {missing}")
    if (df["bod_mg_l"] <= 0).any():
        raise DataError("influent_series.csv: BOD values must be > 0")
    if df.duplicated(["plant", "period"]).any():
        raise DataError("influent_series.csv: duplicate period for a plant")
    if plant is not None:
        df = df[df["plant"] == plant].reset_index(drop=True)
    return df


# ---------------------------------------------------------------- parameters

def calibrated_k(plants: pd.DataFrame, settings: dict, reactor: str) -> float:
    """k (1/day) that reproduces the kinetic plant's biological removal (eta_3) at
    the baseline retention time."""
    pr = preset(plants, settings["kinetic_plant"])
    if not pr["present"][m.BIO]:
        raise DataError(f"kinetic plant {pr['plant']!r} has no {m.STAGE_NAMES[m.BIO]!r} stage")
    return m.calibrate_k(pr["removal"][m.BIO], settings["tau_hours"]["baseline"] / 24.0, reactor)


def params_for(name: str, plants: pd.DataFrame, settings: dict, **overrides) -> m.Params:
    """Params for a preset: C0 and eta_1..eta_4 from plants.csv; Q, limit, tau,
    reactor and the calibrated k from settings.json. `overrides` (e.g. tau_hours=12,
    reactor='pfr') replace any field; with tau_hours, V = Q * tau."""
    pr = preset(plants, name)
    reactor = overrides.pop("reactor", settings["reactor_default"])
    flow = overrides.pop("flow", plant_parameters(name)["flow_m3_day"])
    tau_h = overrides.pop("tau_hours", settings["tau_hours"]["baseline"])
    k = overrides.pop("k", None)
    if k is None:
        k = calibrated_k(plants, settings, reactor)
    p = m.Params(influent_bod=pr["c0"], flow=flow, removal=pr["removal"], limit=settings["limit_mg_l"],
                 k=k, volume=m.volume_for(flow, tau_h), reactor=reactor,
                 present=pr["present"], unit_names=pr["unit_names"])
    return replace(p, **overrides) if overrides else p
