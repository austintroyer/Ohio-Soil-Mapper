/* ============================ jobs on this device (offline-first) ============================
   Every job is kept on the phone in its own IndexedDB database ("osm-jobs", never pruned), keyed by meta.jobId.
   The open job is still mirrored in localStorage (KEY-project) for a fast start. Records carry `dirty` + `rev`
   so the account sync (sync.js) can send changed jobs up whenever there's a connection. */
const JOBS = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise(res => { try { const r = indexedDB.open("osm-jobs", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("jobs", {keyPath: "id"});
      r.onsuccess = () => res(r.result); r.onerror = () => res(null); r.onblocked = () => res(null);
    } catch(e){ res(null); } }));
  const tx = async (mode, fn) => { const db = await open(); if(!db) return null;
    return new Promise(res => { try { const t = db.transaction("jobs", mode), s = t.objectStore("jobs"), q = fn(s); let out = null;
      if(q) q.onsuccess = () => { out = q.result; }; t.oncomplete = () => res(out); t.onerror = t.onabort = () => res(null); } catch(e){ res(null); } }); };
  return {
    get: id => tx("readonly", s => s.get(id)),
    all: async () => (await tx("readonly", s => s.getAll())) || [],
    put: rec => tx("readwrite", s => { s.put(rec); return null; }),
    del: id => tx("readwrite", s => { s.delete(id); return null; }),
  };
})();
const jobName = m => m.name || m.client || m.address || "Untitled job";
const jobSub = (m, its) => { const n = (its || []).filter(i => i.type === "pin" && (i.kind || "hole") === "hole").length;
  return [m.address && (m.client || m.name) ? m.address : "", n ? `${n} test hole${n > 1 ? "s" : ""}` : "no test holes yet"].filter(Boolean).join(" · "); };
let jobLastSaved = "";   // what was last written for the open job, so selecting things doesn't count as an edit
function hasContent(){ return items.length || ["name", "client", "address", "appPhone", "parcel"].some(k => meta[k]); }
async function jobsSaveCurrent(){
  if(!hasContent()) return;
  if(!meta.jobId) meta.jobId = Date.now().toString(36);
  const p = projectJSON(), sig = JSON.stringify({meta: p.meta, items: p.items, subject: p.subject});
  if(sig === jobLastSaved) return;
  jobLastSaved = sig;
  const old = await JOBS.get(meta.jobId);
  await JOBS.put({...(old || {}), id: meta.jobId, name: jobName(meta), sub: jobSub(meta, items), updated: Date.now(), data: p, dirty: true, rev: old ? old.rev || 0 : 0, deleted: false});
  if(typeof syncSoon === "function") syncSoon();
}
// the soil map picture ("Add map to report") was saved for the open job: back it up too
async function jobsMarkMap(t){ jobLastSaved = ""; await jobsSaveCurrent(); const r = await JOBS.get(meta.jobId); if(!r) return;
  await JOBS.put({...r, mapAt: t, mapDirty: true}); if(typeof syncSoon === "function") syncSoon(1500); }
function startBlankJob(){
  const before = snap(); items = []; selected.clear(); for(const k of Object.keys(meta)) delete meta[k];
  meta.title = "Soil Evaluation Map"; selId = null; meta.mode = "job"; meta.jobId = Date.now().toString(36); jobLastSaved = "";
  commit(before); undo.length = redo.length = 0; applyMode(); }
async function openJobRec(id){
  await jobsSaveCurrent();
  const r = await JOBS.get(id); if(!r || !r.data) { note("That job isn't on this phone any more"); return; }
  if($("finView") && !$("finView").hidden) closeFin();
  loadProject(r.data); meta.jobId = r.id;
  jobLastSaved = JSON.stringify({meta: r.data.meta, items: r.data.items, subject: r.data.subject});
  applyMode(); if(curMode() === "finalize") openFin();
  note(`Opened ${r.name}`, 2500); }
/* ---- the Jobs page: the app's home screen (user). Lists every job, search by name, New job, Duplicate, Delete.
   Opens when the app starts (the job you were on is first, marked "open now"), and from the Jobs button / ⋯ → My jobs. ---- */
