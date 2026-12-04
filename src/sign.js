/* ============================ Sign & finalize, signed reports (user, 2026-12-03; simplified 2026-12-04) ============================
   Signing runs a completeness check, then puts the evaluator's own signature + stamp pictures (Settings → Evaluator Profile → Signature & Stamp)
   on the report (no "Signed <date>" note). No report numbers, no locking, no revisions (user): signing works with no signal and no sign-in;
   you can keep editing, and Sign again replaces the signed PDF. The signed PDF is kept on the device (IndexedDB rpt:<jobId>:<rev>)
   and backed up to the account when signed in (sync.js). Status: In progress until signed, then Completed. */
function jobStatus(m){ const r = m && m.report;
  if(r && r.state === "signed") return {done: true, label: "Completed"};
  return {done: false, label: "In progress"}; }
function isHole(it){ return !!it && it.type === "pin" && (it.kind || "hole") === "hole"; }
function fmtDate(t){ return new Date(t).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"}); }
function fmtDay(t){ return new Date(t).toLocaleDateString("en-US", {month: "2-digit", day: "2-digit", year: "numeric"}); }
function repFile(){ return `${fileBase()}_soil_report_signed.pdf`; }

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
  /* the stamp goes on the "Certification Stamp or Certification #" blank (x 664–766, line at 153.8) — and when the certification # is
     printed too, directly above the number (user, 2026-12-04). The wording beside the stamp sits to its left, right-aligned. */
  const L = {}, CX = 715, CBASE = 153.8;
  if(stp){ const k = Math.min(96/stp.w, 76/stp.h), w = stp.w*k, h = stp.h*k, bottom = useCertNo() ? CBASE - 9.5 : CBASE + 2; L.stp = {x: CX - w/2, y: bottom - h, w, h}; }
  if(sig){ const k = Math.min(138/sig.w, 26/sig.h); L.sig = {x: 563, y: 179.5 - sig.h*k, w: sig.w*k, h: sig.h*k}; }   // sits on the "Signature:" line
  if(L.stp) L.stp = sgPlace(L.stp, sgPos("stp")); if(L.sig) L.sig = sgPlace(L.sig, sgPos("sig"));   // where the evaluator moved, sized and turned them
  const right = L.stp ? L.stp.x - 6 : 660, left = 566, lines = [];
  for(const para of String(profile.stampText || "").split(/\n/)){ let line = "";
    for(const wd of para.split(/\s+/).filter(Boolean)){ const t = line ? line + " " + wd : wd; if(tw(t, 8) > right - left && line){ lines.push(line); line = wd; } else line = t; }
    if(line) lines.push(line); }
  const shown = lines.slice(0, 7), mid = L.stp ? L.stp.y + L.stp.h/2 : 110;
  L.words = shown.map((t, i) => ({x: right, y: mid - (shown.length*10)/2 + i*10 + 7.5, t}));
  return L; }
async function decoratePages(pages, info){
  const sig = await pdfImg(profile.sigImg), stp = useStamp() ? await pdfImg(profile.stampImg) : null, L = sigLayout(sig, stp);
  for(const P of pages){
    if(P.form){
      if(L.stp) P.image("Stp", stp, L.stp.x, L.stp.y, L.stp.w, L.stp.h, L.stp.r);
      for(const l of L.words) P.text(l.x, l.y, l.t, 8, {align: "r"});
      P.image("Sig", sig, L.sig.x, L.sig.y, L.sig.w, L.sig.h, L.sig.r);
 } } }   // no "Signed <date>" beside the signature (user, 2026-12-04) — the form's own Date line has the date
/* ---- Review: the bar at the top once signed (Download PDF), and the Sign button — hidden while the Sign & finalize panel is open, so there is
   only ever one Sign button on screen (user, 2026-12-04). No draft PDF any more (user). ---- */
