# Ohio Soil Mapper — handoff notes

Web app for Ohio soil scientists: import a soil report (PDF/scan) to drop test holes, draw soil delineations, dimensions, labels and wells over OGRIP aerials/contours/parcels, then **Create Map** → PDF/PNG soil map.

Live: https://fragrant-king-2f22.saltcreekseptic.workers.dev (Cloudflare Worker, static assets)

## Layout
- `public/` — what Cloudflare serves (single-file app `index.html`, `sw.js`, icons, `lib/` pdf.js, `style-bg.jpg`). **Never edit `public/index.html` by hand — it is generated.**
- `src/` — the real sources. `python3 src/assemble.py` joins `head.html` + the JS parts (core, report, engine, app, search, import, lib, export, pv) into `public/index.html`.
  - `core.js` service URLs, `post()` (30 s timeout), IndexedDB cache (`IDB`, `cached()`), projections
  - `report.js` soil-report reader (coords, test holes, PSWT bores, wells)
  - `engine.js` map engine: tiles, roads/parcels/soils/contours loading, `render()` (with base-picture cache for smooth drag/pan)
  - `app.js` items, drawing tools, snapping (Shift ortho, square corner), side panel, Add pin / Well / Label
  - `lib.js` styles library; `export.js` PDF/PNG page composer; `pv.js` Create Map preview
- `tests/` — Playwright scripts (Chrome at `/usr/bin/google-chrome`, site served on `http://localhost:8765/` from `public/`). Core regression set: t12 t21b t24 t26 t28 t29 t35 t40.
- `wrangler.jsonc` — Cloudflare Workers Builds deploys `./public` on every push to `main`.

## Making a change
1. Edit `src/…`, run `python3 src/assemble.py`.
2. Bump `CACHE = "osm-shell-vNN"` in `public/sw.js` (so phones/tablets drop the old copy).
3. Serve `public/` on :8765 and run the tests.
4. Commit + push to `main`.
5. **Confirm it actually published** (user wants this every time): check the commit's Cloudflare check run
   `gh api repos/austintroyer/Ohio-Soil-Mapper/commits/main/check-runs --jq '.check_runs[]|[.status,.conclusion]|@tsv'`
   and that `https://fragrant-king-2f22.saltcreekseptic.workers.dev/sw.js` shows the new CACHE value. If a build fails or hangs, push an empty commit to re-run; if one is stuck "in progress", it has to be cancelled in the Cloudflare dashboard (Workers & Pages → fragrant-king-2f22 → Deployments/Builds).

## User's standing rules
- Keep names, labels, sliders and sizes **uniform across the whole program** (shared `sliderHTML`/`wireSliders` and `LBL` names in app.js; one caption size in every dialog).
- Sliders always show a number box (Fill shows %). Things that don't apply are faded, not hidden.
- Test holes (and PSWT bores) are **pink** by default; Other points blue; new pins always start with the map-pin symbol; symbol size = last used.
- Polyline/Rectangle start in the **last style used** (top style if none).
- After finishing any drawing tool → back to Select with the new item selected.
- Create Map follows the main map's layers (no separate toggles); export resolution default 300 dpi.
- Dashed/dotted lines have no shadow. Item sizes on screen match the preview/PDF.
- Mouse: a cursor tip shows which tool is on, only until the first click; touch keeps the top bar.
- Plain-language replies; the user does not read code.

## Ideas offered but not done
Reverse button for directional lines; soil map-unit table in the PDF legend; "Prepared by" line; several saved maps (needed for accounts/subscriptions); drop pin at GPS location. Owner names on parcels: decided **not** to do (not in the free statewide layer).
