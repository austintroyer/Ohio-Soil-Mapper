/* ============================ Sign & finalize, revisions, signed reports (user, 2026-12-03) ============================
   Signing runs a completeness check, then puts the evaluator's own signature + stamp pictures (Settings → Evaluator profile),
   the date and a report number (YYYY-NNNN, handed out by the account so two devices never give out the same one) on the
   report, and locks the job: forms, soil logs, test holes and job info can't change (the Map tab stays editable — user).
   A later change is a revision with a reason (Revision 2 replaces …); every signed PDF is kept on the device
   (IndexedDB rpt:<jobId>:<rev>) and backed up to the account (sync.js). Status: In progress until signed, then Completed. */
function repName(r){ return r ? String(r.no) : ""; }   // no revision numbers (user, 2026-12-03 night)
/* signing doesn't lock anything any more (user, 2026-12-04): you can keep editing a signed report; Sign again makes a new signed PDF with the same number */
function reportLocked(){ return false; }
function jobStatus(m){ const r = m && m.report;
  if(r && r.state === "signed") return {done: true, label: "Completed · " + repName(r)};
  return {done: false, label: "In progress"}; }
function isHole(it){ return !!it && it.type === "pin" && (it.kind || "hole") === "hole"; }
function holeLocked(it){ return isHole(it) && reportLocked(); }
function lockedNote(){ const t = `Report ${repName(meta.report)} is signed and locked — Review → Unlock to edit to change it`; if(finOpen()) finMsg(t); else note(t, 4500); }
function fmtDate(t){ return new Date(t).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"}); }
function fmtDay(t){ return new Date(t).toLocaleDateString("en-US", {month: "2-digit", day: "2-digit", year: "numeric"}); }
function repFile(no){ return `Report_${no}_${fileBase()}.pdf`; }

/* ---- signature / stamp pictures: a photo or file → the paper removed (only the ink stays), edges trimmed, made small ---- */
async function loadPic(file){
  try { return await createImageBitmap(file, {imageOrientation: "from-image"}); } catch(e){}
  return new Promise((res, rej) => { const u = URL.createObjectURL(file), im = new Image();
    im.onload = () => res(im); im.onerror = () => rej(new Error("That file isn't a picture the app can read — try a photo (JPG or PNG).")); im.src = u; }); }
async function inkImage(file, kind){
  const src = await loadPic(file), W0 = src.width, H0 = src.height, k0 = Math.min(1, 1600/Math.max(W0, H0));
  const w = Math.max(1, Math.round(W0*k0)), h = Math.max(1, Math.round(H0*k0));
  const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d", {willReadFrequently: true}); g.drawImage(src, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h), px = d.data, n = w*h;
  let see = 0; for(let i = 3; i < px.length; i += 4) if(px[i] < 250) see++;
  if(see < n*0.02){   // a photo or scan on paper: take the paper out, block by block (phone photos are never evenly lit)
    const L = new Float32Array(n); for(let i = 0, j = 0; j < n; i += 4, j++) L[j] = px[i]*0.299 + px[i+1]*0.587 + px[i+2]*0.114;
    const B = Math.max(16, Math.round(Math.max(w, h)/20)), bw = Math.ceil(w/B), bh = Math.ceil(h/B), paper = new Float32Array(bw*bh);
    for(let by = 0; by < bh; by++) for(let bx = 0; bx < bw; bx++){ const vals = [];
      for(let y = by*B; y < Math.min(h, (by + 1)*B); y += 2) for(let x = bx*B; x < Math.min(w, (bx + 1)*B); x += 2) vals.push(L[y*w + x]);
      vals.sort((a, b) => a - b); paper[by*bw + bx] = vals[Math.floor(vals.length*0.9)] || 255; }
    const all = Array.from(L).sort((a, b) => a - b), ink = all[Math.floor(n*0.01)];
    const pAt = (x, y) => { const fx = Math.min(bw - 1, Math.max(0, x/B - 0.5)), fy = Math.min(bh - 1, Math.max(0, y/B - 0.5)), x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(bw - 1, x0 + 1), y1 = Math.min(bh - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
      return (paper[y0*bw + x0]*(1 - tx) + paper[y0*bw + x1]*tx)*(1 - ty) + (paper[y1*bw + x0]*(1 - tx) + paper[y1*bw + x1]*tx)*ty; };
    for(let y = 0, j = 0; y < h; y++) for(let x = 0; x < w; x++, j++){ const pp = pAt(x, y), span = Math.max(40, pp - Math.min(ink, pp - 40)), t = (pp - L[j])/span;
      const a = t <= 0.16 ? 0 : t >= 0.5 ? 1 : (t - 0.16)/0.34, i = j*4;
      px[i] = Math.round(px[i]*0.82); px[i+1] = Math.round(px[i+1]*0.82); px[i+2] = Math.round(px[i+2]*0.82); px[i+3] = Math.round(a*a*(3 - 2*a)*255); } }
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for(let y = 0; y < h; y++) for(let x = 0; x < w; x++) if(px[(y*w + x)*4 + 3] > 48){ if(x < x0) x0 = x; if(x > x1) x1 = x; if(y < y0) y0 = y; if(y > y1) y1 = y; }
  if(x1 < 0) throw new Error("Couldn't find any ink in that picture — try a closer photo on plain white paper.");
  g.putImageData(d, 0, 0);
  const pad = Math.round(Math.max(x1 - x0, y1 - y0)*0.02) + 2; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, [mw, mh] = kind === "sig" ? [900, 320] : [640, 640];
  let k = Math.min(1, mw/cw, mh/ch), url = "", ow = 0, oh = 0;
  for(let tries = 0; tries < 5; tries++, k *= 0.75){ ow = Math.max(1, Math.round(cw*k)); oh = Math.max(1, Math.round(ch*k));
    const o = document.createElement("canvas"); o.width = ow; o.height = oh; const og = o.getContext("2d"); og.imageSmoothingQuality = "high"; og.drawImage(c, x0, y0, cw, ch, 0, 0, ow, oh);
    url = o.toDataURL("image/png"); if(url.length < 300000) break; }
  return {src: url, w: ow, h: oh}; }
/* a picture for the PDF: colour + transparency (soft mask), deflate-compressed when the browser can */
const pdfImgCache = new Map();
async function pdfImg(img){
  if(pdfImgCache.has(img.src)) return pdfImgCache.get(img.src);
  const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("Couldn't read the signature or stamp picture")); i.src = img.src; });
  const c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext("2d"); g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data, n = c.width*c.height, rgb = new Uint8Array(n*3), a = new Uint8Array(n);
  for(let i = 0, j = 0; j < n; i += 4, j++){ rgb[j*3] = d[i]; rgb[j*3+1] = d[i+1]; rgb[j*3+2] = d[i+2]; a[j] = d[i+3]; }
  const z = async u => { if(typeof CompressionStream === "undefined") return null; try { return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer()); } catch(e){ return null; } };
  const bin = u => { let s = ""; for(let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return s; };
  const zr = await z(rgb), za = zr && await z(a), out = {w: c.width, h: c.height, rgb: bin(zr || rgb), a: bin(za || a), flate: !!(zr && za)};
  pdfImgCache.set(img.src, out); return out; }

