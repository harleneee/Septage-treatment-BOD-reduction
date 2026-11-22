"""Smoke tests: every figure builds from the real data, for every plant."""
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pytest

from septage import data, plots
from septage import model as m


@pytest.fixture(scope="module")
def plants():
    return data.load_plants()


@pytest.fixture(scope="module")
def settings():
    return data.load_settings()


def _texts(fig):
    return " ".join(t.get_text() for ax in fig.axes for t in ax.texts)


def test_conceptual_model_has_the_four_fixed_stages(plants, settings):
    p = data.params_for("Baliwag", plants, settings)
    fig = plots.plot_conceptual_model(p, "Baliwag", kinetic=True, tau_baseline_h=24)
    text = _texts(fig)
    for i, name in enumerate(m.STAGE_NAMES, start=1):
        assert f"{i}. {name}" in text
    assert "Sequencing batch reactor" in text and "82.7 %" in text and "93.6 %" in text
    assert text.count("not present") == 2  # Baliwag has no screening or polishing stage
    plt.close(fig)


def test_stage_map_lists_every_plant(plants):
    fig = plots.plot_stage_map(plants)
    text = _texts(fig)
    for name in ("Baliwag", "Singh", "Maynilad", "Pausta-Salikneta", "Pausta-SpTP"):
        assert name in text
    assert "Horizontal flow wetland" in text and "not present" in text and "overall only" in text
    plt.close(fig)


@pytest.mark.parametrize("plant", ["Baliwag", "Singh", "Maynilad"])
def test_stage_figures_build_for_every_plant(plants, settings, plant):
    p = data.params_for(plant, plants, settings)
    for fig in (plots.plot_profile(p), plots.plot_removed(p), plots.plot_sensitivity(p)):
        assert fig.axes
        plt.close(fig)


def test_conceptual_model_with_custom_values_has_no_empty_unit():
    p = data.params_for("Baliwag", data.load_plants(), data.load_settings())
    from dataclasses import replace
    p = replace(p, removal=(0.1, 0.5, 0.9, 0.2), present=(True,) * 4, unit_names=("",) * 4)
    text = _texts(plots.plot_conceptual_model(p, "Custom", kinetic=True))
    assert "Custom: , " not in text and "Custom: $\\eta_1$ = 10.0 %" in text
    assert "not present" not in text
    plt.close("all")
