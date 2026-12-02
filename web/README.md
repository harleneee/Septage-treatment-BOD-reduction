# SeptiClear web app (new stack)

Two parts run side by side:

| Part | Folder | What it is |
|---|---|---|
| Backend | `api/` | FastAPI wrapper around the existing model in `septage/` (no new math) |
| Frontend | `web/` | React + Vite + Tailwind interface |

The Streamlit app (`app.py`) still works and stays as a fallback until the new UI is finished.

## Run it (two terminals, from the repo root)

**Terminal 1: backend**
```
source .venv/bin/activate
pip install -r api/requirements.txt
uvicorn api.main:app --reload --port 8000
```

**Terminal 2: frontend**
```
cd web
npm install
npm run dev
```

Open http://localhost:5173 for the landing page. **Start simulating** (or scrolling down)
leads into the simulator at http://localhost:5173/simulator/.

## The two versions
| Version | Landing page | Simulator |
|---|---|---|
| Old | `SeptiClear-landing/` (port 3000) | Streamlit `app.py` (port 8501) |
| New | `web/index.html` (a copy of the landing page) | `web/simulator/` (React) |

The old landing page and `app.py` are unchanged. The truck animation (`septage/animation.html`)
is shared and unchanged; the new simulator shows it inside an iframe.

## API endpoints
- `GET  /api/health`: status check
- `GET  /api/config`: stages, limit, tau range, and the three presets with their sources and flows
- `POST /api/simulate`: run a preset, e.g. `{"plant": "Baliwag", "c0_mg_l": 5000}`; optional `flow_m3_day`, `removal` (4 values), `limit_mg_l`, `kinetic`, `reactor`, `tau_hours`
- `POST /api/kinetics`: effluent BOD against retention time (used by "What changes when treatment time changes?")
- `POST /api/required-treatment`: Baliwag only. For the current septage, the result at the 24-hour standard and the stage-3 retention time (CSTR and PFR) needed to just meet the limit (used by the line under **Fail** and its "How is this computed?" popup)
- `POST /api/animation`: the truck animation HTML for the current inputs
- `POST /api/sensitivity`, `/api/influent`, `/api/benchmark`, `GET /api/verification`, `/api/figure/*`: the paper's extra analyses (not shown in the web UI)

Interactive API docs: http://localhost:8000/docs

## Tests
`pytest` from the repo root runs the model tests plus `tests/test_api.py`, which checks the API returns the verified values (Baliwag 7.7, Maynilad 660.48 kg/day, Singh 41.87, Pausta 14.58 and 16.05).