/* ---- where things go on the ODH front page (landscape points from the top-left; the form's own boxes) ---- */
function sigLayout(sig, stp){
  const L = {};
  if(stp){ const k = Math.min(100/stp.w, 80/stp.h); L.stp = {x: 524, y: 140 - stp.h*k, w: stp.w*k, h: stp.h*k}; }   // above "Certification Stamp or Certification #"
  if(sig){ const k = Math.min(138/sig.w, 26/sig.h); L.sig = {x: 563, y: 179.5 - sig.h*k, w: sig.w*k, h: sig.h*k}; }   // sits on the "Signature:" line
  const tx = L.stp ? L.stp.x + L.stp.w + 8 : 524, lines = [];
  for(const para of String(profile.stampText || "").split(/\n/)){ let line = "";
    for(const wd of para.split(/\s+/).filter(Boolean)){ const t = line ? line + " " + wd : wd; if(tw(t, 8) > 765 - tx && line){ lines.push(line); line = wd; } else line = t; }
    if(line) lines.push(line); }
  const shown = lines.slice(0, 8), mid = L.stp ? L.stp.y + L.stp.h/2 : 104;
  L.words = shown.map((t, i) => ({x: tx, y: mid - (shown.length*10)/2 + i*10 + 7.5, t}));
  return L; }
function revLines(info){ return [];   // revisions aren't tracked any more (user)
  const words = `Revision ${info.rev} — replaces report ${info.prev.name} of ${fmtDate(info.prev.at)}. Reason: ${info.reason}`.split(/\s+/), out = []; let line = "";
  for(const wd of words){ const t = line ? line + " " + wd : wd; if(tw(t, 8, true) > 560 && line){ out.push(line); line = wd; if(out.length >= 2) break; } else line = t; }
  if(line && out.length < 2) out.push(line); return out; }
async function decoratePages(pages, info){
  const sig = await pdfImg(profile.sigImg), stp = useStamp() ? await pdfImg(profile.stampImg) : null, L = sigLayout(sig, stp);
  const label = `Report ${info.no}`;
  for(const P of pages){
    if(P.form){
      P.text(765, 24, label, 9, {b: true, align: "r"});
      if(L.stp) P.image("Stp", stp, L.stp.x, L.stp.y, L.stp.w, L.stp.h);
      for(const l of L.words) P.text(l.x, l.y, l.t, 8);
      P.image("Sig", sig, L.sig.x, L.sig.y, L.sig.w, L.sig.h);
      P.text(765, 173.2, "Signed " + fmtDay(info.at), 7.5, {align: "r"});
      revLines(info).forEach((t, i) => P.text(18, 580 + i*10.5, t, 8, {b: true}));
    } else {   // the soil map page (any size) and ODH's data page: the number top right, on a white tab
      const wd = tw(label, 8, true); P.rect(P.w - 22 - wd, 6, wd + 8, 14, {fill: 1, stroke: false}); P.text(P.w - 18, 16.5, label, 8, {b: true, align: "r"}); }
  } }
/* the same, drawn over the Review pages while the report is signed */
function signedOverlayHTML(){ const rp = meta.report, L = sigLayout(profile.sigImg, useStamp() ? profile.stampImg : null), at = (rp.versions || []).slice(-1)[0] || {at: rp.at};
  let h = `<span class="t b sgo" style="right:${792 - 765}px;top:${24 - 9*0.8}px;font-size:9px">Report ${esc(rp.no)}</span>`;
  if(L.stp) h += `<img class="sgo" alt="" src="${profile.stampImg.src}" style="left:${L.stp.x}px;top:${L.stp.y}px;width:${L.stp.w}px;height:${L.stp.h}px">`;
  for(const l of L.words) h += `<span class="t sgo" style="left:${l.x}px;top:${l.y - 8*0.8}px;font-size:8px">${esc(l.t)}</span>`;
  if(L.sig) h += `<img class="sgo" alt="" src="${profile.sigImg.src}" style="left:${L.sig.x}px;top:${L.sig.y}px;width:${L.sig.w}px;height:${L.sig.h}px">`;
  h += `<span class="t sgo" style="right:${792 - 765}px;top:${173.2 - 7.5*0.8}px;font-size:7.5px">Signed ${fmtDay(rp.at)}</span>`;
  return h; }

/* ---- the account hands out report numbers ---- */
async function nextReportNo(){ const r = await apiCall("POST", "/api/report-number", {year: new Date().getFullYear()}); if(!r || !r.no) throw new Error("The account didn't give a report number — try again"); return r.no; }

