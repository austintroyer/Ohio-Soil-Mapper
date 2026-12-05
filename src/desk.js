/* ============================ the computer (office) layout, like Emlid Flow 360 (user, 2026-12-03) ============================
   Inside a job: a full-width top bar (logo, "All jobs › job name", status, the Job info · Map · Review tabs, the drawing tools,
   settings, ⋯), the item list down the left, the map in the middle and the job's details down the right (a test hole's soil log
   takes that place when one is clicked — office.js). The Jobs page gets a left sidebar (All jobs, Contacts, Settings, account) and
   a grid of job cards with a small drawn map of each job (property lines, roads with names, the job's test holes, lines and areas)
   or a table. Field layout (phones, tablets) is untouched. */
var TB_HOME = null, oRightT = 0, thumbT = 0;   // var: office.js calls in before this file has run
function deskLayout(){ if(!TB_HOME) return; const off = document.body.classList.contains("office"), tb = $("toolbar");
  if(!TB_HOME.parent){ TB_HOME.parent = tb.parentNode; TB_HOME.next = tb.nextSibling; }
  if(off && tb.parentNode !== $("oCenter")){ $("oCenter").append(tb); tb.style.left = ""; tb.style.top = ""; }
  if(!off && tb.parentNode !== TB_HOME.parent) TB_HOME.parent.insertBefore(tb, TB_HOME.next);
  deskRender(); }
function deskRender(){ if(!document.body.classList.contains("office")) return;
  $("oJob").textContent = jobName(meta); const st = jobStatus(meta), s = $("oStat"); s.textContent = st.label; s.className = "jst" + (st.done ? " done" : "");
  $("oSync").textContent = typeof syncMsg !== "undefined" ? syncMsg : "";
  for(const b of $("oTop").querySelectorAll("[data-mode]")) b.setAttribute("aria-selected", b.dataset.mode === curMode());
  renderORight(); }
function renderORight(){ cancelAnimationFrame(oRightT); oRightT = requestAnimationFrame(() => {
  const P = $("oRight"), show = document.body.classList.contains("office") && curMode() === "map" && finOnly == null && $("jobsPage").hidden;
  P.hidden = !show; document.body.classList.toggle("orighton", show); if(!show) return;
  const m = meta, rp = m.report, row = (k, v) => v ? `<div class="orow"><span>${k}</span><b>${esc(v)}</b></div>` : "";
  const hs = holes(), nLog = hs.filter(h => h.field && (h.field.hz || []).length).length;
  let h = `<div class="orhead"><h2>${esc(jobName(m))}</h2><button type="button" class="btn alt sm" data-or="job">Edit job info</button></div>`;
  h += `<section><h3>Property</h3>${row("Address", [m.address, m.address2].filter(Boolean).join(", "))}${row("Parcel #", m.parcel)}${row("County", m.county)}${row("Township", m.township)}` +
    (m.address || m.parcel ? "" : `<p class="hint">No parcel yet — Edit job info → Find parcel.</p>`) + `</section>`;
  h += `<section><h3>Applicant</h3>${row("Name", m.client)}${row("Mailing", [m.appAddr, m.appAddr2].filter(Boolean).join(", "))}${row("Phone", m.appPhone)}` + (m.client ? "" : `<p class="hint">Not filled in yet.</p>`) + `</section>`;
  h += `<section><h3>Test holes</h3>${row("Logged", hs.length ? `${nLog} of ${hs.length}` : "")}` + (hs.length ? `<p class="hint">Click a test hole to open its soil log here.</p>` : `<p class="hint">None yet — Add pin (type Test hole), or Import report.</p>`) + `</section>`;
  h += `<section><h3>Report</h3>` + (rp && rp.state === "signed" ? `${row("Signed", fmtDate(rp.at))}<div class="row"><button type="button" class="btn sm" data-or="dl">Download PDF</button><button type="button" class="btn alt sm" data-or="docs">Documents</button></div>`
    : `<p class="hint">Not signed yet. Review → Sign &amp; finalize.</p><div class="row"><button type="button" class="btn alt sm" data-or="review">Go to Review</button><button type="button" class="btn alt sm" data-or="docs">Documents</button></div>`) + `</section>`;
  P.innerHTML = h; requestAnimationFrame(fitTools); }); }
