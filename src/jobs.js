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
/* Saves run one at a time, and never record an older account version number than the backup last saw: a save that read the job
   while a backup was on its way could otherwise put back the old number, and the next backup would then take the account's older
   copy as "newer from another device" and undo what was just done — e.g. a parcel click (user, 2026-12-03) */
var jobRevSeen = {}, jobSaveQ = Promise.resolve();
function jobsSaveCurrent(){ const run = () => jobsSaveNow(); return jobSaveQ = jobSaveQ.then(run, run); }
async function jobsSaveNow(){
  if(!hasContent()) return;
  if(!meta.jobId) meta.jobId = Date.now().toString(36);
  const p = projectJSON(), sig = JSON.stringify({meta: p.meta, items: p.items, subject: p.subject});
  if(sig === jobLastSaved) return;
  jobLastSaved = sig;
  const old = await JOBS.get(meta.jobId);
  await JOBS.put({...(old || {}), id: meta.jobId, name: jobName(meta), sub: jobSub(meta, items), updated: Date.now(), data: p, dirty: true, rev: Math.max(old ? old.rev || 0 : 0, jobRevSeen[meta.jobId] || 0), deleted: false});
  if(typeof syncSoon === "function") syncSoon();
  if(typeof thumbSoon === "function") thumbSoon();
}
// the soil map picture ("Add map to report") was saved for the open job: back it up too
async function jobsMarkMap(t){ jobLastSaved = ""; await jobsSaveCurrent(); const r = await JOBS.get(meta.jobId); if(!r) return;
  await JOBS.put({...r, mapAt: t, mapDirty: true}); if(typeof syncSoon === "function") syncSoon(1500); }
function startBlankJob(){
  const before = snap(); items = []; selected.clear(); clearSearchBox(); for(const k of Object.keys(meta)) delete meta[k];
  meta.title = "Soil Evaluation Map"; selId = null; meta.mode = "job"; meta.jobId = Date.now().toString(36); jobLastSaved = "";
  commit(before); undo.length = redo.length = 0; applyMode(); }
async function openJobRec(id){
  await jobsSaveCurrent();
  const r = await JOBS.get(id); if(!r || !r.data) { note("That job isn't on this phone any more"); return; }
  if($("finView") && !$("finView").hidden) closeFin();
  loadProject(r.data); meta.jobId = r.id; clearSearchBox();
  jobLastSaved = JSON.stringify({meta: r.data.meta, items: r.data.items, subject: r.data.subject});
  if(tidyMeta(meta)){ jobLastSaved = ""; touched(); }
  if(meta.report && meta.report.state === "signed") meta.mode = "finalize";   // a completed job opens on Review: Re-sign, Download, Email (user, 2026-12-04)
  applyMode(); if(curMode() === "finalize") openFin();
  if(curMode() === "job" && document.body.classList.contains("office")) openJob(false); else if(document.body.classList.contains("office")) $("jobDlg").hidden = true;
  note(`Opened ${r.name}`, 2500); }
/* ---- the Jobs page: the app's home screen (user). Lists every job, search by name, New job, Duplicate, Delete.
   Opens when the app starts (the job you were on is first, marked "open now"), and from the Jobs button / ⋯ → My jobs. ---- */