/* ---- Review: the bar at the top (signed / revision) and the Sign button ---- */
function contentHash(){ const p = projectJSON(), m = {...p.meta}; for(const k of ["report", "mode", "_auto", "mapSaved", "sent", "docs"]) delete m[k];
  const s = JSON.stringify({m, items: p.items, sub: p.subject}); let h = 2166136261; for(let i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
function renderSignBar(){ const bar = $("finBar"), fab = $("signFab"), rp = meta.report;
  if(rp && rp.state === "signed"){ bar.hidden = false; const changed = rp.base ? rp.base !== contentHash() : false; fab.hidden = false; fab.textContent = "Sign again";
    const sent = (meta.sent || []).filter(s => s.rev === rp.rev).slice(-1)[0];
    bar.innerHTML = `<span class="fbok" aria-hidden="true">✓</span><b>Signed — report ${esc(repName(rp))}</b><span class="fbd">${fmtDate(rp.at)}${sent ? " · sent" + (sent.to ? " to " + esc(sent.to) : "") : ""}</span>` +
      (changed ? `<span class="fbd">Changed since it was signed — Sign again to update the signed PDF.</span>` : "") +
      `<span class="fbacts"><button type="button" class="btn sm" data-sb="send">Email report</button><button type="button" class="btn alt sm" data-sb="dl">Download PDF</button></span>`; }
  else if(rp && rp.state === "revising"){ bar.hidden = false; fab.hidden = false; fab.textContent = "Sign & finalize";
    bar.innerHTML = `<b>Report ${esc(rp.no)} unlocked</b><span class="fbd">Make your changes, then Sign &amp; finalize again — it keeps the same number.</span><span class="fbacts">` +
      (rp.base && rp.base === contentHash() ? `<button type="button" class="btn alt sm" data-sb="cancel">Lock again</button>` : "") + `</span>`; }
  else { bar.hidden = true; bar.textContent = ""; fab.hidden = false; fab.textContent = "Sign & finalize"; } }
$("finBar").addEventListener("click", ev => { const b = ev.target.closest("[data-sb]"); if(!b) return; const a = b.dataset.sb;
  if(a === "list") openReports();
  if(a === "send") openSend();
  if(a === "dl") downloadSigned(meta.report.rev);
  if(a === "rev"){ meta.report = {...meta.report, state: "revising", reason: "", base: contentHash()}; touched(); renderFin(); finMsg(`Report ${meta.report.no} unlocked — make your changes, then tap Sign & finalize`); }
  if(a === "cancel"){ const rp = meta.report; meta.report = {no: rp.no, rev: rp.rev, at: rp.at, state: "signed", versions: rp.versions}; touched(); renderFin(); finMsg(`Report ${repName(meta.report)} is signed and locked again`); } });
function revStart(){ const why = $("revIn").value.trim(); if(!why){ $("revIn").focus(); $("revHint").classList.add("bad"); return; }
  $("revDlg").hidden = true; $("revHint").classList.remove("bad");
  meta.report = {...meta.report, state: "revising", reason: why, base: contentHash()}; touched(); renderFin();
  finMsg(`Revision ${meta.report.rev + 1} started — make the changes, then tap Sign revision ${meta.report.rev + 1}`); }
$("revGo").addEventListener("click", revStart);
$("revX").addEventListener("click", () => { $("revDlg").hidden = true; });
$("revIn").addEventListener("keydown", ev => { if(ev.key === "Escape") $("revDlg").hidden = true; });

/* ---- the Sign & finalize screen: what's missing (blocks signing), what to check (warnings), then sign ---- */
let signState = null;
async function signCheck(){
  const block = [], warn = [], signed = typeof ACC !== "undefined" && ACC.user;
  if(!signed) block.push(["Sign in to your account — report numbers and signed copies are kept there", "signin"]);
  else if(!navigator.onLine) block.push(["No signal — signing needs a connection to get the next report number", ""]);
  const withHz = holes().filter(h => h.field && h.field.hz && h.field.hz.length);
  if(!withHz.length) block.push(["No test hole has horizons yet", "review"]);
  if(!profile.name) block.push(["Your name — Settings → Evaluator profile", "settings"]);
  if(!profile.cert && useCertNo()) block.push(["Your certification # — Settings → Evaluator profile", "settings"]);
  if(!profile.sigImg) block.push(["Your signature picture — Settings → Evaluator Profile → Signature & Stamp", "settings-sig"]);
  if(!profile.stampImg && useStamp()) block.push(["Your stamp / seal picture — Settings → Evaluator Profile → Signature & Stamp", "settings-sig"]);
  const jm = jobMissing().filter(x => x !== "evaluator name" && x !== "certification #");
  if(jm.length) warn.push(["Job info is missing: " + jm.join(", "), "job"]);
  for(const h of holes()){ const f = h.field;
    if(!f || !f.hz || !f.hz.length){ warn.push([`${h.label || "Test hole"} has no horizons — it won't be in the report`, "review"]); continue; }
    const miss = missingFor(h); if(miss.length) warn.push([`${h.label || "Test hole"} — ${miss.slice(0, 2).join("; ")}${miss.length > 2 ? ` (+${miss.length - 2} more rows)` : ""}`, "review"]);
    for(const c of holeChecks(h).slice(0, 4)) warn.push([`${h.label || "Test hole"} — ${c}`, "review"]); }
  if(!await mapCount()) warn.push(["No soil map added — Create Map tab → Create map button → Add map to report", "map"]);
  return {block, warn}; }
async function openSign(){
  if(reportLocked()){ lockedNote(); return; }
  feClose(); $("signDlg").hidden = false; $("signFab").hidden = true; requestAnimationFrame(() => { if(typeof finRefit === "function") finRefit(); }); $("signBody").innerHTML = `<p class="hint">Checking the report…</p>`; $("signGo").hidden = false; $("signGo").disabled = true; $("signX").textContent = "Cancel"; $("signX").classList.add("alt");
  const rp = meta.report, revising = !!(rp && rp.no && (rp.state === "revising" || rp.state === "signed"));   // signing again keeps the number
  $("signT").textContent = "Sign & finalize";
  const {block, warn} = await signCheck(); signState = {block, warn, revising};
  const li = ([t, go]) => `<li>${go ? `<button type="button" class="sgl" data-go="${go}">${esc(t)}<span aria-hidden="true">›</span></button>` : `<span class="sgl">${esc(t)}</span>`}</li>`;
  let h = "";
  if(block.length) h += `<h4 class="bad">Before you can sign</h4><ul class="sglist blk">${block.map(li).join("")}</ul>`;
  if(warn.length) h += `<h4>Check these</h4><ul class="sglist">${warn.map(li).join("")}</ul><p class="hint">You can still sign with these — tap one to fix it first.</p>`;
  if(!block.length && !warn.length) h += `<p class="sgok">✓ Everything the report needs is filled in.</p>`;
  h += `<h4>Goes on every page</h4><div class="sgprev">${profile.stampImg ? `<img alt="Your stamp" src="${profile.stampImg.src}">` : `<span class="sgnone">No stamp yet</span>`}` +
    `${profile.sigImg ? `<img alt="Your signature" src="${profile.sigImg.src}">` : `<span class="sgnone">No signature yet</span>`}</div>` +
    `<p class="hint">Signed by <b>${esc(profile.name || "—")}</b>${profile.cert ? " · cert # " + esc(profile.cert) : ""} · ${fmtDate(Date.now())} · report number ${revising ? `<b>${esc(rp.no)}</b> (same number)` : "<b>given when you sign</b> (the next one from your account)"}.</p>` +
    `<p class="hint">You can still change anything after signing. Tap Sign again to make a new signed PDF — it keeps the same report number and replaces the old one.</p>`;
  h += `<p class="sgmsg" id="signMsg" hidden></p>`;
  $("signBody").innerHTML = h; $("signGo").textContent = "Sign & finalize"; $("signGo").disabled = !!block.length; }
$("signBody").addEventListener("click", ev => { const b = ev.target.closest("[data-go]"); if(!b) return; const g = b.dataset.go; $("signDlg").hidden = true;
  if(g === "settings") openSettings("profile"); if(g === "settings-sig") openSettings("sig"); if(g === "signin") openAccount(); if(g === "job") openJob(false); if(g === "map") setMode("map");
  if(g === "review"){ if(curMode() !== "finalize") setMode("finalize"); const n = finFields.findIndex(F => F.req && F.get() === ""); if(n >= 0) feOpen(n); } });
$("signBody").addEventListener("input", ev => { if(ev.target.id === "signReason" && meta.report){ meta.report.reason = ev.target.value; saveLogSoon(); } });
function signMsg(t, bad){ const m = $("signMsg"); if(!m) return; m.hidden = !t; m.textContent = t || ""; m.classList.toggle("bad", !!bad); }
async function doSign(){
  const st = signState; if(!st || st.block.length) return;
  const rp = meta.report, revising = st.revising, reason = "";
  if(st.warn.length && !confirm(`${st.warn.length} thing${st.warn.length > 1 ? "s" : ""} still need${st.warn.length > 1 ? "" : "s"} a look (listed under “Check these”). Sign anyway?`)) return;
  if(!navigator.onLine){ signMsg("No signal — signing needs a connection. Try again when you have one.", true); return; }
  const btn = $("signGo"); btn.disabled = true; signMsg("Signing…");
  try {
    if(!meta.jobId) meta.jobId = Date.now().toString(36);
    const no = revising ? rp.no : await nextReportNo(), rev = revising ? rp.rev + 1 : 1, at = Date.now();
    const info = {no, rev, at, reason, prev: revising ? {name: repName(rp), at: rp.at} : null};
    const {pages} = await reportPages(); await decoratePages(pages, info);
    const pdf = pdfBytes(pages), file = repFile(no, rev);
    if(await IDB.put(`rpt:${meta.jobId}:${rev}`, {pdf, no, rev, at, reason, file}) === false) throw new Error("Couldn't save the signed PDF on this device");
    meta.report = {no, rev, at, state: "signed", versions: [{rev, at}], base: contentHash()};   // only the latest signed PDF counts (user: no revision tracking)
    undo.length = redo.length = 0; touched(); jobLastSaved = ""; await jobsSaveCurrent();
    const r = await JOBS.get(meta.jobId); if(r) await JOBS.put({...r, reps: [...new Set([...(r.reps || []), rev])], repDirty: [...new Set([...(r.repDirty || []), rev])]});
    if(typeof syncSoon === "function") syncSoon(800);
    if(finOpen()) renderFin();
    $("signT").textContent = "Signed";
    $("signBody").innerHTML = `<p class="sgok">✓ Report <b>${esc(repName(meta.report))}</b> is signed.</p>` +
      `<p class="hint">The signed PDF is kept with this job (Review → Download PDF, or Documents) and backed up to your account. The job now shows as <b>Completed</b>.</p>` +
      `<div class="row"><button type="button" class="btn" id="signSend">Email report</button><button type="button" class="btn alt" id="signDl">Download the PDF</button></div>`;
    $("signGo").hidden = true; $("signX").textContent = "Done"; $("signX").classList.remove("alt");
  } catch(e){ signMsg(e.status === 401 ? "You're signed out — sign in, then try again." : (e.message || "Couldn't sign the report") + (navigator.onLine ? "" : " (no signal)"), true); btn.disabled = false; } }
$("signGo").addEventListener("click", doSign);
$("signX").addEventListener("click", () => { $("signDlg").hidden = true; if(typeof finRefit === "function") finRefit(); });
$("signBody").addEventListener("click", ev => { if(ev.target.id === "signDl") downloadSigned(meta.report.rev); if(ev.target.id === "signSend"){ $("signDlg").hidden = true; openSend(); } });
$("signFab").addEventListener("click", openSign);

/* ---- the job's signed reports: every version, newest first ---- */
async function signedPDF(rev, id = meta.jobId){
  const key = `rpt:${id}:${rev}`; let r = await IDB.get(key, Infinity); if(r) return r;
  if(typeof ACC !== "undefined" && ACC.user && navigator.onLine) try {
    const t = await accToken(), res = await fetch(`/api/jobs/${encodeURIComponent(id)}/reports/${rev}`, {headers: {authorization: "Bearer " + t}});
    if(res.ok){ let m = {}; try { m = JSON.parse(decodeURIComponent(res.headers.get("x-report-meta") || "%7B%7D")); } catch(e){}
      r = {...m, rev, pdf: new Uint8Array(await res.arrayBuffer())}; await IDB.put(key, r); return r; } } catch(e){}
  return null; }
async function downloadSigned(rev){ const r = await signedPDF(rev);
  if(!r){ note(typeof ACC !== "undefined" && ACC.user ? "That signed copy isn't on this device yet and couldn't be fetched — try again with signal" : "That signed copy isn't on this device — sign in to get it from your account", 5000); return; }
  save(r.pdf, r.file || repFile(r.no || meta.report.no, rev), "application/pdf"); }
async function openReports(){ const rp = meta.report; if(!rp) return;
  const rec = meta.jobId ? await JOBS.get(meta.jobId) : null, dirty = new Set((rec && rec.repDirty) || []);
  const vs = [...(rp.versions || [])].reverse().slice(0, 1);   // just the current signed PDF
  $("repBody").innerHTML = `<p class="hint">The signed report is kept${typeof ACC !== "undefined" && ACC.user ? " on this device and in your account" : " on this device"}.</p>` +
    `<ul class="replist">${vs.map((v, i) => `<li><div><div class="rlt"><b>${esc(rp.no)}</b>${i === 0 && rp.state === "signed" ? `<i class="jst done">current</i>` : i === 0 ? "" : `<i class="jst">replaced</i>`}</div>` +
      `<span>Signed ${new Date(v.at).toLocaleString([], {month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit"})}${typeof ACC !== "undefined" && ACC.user ? (dirty.has(v.rev) ? " · not backed up yet" : " · backed up") : ""}</span>` +
      `${v.reason ? `<span>Reason: ${esc(v.reason)}</span>` : ""}</div><button type="button" class="btn alt sm" data-rdl="${v.rev}">Download</button></li>`).join("")}</ul>`;
  $("repDlg").hidden = false; }
$("repBody").addEventListener("click", ev => { const b = ev.target.closest("[data-rdl]"); if(b) downloadSigned(+b.dataset.rdl); });
$("repX").addEventListener("click", () => { $("repDlg").hidden = true; });

/* ---- Settings → Evaluator profile: signature, stamp, wording; report numbers ---- */
function sigSettingsHTML(){
  const slot = (k, key, title, none) => { const im = profile[key];
    return `<div class="imgslot"><b>${title}</b><div class="imgprev${im ? "" : " none"}">${im ? `<img alt="${title}" src="${im.src}">` : none}</div>` +
      `<div class="row"><button type="button" class="btn alt sm" data-img="${k}">${im ? "Replace" : "Add image"}</button>${im ? `<button type="button" class="btn alt sm" data-imgx="${k}">Remove</button>` : ""}</div></div>`; };
  const cs = certShow();
  return `<h4>Signature &amp; stamp</h4>` +
    `<div class="fld"><span>The form's "Certification Stamp or Certification #" box gets</span><div class="seg" role="radiogroup" aria-label="Stamp or certification number">` +
      [["stamp", "Stamp"], ["cert", "Certification #"], ["both", "Both"]].map(([v, l]) => `<label><input type="radio" name="certshow" value="${v}"${cs === v ? " checked" : ""}>${l}</label>`).join("") + `</div></div>` +
    `<p class="hint">${cs === "cert" ? "Your signature is required to sign reports; the certification # (Evaluator Profile → Profile) goes in the box." : cs === "stamp" ? "Your signature and stamp are required to sign reports; the certification # is left off the form." : "Your signature, stamp and certification # are all required to sign reports."} Take a photo on plain white paper, or pick a picture file — the paper is taken out so only the ink prints.</p>` +
    `<div class="imgslots">${slot("sig", "sigImg", "Signature", "No signature yet")}${cs !== "cert" ? slot("stamp", "stampImg", "Stamp / seal", "No stamp yet") : ""}</div><p class="hint" id="imgMsg" hidden></p>` +
    fld("Wording next to the stamp", `<textarea class="inp" data-p="stampText" rows="2" placeholder="e.g. Certified Soil Evaluator · SE-1234">${esc(profile.stampText || "")}</textarea>`); }
let imgKind = "sig";
async function rnRender(){ const box = $("rnBox"); if(!box) return; const y = new Date().getFullYear();
  if(!(typeof ACC !== "undefined" && ACC.user)){ box.innerHTML = `<p class="hint">Report numbers (${y}-0001, ${y}-0002 …) come from your account — sign in to see or change the next one.</p>`; return; }
  if(!navigator.onLine){ box.innerHTML = `<p class="hint">Needs a connection to show the next report number.</p>`; return; }
  try { const r = await apiCall("GET", "/api/report-number?year=" + y); if(!$("rnBox")) return;
    $("rnBox").innerHTML = `<div class="rnrow"><label for="rnIn">Next report number</label><span>${y}-</span><input class="inp" id="rnIn" inputmode="numeric" maxlength="5" value="${String(r.next).padStart(4, "0")}" autocomplete="off"><button type="button" class="btn alt sm" id="rnSave">Save</button></div>` +
      `<p class="hint" id="rnMsg">${r.used ? `Last used: ${y}-${String(r.used).padStart(4, "0")}.` : "None used yet this year."} Numbers start again at 0001 each January. Change it if you're carrying on from numbers you already used.</p>`;
  } catch(e){ box.innerHTML = `<p class="hint">Couldn't get the next report number just now.</p>`; } }
$("profBody").addEventListener("click", async ev => {
  const a = ev.target.closest("[data-img]"); if(a){ imgKind = a.dataset.img; $("imgFile").value = ""; $("imgFile").click(); return; }
  const x = ev.target.closest("[data-imgx]"); if(x){ const k = x.dataset.imgx === "sig" ? "sigImg" : "stampImg";
    if(!confirm(`Remove your ${x.dataset.imgx === "sig" ? "signature" : "stamp"} picture? You'll need one to sign reports.`)) return;
    delete profile[k]; saveProfile(); if(typeof syncSoon === "function") syncSoon(); renderSettings(); return; }
  if(ev.target.id === "rnSave"){ const y = new Date().getFullYear(), v = parseInt($("rnIn").value, 10), m = $("rnMsg");
    if(!(v >= 1 && v <= 99999)){ m.textContent = "Type a number, e.g. 0143."; m.classList.add("bad"); return; }
    try { const r = await apiCall("PUT", "/api/report-number", {year: y, next: v});
      if(r.conflict){ m.textContent = r.error || "That number is already used."; m.classList.add("bad"); return; }
      m.classList.remove("bad"); m.textContent = `Saved — the next report will be ${y}-${String(v).padStart(4, "0")}.`; }
    catch(e){ m.textContent = e.message || "Couldn't save it just now"; m.classList.add("bad"); } } });
$("imgFile").addEventListener("change", async () => { const f = $("imgFile").files[0]; if(!f) return; const m = $("imgMsg");
  if(m){ m.hidden = false; m.classList.remove("bad"); m.textContent = "Cleaning up the picture…"; }
  try { const im = await inkImage(f, imgKind); profile[imgKind === "sig" ? "sigImg" : "stampImg"] = im; saveProfile(); if(typeof syncSoon === "function") syncSoon(); renderSettings();
    const m2 = $("imgMsg"); if(m2){ m2.hidden = false; m2.textContent = `${imgKind === "sig" ? "Signature" : "Stamp"} saved${typeof ACC !== "undefined" && ACC.user ? " to your account" : " on this device"}. Check the preview — if paper or shadows still show, try a brighter photo.`; } }
  catch(e){ if(m){ m.hidden = false; m.classList.add("bad"); m.textContent = e.message || "Couldn't use that picture"; } } });

/* ============================ Send the report from the evaluator's own email (user, 2026-12-03) ============================
   Phone/tablet: the phone's share sheet with the signed PDF attached (pick Mail or Gmail). Computer: the PDF downloads and an
   email draft opens (the email app or Gmail) with the address, subject and message filled in — attach the downloaded file.
   Or "Send a link": a private link to the signed PDF in the account (/r/<token>, can be turned off) goes in the message instead.
   The job keeps a list of who it went to and when (meta.sent). Recorded when the email/share is opened — the app can't see the send. */
const LINK_PH = "[link]";
let sendSt = null;
/* Email report (user, 2026-12-04): subject "<street address> Soil Report" (e.g. 386 Crawford St Soil Report); the message comes from
   Settings → Preferences → Email message, with [Client], [Address], [Report number], [My name], [Company], [Phone] filled in. */
const EMAIL_TPL_KEY = KEY + "-emailtpl";
const EMAIL_TPL_DEF = "Hello [Client],\n\nAttached is the soil evaluation report for [Address].\n\nThank you,\n[My name]\n[Company]\n[Phone]";
function emailTpl(){ try { const t = localStorage.getItem(EMAIL_TPL_KEY); return t != null && t.trim() ? t : EMAIL_TPL_DEF; } catch(e){ return EMAIL_TPL_DEF; } }
const tidyCase = s => /[a-z]/.test(s) ? s : String(s).toLowerCase().replace(/\b([a-z])/g, c => c.toUpperCase()).replace(/\b(Ne|Nw|Se|Sw|Po)\b/g, w => w.toUpperCase());
function emailStreet(){ return tidyCase(String(meta.address || "").replace(/\s+/g, " ").trim()); }
function emailFill(tpl, vals){ const lines = tpl.replace(/\r/g, "").split("\n"), out = [];
  for(const l of lines){ const had = /\[[^\]]+\]/.test(l), only = had && !l.replace(/\[[^\]]+\]/g, "").trim();
    let v = l.replace(/\[([^\]]+)\]/g, (m, k) => { const key = k.trim().toLowerCase(); return key in vals ? vals[key] : m; });
    v = v.replace(/[ \t]+([,.;:!?])/g, "$1").replace(/[ \t]{2,}/g, " ").replace(/[ \t]+$/, "");
    if(only && !v.trim()) continue; out.push(v); }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim(); }