$("oRight").addEventListener("click", ev => { const b = ev.target.closest("[data-or]"); if(!b) return; const a = b.dataset.or;
  if(a === "job") openJob(false); if(a === "dl") downloadSigned(meta.report.rev); if(a === "docs") openDocs(); if(a === "review") setMode("finalize"); });
$("oTop").addEventListener("click", ev => { const b = ev.target.closest("button[data-mode]"); if(b){ hidePinMenu(); setMode(b.dataset.mode); } });
$("oAll").addEventListener("click", openJobs);
$("oJob").addEventListener("click", openRename); $("oJob").title = "Rename job";
$("oSet").addEventListener("click", openSettings);
$("oMenu").addEventListener("click", openFileMenu);
/* ---- Jobs page: sidebar, grid of cards with a drawn map, or a table ---- */
let jobsViewMode = (() => { try { return localStorage.getItem(KEY + "-jobsview") || "grid"; } catch(e){ return "grid"; } })();
function jobsDeskOn(){ return document.body.classList.contains("office") || innerWidth >= 820; }   // computers and tablets: Grid / List (user)
$("jobsView").addEventListener("click", ev => { const b = ev.target.closest("button[data-v]"); if(!b) return; jobsViewMode = b.dataset.v; try { localStorage.setItem(KEY + "-jobsview", jobsViewMode); } catch(e){} renderJobs(); });
/* the sidebar shows where you are (user): Settings or Contacts while that drawer is open, else All jobs; any item closes the open drawer first */
function jsCloseDrawers(){ if(!$("ceDlg").hidden) $("ceX").click(); if(!$("ctDlg").hidden) $("ctX").click(); if(!$("profDlg").hidden) $("profClose").click();
  for(const d of document.querySelectorAll(".dlg:not(.side)")) if(!d.hidden && d.id !== "jobDlg") d.hidden = true; }
function jsNavSync(){ const at = !$("profDlg").hidden ? "jsSet" : !$("ctDlg").hidden || !$("ceDlg").hidden ? "jsCt" : !$("jmDlg").hidden ? "jsMap" : "jsAll";
  for(const id of ["jsAll", "jsMap", "jsCt", "jsSet"]){ $(id).classList.toggle("on", id === at); if(id === at) $(id).setAttribute("aria-current", "page"); else $(id).removeAttribute("aria-current"); } }
$("jsAll").addEventListener("click", () => { jsCloseDrawers(); $("jobsQ").value = ""; jobsFilter = "all"; renderJobs(); });
$("jsCt").addEventListener("click", () => { if(!$("ctDlg").hidden){ ctOpenId = null; renderContacts(); return; } jsCloseDrawers(); openContacts(); });   // Clients again = back to the list
$("jsSet").addEventListener("click", () => { if(!$("profDlg").hidden){ openSettings(); return; } jsCloseDrawers(); openSettings(); });   // Settings again = back to the top
{ const mo = new MutationObserver(jsNavSync); for(const id of ["profDlg", "ctDlg", "ceDlg", "jmDlg"]) mo.observe($(id), {attributes: true, attributeFilter: ["hidden"]}); }
$("jsAcc").addEventListener("click", ev => { if(ev.target.closest("button") || (typeof ACC !== "undefined" && ACC.user)) openAccount(); });   // your name opens Settings → Account (user, 2026-12-04)
$("jsAcc").addEventListener("keydown", ev => { if((ev.key === "Enter" || ev.key === " ") && typeof ACC !== "undefined" && ACC.user){ ev.preventDefault(); openAccount(); } });
function jsAccRender(){ const el = $("jsAcc"); if(!el) return; const u = typeof ACC !== "undefined" && ACC.user;
  el.classList.toggle("tap", !!u); if(u){ el.setAttribute("role", "button"); el.tabIndex = 0; el.setAttribute("aria-label", "Account settings"); el.title = "Account settings"; } else { el.removeAttribute("role"); el.removeAttribute("tabindex"); el.removeAttribute("aria-label"); el.removeAttribute("title"); }
  el.innerHTML = u ? `<span class="jsav">${esc((u.email || "?").charAt(0).toUpperCase())}</span><div><b>${esc(profile.name || u.email || "")}</b><span>${esc(u.email || "")}</span><span>${esc(typeof syncMsg !== "undefined" ? syncMsg : "")}</span></div>`
    : `<button type="button" class="btn alt sm">Sign in</button><span class="hint">to back up your jobs</span>`; }