function contentHash(){ const p = projectJSON(), m = {...p.meta}; for(const k of ["report", "mode", "_auto", "mapSaved", "sent", "docs"]) delete m[k];
  const s = JSON.stringify({m, items: p.items, sub: p.subject}); let h = 2166136261; for(let i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
function renderSignBar(){ const bar = $("finBar"), fab = $("signFab"), rp = meta.report; fab.hidden = !$("signDlg").hidden;
  if(rp && rp.state === "signed"){ bar.hidden = false; const changed = rp.base ? rp.base !== contentHash() : false; fab.textContent = "Sign again";
    bar.innerHTML = `<span class="fbok" aria-hidden="true">✓</span><b>Signed</b><span class="fbd">${fmtDate(rp.at)}</span>` +
      (changed ? `<span class="fbd">Changed since it was signed — Sign again to update the signed PDF.</span>` : "") +
      ""; }   // no Download button up here — the signed panel has Download and Email (user, 2026-12-04)
  else { fab.textContent = "Sign & finalize"; bar.hidden = true; bar.textContent = ""; } }
$("finBar").addEventListener("click", ev => { const b = ev.target.closest("[data-sb]"); if(!b) return; const a = b.dataset.sb;
  if(a === "dl") downloadSigned(meta.report.rev); });

/* ---- the Sign & finalize screen: what's missing (blocks signing), what to check (warnings), then sign ---- */
let signState = null;
async function signCheck(){
  const block = [], warn = [];
  const withHz = holes().filter(h => h.field && h.field.hz && h.field.hz.length);
  if(!withHz.length) block.push(["No test hole has horizons yet", "review"]);
  if(!profile.name) block.push(["Your name — Settings → Evaluator Profile → Profile", "settings"]);
  if(!profile.cert && useCertNo()) block.push(["Your certification # — Settings → Evaluator Profile → Profile", "settings"]);
  if(!profile.sigImg) block.push(["Your signature picture — Settings → Evaluator Profile → Signature & Stamp", "settings-sig"]);
  if(!profile.stampImg && useStamp()) block.push(["Your stamp / seal picture — Settings → Evaluator Profile → Signature & Stamp", "settings-sig"]);
  const jm = jobMissing().filter(x => x !== "evaluator name" && x !== "certification #");
  if(jm.length) warn.push(["Job info is missing: " + jm.join(", "), "job"]);
  for(const h of holes()){ const f = h.field;
    if(!f || !f.hz || !f.hz.length){ warn.push([`${h.label || "Test hole"} has no horizons — it won't be in the report`, "review"]); continue; }
    const miss = missingFor(h); if(miss.length) warn.push([`${h.label || "Test hole"} — ${miss.slice(0, 2).join("; ")}${miss.length > 2 ? ` (+${miss.length - 2} more rows)` : ""}`, "review"]);
    for(const c of holeChecks(h).slice(0, 4)) warn.push([`${h.label || "Test hole"} — ${c}`, "review"]); }
  if(!await mapCount()) warn.push(["No soil map added — Create Map tab → Add map to report", "map"]);
  return {block, warn}; }
async function openSign(){
  feClose(); $("signDlg").hidden = false; $("signFab").hidden = true; requestAnimationFrame(() => { if(typeof finRefit === "function") finRefit(); }); $("signBody").innerHTML = `<p class="hint">Checking the report…</p>`; $("signGo").hidden = false; $("signGo").disabled = true; $("signX").textContent = "Cancel"; $("signX").classList.add("alt");
  const rp = meta.report, revising = !!(rp && rp.state === "signed");
  $("signT").textContent = "Sign & finalize";
  const {block, warn} = await signCheck(); signState = {block, warn, revising};
  const li = ([t, go]) => `<li>${go ? `<button type="button" class="sgl" data-go="${go}">${esc(t)}<span aria-hidden="true">›</span></button>` : `<span class="sgl">${esc(t)}</span>`}</li>`;
  let h = "";
  if(block.length) h += `<h4 class="bad">Before you can sign</h4><ul class="sglist blk">${block.map(li).join("")}</ul>`;
  if(warn.length) h += `<h4>Check these</h4><ul class="sglist">${warn.map(li).join("")}</ul><p class="hint">You can still sign with these — tap one to fix it first.</p>`;
  if(!block.length && !warn.length) h += `<p class="sgok">✓ Everything the report needs is filled in.</p>`;
  h += `<h4>Goes on every page</h4><div class="sgprev">${profile.stampImg ? `<img alt="Your stamp" src="${profile.stampImg.src}">` : `<span class="sgnone">No stamp yet</span>`}` +
    `${profile.sigImg ? `<img alt="Your signature" src="${profile.sigImg.src}">` : `<span class="sgnone">No signature yet</span>`}</div>` +
    `<p class="hint">Signed by <b>${esc(profile.name || "—")}</b>${profile.cert ? " · cert # " + esc(profile.cert) : ""} · ${fmtDate(Date.now())}.</p>` +
    `<p class="hint">${revising ? "This replaces the signed PDF from " + fmtDate(rp.at) + "." : "You can still change anything after signing. Tap Sign again to make a new signed PDF — it replaces the old one."} No signal needed.</p>`;
  h += `<p class="sgmsg" id="signMsg" hidden></p>`;
  $("signBody").innerHTML = h; $("signGo").textContent = "Sign & finalize"; $("signGo").disabled = !!block.length; }
$("signBody").addEventListener("click", ev => { const b = ev.target.closest("[data-go]"); if(!b) return; const g = b.dataset.go; $("signDlg").hidden = true;
  if(g === "settings") openSettings("profile"); if(g === "settings-sig") openSettings("sig"); if(g === "job") openJob(false); if(g === "map") setMode("map");
  if(g === "review"){ if(curMode() !== "finalize") setMode("finalize"); const n = finFields.findIndex(F => F.req && F.get() === ""); if(n >= 0) feOpen(n); } });
function signMsg(t, bad){ const m = $("signMsg"); if(!m) return; m.hidden = !t; m.textContent = t || ""; m.classList.toggle("bad", !!bad); }
async function doSign(){
  const st = signState; if(!st || st.block.length) return;
  const rp = meta.report, revising = st.revising;
  if(st.warn.length && !confirm(`${st.warn.length} thing${st.warn.length > 1 ? "s" : ""} still need${st.warn.length > 1 ? "" : "s"} a look (listed under “Check these”). Sign anyway?`)) return;
  const btn = $("signGo"); btn.disabled = true; signMsg("Signing…");
  try {
    if(!meta.jobId) meta.jobId = Date.now().toString(36);
    const rev = revising && rp.rev ? rp.rev + 1 : 1, at = Date.now();   // rev: just a new key for each signed PDF (the old one is replaced)
    const {pages} = await reportPages(); await decoratePages(pages, {rev, at});
    const pdf = pdfBytes(pages), file = repFile(); signedNow = {jobId: meta.jobId, rev, pdf};   // kept in hand so Email opens the share sheet straight from the tap
    if(await IDB.put(`rpt:${meta.jobId}:${rev}`, {pdf, rev, at, file}) === false) throw new Error("Couldn't save the signed PDF on this device");
    meta.report = {rev, at, state: "signed", versions: [{rev, at}], base: contentHash()};   // only the latest signed PDF counts (user: no revision tracking)
    undo.length = redo.length = 0; touched(); jobLastSaved = ""; await jobsSaveCurrent();
    const r = await JOBS.get(meta.jobId); if(r) await JOBS.put({...r, reps: [...new Set([...(r.reps || []), rev])], repDirty: [...new Set([...(r.repDirty || []), rev])]});
    if(typeof syncSoon === "function") syncSoon(800);
    if(finOpen()) renderFin();
    $("signT").textContent = "Signed";
    const acct = typeof ACC !== "undefined" && ACC.user;
    $("signBody").innerHTML = `<p class="sgok">✓ The report is signed.</p>` +
      `<p class="hint">The signed PDF is kept with this job (Review → Download PDF, or Documents)${acct ? " and backed up to your account" + (navigator.onLine ? "" : " when you have signal") : ""}. The job now shows as <b>Completed</b>.</p>` +
      `<div class="row"><button type="button" class="btn alt" id="signDl">Download PDF</button><button type="button" class="btn" id="signMail">Email</button></div>` + `<p class="sgmsg" id="signMsg" hidden></p>`;
    $("signGo").hidden = true; $("signX").textContent = "Done"; $("signX").classList.remove("alt");
  } catch(e){ signMsg(e.message || "Couldn't sign the report", true); btn.disabled = false; } }
$("signGo").addEventListener("click", doSign);
$("signX").addEventListener("click", () => { $("signDlg").hidden = true; if(typeof finRefit === "function") finRefit(); });
$("signBody").addEventListener("click", async ev => { if(ev.target.id === "signDl") downloadSigned(meta.report.rev);
  if(ev.target.id === "signMail"){ const r = signedNow && signedNow.jobId === meta.jobId && signedNow.rev === meta.report.rev ? signedNow : null;
    if(!r){ signMsg("Getting the signed PDF — tap Email again in a moment."); signedPDF(meta.report.rev).then(p => { if(p) signedNow = {jobId: meta.jobId, rev: meta.report.rev, pdf: p.pdf}; }); return; }
    emailReport(meta, r.pdf, repFile(), (t, bad) => signMsg(t, bad)); } });
let signedNow = null;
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
  save(r.pdf, repFile(), "application/pdf"); }

/* ---- Settings → Evaluator Profile → Signature & Stamp: signature, stamp, wording ---- */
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
    fld("Wording next to the stamp", `<textarea class="inp" data-p="stampText" rows="2" placeholder="e.g. Certified Soil Evaluator · SE-1234">${esc(profile.stampText || "")}</textarea>`) + sgPvHTML(); }