function sendTexts(how, link, to){ const rp = meta.report, street = emailStreet(), where = [street, meta.address2].filter(Boolean).join(", ");
  const subj = street ? `${street} Soil Report` : `Soil Report ${rp.no}`;
  const ct = to && contacts().find(c => String(c.email || "").toLowerCase() === String(to).toLowerCase());
  const vals = {"client": ct ? (ct.name || ct.company || "") : (meta.client || ""), "address": where, "report number": repName(rp), "my name": profile.name || "", "company": profile.company || "", "phone": profile.phone || ""};
  let body = emailFill(emailTpl(), vals);
  if(how === "link") body = body.replace(/\bAttached is\b/, "Here is") + `\n\n${link || LINK_PH}`;
  return {subj, body}; }
const canShareFiles = () => { try { return matchMedia("(pointer: coarse)").matches && !!navigator.canShare && navigator.canShare({files: [new File(["x"], "x.pdf", {type: "application/pdf"})]}); } catch(e){ return false; } };
const sendList = () => { try { return JSON.parse(localStorage.getItem(KEY + "-sendto") || "[]"); } catch(e){ return []; } };
async function openSend(){
  const rp = meta.report; if(!rp || rp.state !== "signed") return;
  const last = (meta.sent || []).slice(-1)[0], how = (last && last.how) || "pdf";
  sendSt = {rev: rp.rev, how, pdf: null, link: null, edited: false, share: canShareFiles()};
  $("sendT").textContent = `Email report ${repName(rp)}`;
  const cts = contacts().filter(c => c.email), seen = new Set(cts.map(c => c.email.toLowerCase()));
  $("sdCt").innerHTML = `<option value="">${cts.length ? "Pick a saved client…" : "No saved clients with an email yet"}</option>` + cts.sort((a, b) => ctLabel(a).localeCompare(ctLabel(b))).map(c => `<option value="${esc(c.email)}">${esc(ctLabel(c))} — ${esc(c.email)}</option>`).join("");
  $("sdCt").disabled = !cts.length;
  $("sdList").innerHTML = cts.map(c => `<option value="${esc(c.email)}">${esc(ctLabel(c))}</option>`).join("") + sendList().filter(a => !seen.has(a.toLowerCase())).map(a => `<option value="${esc(a)}">`).join("");
  const rg = meta.designerId && ctById(meta.designerId);
  const cl = meta.clientId && ctById(meta.clientId);
  $("sdTo").value = last ? last.to || "" : cl && cl.email ? cl.email : rg && rg.email ? rg.email : ""; sdCtSync(); for(const r of document.querySelectorAll('input[name="sdHow"]')) r.checked = r.value === how;
  sendFill(); sendOut(""); renderSent(); $("sendDlg").hidden = false;
  sendSt.pdf = await signedPDF(rp.rev);   // ready before any tap: the share sheet must open straight from the tap
  if(!sendSt.pdf) sendOut("The signed PDF isn't on this device yet — sign in with signal to fetch it from your account.", true);
  if(how === "link") sendLink(); }
