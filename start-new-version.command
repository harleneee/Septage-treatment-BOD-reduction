#!/bin/bash
# Double-click to run the NEW SeptiClear version (landing page + simulator).
# Opens http://localhost:5173 in your browser. Close this window to stop it.
cd "$(dirname "$0")" || exit 1

source .venv/bin/activate
python -c "import fastapi, uvicorn" 2>/dev/null || pip install -q -r api/requirements.txt

uvicorn api.main:app --port 8000 &
API_PID=$!
trap 'kill $API_PID 2>/dev/null' EXIT

cd web
[ -d node_modules ] || npm install
(sleep 4 && open "http://localhost:5173") &
npm run dev