let jobsList = [];
const JICON = {rep: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v8" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M14 3v4h4M6 3v18h7" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 10h5M9 14h3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="18" cy="18" r="5.2" fill="#1d8a3e"/><path d="M15.6 18.1l1.6 1.6 3.1-3.3" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>', more: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="19" cy="12" r="2" fill="currentColor"/></svg>', dup: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  del: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>'};
async function openJobs(){
  await jobsSaveCurrent();
  jobsList = (await JOBS.all()).filter(r => !r.deleted && !(typeof ACC !== "undefined" && ACC.user && r.owner && r.owner !== ACC.user.id)).sort((a, b) => b.updated - a.updated);
  const cur = jobsList.findIndex(r => r.id === meta.jobId); if(cur > 0) jobsList.unshift(jobsList.splice(cur, 1)[0]);   // the job you're on comes first
  ppPhone = false; $("jobDlg").hidden = true;   // nothing of the job stays on top of the Jobs page
  $("jobsPage").hidden = false; document.body.classList.add("jobsopen"); syncPPBar(); renderJobs(); if(typeof jsAccRender === "function") jsAccRender(); if(typeof renderORight === "function") renderORight();
  if(typeof syncSet === "function") syncSet(syncMsg || ""); }
/* status (user): In progress until the report is signed, then Completed */
let jobsFilter = (() => { try { const f = localStorage.getItem(KEY + "-jobsfilter") || "all"; return f === "visits" ? "all" : f; } catch(e){ return "all"; } })();
const recMeta = r => { const m = {...((r.data && r.data.meta) || {})}; tidyMeta(m); return m; };   // shown tidied (normal capitals, phone punctuated)
function renderJobs(){ jmClose();
  const q = $("jobsQ").value.trim().toLowerCase(), words = q.split(/\s+/).filter(Boolean);
  const hay = r => { const m = recMeta(r), rp = m.report; return [r.name, r.sub, m.name, m.address, m.address2, m.client, m.parcel, m.county, m.township, m.appPhone, String(m.appPhone || "").replace(/\D/g, ""), m.note].join(" ").toLowerCase(); };
  const found = words.length ? jobsList.filter(r => words.every(w => hay(r).includes(w))) : jobsList;
  const nDone = found.filter(r => jobStatus(recMeta(r)).done).length;
  for(const b of $("jobsFilt").querySelectorAll("button[data-f]")){ const f = b.dataset.f; b.setAttribute("aria-pressed", f === jobsFilter);
    b.querySelector("span").textContent = f === "all" ? found.length : f === "done" ? nDone : found.length - nDone; }
  const list = jobsFilter === "all" ? found : found.filter(r => jobStatus(recMeta(r)).done === (jobsFilter === "done"));
  const when = t => { const d = new Date(t), today = new Date(); return d.toDateString() === today.toDateString() ? "today " + d.toLocaleTimeString([], {hour: "numeric", minute: "2-digit"}) : d.toLocaleDateString(); };
  const today = "", desk = typeof jobsDeskOn === "function" && jobsDeskOn(), table = desk && jobsViewMode === "table";
  for(const b of $("jobsView").querySelectorAll("button")) b.setAttribute("aria-pressed", b.dataset.v === (table ? "table" : "grid"));
  $("jobsBody").classList.toggle("jgrid", desk && !table); $("jobsBody").classList.toggle("jtab", table);
  if(table && list.length){ $("jobsBody").innerHTML = today + `<table class="jtable"><thead><tr><th>Job</th><th>Property</th><th>County</th><th>Status</th><th>Edited</th><th></th></tr></thead><tbody>${list.map(r => { const m = recMeta(r), st = jobStatus(m);
      return `<tr data-jo="${esc(r.id)}" class="${r.id === meta.jobId ? "cur" : ""}" tabindex="0"><td><b>${esc(ncAddr(r.name))}</b>${m.client && m.client !== r.name ? `<span>${esc(m.client)}</span>` : ""}</td><td>${esc([m.address, m.address2].filter(Boolean).join(", "))}</td><td>${esc(m.county || "")}</td>` +
        `<td><i class="jst${st.done ? " done" : ""}">${esc(st.label)}</i></td><td>${when(r.updated)}</td>` +
        `<td class="jact">${st.done ? `<button type="button" class="jbtn jrep" data-jrep="${esc(r.id)}" aria-label="Signed report for ${esc(r.name)}" title="Signed report">${JICON.rep}</button>` : ""}<button type="button" class="jbtn" data-jm="${esc(r.id)}" aria-label="More for ${esc(r.name)}" aria-haspopup="menu" title="More">${JICON.more}</button></td></tr>`; }).join("")}</tbody></table>`; return; }
  $("jobsBody").innerHTML = today + (list.length ? list.map(r => { const m = recMeta(r);
      const addr = [m.address, m.address2].filter(Boolean).join(", "), phone = m.quick && m.appPhone ? m.appPhone : "";
      /* the card says the street, the city and the county — not the state and ZIP (user, 2026-12-04) */
      const city = String(m.address2 || "").split(",")[0].replace(/\s+(OH|Ohio)\b.*$/i, "").replace(/\s*\d{5}(-\d{4})?\s*$/, "").trim();
      const cty = m.county ? (/county$/i.test(m.county) ? m.county : m.county + " County") : "", place = [[m.address, city].filter(Boolean).join(", "), cty].filter(Boolean).join(" · ");
      const st = jobStatus(m);
      return `<div class="jobrow jobcard${r.id === meta.jobId ? " cur" : ""}" data-jo="${esc(r.id)}" role="button" tabindex="0">${desk ? jobThumb(r) : ""}
        <div class="jc"><div class="jt"><b>${esc(ncAddr(r.name))}</b><i class="jst${st.done ? " done" : ""}">${esc(st.label)}</i></div>${phone || m.note ? `<span>${phone ? `<a class="jtel" href="tel:${esc(phone.replace(/[^\d+]/g, ""))}">${esc(phone)}</a>${m.note ? " · " : ""}` : ""}${esc(m.note || "")}</span>` : ""}${place && addr !== r.name ? `<span class="jplace">${esc(place)}</span>` : cty ? `<span class="jplace">${esc(cty)}</span>` : ""}<span class="jm">${esc(ncAddr(r.sub || "").replace(addr + " · ", "").replace((m.address || "\u0000") + " · ", ""))} · edited ${when(r.updated)}${r.id === meta.jobId ? " · <em>open now</em>" : ""}${typeof syncBadge === "function" ? esc(syncBadge(r)) : ""}</span></div>
        <div class="jacts">${st.done ? `<button type="button" class="jbtn jrep" data-jrep="${esc(r.id)}" aria-label="Signed report for ${esc(r.name)}" title="Signed report">${JICON.rep}</button>` : ""}<button type="button" class="jbtn" data-jm="${esc(r.id)}" aria-label="More for ${esc(r.name)}" aria-haspopup="menu" title="More">${JICON.more}</button></div></div>`; }).join("")
    : `<p class="jempty">${!jobsList.length ? "No jobs yet — tap <b>+ New job</b> to start one." : words.length && !found.length ? "No job matches “" + esc(q) + "”." : jobsFilter === "done" ? "No completed jobs" + (words.length ? " match “" + esc(q) + "”" : " yet — a job is completed once its report is signed") + "." : "No jobs in progress" + (words.length ? " match “" + esc(q) + "”" : "") + "."}</p>`);
}
$("jobsFilt").addEventListener("click", ev => { const b = ev.target.closest("button[data-f]"); if(!b) return; jobsFilter = b.dataset.f;
  try { localStorage.setItem(KEY + "-jobsfilter", jobsFilter); } catch(e){} renderJobs(); });
function closeJobs(){ jmClose(); $("jobsPage").hidden = true; document.body.classList.remove("jobsopen"); syncPPBar(); if(typeof deskRender === "function") deskRender(); }
async function dupJob(id){
  await jobsSaveCurrent();
  const r = await JOBS.get(id); if(!r || !r.data) return;
  const nid = Date.now().toString(36) + Math.random().toString(36).slice(2, 5), data = JSON.parse(JSON.stringify(r.data)), m = data.meta = data.meta || {};
  m.jobId = nid; delete m.report; delete m.sent; delete m.docs;   // the copy is a new, unsigned job (its files stay with the original)
  if(m.name) m.name += " (copy)"; else if(m.client) m.client += " (copy)"; else if(m.address) m.address += " (copy)"; else m.name = "Untitled job (copy)";
  const map = await IDB.get("rmap:" + id, Infinity); if(map) await IDB.put("rmap:" + nid, map);
  await JOBS.put({id: nid, name: jobName(m) === "Untitled job" ? "Untitled job (copy)" : jobName(m), sub: r.sub, updated: Date.now(), data, dirty: true, rev: 0, deleted: false,
    ...(map ? {mapAt: Date.now(), mapDirty: true} : {})});
  if(typeof syncSoon === "function") syncSoon();
  await openJobs(); jobsToast("Duplicated — the copy is marked “(copy)”. Rename it from its ⋯ button."); }
function jobsToast(t){ const m = $("jobsMsg"); m.textContent = t; m.hidden = false; clearTimeout(jobsToast.t); jobsToast.t = setTimeout(() => { m.hidden = true; }, 4000); }
/* Jobs page (user, 2026-12-04): each job has one ⋯ button (no separate Duplicate / Delete buttons) opening a small menu — (View report when completed), Rename, Documents, Duplicate,
   Delete. Delete asks first, inside the same small menu. */
async function delWarn(id){ const r = await JOBS.get(id); if(!r) return ""; const rp = r.data && r.data.meta && r.data.meta.report;
  return `Its test holes${rp ? " and signed report" : ""} will be deleted too${typeof syncSignedIn === "function" && syncSignedIn() ? ", and from your account" : ""}. This can't be undone.`; }
async function delJob(id){
  const r = await JOBS.get(id); if(!r) return;
  const rp = r.data && r.data.meta && r.data.meta.report;
  if(rp) for(let v = 1; v <= (rp.rev || 1) + 1; v++) IDB.del(`rpt:${id}:${v}`);
  for(const d of (r.data && r.data.meta && r.data.meta.docs) || []) IDB.del(`doc:${id}:${d.id}`);
  if(typeof offDrop === "function") offDrop(id);
  await JOBS.put({...r, deleted: true, dirty: true, updated: Date.now(), data: null});   // kept as a "deleted" marker until the account hears about it
  if(id === meta.jobId) startBlankJob();
  if(typeof syncSoon === "function") syncSoon();
  await openJobs(); jobsToast(`Deleted “${r.name}”.`); }
let jmId = null;
function jmClose(){ const m = $("jobMenu"); if(m) m.hidden = true; jmId = null; }
function jmPlace(btn){ const m = $("jobMenu"), b = btn.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, b.right - w)) + "px";
  m.style.top = (b.bottom + 4 + h <= innerHeight - 8 ? b.bottom + 4 : Math.max(8, b.top - h - 4)) + "px"; }
