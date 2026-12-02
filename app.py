"""Interactive Streamlit UI.  Run: streamlit run app.py"""
from dataclasses import replace

import numpy as np
import matplotlib.pyplot as plt
import streamlit as st

from septage import animation as anim
from septage import data
from septage import model as m
from septage import plots
from septage.presets import PLANT_NOTES, available_plants

st.set_page_config(page_title="Septage BOD Simulation", layout="wide")

# ------------------------------------------------------------------ look
# Visual layer only ("engineering datasheet"): colours and fonts are set in
# .streamlit/config.toml; this CSS adds what the theme cannot express —
# uppercase section labels, mono numbers, hairline rules, flat readouts.
# It changes no widget, label or value.
STYLE = """
<style>
:root { --paper:#F5F3EE; --panel:#ECE9E1; --ink:#1B1E22; --ink2:#5A5F66; --rule:#C9C4B8;
        --accent:#C2410C; --pass:#2F6B3A; --fail:#A61B1B;
        --cond:"IBM Plex Sans Condensed", "Arial Narrow", sans-serif;
        --mono:"IBM Plex Mono", Consolas, monospace; }

/* title block: condensed heading over a single hairline rule */
h1 { font-family:var(--cond) !important; font-weight:600 !important; font-size:40px !important;
     line-height:1.1 !important; letter-spacing:-0.005em; padding:0 0 .55rem !important;
     border-bottom:1px solid var(--rule); margin-bottom:1.6rem !important; }

/* sidebar: inputs grouped under small uppercase section labels with a hairline above */
[data-testid="stSidebar"] h2, [data-testid="stSidebar"] h3 {
  font-family:var(--cond) !important; font-size:11.5px !important; font-weight:600 !important;
  text-transform:uppercase; letter-spacing:.06em; color:var(--ink2) !important;
  border-top:1px solid var(--rule); padding:1rem 0 .1rem !important; margin-top:.9rem !important; }
[data-testid="stWidgetLabel"] p { font-size:14px; }

/* every number and unit in mono: inputs, slider values, captions, inline values */
[data-testid="stNumberInputField"], [data-testid="stSliderThumbValue"] p,
[data-testid="stSliderTickBar"] p, .main code, [data-testid="stMain"] code,
[data-testid="stCaptionContainer"] { font-family:var(--mono) !important; }
[data-testid="stMain"] code { background:none !important; color:inherit !important; padding:0 !important;
  font-size:.92em; }

/* sliders: thin ink track; accent only on the thumb and its value */
[data-testid="stSlider"] [role="group"] > div > div:first-child { height:2px !important;
  background:var(--ink) !important; }
[data-testid="stSlider"] [role="group"] > div > div:nth-child(2) > div:last-child,
[data-testid="stSliderThumbValue"] p { color:var(--accent) !important; font-size:12px; }
[data-testid="stSliderTickBar"] p { color:var(--ink2) !important; font-size:11px; }

/* buttons: square, text-forward. Primary = solid accent; secondary = text link style */
[data-testid="stBaseButton-primary"] { border-radius:2px !important; box-shadow:none !important;
  font-family:var(--cond); font-weight:600; text-transform:uppercase; letter-spacing:.06em; }
[data-testid="stBaseButton-primary"] p { font-family:var(--cond); font-weight:600; }
[data-testid="stSidebar"] [data-testid="stBaseButton-secondary"] { background:transparent !important;
  border:none !important; box-shadow:none !important; color:var(--ink) !important; min-height:2rem; }
[data-testid="stSidebar"] [data-testid="stBaseButton-secondary"] p { text-decoration:underline;
  text-decoration-color:var(--rule); text-underline-offset:4px; text-decoration-thickness:1px; }
[data-testid="stSidebar"] [data-testid="stBaseButton-secondary"]:hover p { color:var(--accent);
  text-decoration-color:var(--accent); }

/* metric row as datasheet readouts: small uppercase label over a large mono value */
[data-testid="stMetric"] { background:none !important; border:none !important; padding:0 !important;
  box-shadow:none !important; }
[data-testid="stMetricLabel"] p, .readout-label { font-family:var(--cond) !important; font-size:11.5px !important;
  font-weight:600 !important; text-transform:uppercase; letter-spacing:.06em; color:var(--ink2) !important; }
[data-testid="stMetricValue"], [data-testid="stMetricValue"] p { font-family:var(--mono) !important;
  font-size:34px !important; font-weight:500 !important; color:var(--ink); letter-spacing:-0.01em; }
[data-testid="stMetricValue"] p span { font-size:15px; font-weight:400; color:var(--ink2) !important;
  letter-spacing:0; }
[data-testid="stMetricDelta"], [data-testid="stMetricDelta"] p { font-family:var(--mono) !important;
  font-size:12.5px !important; background:none !important; }

/* compliance result: one coloured indicator line, no box */
.readout-label { margin:.3rem 0 .45rem; }
.verdict { font-size:14.5px; line-height:1.45; margin-top:.35rem; }
.verdict .word { font-family:var(--cond); font-weight:600; text-transform:uppercase; letter-spacing:.06em; }
.verdict .num { font-family:var(--mono); white-space:nowrap; }
.verdict.pass { color:var(--pass); } .verdict.fail { color:var(--fail); }

/* tabs: condensed uppercase labels, accent underline on the active tab, hairline below */
[data-testid="stTabs"] { margin-top:1.4rem; }
[data-testid="stTab"] p { font-family:var(--cond) !important; font-size:13px !important; font-weight:600 !important;
  text-transform:uppercase; letter-spacing:.06em; color:var(--ink2); }
[data-testid="stTab"][aria-selected="true"] p { color:var(--ink); }
[data-testid="stTab"] .react-aria-SelectionIndicator { background:var(--accent) !important; height:2px !important; }

/* notes and warnings: a hairline at the left instead of a filled box */
[data-testid="stAlertContainer"] { background:transparent !important; border:none !important;
  border-left:2px solid var(--rule) !important; border-radius:0 !important; padding:.2rem 0 .2rem .9rem !important; }
[data-testid="stAlertContainer"] p { color:var(--ink) !important; }

/* no drop shadows anywhere */
[data-testid="stDataFrame"], [data-testid="stImage"], img { box-shadow:none !important; }
</style>
"""
st.html(STYLE)


