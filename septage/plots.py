"""Matplotlib figures for the septage BOD model."""
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
from matplotlib import font_manager

import textwrap

from . import model as m
from .model import Params, simulate

# ---------------------------------------------------------------- chart style
# "Engineering datasheet" look shared by every figure: paper background, ink
# axes, hairline y-grid, IBM Plex fonts. Only the look changes — the data,
# axes and labels of each plot are exactly as before.
PAPER, INK, INK_2, HAIRLINE = "#F5F3EE", "#1B1E22", "#5A5F66", "#C9C4B8"
FAIL_RED = "#A61B1B"
# one muted colour per stage kind (same palette as before)
# one muted colour per treatment stage (same order as STAGE_NAMES)
STAGE_COLORS = ["#8C7A5B", "#B08A3E", "#3F7D4E", "#3A6F9A"]
SHORT = ["Screening", "Primary", "Biological", "Polishing"]
REACTOR_COLORS = {"cstr": "#1B1E22", "pfr": "#3A6F9A"}
SANS, COND, MONO = "IBM Plex Sans", "IBM Plex Sans Condensed", "IBM Plex Mono"

FONT_DIR = Path(__file__).resolve().parent.parent / "assets" / "fonts"
for _ttf in sorted(FONT_DIR.glob("*.ttf")):   # register the bundled TTFs (no DejaVu fallback)
    font_manager.fontManager.addfont(str(_ttf))


def apply_style():
    """Set the shared rcParams used by every plot below."""
    plt.rcParams.update({
        "figure.facecolor": PAPER, "axes.facecolor": PAPER, "savefig.facecolor": PAPER,
        "font.family": SANS, "font.size": 10,
        # log-axis tick labels (10², 10³) are mathtext: draw them in Plex Mono too
        "mathtext.fontset": "custom", "mathtext.rm": MONO, "mathtext.it": MONO, "mathtext.bf": MONO,
        "mathtext.default": "regular",
        "text.color": INK, "axes.labelcolor": INK, "axes.edgecolor": INK, "axes.linewidth": 0.8,
        "axes.spines.top": False, "axes.spines.right": False,      # only left + bottom spines
        "axes.grid": True, "axes.grid.axis": "y", "axes.axisbelow": True,
        "grid.color": HAIRLINE, "grid.linewidth": 0.6, "grid.linestyle": "-",
        "axes.titlesize": 12, "axes.titleweight": "semibold", "axes.titlelocation": "left",
        "axes.titlepad": 10, "axes.labelsize": 9.5,
        "xtick.color": INK, "ytick.color": INK, "xtick.labelsize": 8.5, "ytick.labelsize": 8.5,
        "xtick.major.width": 0.8, "ytick.major.width": 0.8, "xtick.minor.width": 0.5, "ytick.minor.width": 0.5,
        "lines.linewidth": 1.5, "lines.markersize": 5,
        "legend.frameon": False, "legend.fontsize": 8.5,
        "axes.prop_cycle": plt.cycler(color=[INK, "#3A6F9A", "#3F7D4E", "#B08A3E"]),
    })


def _finish(fig, ax):
    """Per-axes font roles rcParams cannot express: mono ticks, condensed title."""
    ax.tick_params(labelfontfamily=MONO)
    ax.title.set_fontfamily(COND)
    fig.tight_layout()
    return fig


def _limit_line(ax, limit, label):
    ax.axhline(limit, color=FAIL_RED, ls="--", lw=1.2, label=label)


apply_style()




def _label(name, width=16):
    """Wrap long names onto at most two lines for axis labels."""
    lines = textwrap.wrap(str(name), width) or [""]
    return "\n".join(lines[:2]) + ("…" if len(lines) > 2 else "")


def _stage_ticks(p: Params):
    """Short stage labels; stages the plant does not have are marked."""
    return [s if present else f"{s}\n(not present)" for s, present in zip(SHORT, p.present)]


