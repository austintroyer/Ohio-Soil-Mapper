# Retired tests (2026-12-04)

These were written for screens that have since changed on purpose, so they no longer describe the app. Kept for reference only; the run-all
loop skips this folder.

| test | why it was retired | covered now by |
|---|---|---|
| limits_na.py, log_rows.py, site_chips.py | old soil-log layout (pick pop-up letters, folding Site section, old row editing) | site_top.py, form_cells.py, hz_names.py, hz_max.py, log_nokbd.py |
| search_button.py | the magnifier search in Evaluate / Create Map was removed — the parcel search lives in Job info | search_clear.py, eval_nosearch.py, search_statewide.py |
| t12.py | import a soil report — the Import button isn't shown in Evaluate / Create Map any more | — (ask the user whether Import should come back) |
| t24.py, t29.py, well.py | the old Pin / Well drawing tools and the pin pop-up box (a tap now opens the soil log) | phone_pins.py, hole_style.py, place_choice.py |
| perf_drag.py | compared against an old build on port 8766 that no longer exists | — |