function sdCtSync(){ const v = $("sdTo").value.trim().toLowerCase(), o = [...$("sdCt").options].find(x => x.value && x.value.toLowerCase() === v); $("sdCt").value = o ? o.value : ""; }
const sdIsClient = () => { const v = $("sdTo").value.trim().toLowerCase(); return !!v && contacts().some(c => String(c.email || "").trim().toLowerCase() === v); };
function sendFill(){ const t = sendTexts(sendSt.how, sendSt.link && sendSt.link.url, $("sdTo").value.trim()); $("sdSub").value = t.subj; $("sdMsg").value = t.body; sendSt.edited = false; sendButtons(); }
function sendButtons(){ const pdf = sendSt.how === "pdf", cl = sdIsClient();
  $("sdGo").innerHTML = `<button type="button" class="btn" data-send="app"${cl ? "" : " disabled"}>Send from the app</button><button type="button" class="btn alt" data-send="email">Open my email app</button>` +
    (pdf && sendSt.share ? `<button type="button" class="btn alt" data-send="share">Share the PDF…</button>` : "");
  $("sdHint").textContent = (cl ? `Send from the app emails it straight to this client${pdf ? " with the PDF attached" : ""} — replies come to your email. ` : "Send from the app works for your saved clients — pick one above. ") +
    (pdf ? "Open my email app fills in a draft in your own email and downloads the PDF for you to attach." : "Open my email app fills in a draft with the link."); }