# ---------------------------------------------------------------- figures
def plot_profile(p: Params, kinetic=False, title="BOD along the treatment train"):
    df = simulate(p, kinetic)
    x = ["Influent"] + _stage_ticks(p)
    y = [p.influent_bod] + list(df["BOD out (mg/L)"])
    fig, ax = plt.subplots(figsize=(7, 4))
    ax.plot(x, y, marker="o", color=INK, markerfacecolor=PAPER, markeredgewidth=1.3)
    for xi, yi in zip(x, y):
        ax.annotate(f"{yi:,.1f}", (xi, yi), textcoords="offset points", xytext=(0, 7),
                    ha="center", fontsize=8, fontfamily=MONO, color=INK_2)
    _limit_line(ax, p.limit, f"DAO 2016-08 limit ({p.limit:g} mg/L)")
    ax.set_yscale("log")
    ax.set_ylabel("BOD (mg/L, log scale)")
    ax.set_title(title)
    ax.tick_params(axis="x", labelsize=8)
    ax.legend()
    return _finish(fig, ax)


def plot_removed(p: Params, kinetic=False):
    df = simulate(p, kinetic)
    fig, ax = plt.subplots(figsize=(7, 4))
    ax.bar(_stage_ticks(p), df["Load removed (kg/day)"], color=STAGE_COLORS, width=0.6)
    ax.set_ylabel("BOD load removed (kg/day)")
    ax.set_title(f"BOD load removed per stage (at Q = {p.flow:g} m³/day)")
    ax.tick_params(axis="x", labelsize=8)
    return _finish(fig, ax)


def plot_sensitivity(p: Params, deltas_points=(-5, -2, -1, 1, 2, 5), clip=(0.0, 0.999)):
    """Tornado chart: effluent BOD range over the largest +/- delta for each stage
    with eta > 0, labelled with the normalized sensitivity S_i. Clipped runs are hatched."""
    big = max(abs(d) for d in deltas_points)
    s = m.sensitivity(p, (-big, big), clip)
    ns = m.normalized_sensitivity(p).set_index("Stage")
    base = m.closed_form(p)
    order = [n for n in ns.index if n in set(s["Stage"])][::-1]  # largest |S_i| at the top
    fig, ax = plt.subplots(figsize=(7, 4))
    for y, name in enumerate(order):
        rows = s[s["Stage"] == name].set_index("Delta (points)")
        lo, hi = rows.loc[big, "Effluent BOD (mg/L)"], rows.loc[-big, "Effluent BOD (mg/L)"]
        hatch = "///" if rows["Clipped"].any() else None
        ax.barh(y, hi - lo, left=lo, color=STAGE_COLORS[m.STAGE_NAMES.index(name)], height=0.6, hatch=hatch)
        ax.text(hi, y, f"  S = {ns.loc[name, 'S_i']:.2f}", va="center", fontsize=8, fontfamily=MONO)
    ax.axvline(base, color=INK, lw=1, ls=":", label=f"baseline {base:.2f} mg/L")
    ax.set_yticks(range(len(order)), [_label(n, 22) for n in order])
    ax.set_xlabel(f"Effluent BOD for ±{big:g} percentage points of removal (mg/L)")
    ax.set_title("Sensitivity to stage removal rate")
    skipped = m.skipped_stages(p)
    if skipped:
        ax.text(0.0, -0.2, "Not shown (η = 0): " + "; ".join(f"{n} — {why}" for n, why in skipped),
                transform=ax.transAxes, fontsize=7.5, color=INK_2)
    ax.margins(x=0.2)
    ax.grid(False)                                   # horizontal bars: value axis is x,
    ax.grid(True, axis="x")                          # so the hairlines run vertically here
    ax.legend(loc="lower right")
    return _finish(fig, ax)


def plot_kinetics(tau_table, limit, baseline_tau_h=None):
    """Effluent BOD vs biological-stage retention time; one line per reactor,
    each at its own calibrated k. `tau_table` is the output of model.tau_sweep."""
    fig, ax = plt.subplots(figsize=(7, 4))
    for reactor, g in tau_table.groupby("Reactor", sort=False):
        ax.plot(g["tau (h)"], g["Effluent BOD (mg/L)"], color=REACTOR_COLORS.get(reactor, INK),
                label=f"{reactor.upper()}, k = {g['k (1/day)'].iloc[0]:.2f} /day")
    _limit_line(ax, limit, f"limit ({limit:g} mg/L)")
    if baseline_tau_h is not None:
        ax.axvline(baseline_tau_h, color=INK_2, lw=1, ls=":", label=f"baseline τ = {baseline_tau_h:g} h")
    ax.set_xlabel("Biological-stage retention time τ (h)")
    ax.set_ylabel("Final effluent BOD (mg/L)")
    ax.set_title("First-order kinetics: retention time")
    ax.set_ylim(bottom=0)
    ax.legend()
    return _finish(fig, ax)


