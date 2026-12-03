/* ============================ your past test holes on the map (user, 2026-12-03 — "past evaluations nearby") ============================
   Every test hole with horizons from the evaluator's OTHER jobs (the jobs on this device / in their account) is drawn as a small
   grey dot with its name, in Job info / Evaluate / Review (not on the Soil map, never in a printed map). Tap one: its job, date,
   horizons and limits, and Open job. Layers → "Your past test holes" turns it off. Job info's prep checklist counts the ones
   within a mile. */
let pastHoles = [], pastFor = null;
async function refreshPast(){
  const recs = await JOBS.all(), me = typeof ACC !== "undefined" && ACC.user ? ACC.user.id : null, out = [];
  for(const r of recs){ if(r.deleted || !r.data || r.id === meta.jobId || (me && r.owner && r.owner !== me)) continue;
    const m = r.data.meta || {};
    for(const it of r.data.items || []){ if(it.type !== "pin" || (it.kind || "hole") !== "hole" || !it.field || !(it.field.hz || []).length) continue;
      const [lon, lat] = it.pts[0], p = toMerc(lon, lat);
      out.push({job: r.id, jobName: r.name, label: it.label || "Test hole", lon, lat, p, f: it.field, date: it.field.date || "", no: m.report ? repName(m.report) : "", county: m.county || ""}); } }
  pastHoles = out; pastFor = meta.jobId; if(typeof schedule === "function") schedule(); }
function pastOn(){ return $("L_past").checked && curMode() !== "map"; }
function drawPast(e, r){
  if(pastFor !== meta.jobId){ pastFor = meta.jobId; refreshPast(); }   // another job opened: whose holes are "past" changes
  if(!pastOn() || !pastHoles.length || view.z < 12) return;
  ctx.save(); ctx.font = "700 11.5px Figtree, system-ui, sans-serif"; ctx.textBaseline = "middle";
  for(const h of pastHoles){ const x = (h.p[0] - e[0])/r, y = (e[3] - h.p[1])/r; if(x < -60 || y < -20 || x > W + 60 || y > H + 20) continue;
    ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI*2); ctx.fillStyle = "#5b6068"; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = "#fff"; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI*2); ctx.fillStyle = "#fff"; ctx.fill();
    if(view.z >= 16.5){ const t = `${h.label} · ${h.jobName}`.slice(0, 40), w = ctx.measureText(t).width;
      ctx.fillStyle = "rgba(255,255,255,.88)"; ctx.fillRect(x + 9, y - 8, w + 8, 16); ctx.fillStyle = "#3a3f46"; ctx.fillText(t, x + 13, y); } }
  ctx.restore(); }
function pastAt(px, py){ if(!pastOn() || view.z < 12) return null; const e = ext(), r = resAt(view.z); let best = null, bd = 16;
  for(const h of pastHoles){ const d = Math.hypot((h.p[0] - e[0])/r - px, (e[3] - h.p[1])/r - py); if(d < bd){ bd = d; best = h; } } return best; }
function pastSummary(f){ const up = s => String(s || "").toUpperCase();
  const hz = (f.hz || []).map(z => `${z.hz || "?"} ${z.top}-${z.bot}" ${up(z.tex)}`).join(" · ");
  const lim = ["pswt", "restrictive"].map(k => { try { const l = limOf(f, k); return l.v && !l.blank ? `${k === "pswt" ? "PSWT" : "Restrictive"} ${l.v}` : ""; } catch(e){ return ""; } }).filter(Boolean).join(" · ");
  return {hz, lim}; }
function showPast(h, px, py){ const pop = $("pastPop"), s = pastSummary(h.f); pop.dataset.job = h.job;
  pop.innerHTML = `<b>${esc(h.label)} — ${esc(h.jobName)}</b><span>${esc([h.date, h.county ? h.county + " Co." : "", h.no ? "report " + h.no : ""].filter(Boolean).join(" · "))}</span>` +
    `<span class="pph">${esc(s.hz)}</span>${s.lim ? `<span>${esc(s.lim)}</span>` : ""}<div class="row"><button type="button" class="btn sm" data-pjob="1">Open job</button><button type="button" class="btn alt sm" data-px="1">Close</button></div>`;
  pop.hidden = false; const w = pop.offsetWidth, hg = pop.offsetHeight;
  pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, px - w/2)) + "px"; pop.style.top = (py + 14 + hg < innerHeight - 8 ? py + 14 : Math.max(8, py - 20 - hg)) + "px"; }
$("pastPop").addEventListener("click", async ev => { const pop = $("pastPop");
  if(ev.target.closest("[data-px]")) pop.hidden = true;
  if(ev.target.closest("[data-pjob]")){ pop.hidden = true; const id = pop.dataset.job; if(confirm("Open that job? This one is saved.")) await openJobRec(id); } });
$("map").addEventListener("pointerdown", () => { $("pastPop").hidden = true; });
$("L_past").addEventListener("change", () => { rememberLayers(); schedule(); });
function pastWithin(miles){ const anchor = holes()[0] ? toLL(...holes()[0].pts[0]) : selected.size ? toLL(...[...selected.values()][0].c) : null; if(!anchor) return null;
  const [lo, la] = anchor, R = 3958.8, rad = Math.PI/180;
  return pastHoles.filter(h => 2*R*Math.asin(Math.sqrt(Math.sin((h.lat - la)*rad/2)**2 + Math.cos(la*rad)*Math.cos(h.lat*rad)*Math.sin((h.lon - lo)*rad/2)**2)) <= miles); }