let jobsList = [];
const JICON = {dup: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  del: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>'};
async function openJobs(){
  await jobsSaveCurrent();
  jobsList = (await JOBS.all()).filter(r => !r.deleted && !(typeof ACC !== "undefined" && ACC.user && r.owner && r.owner !== ACC.user.id)).sort((a, b) => b.updated - a.updated);
  const cur = jobsList.findIndex(r => r.id === meta.jobId); if(cur > 0) jobsList.unshift(jobsList.splice(cur, 1)[0]);   // the job you're on comes first
  $("jobsPage").hidden = false; renderJobs();
  if(typeof syncSet === "function") syncSet(syncMsg || ""); }
function renderJobs(){
  const q = $("jobsQ").value.trim().toLowerCase(), words = q.split(/\s+/).filter(Boolean);
  const hay = r => [r.name, r.sub, r.data && r.data.meta && [r.data.meta.name, r.data.meta.address, r.data.meta.address2, r.data.meta.client, r.data.meta.parcel, r.data.meta.county, r.data.meta.township].join(" ")].join(" ").toLowerCase();
  const list = words.length ? jobsList.filter(r => words.every(w => hay(r).includes(w))) : jobsList;
  const when = t => { const d = new Date(t), today = new Date(); return d.toDateString() === today.toDateString() ? "today " + d.toLocaleTimeString([], {hour: "numeric", minute: "2-digit"}) : d.toLocaleDateString(); };
  $("jobsBody").innerHTML = list.length ? list.map(r => { const m = (r.data && r.data.meta) || {};
      const addr = [m.address, m.address2].filter(Boolean).join(", ");
      return `<div class="jobrow jobcard${r.id === meta.jobId ? " cur" : ""}" data-jo="${esc(r.id)}" role="button" tabindex="0">
        <div class="jc"><b>${esc(r.name)}</b>${addr && addr !== r.name ? `<span>${esc(addr)}</span>` : ""}<span class="jm">${esc((r.sub || "").replace(addr + " · ", ""))} · edited ${when(r.updated)}${r.id === meta.jobId ? " · <em>open now</em>" : ""}${typeof syncBadge === "function" ? esc(syncBadge(r)) : ""}</span></div>
        <button type="button" class="jbtn" data-jdup="${esc(r.id)}" aria-label="Duplicate ${esc(r.name)}" title="Duplicate">${JICON.dup}</button>
        <button type="button" class="jbtn del" data-jd="${esc(r.id)}" aria-label="Delete ${esc(r.name)}" title="Delete">${JICON.del}</button></div>`; }).join("")
    : `<p class="jempty">${jobsList.length ? "No job matches “" + esc(q) + "”." : "No jobs yet — tap <b>+ New job</b> to start one."}</p>`;
}
function closeJobs(){ $("jobsPage").hidden = true; }
async function dupJob(id){
  await jobsSaveCurrent();
  const r = await JOBS.get(id); if(!r || !r.data) return;
  const nid = Date.now().toString(36) + Math.random().toString(36).slice(2, 5), data = JSON.parse(JSON.stringify(r.data)), m = data.meta = data.meta || {};
  m.jobId = nid; if(m.name) m.name += " (copy)"; else if(m.client) m.client += " (copy)"; else if(m.address) m.address += " (copy)"; else m.name = "Untitled job (copy)";
  const map = await IDB.get("rmap:" + id, Infinity); if(map) await IDB.put("rmap:" + nid, map);
  await JOBS.put({id: nid, name: jobName(m) === "Untitled job" ? "Untitled job (copy)" : jobName(m), sub: r.sub, updated: Date.now(), data, dirty: true, rev: 0, deleted: false,
    ...(map ? {mapAt: Date.now(), mapDirty: true} : {})});
  if(typeof syncSoon === "function") syncSoon();
  await openJobs(); jobsToast("Duplicated — the copy is marked “(copy)”. Rename it on its Job info screen."); }
function jobsToast(t){ const m = $("jobsMsg"); m.textContent = t; m.hidden = false; clearTimeout(jobsToast.t); jobsToast.t = setTimeout(() => { m.hidden = true; }, 4000); }
async function delJob(id){
  const r = await JOBS.get(id); if(!r) return;
  if(!confirm(`Delete the job "${r.name}" and its test holes?${typeof syncSignedIn === "function" && syncSignedIn() ? " It will be removed from your account too." : ""}`)) return;
  await JOBS.put({...r, deleted: true, dirty: true, updated: Date.now(), data: null});   // kept as a "deleted" marker until the account hears about it
  if(id === meta.jobId) startBlankJob();
  if(typeof syncSoon === "function") syncSoon();
  openJobs(); }
$("jobsBody").addEventListener("click", async ev => {
  const dup = ev.target.closest("[data-jdup]"); if(dup){ ev.stopPropagation(); dupJob(dup.dataset.jdup); return; }
  const d = ev.target.closest("[data-jd]"); if(d){ ev.stopPropagation(); delJob(d.dataset.jd); return; }
  const o = ev.target.closest("[data-jo]"); if(!o) return;
  closeJobs(); if(o.dataset.jo !== meta.jobId) await openJobRec(o.dataset.jo); });
$("jobsBody").addEventListener("keydown", ev => { if(ev.key === "Enter" && ev.target.matches("[data-jo]")) ev.target.click(); });
$("jobsQ").addEventListener("input", renderJobs);
/* New job (user): just the job name, then Start job drops you into the job (Evaluate); the report details go on Job info whenever */
$("jobsNew").addEventListener("click", () => { $("jnIn").value = ""; $("jnDlg").hidden = false; setTimeout(() => $("jnIn").focus(), 30); });
async function jnStart(){ const name = $("jnIn").value.trim() || "Job " + new Date().toLocaleDateString();
  $("jnDlg").hidden = true; await jobsSaveCurrent(); closeJobs(); startBlankJob(); meta.name = name; meta.mode = "evaluate"; jobLastSaved = "";
  applyMode(); touched(); await jobsSaveCurrent(); note(`Started ${name} — Add test hole at each hole; Job info has the report details`, 4500); }
$("jnGo").addEventListener("click", jnStart);
$("jnX").addEventListener("click", () => { $("jnDlg").hidden = true; });
$("jnIn").addEventListener("keydown", ev => { if(ev.key === "Enter"){ ev.preventDefault(); jnStart(); } else if(ev.key === "Escape") $("jnDlg").hidden = true; });
$("jobsAcc").addEventListener("click", () => openAccount());
$("jobAll").addEventListener("click", () => { $("jobDlg").hidden = true; openJobs(); });
for(const id of ["topJobs", "brandJobs"]) $(id).addEventListener("click", openJobs);