function sendOut(t, bad){ const o = $("sdOut"); o.hidden = !t; o.textContent = t || ""; o.classList.toggle("bad", !!bad); }
async function sendLink(){   // make (once) the private link to this signed PDF; it has to be backed up first
  if(sendSt.link) return sendSt.link;
  if(!(typeof ACC !== "undefined" && ACC.user)){ sendOut("Sending a link needs your account — sign in first, or attach the PDF instead.", true); return null; }
  if(!navigator.onLine){ sendOut("Making a link needs signal — or attach the PDF instead.", true); return null; }
  sendOut("Making the link…");
  try {
    const rec = await JOBS.get(meta.jobId);
    if(!rec || !rec.rev || (rec.repDirty || []).includes(sendSt.rev)){ for(let i = 0; i < 40 && syncing; i++) await new Promise(r => setTimeout(r, 300)); await syncNow(); }
    const r = await apiCall("POST", `/api/jobs/${encodeURIComponent(meta.jobId)}/reports/${sendSt.rev}/link`);
    if(r.conflict || !r.url) throw new Error("The signed report isn't backed up yet — try again in a moment");
    sendSt.link = r; const m = $("sdMsg");
    if(m.value.includes(LINK_PH)) m.value = m.value.replace(LINK_PH, r.url); else if(!sendSt.edited) sendFill();
    sendOut(""); return r;
  } catch(e){ sendOut(e.message || "Couldn't make the link just now", true); return null; } }