/* the small map on a job card: drawn from the job's own data + the parcel and road lines this device loaded for it (kept on the job record) */
function jobBox(data){ const ll = []; for(const f of data.subject || []) for(const r of f.rings) ll.push(...r);
  for(const it of data.items || []) ll.push(...(it.pts || []));
  if(!ll.length) return null; const pts = ll.map(p => toMerc(p[0], p[1])); let b = [Infinity, Infinity, -Infinity, -Infinity];
  for(const [x, y] of pts){ if(x < b[0]) b[0] = x; if(y < b[1]) b[1] = y; if(x > b[2]) b[2] = x; if(y > b[3]) b[3] = y; } return b; }
const TW = 480, TH = 200;
function thumbFrame(b){ const cx = (b[0] + b[2])/2, cy = (b[1] + b[3])/2, w = Math.max(b[2] - b[0], 160), h = Math.max(b[3] - b[1], 70), s = Math.max(w/TW, h/TH)*2.6;   // room for the neighbours and roads around it
  return {x0: cx - TW*s/2, y1: cy + TH*s/2, s, box: [cx - TW*s/2, cy - TH*s/2, cx + TW*s/2, cy + TH*s/2]}; }
const tp = (F, p) => `${((p[0] - F.x0)/F.s).toFixed(1)},${((F.y1 - p[1])/F.s).toFixed(1)}`;
/* made while the job is open: neighbour parcel lines and roads (with names) around the site → kept on this device's job record */
function thumbBase(){ const data = {subject: [...selected.values()].map(f => ({rings: f.rings.map(r => r.map(p => toLL(...p)))})), items: items.map(it => ({pts: it.pts.map(p => toLL(...p))}))};
  const b = jobBox(data); if(!b) return null; const F = thumbFrame(b), inb = bb => bb[2] >= F.box[0] && bb[0] <= F.box[2] && bb[3] >= F.box[1] && bb[1] <= F.box[3];
  const parcels = [], roads = []; let n = 0;
  for(const f of store.parcels.values()){ if(selected.has(f.id) || !inb(f.bb)) continue; for(const r of f.rings) parcels.push(r.map(p => tp(F, p)).join(" ")); if(++n > 300) break; }
  for(const f of store.roads.values()){ if(!inb(f.bb)) continue; for(const p of f.paths) roads.push({d: p.map(q => tp(F, q)).join(" "), name: f.name || ""}); }
  if(!parcels.length && !roads.length) return null;
  return {F: {x0: F.x0, y1: F.y1, s: F.s}, parcels, roads}; }
