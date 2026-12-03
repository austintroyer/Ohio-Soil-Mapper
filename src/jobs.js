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
const jobName = m => m.client || m.address || "Untitled job";
const jobSub = (m, its) => { const n = (its || []).filter(i => i.type === "pin" && (i.kind || "hole") === "hole").length;
  return [m.address && m.client ? m.address : "", n ? `${n} test hole${n > 1 ? "s" : ""}` : "no test holes yet"].filter(Boolean).join(" · "); };
let jobLastSaved = "";   // what was last written for the open job, so selecting things doesn't count as an edit
function hasContent(){ return items.length || ["client", "address", "appPhone", "parcel"].some(k => meta[k]); }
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
/* ---- the job list (⋯ → My jobs…, or "All jobs" on the Job info screen) ---- */
async function openJobs(){
  await jobsSaveCurrent();
  const list = (await JOBS.all()).filter(r => !r.deleted).sort((a, b) => b.updated - a.updated);
  const when = t => { const d = new Date(t), today = new Date(); return d.toDateString() === today.toDateString() ? d.toLocaleTimeString([], {hour: "numeric", minute: "2-digit"}) : d.toLocaleDateString(); };
  $("jobsBody").innerHTML = list.length ? list.map(r => `<div class="revrow jobrow${r.id === meta.jobId ? " cur" : ""}"><div><b>${esc(r.name)}</b><span class="st">${esc(r.sub || "")} · ${when(r.updated)}${r.id === meta.jobId ? " · open now" : ""}${typeof syncBadge === "function" ? syncBadge(r) : ""}</span></div>` +
      `<button type="button" class="btn sm" data-jo="${esc(r.id)}"${r.id === meta.jobId ? " disabled" : ""}>Open</button><button type="button" class="btn alt sm jdel" data-jd="${esc(r.id)}" aria-label="Delete ${esc(r.name)}">Delete</button></div>`).join("")
    : `<p class="hint">No jobs yet. Start one with New job.</p>`;
  $("jobsDlg").hidden = false; }
$("jobsBody").addEventListener("click", async ev => {
  const o = ev.target.closest("[data-jo]"); if(o){ $("jobsDlg").hidden = true; await openJobRec(o.dataset.jo); return; }
  const d = ev.target.closest("[data-jd]"); if(!d) return; const id = d.dataset.jd, r = await JOBS.get(id); if(!r) return;
  if(!confirm(`Delete the job "${r.name}" and its test holes?${typeof syncSignedIn === "function" && syncSignedIn() ? " It will be removed from your account too." : ""}`)) return;
  await JOBS.put({...r, deleted: true, dirty: true, updated: Date.now(), data: null});   // kept as a "deleted" marker until the account hears about it
  if(id === meta.jobId) startBlankJob();
  if(typeof syncSoon === "function") syncSoon();
  openJobs(); });
$("jobsNew").addEventListener("click", async () => { await jobsSaveCurrent(); $("jobsDlg").hidden = true; startBlankJob(); openJob(true); });
$("jobsClose").addEventListener("click", () => { $("jobsDlg").hidden = true; });
$("jobAll").addEventListener("click", () => { $("jobDlg").hidden = true; openJobs(); });
