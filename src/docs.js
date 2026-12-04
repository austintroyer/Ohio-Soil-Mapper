/* ============================ the job's Documents area (user, 2026-12-03) ============================
   One place per job for everything that goes with it: the signed reports (every version), the soil map picture, files added to
   the job (site plan, permit application, anything the designer or client sends — photo, PDF, any file) and the list of who the
   report was sent to. Files: the list lives in the job (meta.docs = [{id, name, type, size, at}], so it syncs with the job);
   the bytes are kept on the device (IndexedDB doc:<jobId>:<docId>) and backed up to the account (job record docDirty →
   sync PUT /api/jobs/:id/docs/:doc; deletes queued in docGone). Another device fetches a file when it's opened. */
const DOC_MAX = 10e6;
const fmtSize = n => n >= 1e6 ? (n/1e6).toFixed(1) + " MB" : Math.max(1, Math.round(n/1e3)) + " KB";
const DOC_ICON = t => /pdf/.test(t) ? "PDF" : /^image\//.test(t) ? "IMG" : /sheet|excel|csv/.test(t) ? "XLS" : /word|document/.test(t) ? "DOC" : "FILE";
async function docMark(field, id){ const r = await JOBS.get(meta.jobId); if(!r) return;
  const other = field === "docDirty" ? "docGone" : "docDirty";
  await JOBS.put({...r, [field]: [...new Set([...(r[field] || []), id])], [other]: (r[other] || []).filter(x => x !== id)}); if(typeof syncSoon === "function") syncSoon(1500); }
async function docBytes(d, jobId = meta.jobId){
  const key = `doc:${jobId}:${d.id}`; const have = await IDB.get(key, Infinity); if(have) return have.bytes;
  if(typeof ACC !== "undefined" && ACC.user && navigator.onLine) try {
    const t = await accToken(), res = await fetch(`/api/jobs/${encodeURIComponent(jobId)}/docs/${encodeURIComponent(d.id)}`, {headers: {authorization: "Bearer " + t}});
    if(res.ok){ const bytes = new Uint8Array(await res.arrayBuffer()); await IDB.put(key, {bytes}); return bytes; } } catch(e){}
  return null; }
async function openDocs(){
  if(!meta.jobId){ meta.jobId = Date.now().toString(36); touched(); }
  await jobsSaveCurrent(); $("docDlg").hidden = false; $("docT").textContent = "Documents — " + jobName(meta); renderDocs(); }
async function renderDocs(){
  const rp = meta.report, docs = [...(meta.docs || [])].filter(d => d.kind !== "map").reverse(), maps2 = extraMaps(), map = await IDB.get(mapKey(), Infinity), signedIn = typeof ACC !== "undefined" && ACC.user;
  const rec = await JOBS.get(meta.jobId), dirty = new Set((rec && rec.docDirty) || []);
  let h = `<h4>Signed reports</h4>`;
  if(rp && (rp.versions || []).length) h += `<ul class="replist">${[...rp.versions].reverse().slice(0, 1).map((v, i) => `<li><span class="dic pdf">PDF</span><div><div class="rlt"><b>${esc(rp.no)}</b>${i === 0 ? (rp.state === "signed" ? `<i class="jst done">current</i>` : `<i class="jst">revision ${rp.rev + 1} in progress</i>`) : `<i class="jst">replaced</i>`}</div>` +
      `<span>Signed ${fmtDate(v.at)}</span></div><button type="button" class="btn alt sm" data-rdl="${v.rev}">Download</button>${i === 0 && rp.state === "signed" ? `<button type="button" class="btn sm" data-dsend="1">Send</button>` : ""}</li>`).join("")}</ul>`;
  else h += `<p class="hint">Not signed yet — Review → Sign &amp; finalize. The signed report is kept here.</p>`;
  h += `<h4>Soil maps</h4>` + (map ? `<ul class="replist"><li><span class="dic img">MAP</span><div><b>Soil map 1</b><span>${meta.mapSaved ? "Added " + esc(meta.mapSaved) + " · " : ""}${fmtSize(map.jpg.length)} · goes in the report after the forms</span></div><button type="button" class="btn alt sm" data-mapdl="1">Download</button></li>${maps2.map((d, k) => `<li><span class="dic img">MAP</span><div><b>Soil map ${k + 2}</b><span>Added ${fmtDate(d.at)} · ${fmtSize(d.size || 0)}</span></div><button type="button" class="btn alt sm" data-dopen="${esc(d.id)}">Download</button><button type="button" class="jbtn del" data-ddel="${esc(d.id)}" aria-label="Delete soil map ${k + 2}" title="Delete">${JICON.del}</button></li>`).join("")}</ul>`
    : `<p class="hint">No soil map added yet — Create Map tab → Create map button → Add map to report.</p>`);
  h += `<h4>Files</h4><p class="hint">Site plan, permit application, anything the designer or client sends — a photo, a PDF or any file (10 MB most each). ${signedIn ? "Kept on this device and backed up to your account." : "Kept on this device — sign in to back them up."}</p>`;
  h += docs.length ? `<ul class="replist">${docs.map(d => `<li><span class="dic ${DOC_ICON(d.type || "").toLowerCase()}">${DOC_ICON(d.type || "")}</span><div><b class="dname">${esc(d.name)}</b><span>${fmtSize(d.size || 0)} · added ${fmtDate(d.at)}${signedIn ? (dirty.has(d.id) ? " · not backed up yet" : " · backed up") : ""}</span></div>` +
      `<button type="button" class="btn alt sm" data-dopen="${esc(d.id)}">Open</button><button type="button" class="jbtn del" data-ddel="${esc(d.id)}" aria-label="Delete ${esc(d.name)}" title="Delete">${JICON.del}</button></li>`).join("")}</ul>` : "";
  h += `<div class="row"><button type="button" class="btn alt" data-dadd="1">+ Add files</button></div><p class="hint" id="docMsg" hidden></p>`;
  const sent = [...(meta.sent || [])].reverse();
  if(sent.length) h += `<h4>Sent</h4><ul class="replist">${sent.map(s => `<li><div><b>${esc(s.to || "(address typed in the mail app)")}</b><span>${fmtDate(s.at)} · ${esc(rp ? rp.no : "")}${s.rev > 1 ? " Rev. " + s.rev : ""} · ${s.how === "link" ? (s.off ? "link (turned off)" : "link") : "PDF attached"}</span></div></li>`).join("")}</ul>`;
  $("docBody").innerHTML = h; }