function renderSent(){ const list = [...(meta.sent || [])].reverse();
  $("sdSent").innerHTML = list.length ? `<h4>Sent</h4><ul class="replist">${list.map((s, i) => `<li><div><b>${esc(s.to || "(address typed in the mail app)")}</b>` +
      `<span>${new Date(s.at).toLocaleString([], {month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit"})} · ${esc(meta.report.no)}${s.rev > 1 ? " Rev. " + s.rev : ""} · ${s.how === "link" ? (s.off ? "link (turned off)" : "link") : "PDF attached"} · ${{app: "sent from the app", share: "share sheet", email: "email app", gmail: "Gmail"}[s.via] || ""}</span></div>` +
      `${s.how === "link" && s.token && !s.off ? `<button type="button" class="btn alt sm" data-lnoff="${list.length - 1 - i}">Turn off link</button>` : ""}</li>`).join("")}</ul>` +
      `<p class="hint">Noted when the email or share opens — the app can't see whether it was actually sent.</p>` : ""; }
async function sendDo(via){
  const to = $("sdTo").value.trim(), how = sendSt.how, subj = $("sdSub").value.trim(); let body = $("sdMsg").value;
  if(via === "copy"){ if(!to){ sendOut("Type the address first.", true); return; } try { await navigator.clipboard.writeText(to); sendOut("Address copied — paste it into the To line."); } catch(e){ sendOut("Couldn't copy — select the address and copy it.", true); } return; }
  if(to && !/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(to)){ sendOut("That email address doesn't look right.", true); $("sdTo").focus(); return; }
  if(!to && via !== "share"){ sendOut("Type the email address first.", true); $("sdTo").focus(); return; }
  if(via === "app") return sendApp(to, subj, body);
  const P = sendSt.pdf;
  if(how === "pdf" && !P){ sendOut("The signed PDF isn't on this device — sign in with signal to fetch it.", true); return; }
  let win = null;
  if(via === "gmail") win = window.open("", "_blank");   // opened right away, so it isn't blocked as a pop-up
  if(how === "link"){ const L = sendSt.link || await sendLink(); if(!L){ if(win) win.close(); return; }
    body = body.includes(LINK_PH) ? body.replace(LINK_PH, L.url) : body.includes(L.url) ? body : body + "\n\n" + L.url; }
  if(via === "share"){
    try { await navigator.share({files: [new File([P.pdf], P.file || repFile(meta.report.no, sendSt.rev), {type: "application/pdf"})], title: subj, text: body}); }
    catch(e){ if(e && e.name === "AbortError"){ sendOut("Not sent — the share was closed."); return; } sendOut("This phone couldn't open the share sheet — use Download PDF + open email instead.", true); sendSt.share = false; sendButtons(); return; } }
  else {
    if(how === "pdf") save(P.pdf, P.file || repFile(meta.report.no, sendSt.rev), "application/pdf");
    const q = s => encodeURIComponent(s);
    if(via === "email"){ const a = document.createElement("a"); a.href = `mailto:${q(to)}?subject=${q(subj)}&body=${q(body)}`; document.body.append(a); a.click(); a.remove(); }
    if(via === "gmail"){ const u = `https://mail.google.com/mail/?view=cm&fs=1&to=${q(to)}&su=${q(subj)}&body=${q(body)}`; if(win) win.location.href = u; else window.open(u, "_blank"); } }
  meta.sent = [...(meta.sent || []), {at: Date.now(), to, how, rev: sendSt.rev, via, ...(how === "link" ? {token: sendSt.link.token} : {})}];
  if(to){ const l = [to, ...sendList().filter(a => a.toLowerCase() !== to.toLowerCase())].slice(0, 30); try { localStorage.setItem(KEY + "-sendto", JSON.stringify(l)); } catch(e){} }
  touched(); renderSent(); if(finOpen()) renderSignBar();
  sendOut(via === "share" ? "Done — finish sending in your mail app." : how === "pdf" ? `${P.file || "The PDF"} downloaded — attach it to the email that just opened, then send.` : "The email is ready with the link — check it and send."); }
async function sendApp(to, subj, body){
  if(!sdIsClient()){ sendOut("Send from the app only goes to your saved clients — pick one above.", true); return; }
  if(!(typeof ACC !== "undefined" && ACC.user)){ sendOut("Sending from the app needs your account — sign in first, or use Open my email app.", true); return; }
  if(!navigator.onLine){ sendOut("Sending from the app needs signal — or use Open my email app.", true); return; }
  const how = sendSt.how, btn = $("sdGo").querySelector('[data-send="app"]'); if(btn) btn.disabled = true; sendOut("Sending…");
  try {
    if(how === "link"){ const L = sendSt.link || await sendLink(); if(!L) throw new Error(""); body = body.includes(LINK_PH) ? body.replace(LINK_PH, L.url) : body.includes(L.url) ? body : body + "\n\n" + L.url; }
    const rec = await JOBS.get(meta.jobId);   // the signed PDF and the client list have to be backed up first
    if(!rec || !rec.rev || (rec.repDirty || []).includes(sendSt.rev) || typeof syncPending === "function" && syncPending()){ for(let i = 0; i < 40 && syncing; i++) await new Promise(r => setTimeout(r, 300)); await syncNow(); }
    if(typeof settingsSync === "function") await settingsSync(ACC.user.id).catch(() => {});
    const send = () => apiCall("POST", `/api/jobs/${encodeURIComponent(meta.jobId)}/reports/${sendSt.rev}/email`, {to, subject: subj, body, attach: how === "pdf", replyTo: ACC.user.email || "", fromName: profile.company || profile.name || ""});
    let r; try { r = await send(); } catch(e){ if(e.status === 409){ await new Promise(r => setTimeout(r, 1500)); await syncNow(); r = await send(); } else throw e; }
    meta.sent = [...(meta.sent || []), {at: Date.now(), to, how, rev: sendSt.rev, via: "app", ...(how === "link" ? {token: sendSt.link.token} : {})}];
    touched(); renderSent(); if(finOpen()) renderSignBar(); sendOut(`Sent to ${to}.`);
  } catch(e){ if(e && e.message) sendOut(e.message, true); }
  finally { sendButtons(); } }
$("sendDlg").addEventListener("click", async ev => {
  const b = ev.target.closest("[data-send]"); if(b){ sendDo(b.dataset.send); return; }
  const o = ev.target.closest("[data-lnoff]"); if(o){ const s = meta.sent[+o.dataset.lnoff]; if(!s || !confirm("Turn off this link? Anyone who opens it will see “This link was turned off”.")) return;
    try { await apiCall("DELETE", "/api/links/" + s.token); s.off = true; touched(); renderSent(); sendOut("Link turned off."); } catch(e){ sendOut("Couldn't turn it off just now — try again with signal.", true); } } });
$("sendDlg").addEventListener("change", ev => { if(ev.target.name !== "sdHow") return; sendSt.how = ev.target.value;
  if(!sendSt.edited) sendFill(); else sendButtons(); sendOut(""); if(sendSt.how === "link") sendLink(); });
$("sdMsg").addEventListener("input", () => { sendSt.edited = true; });
$("sdCt").addEventListener("change", () => { if($("sdCt").value) $("sdTo").value = $("sdCt").value; if(!sendSt.edited) sendFill(); else sendButtons(); sendOut(""); });
$("sdTo").addEventListener("input", () => { sdCtSync(); if(!sendSt.edited) sendFill(); else sendButtons(); });
$("sendX").addEventListener("click", () => { $("sendDlg").hidden = true; });