st.title("Septage treatment: BOD reduction")


# ------------------------------------------------------------------ data
@st.cache_data
def load_data():
    """Everything the app shows comes from ./data (plants, influent series, settings)."""
    return data.load_plants(), data.load_settings(), data.load_influent_series()


PLANTS, SETTINGS, SERIES_ALL = load_data()
SERIES = SERIES_ALL[SERIES_ALL["plant"] == SETTINGS.get("influent_series_plant", "Dagat-Dagatan")]
BASELINE = SETTINGS["baseline_plant"]
TAU = SETTINGS["tau_hours"]
DELTAS = SETTINGS["sensitivity_delta_points"]
CLIP = tuple(SETTINGS["eta_clip"])
PLANT_LIST = available_plants(PLANTS)
CUSTOM = "Custom (manual values)"
PRESET_KEYS = ["c0", "q", "limit"] + [f"rem_{i}" for i in range(m.N_STAGES)]


def preset(plant):
    return data.preset(PLANTS, plant)


def base_preset_name():
    """The preset whose values are loaded, or for Custom the one it started from."""
    ss = st.session_state
    return ss.get("custom_from", BASELINE) if ss.plant == CUSTOM else ss.plant


def load_plant():
    """Preset chosen: fill in C0 and the 4 calibrated removal rates (unrounded;
    stages the plant does not have get 0). Choosing Custom keeps the current values."""
    ss = st.session_state
    if ss.plant == CUSTOM:
        return
    pr = preset(ss.plant)
    ss.c0 = pr["c0"]
    ss.q = float(data.plant_parameters(ss.plant)["flow_m3_day"])
    ss.limit = float(SETTINGS["limit_mg_l"])
    ss.kinetic = False
    ss.k_override = False
    ss.tau_h = float(TAU["baseline"])
    ss.reactor = SETTINGS["reactor_default"]
    for i, eta in enumerate(pr["removal"]):
        ss[f"rem_{i}"] = 100 * eta
    ss.custom_from = ss.plant


def matches_preset(name) -> bool:
    ss = st.session_state
    pr = preset(name)
    wanted = [pr["c0"], data.plant_parameters(name)["flow_m3_day"], SETTINGS["limit_mg_l"]] + [100 * e for e in pr["removal"]]
    return all(abs(ss[k] - w) <= 1e-9 * max(1.0, abs(w)) for k, w in zip(PRESET_KEYS, wanted))