function jobThumb(r){ const data = r.data || {}, b = jobBox(data);
  if(!b) return `<div class="jthumb empty"><span>No parcel or test holes yet</span></div>`;
  const base = r.thumb && r.thumb.F ? r.thumb : null, F = base ? base.F : thumbFrame(b), P = ll => tp(F, toMerc(ll[0], ll[1]));
  let s = `<svg viewBox="0 0 ${TW} ${TH}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="${TW}" height="${TH}" fill="#eef0eb"/>`;
  if(base){ for(const d of base.parcels) s += `<polygon points="${d}" fill="none" stroke="#c7cbc2" stroke-width="1"/>`;
    for(const rd of base.roads) s += `<polyline points="${rd.d}" fill="none" stroke="#b9bdb5" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><polyline points="${rd.d}" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
    const named = new Set(); for(const rd of base.roads){ if(!rd.name || named.has(rd.name)) continue; const p = rd.d.split(" ").map(q => q.split(",").map(Number)); let best = null, bl = 0;
      for(let i = 0; i < p.length - 1; i++){ const l = Math.hypot(p[i+1][0] - p[i][0], p[i+1][1] - p[i][1]), mx = (p[i][0] + p[i+1][0])/2, my = (p[i][1] + p[i+1][1])/2; if(l > bl && mx > 30 && mx < TW - 30 && my > 10 && my < TH - 10){ bl = l; best = [p[i], p[i+1]]; } }
      if(!best || bl < 60) continue; named.add(rd.name); let a = Math.atan2(best[1][1] - best[0][1], best[1][0] - best[0][0])*180/Math.PI; if(a > 90) a -= 180; if(a < -90) a += 180;
      const mx = (best[0][0] + best[1][0])/2, my = (best[0][1] + best[1][1])/2;
      s += `<text x="${mx.toFixed(1)}" y="${my.toFixed(1)}" transform="rotate(${a.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)})" text-anchor="middle" dominant-baseline="central" font-size="10" font-weight="700" fill="#6b6f68" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(rd.name)}</text>`; } }
  for(const f of data.subject || []) for(const ring of f.rings) s += `<polygon points="${ring.map(P).join(" ")}" fill="rgba(255,43,214,.06)" stroke="${SUBJECT}" stroke-width="2.2"/>`;
  for(const it of data.items || []){ const col = esc((it.style && it.style.color) || "#2f2419"), pts = (it.pts || []).map(P);
    if(closedType(it.type)) s += `<polygon points="${pts.join(" ")}" fill="${col}" fill-opacity=".18" stroke="${col}" stroke-width="1.6"/>`;
    else if(it.type === "line" || it.type === "dim") s += `<polyline points="${pts.join(" ")}" fill="none" stroke="${col}" stroke-width="1.6"/>`; }
  for(const it of data.items || []){ if(it.type !== "pin" && it.type !== "well") continue; const [x, y] = P(it.pts[0]).split(",").map(Number), hole = it.type === "pin" && (it.kind || "hole") === "hole";
    const col = hole ? "#ff3ea5" : it.type === "well" ? "#1d6fe8" : esc((it.style && it.style.color) || "#0a84ff");
    s += `<circle cx="${x}" cy="${y}" r="4.5" fill="${col}" stroke="#fff" stroke-width="1.5"/>`;
    if(hole && it.label) s += `<text x="${x + 7}" y="${y}" dominant-baseline="central" font-size="10" font-weight="800" fill="#2f2419" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(it.label)}</text>`; }
  return `<div class="jthumb">${s}</svg></div>`; }
async function saveThumb(){ if(!meta.jobId || !store.parcels.size) return; const t = thumbBase(); if(!t) return;
  const r = await JOBS.get(meta.jobId); if(r && JSON.stringify(r.thumb) !== JSON.stringify(t)) await JOBS.put({...r, thumb: t}); }
function thumbSoon(){ clearTimeout(thumbT); thumbT = setTimeout(saveThumb, 2500); }
/* on the Job info tab the job's fields are always there, on every device (user) — whenever whatever covered them closes, they come back
   (phones only hide them while you pick parcels on the map) */
function jobColumn(){ if(curMode() !== "job" || !$("jobsPage").hidden || !$("jobDlg").hidden || (ppPhone && !wideJob())) return;
  if([...document.querySelectorAll(".dlg:not(.side)")].some(d => !d.hidden)) return; openJob(false); }
{ const mo = new MutationObserver(() => setTimeout(jobColumn, 120));   /* a moment's wait: a screen that replaces Job info may still be opening */ for(const d of document.querySelectorAll(".dlg, #jobsPage")) mo.observe(d, {attributes: true, attributeFilter: ["hidden"]}); }
TB_HOME = {parent: null, next: null}; deskLayout();
setTimeout(jobColumn, 300);
