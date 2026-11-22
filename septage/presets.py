"""Presets offered in the Streamlit app.

A preset is one plant's parameter set (C0 and eta_1..eta_4) for the same
4-stage model; the values live in data/plants.csv. Benchmark plants (Pausta)
are not presets: they are only used for the external benchmark.
"""
from . import data

PLANT_NOTES = {
    "verification": "Design (theoretical) values, septage plant only, used for code verification. "
                    "Its effluent was designed to go on to sewage treatment, so the 50 mg/L limit "
                    "does not apply to it.",
}


def available_plants(plants=None) -> list:
    plants = data.load_plants() if plants is None else plants
    return data.plant_names(plants, roles=("calibration", "verification"))
