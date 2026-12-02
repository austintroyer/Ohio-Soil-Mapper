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
  - `field.js` field soil evaluation: GPS "test hole here", soil log dialog, evaluator profile, slope from 3DEP, vector ODH form PDF
  - `field-defaults.json` learned auto-fill defaults; `assemble.py` inlines it as `const FD` (minus the prose keys)
- `tests/` — Playwright scripts (Chrome at `/usr/bin/google-chrome`, site served on `http://localhost:8765/` from `public/`). Core regression set: t12 t21b t24 t26 t28 t29 t35 t40 + `field.py` (soil log end to end, mocked GPS). t12 needs report PDFs in /mnt/user-data/uploads.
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

## Field soil evaluations — step 1 DONE (2026-12-02)
**Testing on a computer:** ⋯ → Simulate GPS (testing) shows a draggable blue TEST GPS dot (remembered on the device); Test hole here and My location use it instead of the real GPS (`simGps`, `simPlace`, capture-phase pointer handlers in field.js). `__osm.me` exposes the dot for tests.
**Soil log layout (user's spec, 2026-12-02):** after a test hole is shot, the log shows the report's own horizon table (same columns as the ODH form) + the limiting-conditions table + remarks; site details folded below. Each row has a **Soil** dropdown on the left = texture + grade combos (`FD.rowPresets`: per horizon type, most common clay/frag/size/type/consistence/matrix in past holes, built by write_defaults.py in the analysis tools); picking one fills the whole row (ochre suggestions; never redox). The blank last row starts a new horizon (name from county profile sequence, never a guessed Bx); the user types each **bottom depth**, top = previous bottom (row 0 top editable). Cells are editable inline (selects for class/grade/consistence, datalists for colours/size/type). The "Say or type a horizon" box stays above the table (parser: `parseHorizon`/`quickHorizon`). On phones the table scrolls sideways with the Soil column sticky.
**Redox suggestions (`redoxSuggest`, FD.redox):** concentrations/depletions are filled in (ochre) when a horizon above has redox (continues in 94% of past holes), the horizon is Bx (100%) or BC (77%), the evaluator typed a matrix chroma ≤2, or the top is ≥12 in. (best single cut-off: 79% of past horizons right, but the PSWT start exactly right in only ~43% of holes — hence a warning in the log until redox is confirmed). Never in A. Colours copy the nearest redox above, else the most common for the horizon type (10YR 5/6 conc, 10YR 6/2 depl). Anything the evaluator types or clears in those cells (`z.fixed`) is never overwritten.
**Screen fit (user: always fit when the phone is in landscape):** ≥600 px wide → fixed-layout table that fits the screen (fixed px column widths 600–900 px wide, % above; short Soil labels "SIL · 2"); portrait phones scroll sideways with Soil sticky. ⋯ menu scrolls on short screens. Background look-ups never redraw the log while the evaluator is typing (`renderLogSafe`). tests/landscape.py measures it.
**Workflow the user wants:** open a job and enter only what can't be looked up — property address, applicant name/address/phone (**Job** button in the side panel, ⋯ → New job / Job info; "Applicant lives at the property" copies the address; "Find on map" runs the parcel search). At the site everything else fills itself in: dropping a hole (or first opening a hole's log) runs `autoSite()` — parcel # / county / township from the statewide parcel, county and township layers at the hole (and sets the subject parcel if none), date, slope + shape of slope + position on landform from a quadratic fit to 3DEP lidar over a 100-ft circle (`terrainAt`; ±0.0004/ft curvature = linear), landform defaults to Upland. Auto values are tracked (`meta._auto`, `it.field.sug`), shown ochre, never overwrite anything typed, and "Fill in again from the map" re-runs it (e.g. after a no-signal site).
- **Test hole here** (map button under Layers): places the hole instantly at the first GPS fix (or at the blue My-location dot if that is already on) — user wants no waiting/averaging; accuracy saved as `it.gps = {acc ft}`; pin stays draggable.
- **Soil log** (opens after placing; or select a test hole → Soil log → Open): job info (shared `meta`: applicant + address/phone, property address 2 lines, county, township, lot/parcel), site (date, land use, method, landform, position, slope + "From elevation" = plane fit to 3DEP over ~80 ft, shape), horizon cards with tap chips, limiting conditions, remarks, warnings. Data lives on the pin as `it.field = {date, method, landuse, landform, position, slope, shape, hz:[{hz,top,bot,matrix,conc,depl,tex,clay,frag,grade,size,type,cons,other,sug:[keys]}], lim:{k:{v,note,set}}, remarks}` → saved with the map (autosave + map file).
- **Auto-fill**: "Start from <County> profile" (countyStartingProfiles) or "Copy <previous hole>"; picking a horizon name fills texture/clay/grade/size/type/consistence from horizonDefaults; picking a texture fills % clay. Suggested values show in **ochre** until the evaluator taps/types them. Colours/redox are only quick-pick buttons, never pre-filled (except Copy previous hole, still shown ochre). Limits are auto from the horizons (PSWT rule, restrictive rule, bedrock from R/“bedrock”) with an "auto" tag until typed; "Auto" button reverts.
- **Evaluator profile** (⋯ menu or Profile in the log; this device): company, name, address, phone, cert #, and how "not found" is written (n/a / >bottom of hole / >60).
- **Form PDF** (⋯ → Soil evaluation form, or Form PDF in the log): uses ODH's **official** form (`src/odh-form.pdf`, RES-SSEVALForm, "ODH - Dec 2006 - Revised Sept 2007"; not fillable). `src/odh_template.py` copies its two pages' PDF objects into `src/odh-form.json`; `assemble.py` inlines that as `const ODH`; field.js writes those pages as the background and prints the values on top (page 1 is portrait with /Rotate 90, so the overlay uses a rotate `cm`). Box positions are measured constants (`ODH_COLS`, `ODH_ROWS`, `ODH_LIM` and the header y's in `formPage`). One front page per test hole that has horizons (7 horizon rows; an 8th+ horizon goes on a "(continued)" copy), then ODH's back page once. If ODH revises the form: replace odh-form.pdf, rerun odh_template.py, re-measure the positions. Signature line is blank (no image yet).

## Field soil evaluations — remaining plan
Goal: evaluator finishes the whole Ohio soil evaluation on site from a phone; must work on **both iPhone and Android** (marketed to hundreds of evaluators).
- **Phone GPS only** (no external receivers). "Test hole here": average a few seconds of readings, show ±ft accuracy, "waiting for GPS…" until reasonable, pin draggable afterwards.
- **Horizon table** per hole matching the ODH form columns: horizon, depth, matrix colour, concentrations, depletions, texture class, % clay, % fragments, grade, size, type, consistence, other. Big tap buttons for coded fields; **Copy previous hole**.
- **Auto-fill (as editable suggestions):** county/township/address/parcel(Lot #)/coords from the map; % slope from the elevation data; date + evaluator/cert/company from profile; % clay default from texture (sil 20, sicl 30 … evaluator can override); limiting conditions — PSWT = top of first horizon with depletions, restrictive = top of Bx/fragipan, ">N" = bottom of hole. Never auto-fill observed colours/redox without the evaluator confirming.
- **Voice (option alongside tapping):** primary path = a "speak a horizon" text box using the phone keyboard's dictation mic (works on both platforms), parsed with a soil-vocabulary parser into the row, shown for confirmation; in-app mic button where the browser supports it (good on Android Chrome, patchy on iOS). AI interpretation of loose speech later with accounts/server.
- **Offline:** most sites have signal, a few don't → holes save on the phone first (IndexedDB), sync when accounts exist; "pre-load this job's map" before leaving; push iPhone users to Add to Home Screen (Safari clears data of unused sites).
- **Output:** the standard Ohio Department of Health "Site and Soil Evaluation for Sewage Treatment and Dispersal" form as the default — one page per test hole + the reference/legend page (sample in the user's Medina 7187 Ballash Rd report) — plus the soil map. Later options: evaluator logo/header/signature & stamp image on the standard form; then preset variations; then customer's own uploaded form layout.
- Order: (1) test-hole records + standard form output — **done**, (2) voice, (3) smarter defaults from SSURGO typical profiles and the evaluator's own past holes.
- Still to do from step 1's wish list: "pre-load this job's map" for no-signal sites; signature/stamp image and logo on the form; pull horizons from an imported typed report into the soil log; IndexedDB + sync once accounts exist (today: localStorage autosave + map file).

### Learned defaults — `src/field-defaults.json` (done 2026-12-02, data only)
Built from ODH soil evaluations in both Gmail accounts (all of saltcreekseptic, which starts Jan 2026; from austintroyer@gmail.com every text-based report the LWood "map + report" search finds (reports from 2018–2026), plus ABC Soil, Conservation Science and Hilly Acres text reports forwarded in the same emails). Scanned reports were skipped, including the ~50 Hilly Acres scans (not pulled). Totals: 600 test holes, 2,299 horizons, 263 reports, 15 counties, 6 evaluators (LWood is about two-thirds of the holes). No client details in the file. What it holds and how to use it:
- `clayByTexture` — % clay default per texture code (sil 20, sicl 30, l 15, cl 30, scl 30, sl 15, sic 45 …) + USDA range for a "clay doesn't fit texture" warning.
- `horizonDefaults` — per horizon type (A, BE, Bt, Btg, Bx, BC, C): texture, clay, grade/size/type, consistence, typical thickness. Use to pre-fill a new row once the evaluator types the horizon name. `commonMatrixColours` is for ordering quick-pick buttons only — colours/redox are never auto-filled.
- `countyStartingProfiles` — a starting horizon stack per county (most common sequence, each site counted once, median depths) with a confidence flag: high for Wayne, Holmes, Tuscarawas, Medina; medium for 7 more; low (guess) for Clark, Coshocton, Crawford, Mahoning, Wyandot. `statewideStartingProfile` as fallback.
- `limitingRules` — PSWT rule (first horizon with depletions, or first B/C with matrix chroma ≤2: matched 562/600 past holes); restrictive rule (first x horizon that is platy/prismatic/firm, any platy B/C, very firm, massive, or weak coarse firm clayey B; else auger-refusal bottom: matched 224/246 holes that had one + 329/354 that had none). How evaluators write "not found" varies (n/a 976×, >bottom of hole 632×, >60 114×) → make it a profile setting. Bedrock shows up in 25/600 holes (10–56 in.); AWT never.
- `fieldPatterns` / `qaChecks` — copy-previous-hole is a good starting point (64/337 holes repeat the previous hole exactly, 136/337 keep the same horizon names but change depths/texture/redox); evaluator style varies a lot on the same ground, so later learn from the signed-in evaluator's own holes first.
- Wired in via `FD` in field.js (horizon defaults, clay by texture, county profiles, limit rules).
- The analysis scripts and parsed soil data live outside the repo (the "soil-report-analysis" zip the user keeps), not in git, so no report data is committed. To add more reports later, use that zip's README.