function jmOpen(btn){ const id = btn.dataset.jm; if(jmId === id && !$("jobMenu").hidden){ jmClose(); return; } jmId = id; jmBtn = btn; const m = $("jobMenu");
  const rec = jobsList.find(r => r.id === id), done = !!(rec && jobStatus(recMeta(rec)).done);   // completed: View report, same as the green-check button (user)
  m.innerHTML = (done ? `<button type="button" role="menuitem" data-a="report">View report</button>` : "") + `<button type="button" role="menuitem" data-a="rename">Rename</button><button type="button" role="menuitem" data-a="docs">Documents</button><button type="button" role="menuitem" data-a="dup">Duplicate</button><button type="button" role="menuitem" class="del" data-a="del">Delete…</button>`;
  m.hidden = false; jmPlace(btn); }
let jmBtn = null;
$("jobMenu").addEventListener("click", async ev => { ev.stopPropagation(); const b = ev.target.closest("button[data-a]"); if(!b || !jmId) return; const id = jmId, a = b.dataset.a;
  if(a === "rename"){ jmClose(); renameJob(id); }
  else if(a === "report"){ jmClose(); openJobReport(id); }
  else if(a === "docs"){ jmClose();   // the job's Documents, straight from the Jobs page (user, 2026-12-04); that job becomes the open one
    if(id !== meta.jobId){ await openJobRec(id); $("jobDlg").hidden = true; renderJobs(); }
    await openDocs(); }
  else if(a === "dup"){ jmClose(); dupJob(id); }
  else if(a === "del"){ jmClose(); const r = await JOBS.get(id);   // a big box in the middle of the screen asks first (user, 2026-12-04)
    $("jdT").textContent = `Delete “${r ? r.name : "this job"}”?`; $("jdS").textContent = await delWarn(id); $("jobDelDlg").dataset.id = id; $("jobDelDlg").hidden = false; } });
$("jobDelDlg").addEventListener("click", ev => { const d = $("jobDelDlg"), b = ev.target.closest("[data-a]");
  if(ev.target === d || (b && b.dataset.a === "no")){ d.hidden = true; return; }
  if(b && b.dataset.a === "yes"){ d.hidden = true; delJob(d.dataset.id); } });
document.addEventListener("keydown", ev => { if(ev.key === "Escape" && !$("jobDelDlg").hidden) $("jobDelDlg").hidden = true; });
document.addEventListener("pointerdown", ev => { const m = $("jobMenu"); if(m && !m.hidden && !m.contains(ev.target) && !ev.target.closest("[data-jm]")) jmClose(); });
document.addEventListener("keydown", ev => { if(ev.key === "Escape" && !$("jobMenu").hidden) jmClose(); });
$("jobsBody").addEventListener("scroll", jmClose, true);
$("jobsBody").addEventListener("click", async ev => {
  if(ev.target.closest("a[href]")) return;   // tap-to-call on a card
  const mb = ev.target.closest("[data-jm]"); if(mb){ ev.stopPropagation(); jmOpen(mb); return; }
  const rb = ev.target.closest("[data-jrep]"); if(rb){ ev.stopPropagation(); openJobReport(rb.dataset.jrep); return; }
  const o = ev.target.closest("[data-jo]"); if(!o) return;
  closeJobs(); if(o.dataset.jo !== meta.jobId) await openJobRec(o.dataset.jo);
  else if(meta.report && meta.report.state === "signed" && curMode() !== "finalize") setMode("finalize"); });   // a completed job always opens on Review (user)