def plot_influent_sweep(sweep, limit, threshold=None, series=None, ranges=()):
    """Effluent BOD vs influent BOD, with the failure threshold C0*, measured
    monthly influent values and reported influent ranges."""
    fig, ax = plt.subplots(figsize=(7, 4))
    for r in ranges:
        ax.axvspan(r["min"], r["max"], color=HAIRLINE, alpha=0.45, lw=0, label=r["label"])
    ax.plot(sweep["Influent BOD (mg/L)"], sweep["Effluent BOD (mg/L)"], color=INK, label="model")
    _limit_line(ax, limit, f"limit ({limit:g} mg/L)")
    if threshold is not None:
        ax.axvline(threshold, color=FAIL_RED, lw=1, ls=":")
        ax.annotate(f"failure threshold {threshold:,.0f} mg/L", (threshold, limit), textcoords="offset points",
                    xytext=(6, 8), fontsize=8, fontfamily=MONO, color=FAIL_RED)
    if series is not None:
        ax.scatter(series["Influent BOD (mg/L)"], series["Effluent BOD (mg/L)"], s=22, color="#3A6F9A",
                   zorder=3, label="Dagat-Dagatan months")
    ax.set_xlabel("Influent (raw septage) BOD (mg/L)")
    ax.set_ylabel("Final effluent BOD (mg/L)")
    ax.set_title("Effluent BOD across influent strength")
    ax.set_ylim(bottom=0)
    ax.legend(loc="upper left")
    return _finish(fig, ax)


def plot_benchmark(tbl):
    fig, ax = plt.subplots(figsize=(7, 4))
    idx = np.arange(len(tbl))
    ax.bar(idx - 0.2, tbl["observed (mg/L)"], 0.4, label="Published", color=PAPER, edgecolor=INK, linewidth=1)
    ax.bar(idx + 0.2, tbl["simulated (mg/L)"], 0.4, label="Simulated", color=INK)
    ax.set_xticks(idx)
    ax.set_xticklabels([f"{pl}\nC0 = {c0:,.0f} mg/L" for pl, c0 in zip(tbl["plant"], tbl["influent (mg/L)"])],
                       fontsize=8)
    ax.set_ylabel("Final effluent BOD (mg/L)")
    ax.set_title("External benchmark")
    ax.legend()
    return _finish(fig, ax)


def plot_monte_carlo(effluent, limit):
    fig, ax = plt.subplots(figsize=(7, 4))
    ax.hist(effluent, bins=30, color="#3A6F9A")
    ax.axvline(limit, color=FAIL_RED, ls="--", lw=1.2, label=f"limit ({limit:g} mg/L)")
    ax.set_xlabel("Final effluent BOD (mg/L)")
    ax.set_ylabel("Draws")
    ax.set_title("Monte Carlo on measured influent BOD")
    ax.legend()
    return _finish(fig, ax)


# ---------------------------------------------------------------- paper diagrams
# Flowchart style for the paper (Section 2): rounded boxes, DejaVu fonts so the
# math (subscripts, Π, τ) renders cleanly. Built from the data, so the figure
# always shows the baseline plant's real stages and calibrated rates.
FLOW_FILL = {"end": "#EFEFEF", "io": "white", "stage": "#E8EEF7", "out": "#EAF1E4"}
EXT_COLOR = "#9A6B1F"
DIAGRAM_RC = {"font.family": "DejaVu Sans", "mathtext.fontset": "dejavusans", "axes.grid": False,
              "figure.facecolor": "white", "axes.facecolor": "white", "savefig.facecolor": "white"}