/* ---- where the signature and stamp sit on the report (user, 2026-12-04): a live preview of the form's corner; drag a picture to move it,
   pick it to change its size or turn it. Kept in the profile as offsets from the standard spot (sigPos / stpPos: dx, dy in points, s = size,
   r = degrees clockwise), so they follow the evaluator to every device. ---- */
const SG_PV = {x0: 446, y0: 34, w: 346, h: 180};
const sgPos = k => ({dx: 0, dy: 0, s: 1, r: 0, ...(profile[k === "sig" ? "sigPos" : "stpPos"] || {})});
function sgPlace(b, p){ const w = b.w*p.s, h = b.h*p.s, cx = b.x + b.w/2 + p.dx, cy = b.y + b.h/2 + p.dy; return {x: cx - w/2, y: cy - h/2, w, h, r: p.r}; }
let sgPick = "sig";
function sgPvHTML(){ const stp = useStamp() && profile.stampImg, sig = profile.sigImg; if(!sig && !stp) return "";
  if(sgPick === "stp" && !stp) sgPick = "sig"; if(sgPick === "sig" && !sig) sgPick = "stp";
  return `<h4 class="sgh">Where they go on the report</h4><p class="hint">Drag the signature or stamp to put it right where you want it. Pick one to change its size or turn it.</p>` +
    `<div class="sgpv" id="sgPv"><div class="sgpvin" id="sgPvIn"><img class="sgform" src="odh-p1.png" alt="" draggable="false"><div id="sgPvTxt"></div>` +
    (stp ? `<img class="sgimg" data-sg="stp" src="${profile.stampImg.src}" alt="Your stamp — drag to move" draggable="false">` : "") +
    (sig ? `<img class="sgimg" data-sg="sig" src="${profile.sigImg.src}" alt="Your signature — drag to move" draggable="false">` : "") + `</div></div>` +
    (sig && stp ? `<div class="seg sgpick" role="radiogroup" aria-label="Adjust"><label><input type="radio" name="sgpick" value="sig"${sgPick === "sig" ? " checked" : ""}>Signature</label><label><input type="radio" name="sgpick" value="stp"${sgPick === "stp" ? " checked" : ""}>Stamp</label></div>` : "") +
    `<div class="sgctl"><span>Size</span><button type="button" class="btn alt sm" data-sgs="-5" aria-label="Smaller">−</button><input type="range" id="sgSize" min="40" max="250" step="1" aria-label="Size"><button type="button" class="btn alt sm" data-sgs="5" aria-label="Bigger">+</button><b id="sgSizeV"></b></div>` +
    `<div class="sgctl"><span>Turn</span><button type="button" class="btn alt sm" data-sgr="-1" aria-label="Turn left">⟲</button><input type="range" id="sgRot" min="-45" max="45" step="0.5" aria-label="Turn"><button type="button" class="btn alt sm" data-sgr="1" aria-label="Turn right">⟳</button><b id="sgRotV"></b></div>` +
    `<div class="row"><button type="button" class="btn alt sm" data-sgreset="1">Put the ${sgPick === "sig" ? "signature" : "stamp"} back</button></div>`; }