$("jobsBody").addEventListener("keydown", ev => { if(ev.key === "Enter" && ev.target.matches("[data-jo]")) ev.target.click(); });
$("jobsQ").addEventListener("input", renderJobs);
/* Quick job (user): a call on the road — name, phone, address, note; saved straight to the list without opening it */
function qjOpen(){ for(const id of ["qjName", "qjPhone", "qjAddr", "qjNote"]) $(id).value = ""; $("qjMsg").hidden = true; $("qjDlg").hidden = false; setTimeout(() => $("qjName").focus(), 30); }
function qjParse(t){   // a pasted text message: pull out a phone number and an address line; the rest goes in the note
  const out = {}, lines = String(t || "").split(/\n+/).map(s => s.trim()).filter(Boolean), rest = [];
  for(const l of lines){ const ph = l.match(/(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/);
    if(ph && !out.phone){ out.phone = ph[0].trim(); const left = l.replace(ph[0], "").replace(/^[\s,:;-]+|[\s,:;-]+$/g, ""); if(left) rest.push(left); continue; }
    const ad = l.match(/\b\d{1,6}\s+[A-Za-z0-9 .'-]+?\b(rd|road|st|street|ave|avenue|dr|drive|ln|lane|pike|hwy|highway|ct|court|blvd|way|cir|circle|twp|tr|cr|sr|us|route|pl|place|pkwy|run|trl|trail)\b[^\n]*/i);
    if(ad && !out.addr){ out.addr = ad[0].trim(); const left = l.replace(ad[0], "").replace(/^[\s,:;-]+|[\s,:;-]+$/g, ""); if(left) rest.push(left); continue; }
    rest.push(l); }
  if(rest.length) out.note = rest.join(" "); return out; }
$("qjPaste").addEventListener("click", async () => { let t = ""; try { t = await navigator.clipboard.readText(); } catch(e){}
  if(!t){ $("qjMsg").hidden = false; $("qjMsg").textContent = "Nothing to paste — copy the text message first (or long-press a box and Paste)."; return; }
  const p = qjParse(t); if(p.phone && !$("qjPhone").value) $("qjPhone").value = fmtPhone(p.phone); if(p.addr && !$("qjAddr").value) $("qjAddr").value = p.addr;
  if(p.note) $("qjNote").value = [$("qjNote").value, p.note].filter(Boolean).join(" ");
  $("qjMsg").hidden = false; $("qjMsg").textContent = p.phone || p.addr ? "Filled in from the text — check it." : "Couldn't find a phone number or address in it — it went in the note."; });
async function qjSave(){
  const name = $("qjName").value.trim(), phone = fmtPhone($("qjPhone").value), addr = $("qjAddr").value.trim(), note = $("qjNote").value.trim();
  if(!name && !phone && !addr){ $("qjMsg").hidden = false; $("qjMsg").textContent = "Put in at least a name, phone or address."; return; }
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 5), [lon, lat] = toLL(view.cx, view.cy);
  const m = {title: "Soil Evaluation Map", jobId: id, mode: "job", quick: true, client: name, appPhone: phone, address: addr, note, name: [name, addr].filter(Boolean).join(" – ") || phone};
  const data = {app: "ohio-soil-mapper", version: 1, saved: new Date().toISOString(), meta: m, view: {center: [+lon.toFixed(8), +lat.toFixed(8)], zoom: +view.z.toFixed(2)}, subject: [], items: []};
  await JOBS.put({id, name: jobName(m), sub: jobSub(m, []), updated: Date.now(), data, dirty: true, rev: 0, deleted: false});
  $("qjDlg").hidden = true; if(typeof syncSoon === "function") syncSoon(1500);
  await openJobs(); jobsToast(`Saved “${jobName(m)}”. At the office: open it → Job info → Find parcel.`); }
$("jobsQuick").addEventListener("click", qjOpen);
$("qjGo").addEventListener("click", qjSave);
$("qjX").addEventListener("click", () => { $("qjDlg").hidden = true; });
for(const [a, b] of [["qjName", "qjPhone"], ["qjPhone", "qjAddr"], ["qjAddr", "qjNote"]]) $(a).addEventListener("keydown", ev => { if(ev.key === "Enter"){ ev.preventDefault(); $(b).focus(); } });

/* New job (user): just the job name, then Start job drops you into the job (Evaluate); the report details go on Job info whenever */
$("jobsNew").addEventListener("click", () => { jnRename = false; $("jnT").textContent = "New job"; $("jnGo").textContent = "Start job"; $("jnIn").value = ""; $("jnDlg").hidden = false; setTimeout(() => $("jnIn").focus(), 30); });
/* the job name isn't in Job info any more (user's layout, 2026-12-03): ⋯ → Rename job, or click the name in the top bar on computers */
var jnRename = false, jnRenameId = null;
async function renameJob(id){ if(id === meta.jobId){ openRename(); return; } const r = await JOBS.get(id); if(!r) return;
  jnRename = true; jnRenameId = id; $("jnT").textContent = "Rename job"; $("jnGo").textContent = "Save"; $("jnIn").value = r.name || ""; $("jnDlg").hidden = false; setTimeout(() => { $("jnIn").focus(); $("jnIn").select(); }, 30); }
function openRename(){ jnRename = true; jnRenameId = null; $("jnT").textContent = "Rename job"; $("jnGo").textContent = "Save"; $("jnIn").value = meta.name || ""; $("jnDlg").hidden = false; setTimeout(() => { $("jnIn").focus(); $("jnIn").select(); }, 30); }
async function jnStart(){ if(jnRename && jnRenameId){ const id = jnRenameId, v = $("jnIn").value.trim(); jnRenameId = null; $("jnDlg").hidden = true; const r = await JOBS.get(id);
    if(r && r.data && v && v !== r.name){ r.data.meta = r.data.meta || {}; r.data.meta.name = v; await JOBS.put({...r, name: v, updated: Date.now(), dirty: true}); if(typeof syncSoon === "function") syncSoon(); await openJobs(); } return; }
  if(jnRename){ const v = $("jnIn").value.trim(); $("jnDlg").hidden = true; if(v && v !== meta.name){ meta.name = v; touched(); await jobsSaveCurrent(); if(typeof deskRender === "function") deskRender(); } return; }
  const name = $("jnIn").value.trim() || "Job " + new Date().toLocaleDateString();
  $("jnDlg").hidden = true; await jobsSaveCurrent(); closeJobs(); startBlankJob(); meta.name = name; meta.mode = "job"; jobLastSaved = "";
  applyMode(); touched(); await jobsSaveCurrent(); jobFlowNew = true; ppCounty(); openJob(false);
  if(document.body.classList.contains("office")) setTimeout(() => $("q").focus(), 60); }   // computers: type the address straight away; Select parcel starts off (user)

/* New job step 2 (user): find the parcel(s) for the evaluation — search the address / parcel #, or tap parcels on the map (tap again to remove).
   Use parcel fills in what it can from the parcels (parcel #, property address + city/ZIP, county, township), then Job info opens for the applicant;
   its Done goes on to Evaluate. Also reached from Job info → Find parcel. Values filled this way are ochre until typed over (meta._auto) and
   remembered as parcel-filled (meta._pf) so a test hole's own parcel never replaces them and Find parcel again can refresh them. */
var ppOn = false, jobFlowNew = false;
/* computers and tablets: Job info stays up beside the map while you pick parcels; phones need the whole screen for the map */
function wideJob(){ return document.body.classList.contains("office") || innerWidth >= 820; }
/* Job info tab (user, 2026-12-03 night): a small permanent note right under the map search; double-tap (double-click) a parcel to select it and copy
   its report info into Job info, double-tap again to remove it — no Select button. The note is yellow until a parcel is picked. Phones: Job info covers
   the map, so its header has Find parcel (map + search + note, whose Done goes back to Job info). */
var ppPhone = false;
const ppDbl = () => matchMedia("(pointer: coarse)").matches ? "double-tap" : "double-click";
function syncEditBtn(){ const b = $("jobEdit"); if(!b) return; b.hidden = wideJob(); b.disabled = false; b.textContent = "Find parcel";
  b.title = "Show the map to find the job's parcel"; }
function syncPPBar(){ const onTab = typeof curMode === "function" && curMode() === "job" && $("jobsPage").hidden, wideNow = wideJob();
  if(wideNow) ppPhone = false;
  const show = onTab && (wideNow || ppPhone), want = show;
  if(want && !ppOn) startParcelPick(); else if(!want && ppOn) endParcelPick();
  const bar = $("ppBar"); bar.hidden = !show; bar.classList.toggle("need", show && !selected.size);
  const d = ppDbl(); $("ppMsg").textContent = selected.size ? `Job parcel selected. ${d[0].toUpperCase() + d.slice(1)} a parcel to add it, or ${d} it again to remove it.` : `Find the job parcel and ${d} it to copy report info (${d} again to remove)`;
  $("ppSel").hidden = wideNow;   // phones: Done goes back to Job info
  syncEditBtn();   // the job's address isn't put back in the search box (user: it never cleared)
  if(typeof fitTools === "function") requestAnimationFrame(fitTools); }
/* a new job's search starts in the county last searched ("" = all of Ohio) */
function ppCounty(){ let c = null; try { c = localStorage.getItem("osm1-county"); } catch(e){}
  if(c !== null && (c === "" || COUNTIES.includes(c))){ $("county").value = c; markCounty(); } }
addEventListener("resize", () => syncPPBar());
function startParcelPick(){
  ppOn = true; document.body.classList.add("ppick"); if(!wideJob()){ $("jobDlg").hidden = true; openSearch(true); }
  if(!$("L_parcels").checked){ $("L_parcels").checked = true; $("L_parcels").dispatchEvent(new Event("change")); }
  ppKey = [...selected.keys()].sort().join(","); ppSeq++; }   // parcels already on the job: nothing to refill until the picks change
function endParcelPick(){ ppOn = false; ppTap = null; document.body.classList.remove("ppick"); if(tool === "parcel") setTool("select"); if(!wideJob()) closeSearch(); }
/* the double-tap itself (from clickMap): the second tap within 450 ms near the first picks or unpicks the parcel there */
var ppTap = null;
function ppDoubleTap(px, py){ const now = Date.now(), t = ppTap;
  if(t && now - t.t < 450 && Math.hypot(px - t.x, py - t.y) < 30){ ppTap = null; toggleParcelAt(px, py); return true; }
  ppTap = {t: now, x: px, y: py}; return false; }
function renderPP(){ if(ppOn){ ppAutoFill([...selected.values()]); const bar = $("ppBar"); if(bar && !bar.hidden) syncPPBar(); } }
/* clicking a parcel fills in Job info straight away (user, 2026-12-03 — no Use parcel / Skip): the fields that came from parcels follow
   the parcels picked now; anything typed by hand is kept */
var ppKey = "", ppSeq = 0;
async function ppAutoFill(fs){ if(!ppOn) return; const key = fs.map(f => f.id).sort().join(","); if(key === ppKey) return; ppKey = key; const seq = ++ppSeq;
  const tmp = {_auto: {}, _pf: {}, clientId: meta.clientId}, got = fs.length ? await fillFromParcels(fs, tmp) : [];
  if(seq !== ppSeq || !ppOn) return;   // another parcel was clicked meanwhile
  meta._auto = meta._auto || {}; meta._pf = meta._pf || {};
  for(const k of Object.keys(meta._pf)) if(meta._pf[k] && !got.includes(k)){ meta[k] = ""; delete meta._pf[k]; delete meta._auto[k]; }   // from a parcel no longer picked
  for(const k of got){ if(meta[k] && !meta._pf[k] && meta[k] !== tmp[k]) continue; meta[k] = tmp[k]; meta._pf[k] = true; meta._auto[k] = true; }
  jobFieldsRefresh(); touched(); jobsSaveCurrent(); }
function jobFieldsRefresh(){ for(const el of $("jobBody").querySelectorAll("[data-j]")){ const k = el.dataset.j; if(el === document.activeElement) continue;
    el.value = meta[k] || ""; el.classList.toggle("sug", !!(meta._auto && meta._auto[k])); } }
/* owner and township looked up once per parcel, shared by the quick clicks while picking */
const ppLook = new Map();   // parcel id → {twp, owner} (undefined while looking)
function ppLookup(f){ if(ppLook.has(f.id)) return ppLook.get(f.id); const rec = {}; ppLook.set(f.id, rec);
  rec.p = Promise.all([twpAtParcel(f), ownerOf(f.a.County, f.a.LocalParcelID).catch(() => ""), addrPtsIn(f).catch(() => [])]).then(([twp, owner, pts]) => { rec.twp = twp || ""; rec.owner = owner || ""; rec.pts = pts || []; rec.done = true; return rec; }); return rec; }
/* "817  SYLVAN SHORES DR  SOUTH VIENNA 45369" → street "817 Sylvan Shores Dr", line 2 "South Vienna, OH 45369" (the statewide layer has no separate city/ZIP fields) */
const ADDR_UP = new Set(["N","S","E","W","NE","NW","SE","SW","SR","US","CR","TR","TWP","II","III","IV","PO","RR","LLC","OH"]);
/* normal capitals everywhere (user, 2026-12-04): anything in ALL CAPS (county records, older jobs) reads as normal words — "12 OAK RD" → "12 Oak Rd" */
const allCaps = s => /[A-Z]{2}/.test(String(s || "")) && !/[a-z]/.test(String(s || ""));
const ncAddr = s => allCaps(s) ? addrCase(s) : s;
const ncName = s => allCaps(s) ? titleCase(s).replace(/\b(Llc|Inc|Ii|Iii|Iv|Jr|Sr)\b/g, w => /^(Jr|Sr)$/.test(w) ? w : w.toUpperCase()).replace(/\bMc([a-z])/g, (m, c) => "Mc" + c.toUpperCase()) : s;
/* a job's details tidied when it opens: normal capitals, and phone numbers punctuated (user, 2026-12-04) */
function tidyMeta(m){ let ch = false; const set = (k, v) => { if(v !== m[k]){ m[k] = v; ch = true; } };
  for(const k of ["address", "address2", "appAddr", "appAddr2"]) if(m[k]) set(k, ncAddr(m[k]));
  for(const k of ["client", "county", "township"]) if(m[k]) set(k, ncName(m[k]));
  if(m.appPhone && typeof fmtPhone === "function") set("appPhone", fmtPhone(m.appPhone));
  return ch; }
const addrCase = t => titleCase(t).replace(/\b[A-Za-z]+\b/g, w => ADDR_UP.has(w.toUpperCase()) ? w.toUpperCase() : w);
function situsParts(raw){
  const segs = String(raw || "").trim().split(/\s{2,}/).map(clean).filter(Boolean); if(!segs.length) return {street: "", line2: ""};
  let city = "", zip = "", last = segs[segs.length - 1], m;
  if(segs.length > 1 && (m = last.match(/^([A-Za-z][A-Za-z .'-]*?)\s+(\d{5})(?:-\d{4})?$/))){ city = m[1]; zip = m[2]; segs.pop(); }
  else if(segs.length > 2 && /^\d{5}(-\d{4})?$/.test(last) && /^[A-Za-z][A-Za-z .'-]*$/.test(segs[segs.length - 2])){ zip = last.slice(0, 5); segs.pop(); city = segs.pop(); }
  else if((m = last.match(/^(.*\D)\s+(\d{5})(?:-\d{4})?$/)) && segs.length === 1){ return {street: addrCase(m[1]), line2: "OH " + m[2]}; }
  const street = addrCase(segs.join(" "));
  return {street, line2: city || zip ? [city ? addrCase(city) : "", "OH" + (zip ? " " + zip : "")].filter(Boolean).join(", ") : ""};
}
/* the 911 address points inside a parcel (state LBRS layer): they always carry the city and ZIP, which many counties leave off the
   parcel's own address line (user, 2026-12-03: "why doesn't City, State ZIP always fill in") */
async function addrPtsIn(f){ const b = f.bb, j = await post(ADDR_PTS, {geometry: JSON.stringify({xmin: b[0], ymin: b[1], xmax: b[2], ymax: b[3], spatialReference: {wkid: 102100}}),
    geometryType: "esriGeometryEnvelope", inSR: 102100, spatialRel: "esriSpatialRelIntersects", outFields: "addr_num,addnum_suf,str_pre,str_name,str_type,str_suffix,usps_city,zip",
    returnGeometry: "true", outSR: 102100, resultRecordCount: 50});
  return (j.features || []).filter(p => p.geometry && pip(f.rings, p.geometry.x, p.geometry.y)).map(p => { const a = p.attributes, v = k => clean(a[k]);
    return {num: v("addr_num") + v("addnum_suf"), street: addrCase([v("addr_num") + v("addnum_suf"), v("str_pre"), v("str_name"), v("str_type"), v("str_suffix")].filter(Boolean).join(" ")),
      city: addrCase(v("usps_city")), zip: v("zip").slice(0, 5)}; }).filter(p => p.city || p.zip); }
async function twpAtParcel(f){ try { const [lat, lon] = llOf(f.c); const j = await post(TWP, atPoint(lat, lon, "twp_name"));
    const a = ((j.features || [])[0] || {}).attributes; if(a && a.twp_name) return titleCase(a.twp_name); } catch(e){}
  const t = twpOf(f); return t ? titleCase(t) : ""; }
async function fillFromParcels(fs, meta){   // meta: where to write (a scratch copy when filling as you click)
  meta._auto = meta._auto || {}; meta._pf = meta._pf || {}; const got = [];
  const put = (k, v) => { if(!v) return; if(meta[k] && !meta._pf[k] && meta[k] !== v) return; meta[k] = v; meta._pf[k] = true; meta._auto[k] = true; got.push(k); };
  const uniq = a => [...new Set(a.filter(Boolean))];
  put("parcel", uniq(fs.map(f => clean(f.a.LocalParcelID))).join(", "));
  put("county", uniq(fs.map(f => f.a.County ? titleCase(f.a.County) : "")).join(", "));
  const withAddr = fs.find(f => clean(f.a.SitusAddressAll) && /[A-Za-z]/.test(f.a.SitusAddressAll));
  const sp = withAddr ? situsParts(withAddr.a.SitusAddressAll) : {street: "", line2: ""};
  const look = await Promise.all(fs.map(f => ppLookup(f).p));   // looked up once, shared by the quick clicks
  // city, state ZIP: from the parcel's address line when it has both, else from a 911 address point inside the parcel (same house number first)
  const pts = look.flatMap(r => r.pts || []), num = (sp.street.match(/^(\d+[A-Z]?)\b/i) || [])[1] || "", pt = pts.find(p => num && p.num.toUpperCase() === num.toUpperCase()) || pts[0];
  const full = /^[^,]+, OH \d{5}$/.test(sp.line2);
  put("address", sp.street || (pt ? pt.street : ""));
  const zip = (pt && pt.zip) || (sp.line2.match(/\d{5}/) || [""])[0];
  put("address2", full || !pt ? sp.line2 : [pt.city, "OH" + (zip ? " " + zip : "")].filter(Boolean).join(", "));
  put("township", uniq(look.map(r => r.twp)).join(", "));
  // the applicant is usually the owner (user): owner name from the county records, mailing address when it reads like a real one
  const own = look[0].owner;
  if(own && !meta.clientId) put("client", ncName(own));
  const mail = fs.map(f => mailParts(f.a.MailAddressAll)).find(Boolean);
  if(mail && !meta.clientId){ put("appAddr", mail.street); put("appAddr2", mail.line2); }
  return got; }
$("jobBack").addEventListener("click", () => openJobs());   // Job info → All jobs (user)
$("ppSel").addEventListener("click", () => { ppPhone = false; openJob(false); });   // phones: Done → back to Job info
$("jobEdit").addEventListener("click", () => { ppPhone = true; $("jobDlg").hidden = true; syncPPBar(); });
$("county").addEventListener("change", () => { try { localStorage.setItem("osm1-county", $("county").value); } catch(e){} });
$("jnGo").addEventListener("click", jnStart);
$("jnX").addEventListener("click", () => { $("jnDlg").hidden = true; });
$("jnIn").addEventListener("keydown", ev => { if(ev.key === "Enter"){ ev.preventDefault(); jnStart(); } else if(ev.key === "Escape") $("jnDlg").hidden = true; });
$("jobsAcc").addEventListener("click", () => openAccount());
$("jobAll").addEventListener("click", () => { $("jobDlg").hidden = true; openJobs(); });
for(const id of ["topJobs", "brandJobs"]) $(id).addEventListener("click", openJobs);

/* ---- a completed job's signed report, from its report button (green check) on All Jobs (user, 2026-12-04): see it, download it, or
   email it — the phone's / tablet's share sheet with the PDF attached (pick Mail or Gmail); on a computer the PDF downloads and an
   email draft opens to attach it to. ---- */
let jrSt = null;
const jrFile = m => ([m.client, m.address || m.parcel].filter(Boolean).join(" ") || "soil-map").replace(/[^A-Za-z0-9 _.-]+/g, "").trim().replace(/\s+/g, "_").slice(0, 60) + "_soil_report_signed.pdf";
async function openJobReport(id){
  const r = await JOBS.get(id), m = r && r.data && r.data.meta ? {...r.data.meta} : null; if(!m || !m.report || m.report.state !== "signed") return; tidyMeta(m);
  jrSt = {id, m, pdf: null, url: null}; $("jrT").textContent = ncAddr(r.name || jobName(m)); $("jrS").textContent = `Signed ${fmtDate(m.report.at)}` + ([m.address, m.address2].filter(Boolean).length ? " · " + [m.address, m.address2].filter(Boolean).join(", ") : "");
  $("jrView").innerHTML = `<p class="hint">Getting the signed report…</p>`; jrMsg(""); $("jrDlg").hidden = false;
  const p = await signedPDF(m.report.rev, id);
  if(!p){ $("jrView").innerHTML = `<p class="hint">${typeof ACC !== "undefined" && ACC.user ? "The signed report isn't on this device yet and couldn't be fetched — try again with signal." : "The signed report isn't on this device — sign in to get it from your account."}</p>`; return; }
  if(!jrSt || jrSt.id !== id) return;
  jrSt.pdf = p.pdf; jrSt.url = URL.createObjectURL(new Blob([p.pdf], {type: "application/pdf"}));
  try { await jrRender(p.pdf, $("jrView"), id); }   // drawn by the app itself, so it shows on every tablet and phone (user, 2026-12-04: Android said it couldn't)
  catch(e){ if(!jrSt || jrSt.id !== id) return;
    $("jrView").innerHTML = navigator.pdfViewerEnabled ? `<iframe title="Signed report" src="${jrSt.url}#view=FitH"></iframe>`
      : `<div class="jrno"><p>Couldn't show the report here just now.</p><button type="button" class="btn alt" data-jr="open">Open the PDF</button></div>`; } }
/* PDF.js (Mozilla's PDF viewer, already in public/lib for Import soil report) draws each page of the signed report */
async function jrRender(pdf, box, id){ const lib = await loadPdfjs(), doc = await lib.getDocument({data: pdf.slice()}).promise; if(!jrSt || jrSt.id !== id) return;
  box.innerHTML = `<div class="jrpages"></div>`; const P = box.firstChild, W = Math.max(240, box.clientWidth - 24), dpr = Math.min(2, devicePixelRatio || 1);
  for(let i = 1; i <= doc.numPages; i++){ const pg = await doc.getPage(i), v1 = pg.getViewport({scale: 1}), vp = pg.getViewport({scale: W/v1.width*dpr});
    const c = document.createElement("canvas"); c.width = Math.round(vp.width); c.height = Math.round(vp.height); c.style.width = Math.round(vp.width/dpr) + "px"; c.setAttribute("aria-label", `Page ${i} of ${doc.numPages}`);
    P.append(c); await pg.render({canvasContext: c.getContext("2d"), viewport: vp}).promise; if(!jrSt || jrSt.id !== id) return; } }
function jrMsg(t, bad){ const e = $("jrMsg"); e.hidden = !t; e.textContent = t || ""; e.classList.toggle("bad", !!bad); }
function jrClose(){ $("jrDlg").hidden = true; if(jrSt && jrSt.url) setTimeout(() => URL.revokeObjectURL(jrSt.url), 60000); jrSt = null; }
/* email a signed report (user, 2026-12-04): subject "<street> Soil Report", to the applicant's email (the client picked in Job info), the PDF
   attached. Phones / tablets: the share sheet with the PDF attached (pick Mail) — a browser can't fill in the To line there, so the address is
   copied to paste in. Computers: the email app opens with To, subject and message filled in, and the PDF downloads to attach. */
function reportEmailTo(m){ const c = m.clientId && typeof ctById === "function" && ctById(m.clientId); if(c && c.email) return c.email;
  const n = String(m.client || "").trim().toLowerCase(); if(!n || typeof contacts !== "function") return "";
  const k = contacts().find(x => x.email && [x.name, x.company, typeof ctLabel === "function" ? ctLabel(x) : ""].some(v => v && String(v).trim().toLowerCase() === n)); return k ? k.email : ""; }
/* The share sheet must open straight from the tap — nothing awaited first (a wait before it made the browser refuse, so it fell back to a
   download with nothing attached — user, 2026-12-04). Where a tablet / phone can't attach files it says so instead of downloading. */
function emailReport(m, pdf, name, msg){ openMailer(m, pdf, name, msg); }   // email straight from the app (mail.js); the share sheet is "Share instead"
function shareReport(m, pdf, name, msg){ m = {...m}; tidyMeta(m); const T = mailTpl(), v = mailVals(m), subj = mailFill(T.subj, v).replace(/\s+/g, " ").trim(), body = mailFill(T.body, v), to = reportEmailTo(m);
  let file = null, can = false; try { file = new File([pdf], name, {type: "application/pdf"}); can = !!navigator.share && (!navigator.canShare || navigator.canShare({files: [file]})); } catch(e){}
  if(can){ if(to && navigator.clipboard) navigator.clipboard.writeText(to).catch(() => {});   // started, not waited for
    navigator.share({files: [file], title: subj, text: body})
      .then(() => msg(to ? `Sent to your email app — the To address (${to}) is copied, paste it in.` : "Sent to your email app with the report attached."))
      .catch(e => { if(e && e.name === "AbortError") msg(""); else msg(`This device wouldn't attach the report (${(e && e.name) || "error"}). Tell me which tablet and browser — meanwhile use Download PDF and attach it.`, true); });
    return; }
  if(matchMedia("(pointer: coarse)").matches){ msg("This browser can't attach a file to an email. Open the app in Chrome (Android) or Safari (iPad) to email it attached, or use Download PDF.", true); return; }
  save(pdf, name, "application/pdf");   // a computer that can't share files: the PDF downloads and a draft opens to attach it to
  const q = s => encodeURIComponent(s), el = document.createElement("a"); el.href = `mailto:${q(to)}?subject=${q(subj)}&body=${q(body)}`; document.body.append(el); el.click(); el.remove();
  msg(`${name} downloaded — attach it to the email that just opened${to ? " (to " + to + ")" : ""}.`); }
$("jrDlg").addEventListener("click", async ev => { const b = ev.target.closest("[data-jr]"); if(ev.target === $("jrDlg")){ jrClose(); return; } if(!b || !jrSt) return; const a = b.dataset.jr, name = jrFile(jrSt.m);
  if(a === "x"){ jrClose(); return; }
  if(!jrSt.pdf){ jrMsg("The signed report isn't here yet.", true); return; }
  if(a === "open") window.open(jrSt.url, "_blank");
  if(a === "dl"){ save(jrSt.pdf, name, "application/pdf"); jrMsg("Downloaded " + name); }
  if(a === "mail") emailReport(jrSt.m, jrSt.pdf, name, jrMsg); });
document.addEventListener("keydown", ev => { if(ev.key === "Escape" && !$("jrDlg").hidden) jrClose(); });