def mark_custom():
    """C0 or an eta was edited: if the values no longer match the preset, the
    selection becomes Custom (remembering which preset it started from)."""
    ss = st.session_state
    if ss.plant != CUSTOM and not matches_preset(ss.plant):
        ss.custom_from = ss.plant
        ss.plant = CUSTOM


# Widget values live in st.session_state (keyed below), so buttons can set them.
DEFAULTS = {"plant": BASELINE, "q": float(data.plant_parameters(BASELINE)["flow_m3_day"]), "limit": float(SETTINGS["limit_mg_l"]),
            "kinetic": False, "reactor": SETTINGS["reactor_default"], "tau_h": float(TAU["baseline"]),
            "k_override": False, "k": 1.0}
for key, val in DEFAULTS.items():
    st.session_state.setdefault(key, val)
if "c0" not in st.session_state or "rem_0" not in st.session_state:
    load_plant()


def current_inputs():
    """Read the inputs from session state -> (Params, kinetic flag). Every preset
    has the same inputs: C0, Q, eta_1..eta_4, C_std, and k, tau, reactor."""
    ss = st.session_state
    get = lambda key: ss.get(key, DEFAULTS[key])  # callbacks run before the defaults are re-set
    reactor = get("reactor")
    k = get("k") if get("k_override") else data.calibrated_k(PLANTS, SETTINGS, reactor)
    p = data.params_for(base_preset_name(), PLANTS, SETTINGS, reactor=reactor, flow=get("q"),
                        tau_hours=get("tau_h"), k=k)
    p = replace(p, influent_bod=ss.c0, limit=get("limit"),
                removal=tuple(ss.get(f"rem_{i}", 0.0) / 100 for i in range(m.N_STAGES)))
    if ss.plant == CUSTOM:  # manual values: no plant's unit names or "not present" labels
        p = replace(p, present=(True,) * m.N_STAGES, unit_names=("",) * m.N_STAGES)
    return p, bool(get("kinetic"))


def run_simulation():
    """'Run simulation': store the model results that the animation will play."""
    p, kin = current_inputs()
    run_id = st.session_state.get("anim_run", {}).get("payload", {}).get("run_id", 0) + 1
    st.session_state.anim_run = {"payload": anim.payload_from_params(p, kin, run_id),
                                 "inputs": (p, kin)}


def plant_label(name):
    if name == CUSTOM:
        return CUSTOM
    pr = preset(name)
    return f"{name} ({'baseline' if name == BASELINE else pr['role']}, {pr['type']})"


def start_k_at_calibrated():
    """Turning the override on starts k from the calibrated value, not an arbitrary one."""
    ss = st.session_state
    if ss.k_override:
        ss.k = round(data.calibrated_k(PLANTS, SETTINGS, ss.get("reactor", DEFAULTS["reactor"])), 3)


# ------------------------------------------------------------------ sidebar
def _copy(src, other, key, after=None):
    """A slider or its number box changed: store the value and mirror it to the other one."""
    ss = st.session_state
    ss[key] = ss[src]
    ss[other] = ss[src]
    if after:
        after()


def slider_with_input(container, label, lo, hi, step, key, fmt="%.2f", help=None, disabled=False,
                      on_edit=None):
    """A slider plus a number box for typing, kept in sync. The value itself lives
    in st.session_state[key] (not a widget key), so presets and buttons can set it
    and it survives runs where the widgets are disabled. `on_edit` runs after a change."""
    ss = st.session_state
    sk, nk = f"{key}__slider", f"{key}__num"
    ss[sk] = ss[nk] = ss[key]  # show the stored value in both widgets
    left, right = container.columns([3, 2], vertical_alignment="bottom")
    left.slider(label, lo, hi, step=step, format=fmt, key=sk, help=help, disabled=disabled,
                on_change=_copy, args=(sk, nk, key, on_edit))
    right.number_input(label, lo, hi, step=step, format=fmt, key=nk, disabled=disabled,
                       label_visibility="collapsed", on_change=_copy, args=(nk, sk, key, on_edit))


sb = st.sidebar
sb.selectbox("Plant preset", PLANT_LIST + [CUSTOM], key="plant", format_func=plant_label, on_change=load_plant)
IS_CUSTOM = st.session_state.plant == CUSTOM
PR = preset(base_preset_name())
is_base = st.session_state.plant == BASELINE
sb.number_input("Incoming BOD (mg/L)", 10.0, 100000.0, step=50.0, key="c0", on_change=mark_custom)
sb.checkbox("Explore treatment time (Baliwag scenario)", key="kinetic",
            disabled=not IS_CUSTOM and st.session_state.plant != BASELINE)