function sgPvDraw(){ const box = $("sgPv"), inn = $("sgPvIn"); if(!box || !inn) return;
  const k = box.clientWidth/SG_PV.w; box.style.height = Math.round(SG_PV.h*k) + "px"; inn.style.transform = `translate(${-SG_PV.x0*k}px,${-SG_PV.y0*k}px) scale(${k})`;
  const L = sigLayout(profile.sigImg, useStamp() ? profile.stampImg : null);
  for(const [key, b] of [["sig", L.sig], ["stp", L.stp]]){ const im = inn.querySelector(`[data-sg="${key}"]`); if(!im || !b) continue;
    Object.assign(im.style, {left: b.x + "px", top: b.y + "px", width: b.w + "px", height: b.h + "px", transform: `rotate(${b.r || 0}deg)`}); im.classList.toggle("on", key === sgPick); }
  $("sgPvTxt").innerHTML = (useCertNo() && profile.cert ? `<span class="sgt" style="left:664px;top:${153.8 - 8*0.85}px">${esc(profile.cert)}</span>` : "") +
    L.words.map(l => `<span class="sgt r" style="right:${792 - l.x}px;top:${l.y - 8*0.85}px">${esc(l.t)}</span>`).join("");
  const p = sgPos(sgPick); if($("sgSize")){ $("sgSize").value = Math.round(p.s*100); $("sgSizeV").textContent = Math.round(p.s*100) + "%"; $("sgRot").value = p.r; $("sgRotV").textContent = (Math.round(p.r*10)/10) + "°"; } }