def _flow_box(ax, y, lines, kind, width=0.78, line_h=0.032, pad=0.018):
    """Draw one rounded box centred at x = 0.5 with its top at y; return its bottom y."""
    from matplotlib.patches import FancyBboxPatch
    h = len(lines) * line_h + 2 * pad
    x0 = 0.5 - width / 2
    ax.add_patch(FancyBboxPatch((x0, y - h), width, h, boxstyle="round,pad=0,rounding_size=0.025",
                                fc=FLOW_FILL[kind], ec=INK, lw=1.2, transform=ax.transAxes))
    for i, (text, style) in enumerate(lines):
        ax.text(0.5, y - pad - (i + 0.5) * line_h, text, transform=ax.transAxes, ha="center", va="center",
                fontsize=11.5 if style == "title" else 10.5, fontweight="bold" if style == "title" else "normal",
                color={"ext": EXT_COLOR, "note": INK_2}.get(style, INK))
    return y - h


def _arrow(ax, y0, y1):
    ax.annotate("", xy=(0.5, y1), xytext=(0.5, y0), xycoords="axes fraction",
                arrowprops=dict(arrowstyle="-|>", color=INK, lw=1.2, mutation_scale=12))


def plot_conceptual_model(p: Params, plant_label: str, kinetic=True, tau_baseline_h=None,
                          limit_label="DAO 2016-08, Class C"):
    """Conceptual model: the 4 fixed stages with one formula each, filled in with
    one preset's values (a stage the plant does not have shows eta = 0)."""
    with plt.rc_context(DIAGRAM_RC):
        blocks = [
            ("end", [("Household septic tanks", "title"),
                     ("desludged by vacuum truck, hauled to the facility", "body")]),
            ("io", [("Septage received at the facility", "title"),
                    (rf"inputs: $C_0$ (mg/L), $Q$ (m³/day);  $L_{{in}} = Q \cdot C_0 / 1000$", "body"),
                    (f"{plant_label}: C0 = {p.influent_bod:g} mg/L, Q = {p.flow:g} m³/day", "note")]),
        ]
        for i, name in enumerate(m.STAGE_NAMES, start=1):
            ci, cp = f"C_{i}", f"C_{i - 1}"
            eq = rf"${ci} = {cp}(1 - \eta_{i})$;  $\Delta C_{i} = {cp} - {ci}$"
            if i == m.N_STAGES:
                eq = rf"${ci} = {cp}(1 - \eta_{i}) = C_{{eff}}$;  $\Delta C_{i} = {cp} - {ci}$"
            if p.present[i - 1]:
                unit = f"{p.unit_names[i - 1]}, " if p.unit_names[i - 1] else ""
                note = rf"{plant_label}: {unit}$\eta_{i}$ = {100 * p.removal[i - 1]:.1f} %"
            else:
                note = rf"{plant_label}: not present, $\eta_{i}$ = 0 (passes through)"
            lines = [(f"{i}. {name}", "title"), (eq, "body"), (note, "note")]
            if kinetic and i - 1 == m.BIO:
                lines += [(rf"extended: $\tau = V/Q$,  $\eta_{i} = k\tau/(1 + k\tau)$ (CSTR)"
                           rf"  or  $1 - e^{{-k\tau}}$ (PFR)", "ext")]
                if tau_baseline_h:
                    lines += [(rf"$k$ calibrated so that $\tau$ = {tau_baseline_h:g} h reproduces $\eta_{i}$", "ext")]
            blocks.append(("stage", lines))
        blocks += [
            ("out", [("Treated water", "title"),
                     (r"$C_{eff} = C_0 \prod (1 - \eta_i)$;  $R_{total} = (C_0 - C_{eff}) / C_0 \times 100$", "body"),
                     (r"$L_{out} = Q \cdot C_{eff} / 1000$", "body")]),
            ("io", [(rf"Compliance: $C_{{eff}} \leq C_{{std}}$ = {p.limit:g} mg/L ({limit_label})?", "title"),
                    ("yes → meets limit;  no → fails limit", "body")]),
            ("end", [("Model evaluation", "title"),
                     ("verification: loop = closed form; reproduce a design chain", "body"),
                     (r"sensitivity: $\eta_i$ ± 1, 2, 5 points; rank by $S_i = -\eta_i / (1 - \eta_i)$", "body"),
                     ("benchmark: percent error, RMSE;  influent sweep: failure threshold $C_0^*$", "body")]),
        ]
        line_h, pad, gap = 0.032, 0.018, 0.028
        total = sum(len(lines) * line_h + 2 * pad for _, lines in blocks) + gap * (len(blocks) - 1)
        scale = 1 / (total + 0.04)
        fig = plt.figure(figsize=(7.5, 11.5 * (total + 0.04)))
        ax = fig.add_axes([0, 0, 1, 1])
        ax.axis("off")
        y = 1 - 0.02 * scale
        tops, bots = [], []
        for k, (kind, lines) in enumerate(blocks):
            bottom = _flow_box(ax, y, lines, kind, line_h=line_h * scale, pad=pad * scale)
            if kind == "stage":
                tops.append(y); bots.append(bottom)
            if k < len(blocks) - 1:
                _arrow(ax, bottom, bottom - gap * scale)
            y = bottom - gap * scale
        xb = 0.905
        ax.plot([xb, xb + 0.012, xb + 0.012, xb], [tops[0], tops[0], bots[-1], bots[-1]],
                color=INK_2, lw=1, transform=ax.transAxes)
        ax.text(xb + 0.022, (tops[0] + bots[-1]) / 2,
                "4 fixed stages, same formula\n" r"absent stage: $\eta_i = 0$", rotation=90, va="center",
                ha="left", fontsize=9.5, color=INK_2, transform=ax.transAxes)
        return fig