if st.session_state.kinetic:
    st.session_state.tau_h = min(TAU["max"], max(TAU["min"], st.session_state.tau_h))
    slider_with_input(sb, "Time in biological tank (hours)", float(TAU["min"]), float(TAU["max"]),
                      0.5, "tau_h", fmt="%.1f")
sb.button("▶ Play treatment animation", type="primary", on_click=run_simulation, width="stretch")
advanced = sb.expander("Adjust treatment and model settings")
with advanced:
    advanced.number_input("Flow Q (m³/day)", 0.001, 5000.0, step=0.01, format="%.3f", key="q", on_change=mark_custom)
    advanced.number_input("Reference limit (mg/L)", 1.0, 500.0, step=5.0, key="limit", on_change=mark_custom)
    advanced.subheader("Removal per stage (%)")
    for i, name in enumerate(m.STAGE_NAMES):
        slider_with_input(advanced, f"{i + 1}. {name}", 0.0, 100.0, 0.01, f"rem_{i}", on_edit=mark_custom)
    advanced.subheader("Biological treatment model")
    advanced.selectbox("Reactor type", ["cstr", "pfr"], key="reactor", disabled=not st.session_state.kinetic)
    advanced.checkbox("Override calibrated k", key="k_override", on_change=start_k_at_calibrated,
                disabled=not st.session_state.kinetic)
    slider_with_input(advanced, "Rate constant k (1/day)", 0.1, 50.0, 0.1, "k", fmt="%.3f",
                      disabled=not st.session_state.kinetic or not st.session_state.k_override)
sources = sb.expander("Preset sources and assumptions")
with sources:
    if IS_CUSTOM:
        sources.write(f"Manual values started from {base_preset_name()}.")
    else:
        fp = data.plant_parameters(st.session_state.plant)
        sources.write(f"BOD: {PR['source']} ({PR['type']}).")
        sources.write(f"Flow: {fp['flow_basis']} — {fp['flow_source']}.")
        for i, name in enumerate(m.STAGE_NAMES):
            sources.write(f"{name}: {PR['unit_names'][i] if PR['present'][i] else 'not separately measured or absent'}.")
    sources.write("50 mg/L is the study's Class C reference limit, not a plant measurement.")
    sources.write("The kinetic option is a Baliwag model extension. Its 24-hour baseline is assumed; k is calibrated from Baliwag BOD.")

p, kinetic = current_inputs()
limit = p.limit

if IS_CUSTOM:
    st.info(f"Custom values (started from the {base_preset_name()} preset). These are not a published "
            f"dataset; choose a preset in the sidebar to reload published values.")
elif PR["role"] in PLANT_NOTES:
    st.info(PLANT_NOTES[PR["role"]])
elif not is_base:
    st.info(f"{st.session_state.plant} preset ({PR['type']}, {PR['source']}), shown for comparison. "
            f"The paper's results use {BASELINE}.")

s = m.summary(p, kinetic)
stage_rows = m.simulate(p, kinetic)

# Keep the headline about concentration; load depends on the selected plant's scale.
a, b, c = st.columns(3)
a.metric("Incoming BOD", f"{p.influent_bod:,.1f} mg/L")
b.metric("Treated BOD", f"{s['effluent_bod_mg_l']:,.1f} mg/L")
c.metric("BOD removed", f"{s['overall_removal_pct']:.2f}%")
if PR["role"] != "verification" or IS_CUSTOM:
    st.success(f"Treated BOD {'meets' if s['meets_limit'] else 'exceeds'} the {limit:g} mg/L study reference limit.")
else:
    st.caption("This design sends septage effluent onward to sewage treatment; the study reference limit is not a discharge test for this point.")

load_out = s["effluent_load_kg_day"]
load_removed = s["influent_load_kg_day"] - load_out
if p.flow < 1:
    st.caption(f"At Q = {p.flow:g} m³/day, treated BOD load is {load_out * 1000:.2f} g/day; {load_removed * 1000:.2f} g/day is removed.")
else:
    st.caption(f"At Q = {p.flow:g} m³/day, treated BOD load is {load_out:.2f} kg/day; {load_removed:.2f} kg/day is removed.")