function sgSet(key, ch){ const f = key === "sig" ? "sigPos" : "stpPos", p = {...sgPos(key), ...ch};
  p.s = Math.max(0.4, Math.min(2.5, p.s)); p.r = Math.max(-45, Math.min(45, p.r)); p.dx = Math.max(-300, Math.min(300, p.dx)); p.dy = Math.max(-200, Math.min(200, p.dy));
  profile[f] = p; sgPvDraw(); clearTimeout(sgSet.t); sgSet.t = setTimeout(() => { saveProfile(); if(typeof syncSoon === "function") syncSoon(); }, 400); }
{ let drag = null;
  $("profBody").addEventListener("pointerdown", ev => { const im = ev.target.closest(".sgimg"); if(!im) return; ev.preventDefault();
    sgPick = im.dataset.sg; for(const r of document.querySelectorAll('input[name="sgpick"]')) r.checked = r.value === sgPick;
    drag = {id: ev.pointerId, x: ev.clientX, y: ev.clientY, k: $("sgPv").clientWidth/SG_PV.w}; try { im.setPointerCapture(ev.pointerId); } catch(e){} sgPvDraw(); });
  $("profBody").addEventListener("pointermove", ev => { if(!drag || ev.pointerId !== drag.id) return; const p = sgPos(sgPick);
    sgSet(sgPick, {dx: p.dx + (ev.clientX - drag.x)/drag.k, dy: p.dy + (ev.clientY - drag.y)/drag.k}); drag.x = ev.clientX; drag.y = ev.clientY; });
  const up = ev => { if(drag && ev.pointerId === drag.id) drag = null; };
  $("profBody").addEventListener("pointerup", up); $("profBody").addEventListener("pointercancel", up); }
$("profBody").addEventListener("input", ev => { if(ev.target.id === "sgSize") sgSet(sgPick, {s: ev.target.value/100}); if(ev.target.id === "sgRot") sgSet(sgPick, {r: +ev.target.value}); });
$("profBody").addEventListener("change", ev => { if(ev.target.name === "sgpick"){ sgPick = ev.target.value; const b = $("profBody").querySelector("[data-sgreset]"); if(b) b.textContent = `Put the ${sgPick === "sig" ? "signature" : "stamp"} back`; sgPvDraw(); } });
$("profBody").addEventListener("click", ev => { const b = ev.target.closest("[data-sgs],[data-sgr],[data-sgreset]"); if(!b) return; const p = sgPos(sgPick);
  if(b.dataset.sgs) sgSet(sgPick, {s: p.s + b.dataset.sgs/100}); if(b.dataset.sgr) sgSet(sgPick, {r: p.r + +b.dataset.sgr}); if(b.dataset.sgreset) sgSet(sgPick, {dx: 0, dy: 0, s: 1, r: 0}); });
addEventListener("resize", () => { if($("sgPv")) sgPvDraw(); });
let imgKind = "sig";
$("profBody").addEventListener("click", async ev => {
  const a = ev.target.closest("[data-img]"); if(a){ imgKind = a.dataset.img; $("imgFile").value = ""; $("imgFile").click(); return; }
  const x = ev.target.closest("[data-imgx]"); if(x){ const k = x.dataset.imgx === "sig" ? "sigImg" : "stampImg";
    if(!confirm(`Remove your ${x.dataset.imgx === "sig" ? "signature" : "stamp"} picture? You'll need one to sign reports.`)) return;
    delete profile[k]; saveProfile(); if(typeof syncSoon === "function") syncSoon(); renderSettings(); return; } });
$("imgFile").addEventListener("change", async () => { const f = $("imgFile").files[0]; if(!f) return; const m = $("imgMsg");
  if(m){ m.hidden = false; m.classList.remove("bad"); m.textContent = "Cleaning up the picture…"; }
  try { const im = await inkImage(f, imgKind); profile[imgKind === "sig" ? "sigImg" : "stampImg"] = im; saveProfile(); if(typeof syncSoon === "function") syncSoon(); renderSettings();
    const m2 = $("imgMsg"); if(m2){ m2.hidden = false; m2.textContent = `${imgKind === "sig" ? "Signature" : "Stamp"} saved${typeof ACC !== "undefined" && ACC.user ? " to your account" : " on this device"}. Check the preview — if paper or shadows still show, try a brighter photo.`; } }
  catch(e){ if(m){ m.hidden = false; m.classList.add("bad"); m.textContent = e.message || "Couldn't use that picture"; } } });