function docMsg(t, bad){ const m = $("docMsg"); if(!m) return; m.hidden = !t; m.textContent = t || ""; m.classList.toggle("bad", !!bad); }
async function addDocs(files){
  const big = [], added = [];
  for(const f of files){ if(f.size > DOC_MAX){ big.push(f.name); continue; }
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6), bytes = new Uint8Array(await f.arrayBuffer());
    if(await IDB.put(`doc:${meta.jobId}:${id}`, {bytes}) === false){ big.push(f.name); continue; }
    meta.docs = [...(meta.docs || []), {id, name: f.name, type: f.type || "", size: f.size, at: Date.now()}]; added.push(id); }
  touched(); jobLastSaved = ""; await jobsSaveCurrent(); for(const id of added) await docMark("docDirty", id);
  await renderDocs();
  docMsg(big.length ? `Not added (over 10 MB or couldn't be saved): ${big.join(", ")}` : added.length ? `Added ${added.length} file${added.length > 1 ? "s" : ""}.` : "", !!big.length); }
$("docBody").addEventListener("click", async ev => {
  const t = ev.target.closest("button"); if(!t) return;
  if(t.dataset.dadd){ $("docFile").value = ""; $("docFile").click(); }
  if(t.dataset.rdl) downloadSigned(+t.dataset.rdl);
  if(t.dataset.dsend){ $("docDlg").hidden = true; openSend(); }
  if(t.dataset.mapdl){ const m = await IDB.get(mapKey(), Infinity); if(m) save(new Blob([m.jpg], {type: "image/jpeg"}), fileBase() + "_soil_map.jpg", "image/jpeg"); }
  if(t.dataset.dopen){ const d = (meta.docs || []).find(x => x.id === t.dataset.dopen); if(!d) return;
    docMsg("Opening…"); const b = await docBytes(d);
    if(!b){ docMsg(typeof ACC !== "undefined" && ACC.user ? "That file isn't on this device yet and couldn't be fetched — try again with signal." : "That file isn't on this device — sign in to get it from your account.", true); return; }
    docMsg(""); save(new Blob([b], {type: d.type || "application/octet-stream"}), d.name, d.type); }
  if(t.dataset.ddel){ const d = (meta.docs || []).find(x => x.id === t.dataset.ddel); if(!d || !confirm(`Delete “${d.name}” from this job?`)) return;
    meta.docs = meta.docs.filter(x => x.id !== d.id); IDB.del(`doc:${meta.jobId}:${d.id}`); touched(); jobLastSaved = ""; await jobsSaveCurrent(); await docMark("docGone", d.id); renderDocs(); } });
$("docFile").addEventListener("change", () => { const fs = [...$("docFile").files]; if(fs.length) addDocs(fs); });
$("docX").addEventListener("click", () => { $("docDlg").hidden = true; });
/* Documents opens from the ⋯ menu and the job details on the map — not from Job info (user, 2026-12-03) */