def plot_stage_map(plants):
    """Table: which unit of each reference plant fills each of the 4 stages, with
    the calibrated removal (eta = 0 where the plant has no such stage)."""
    from . import data as d
    with plt.rc_context(DIAGRAM_RC):
        names = list(dict.fromkeys(plants["plant"]))
        presets = [d.preset(plants, n) for n in names]
        W0, W = 2.4, 2.5
        fig, ax = plt.subplots(figsize=(W0 + W * m.N_STAGES, 0.85 + 0.82 * len(presets)))
        ax.set_xlim(0, W0 + W * m.N_STAGES); ax.set_ylim(len(presets) + 0.6, 0); ax.axis("off")
        ax.text(0.1, 0.25, "Preset (role, type)", fontsize=9, fontweight="bold", va="center")
        for j, sname in enumerate(m.STAGE_NAMES):
            ax.text(W0 + W * j + W / 2, 0.25, f"{j + 1}. {textwrap.fill(sname, 22)}", fontsize=8.5,
                    fontweight="bold", ha="center", va="center")
        for r, pr in enumerate(presets, start=1):
            ax.text(0.1, r, f"{pr['plant']}\n({pr['role']}, {pr['type']})", fontsize=8.5, va="center")
            if pr["role"] == "benchmark":
                ax.add_patch(plt.Rectangle((W0 + 0.05, r - 0.36), W * m.N_STAGES - 0.1, 0.72, fc="#D9D9D9",
                                           alpha=0.5, ec="#BBBBBB", lw=1))
                ax.text(W0 + W * m.N_STAGES / 2, r,
                        f"overall only (not staged): {pr['c0']:g} → {pr['final_mg_l']:g} mg/L — external benchmark",
                        fontsize=8, ha="center", va="center")
                continue
            for j in range(m.N_STAGES):
                x = W0 + W * j
                if pr["present"][j]:
                    ax.add_patch(plt.Rectangle((x + 0.05, r - 0.36), W - 0.1, 0.72, fc=STAGE_COLORS[j],
                                               alpha=0.22, ec=STAGE_COLORS[j], lw=1))
                    ax.text(x + W / 2, r - 0.1, textwrap.fill(pr["unit_names"][j], 26), fontsize=7.5,
                            ha="center", va="center")
                    ax.text(x + W / 2, r + 0.22, f"η = {100 * pr['removal'][j]:.1f} %", fontsize=7.5,
                            ha="center", va="center", color=INK_2)
                else:
                    ax.add_patch(plt.Rectangle((x + 0.05, r - 0.36), W - 0.1, 0.72, fc="white",
                                               ec="#BBBBBB", lw=1, ls="--"))
                    ax.text(x + W / 2, r, "not present · η = 0", fontsize=7.5, ha="center", va="center",
                            color=INK_2)
        ax.set_title("Each reference plant as a preset of the 4-stage model (η calibrated from the published chain)",
                     loc="left", fontsize=10.5, fontweight="bold")
        fig.tight_layout()
        return fig