t0, t1 = st.tabs(["Simulation", "Results"])
with t0:
    st.subheader("BOD through treatment")
    st.write(f"**Raw septage:** {p.influent_bod:,.1f} mg/L")
    for _, row in stage_rows.iterrows():
        if row["Present"] or (IS_CUSTOM and row["Removal fraction"] > 0):
            st.write(f"→ **{row['Unit']}**: {row['BOD out (mg/L)']:,.1f} mg/L")
    if kinetic:
        baseline = replace(p, volume=m.volume_for(p.flow, TAU["baseline"]))
        baseline_bod = m.closed_form(baseline, kinetic=True)
        selected_bod = s["effluent_bod_mg_l"]
        st.subheader("What changes when treatment time changes?")
        left, right = st.columns(2)
        left.metric(f"At {TAU['baseline']:g} hours", f"{baseline_bod:.1f} mg/L")
        right.metric(f"At {p.tau_hours:g} hours", f"{selected_bod:.1f} mg/L")
        if abs(p.tau_hours - TAU["baseline"]) < 1e-9:
            st.write("The time is still at the 24-hour baseline, so turning this option on gives the same BOD result.")
        elif selected_bod > baseline_bod:
            st.write("Less time in the tank leaves more BOD in the treated water.")
        else:
            st.write("More time in the tank leaves less BOD in the treated water.")
        hours = np.arange(TAU["min"], TAU["max"] + 0.25, 0.5)
        values = [m.closed_form(replace(p, volume=m.volume_for(p.flow, float(h))), kinetic=True)
                  for h in hours]
        fig, ax = plt.subplots(figsize=(8, 3.4))
        ax.plot(hours, values, color="#C2410C", linewidth=2, label="Predicted treated BOD")
        ax.scatter([p.tau_hours], [selected_bod], color="#1B1E22", s=55, zorder=3,
                   label="Selected time")
        ax.axhline(limit, color="#2F6B3A", linestyle="--", linewidth=1.3,
                   label=f"Study reference: {limit:g} mg/L")
        ax.set(xlabel="Time in biological tank (hours)", ylabel="Treated BOD (mg/L)")
        ax.set_xlim(TAU["min"], TAU["max"])
        ax.legend(frameon=False, fontsize=8)
        fig.tight_layout()
        st.pyplot(fig)
        plt.close(fig)
        st.caption("A model prediction for Baliwag-type biological treatment. Treatment time is varied while other inputs stay fixed.")
    with st.expander("How was this calculated?"):
        st.write("For each treatment step: **BOD leaving = BOD entering × (1 − fraction removed)**.")
        for _, row in stage_rows.iterrows():
            if row["Present"] or (IS_CUSTOM and row["Removal fraction"] > 0):
                st.write(f"{row['Unit']}: {row['BOD in (mg/L)']:,.2f} × "
                         f"(1 − {row['Removal fraction']:.4f}) = {row['BOD out (mg/L)']:,.2f} mg/L")
        if kinetic:
            st.write(f"Biological removal uses the {p.reactor.upper()} kinetic option: "
                     + ("η = kτ / (1 + kτ)" if p.reactor == "cstr" else "η = 1 − exp(−kτ)"))
            st.caption(f"k = {p.k:.3f} per day; τ = {p.tau_hours:g} hours. This is a model scenario.")
    run = st.session_state.get("anim_run")
    if run is None:
        st.caption("Use Play treatment animation to see the collection and treatment process.")
    else:
        if run["inputs"] != (p, kinetic):
            st.caption("Inputs changed. Play the animation again to show these values.")
        anim.render_animation(run["payload"])
