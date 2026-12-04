/* ============================ office layout for computers (user, 2026-12-03) ============================
   Like Emlid's phone app vs its website: phones and tablets get the FIELD layout (Job info · Evaluate · Review · Map — GPS test
   holes on site); computers get the OFFICE layout (Job info · Map · Review — no Evaluate, since a desk can't drop a hole by GPS).
   On the office Map, clicking a test hole (on the map or in the list) docks its soil-log page (the ODH form, editable like Review)
   beside the map; the list shows each hole's summary; Layers → "Soil summary by test holes" labels them on screen.
   Automatic = touch screens field, mouse-and-keyboard computers office; Settings → This device can force either (per device). */
const LAYOUT_KEY = KEY + "-layout";
function layoutPref(){ try { return localStorage.getItem(LAYOUT_KEY) || "auto"; } catch(e){ return "auto"; } }
function officeAuto(){ return matchMedia("(pointer: fine)").matches && !matchMedia("(pointer: coarse)").matches && innerWidth >= 1024; }
function isOffice(){ const p = layoutPref(); return p === "office" ? true : p === "field" ? false : officeAuto(); }
function applyLayout(){ const off = isOffice(), was = document.body.classList.contains("office"); document.body.classList.toggle("office", off);
  document.body.classList.toggle("jdesk", off || innerWidth >= 820);   // the All jobs page looks like the computer's on tablets too (user, 2026-12-03 night)
  const num = off ? {job: 1, map: 2, finalize: 3} : {job: 1, evaluate: 2, map: 3, finalize: 4}   // Review last (user, 2026-12-03 night);
  for(const b of document.querySelectorAll("#modeBar button[data-mode], #topBar button[data-mode]")){ const i = b.querySelector("i"); if(i && num[b.dataset.mode]) i.textContent = num[b.dataset.mode]; }
  if(typeof deskLayout === "function") deskLayout();
  if(was !== off){ if(!off) closeDock(); if(typeof applyMode === "function"){ applyMode(); if(typeof renderPanel === "function") renderPanel(); } } }
function setLayout(p){ try { localStorage.setItem(LAYOUT_KEY, p); } catch(e){} applyLayout(); }
let layT = 0; addEventListener("resize", () => { clearTimeout(layT); layT = setTimeout(applyLayout, 250); });
/* ---- the soil log docked beside the map ---- */
const dockW = () => Math.min(760, Math.round(innerWidth*0.52));
function dockReset(){ if(finOnly == null && !finView().classList.contains("dock")) return; finOnly = null; finView().classList.remove("dock"); document.body.classList.remove("dockopen"); $("finDock").hidden = true; }
function openDock(id){ const it = items.find(i => i.id === id); if(!it) return;
  finOnly = id; const v = finView(); v.classList.add("dock"); document.body.classList.add("dockopen"); $("finDock").hidden = false; dockHead(it);
  v.hidden = false; finS = null; finAt = -1; feClose(); renderFin(false).then(() => { $("finPages").scrollTop = 0; });
  const [sx, sy] = S(it.pts[0], ext(), resAt(view.z)), right = innerWidth - dockW() - 70, left = wide() ? 440 : 20;   // keep the hole in sight, left of the log
  if(sx > right || sx < left){ view.cx += (sx - (left + right)/2)*resAt(view.z); changed(); }
  requestAnimationFrame(fitTools); }
function dockHead(it){ $("fdT").textContent = it.label || "Test hole"; $("fdS").textContent = it.field && (it.field.hz || []).length ? fieldSummary(it) : "No soil log yet — click any box on the form to start it"; }
function closeDock(){ if(finOnly == null) return; feClose(); dockReset(); if(curMode() !== "finalize") finView().hidden = true; requestAnimationFrame(fitTools); }
let dockSkip = null;   // a hole whose style panel was asked for (Pin style) — don't re-dock it until another item is picked
function officeSel(){
  if(!document.body.classList.contains("office") || curMode() !== "map"){ if(finOnly != null && curMode() !== "finalize") closeDock(); return; }
  const it = items.find(i => i.id === selId);
  if(dockSkip != null && (!it || it.id !== dockSkip)) dockSkip = null;
  if(isHole(it)){ if(dockSkip === it.id) return; if(finOnly !== it.id) openDock(it.id); else dockHead(it); } else if(finOnly != null) closeDock(); }
$("fdSty").addEventListener("click", () => { dockSkip = finOnly; propsOpenFor = finOnly; closeDock(); renderPanel(); });
$("fdX").addEventListener("click", () => { selId = null; selVtx = -1; renderPanel(); schedule(); closeDock(); });
$("fdRev").addEventListener("click", () => { const id = finOnly; closeDock(); setMode("finalize");
  setTimeout(() => { const cap = [...$("finPages").querySelectorAll(".fincap b")].find(b => b.textContent === ((items.find(i => i.id === id) || {}).label || "")); if(cap) cap.scrollIntoView({block: "start"}); }, 200); });
/* ---- Layers → soil summary by each test hole (screen only) ---- */
function drawSumLabels(e, r){
  if(!$("L_thsum").checked || view.z < 15.5) return;
  ctx.save(); ctx.font = "700 11.5px Figtree, system-ui, sans-serif"; ctx.textBaseline = "middle";
  for(const it of holes()){ const f = it.field; if(!f || !(f.hz || []).length) continue;
    const p = limOf(f, "pswt"), rs = limOf(f, "restrictive"), deep = hzDeep(f);
    const t = [`PSWT ${p.v}`, rs.present ? `restr. ${rs.v}` : "", deep != null ? `${deep}″ deep` : ""].filter(Boolean).join(" · ");
    const x = (it.pts[0][0] - e[0])/r, y = (e[3] - it.pts[0][1])/r + 22, w = ctx.measureText(t).width;
    ctx.fillStyle = "rgba(255,255,255,.92)"; ctx.fillRect(x - w/2 - 5, y - 9, w + 10, 18); ctx.fillStyle = "#2f2419"; ctx.textAlign = "center"; ctx.fillText(t, x, y); }
  ctx.restore(); }
$("L_thsum").addEventListener("change", () => { rememberLayers(); schedule(); });
applyLayout();