with t1:
    st.pyplot(plots.plot_profile(p, kinetic, title=f"BOD along the treatment train — {st.session_state.plant}"))
    v = m.verify(p, kinetic)
    st.write("**Calculation check:** " + ("Stage calculations match the independent closed-form result." if v["match"] else "Calculation mismatch."))
    with st.expander("Detailed analysis and source tables"):
        st.caption("Supporting calculations for the paper and presentation.")
        st.write("**Stage results**")
        st.dataframe(stage_rows.round(4), width="stretch")
        st.pyplot(plots.plot_removed(p, kinetic))
        st.write("**Conceptual model and stage mapping**")
        st.pyplot(plots.plot_conceptual_model(p, st.session_state.plant, kinetic=True,
                                              tau_baseline_h=TAU["baseline"]))
        st.pyplot(plots.plot_stage_map(PLANTS))
        st.write("**Kinetics**")
        ks = {rc: data.calibrated_k(PLANTS, SETTINGS, rc) for rc in ("cstr", "pfr")}
        sweep_tau = m.tau_sweep(p, np.arange(TAU["min"], TAU["max"] + 0.5, 0.5), ks)
        st.pyplot(plots.plot_kinetics(sweep_tau, limit, TAU["baseline"]))
        marks = sweep_tau[sweep_tau["tau (h)"].isin([TAU["min"], 12, 18, TAU["baseline"], TAU["max"]])]
        st.dataframe(marks.pivot(index="tau (h)", columns="Reactor", values="Effluent BOD (mg/L)").round(2),
                     width='stretch')
        st.caption(f"Stage 3 replaced by first-order kinetics; each reactor uses its own k, calibrated so that "
                   f"τ = {TAU['baseline']:g} h reproduces {SETTINGS['kinetic_plant']}'s measured biological removal. "
                   "Only kτ is identified by the data; τ itself is an EPA typical value.")
        st.write("**Sensitivity**")
        sens = m.sensitivity(p, DELTAS, CLIP)
        n_clip = int(sens["Clipped"].sum()) if len(sens) else 0
        st.dataframe(sens.round(4), width='stretch')
        skipped = m.skipped_stages(p)
        st.caption(f"Removal moved by {', '.join(f'{d:+g}' for d in DELTAS)} percentage points, clipped to "
                   f"[{CLIP[0]:g}, {CLIP[1]:g}]. Clipped runs: {n_clip}."
                   + (" Not in the table (η = 0): " + "; ".join(f"{n} — {why}" for n, why in skipped) + "."
                      if skipped else ""))
        st.write("**Normalized sensitivity** S_i = −η_i / (1 − η_i): the stage with the largest |S_i| "
                 "controls the effluent BOD most.")
        st.dataframe(m.normalized_sensitivity(p).round(4), width='stretch')
        st.pyplot(plots.plot_sensitivity(p, DELTAS, CLIP))
        st.write("**Influent sweep**")
        c0_star = m.c0_threshold(p, kinetic)
        sw = SETTINGS["c0_sweep"]
        sweep = m.influent_sweep(p, np.arange(sw["min"], sw["max"] + sw["step"], sw["step"]), kinetic)
        stbl, sstats = m.series_run(p, SERIES, kinetic)
        st.write(f"Failure threshold: **C0\\* = `{c0_star:,.1f}` mg/L** (effluent reaches {limit:g} mg/L). "
                 f"Dagat-Dagatan months meeting the limit: **{sstats['n_compliant']} of {sstats['n']}**; "
                 f"worst `{sstats['max_effluent_mg_l']:.2f}` mg/L ({sstats['max_effluent_period']}).")
        st.pyplot(plots.plot_influent_sweep(sweep, limit, c0_star, stbl, SETTINGS.get("c0_reference_ranges", ())))
        st.dataframe(stbl.round(2), width='stretch')
        st.caption("Assumes removal fractions do not depend on influent strength (the calibration plant "
                   "received weak septage).")
        st.write("**Benchmark**")
        use_current = is_base or IS_CUSTOM
        bp = p if use_current else data.params_for(BASELINE, PLANTS, SETTINGS)
        btbl, bstats = m.benchmark(bp, data.benchmark_cases(PLANTS), kinetic and use_current)
        st.dataframe(btbl.round(2), width='stretch')
        st.write(f"**RMSE:** `{bstats['rmse']:.2f} mg/L` · **Mean |% error|:** `{bstats['mean_abs_pct_error']:.1f} %`")
        st.caption(("Using your custom values. " if IS_CUSTOM else "") +
                   f"The {BASELINE}-calibrated model is run from each benchmark plant's own raw-septage BOD. "
                   "Pausta et al. (2023) use chemical treatment (acid hydrolysis, struvite precipitation), not "
                   "biological treatment, so this is an external realism check, not a strict validation.")
        st.pyplot(plots.plot_benchmark(btbl))
        st.write("**Verification**")
        for name in data.plant_names(PLANTS, roles=("verification",)):
            pr = preset(name)
            vt = m.verify_chain(pr["c0"], pr["measured"], pr["unit_names"])
            st.write(f"**{name}** — {pr['source']} ({pr['type']} values, septage plant only): "
                     + ("✅ every stage reproduced" if vt["Match"].all() else "❌ mismatch"))
            st.dataframe(vt.round(6), width='stretch')
        st.caption("Stages the plant does not have use η = 0 and must pass the BOD through unchanged. This check "
                   "shows the code reproduces a known chain; it is not an independent validation.")
