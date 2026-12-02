
/* ============================ import a soil report ============================ */
let pdfjsP = null, tessP = null, impCancel = false, impFound = [], impMeta = {};
const loadPdfjs = () => pdfjsP || (pdfjsP = import(new URL("lib/pdf.min.mjs", location.href).href).then(m => { m.GlobalWorkerOptions.workerSrc = new URL("lib/pdf.worker.min.mjs", location.href).href; return m; }));
const loadTess = () => tessP || (tessP = new Promise((res, rej) => { if(window.Tesseract) return res(window.Tesseract);
  const s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js"; s.onload = () => res(window.Tesseract);
  s.onerror = () => { tessP = null; rej(new Error("Couldn't load the text-recognition engine — check your connection.")); }; document.head.append(s); }));
const prog = (frac, msg) => { $("impBar").style.width = Math.round(Math.max(0, Math.min(1, frac))*100) + "%"; if(msg) $("impMsg").textContent = msg; };
let ocrWorker = null;
async function ocrCanvas(canvas, onMsg){
  const T = await loadTess();
  if(!ocrWorker){ onMsg("Loading text recognition (first time takes a moment)…"); ocrWorker = await T.createWorker("eng"); }
  const rot = (src, deg) => { if(!deg) return src; const c = document.createElement("canvas"), sw = deg % 180 !== 0;
    c.width = sw ? src.height : src.width; c.height = sw ? src.width : src.height; const g = c.getContext("2d");
    g.translate(c.width/2, c.height/2); g.rotate(deg*Math.PI/180); g.drawImage(src, -src.width/2, -src.height/2); return c; };
  const small = document.createElement("canvas"), k = Math.min(1, 1100/Math.max(canvas.width, canvas.height));
  small.width = Math.round(canvas.width*k); small.height = Math.round(canvas.height*k); small.getContext("2d").drawImage(canvas, 0, 0, small.width, small.height);
  // pick the page's orientation with a quick low-resolution pass, then read it properly
  let best = {deg: 0, conf: -1};
  for(const deg of [0, 90, 270, 180]){ if(impCancel) throw new Error("cancelled");
    onMsg(`Checking page orientation (${deg}°)…`);
    const {data} = await ocrWorker.recognize(rot(small, deg));
    const words = (data.text.match(/[A-Za-z]{3,}/g) || []).length, conf = data.confidence*Math.min(1, words/25);
    if(conf > best.conf) best = {deg, conf};
    if(data.confidence > 70 && words > 25) break; }
  onMsg("Reading the scanned page…");
  const {data} = await ocrWorker.recognize(rot(canvas, best.deg));
  return data.text.split(/\r?\n/);
}
async function readFiles(files){
  impCancel = false; impFound = []; impMeta = {};
  $("impDlg").hidden = false; $("impProg").hidden = false; $("impRes").hidden = true; $("impGo").disabled = true;
  $("impName").textContent = files.length > 1 ? `(${files.length} files)` : files[0].name; prog(0, "Opening…");
  const pages = [];
  try {
    for(let fi = 0; fi < files.length; fi++){ const f = files[fi], base = fi/files.length, span = 1/files.length;
      if(/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)){
        const pdfjs = await loadPdfjs();
        const doc = await pdfjs.getDocument({data: new Uint8Array(await f.arrayBuffer())}).promise;
        for(let p = 1; p <= doc.numPages; p++){ if(impCancel) return;
          prog(base + span*(p-1)/doc.numPages, `Reading page ${p} of ${doc.numPages}${files.length > 1 ? " — " + f.name : ""}…`);
          const page = await doc.getPage(p), tc = await page.getTextContent(), lines = linesFromItems(tc.items);
          if(lines.join("").replace(/\s/g, "").length > 40){ pages.push({page: p, file: f.name, lines}); continue; }
          // scanned page: render and run OCR
          const vp = page.getViewport({scale: 1}), sc = Math.min(3.2, 2600/Math.max(vp.width, vp.height)), v2 = page.getViewport({scale: sc});
          const c = document.createElement("canvas"); c.width = Math.round(v2.width); c.height = Math.round(v2.height);
          const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
          await page.render({canvasContext: g, viewport: v2}).promise;
          const ol = await ocrCanvas(c, m => prog(base + span*(p-0.5)/doc.numPages, `Page ${p}: ${m}`));
          pages.push({page: p, file: f.name, lines: ol, ocr: true}); }
      } else if(/^image\//.test(f.type)){
        const bmp = await createImageBitmap(f), c = document.createElement("canvas"), k = Math.min(1, 3000/Math.max(bmp.width, bmp.height));
        c.width = Math.round(bmp.width*k); c.height = Math.round(bmp.height*k); c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
        const ol = await ocrCanvas(c, m => prog(base + span/2, `${f.name}: ${m}`));
        pages.push({page: 1, file: f.name, lines: ol, ocr: true});
      } else throw new Error(`${f.name} isn't a PDF or an image.`);
    }
  } catch(err){ if(impCancel || err.message === "cancelled") return; prog(1, ""); $("impMsg").innerHTML = `<span class="bad">${esc(err.message || "Couldn't read that file.")}</span>`; return; }
  if(impCancel) return;
  const res = readReport(pages); impFound = res.points; impMeta = res.meta;
  showFound(files.length > 1);
}
function showFound(multi){
  $("impProg").hidden = true; $("impRes").hidden = false;
  const n = impFound.length, ocr = impFound.some(f => f.ocr);
  $("impSum").innerHTML = n ? `Found <b>${n} location${n > 1 ? "s" : ""}</b>. Check the numbers, untick anything you don't want, then place them.` +
      (ocr ? ` <span class="bad">Some came from a scanned page — text recognition can misread digits, so compare them with the report.</span>` : "")
    : `<span class="bad">No latitude/longitude found in this report.</span> You can still add test holes by hand with <b>Add Pin</b>.`;
  const tb = $("impRows"); tb.textContent = "";
  impFound.forEach((f, i) => { const tr = document.createElement("tr");
    const warn = [f.kind === "well" ? "places a well" : "", f.ocr ? "scanned — verify" : "", f.far ? `${(f.far/5280).toFixed(1)} mi from the others` : ""].filter(Boolean).join(" · ");
    tr.innerHTML = `<td><input type="checkbox" data-i="${i}" ${f.far && f.far > 26400 ? "" : "checked"} aria-label="Use this point"></td>
      <td><input class="inp" data-f="label" data-i="${i}" value="${esc(f.label)}" style="width:130px"></td>
      <td><input class="inp" data-f="lat" data-i="${i}" value="${f.lat.toFixed(6)}" inputmode="decimal" style="width:112px"></td>
      <td><input class="inp" data-f="lon" data-i="${i}" value="${f.lon.toFixed(6)}" inputmode="decimal" style="width:118px"></td>
      <td class="src">${multi ? esc(f.file || "") + " " : ""}p${f.page}: ${esc(f.line)}${warn ? `<div class="warn">${esc(warn)}</div>` : ""}</td>`;
    tb.append(tr); });
  const m = Object.entries(impMeta).filter(([k, v]) => v);
  $("impMeta").textContent = m.length ? "Also read for the title block: " + m.map(([k, v]) => `${k} ${v}`).join(" · ") : "";
  $("impGo").textContent = n ? `Place ${n} on the map` : "Close";
  $("impGo").disabled = false;
  const recount = () => { const c = tb.querySelectorAll("input[type=checkbox]:checked").length; $("impGo").textContent = n ? (c ? `Place ${c} on the map` : "Place nothing") : "Close"; };
  tb.addEventListener("change", recount); recount();
}
$("impGo").addEventListener("click", () => {
  const tb = $("impRows"), use = [];
  for(const cb of tb.querySelectorAll("input[type=checkbox]")){ if(!cb.checked) continue; const i = +cb.dataset.i, get = f => tb.querySelector(`input[data-f=${f}][data-i="${i}"]`).value;
    const lat = parseFloat(get("lat")), lon = parseFloat(get("lon"));
    if(!isFinite(lat) || !isFinite(lon)) continue;
    use.push({...impFound[i], label: get("label").trim(), lat, lon: lon > 0 ? -lon : lon}); }
  $("impDlg").hidden = true;
  if(!use.length) return;
  const before = snap(); const placed = [];
  for(const f of use){
    const p = toMerc(f.lon, f.lat);
    const dup = items.find(i => (i.type === "pin" || i.type === "well") && Math.hypot(i.pts[0][0]-p[0], i.pts[0][1]-p[1]) < 0.05);
    if(dup) continue;
    if(f.kind === "well"){ const w = {id: nextId++, type: "well", pts: [p], style: styleFor("well"), label: f.label || "WELL", legend: ""}; items.push(w); placed.push(w); continue; }
    placed.push(addPin(p, f.label, f.kind === "pswt" ? "hole" : f.kind, f.kind === "other" ? {color: "#0a84ff"} : null)); }   // PSWT bores: same pink as test holes
  for(const [k, v] of Object.entries(impMeta)) if(v && !meta[k]) meta[k] = v;
  commit(before);
  if(placed.length){ const b = bbox([placed.map(i => i.pts[0])]), pad = Math.max(60, Math.max(b[2]-b[0], b[3]-b[1])*0.6);
    fit([b[0]-pad, b[1]-pad, b[2]+pad, b[3]+pad], 19.5); setTool("select"); note(`Placed ${placed.length} on the map`); }
  else note("Those points are already on the map");
});
$("impCancel").addEventListener("click", () => { impCancel = true; $("impDlg").hidden = true; });
$("importBtn").addEventListener("click", () => $("importFile").click());

$("importFile").addEventListener("change", () => { const fs = [...$("importFile").files]; $("importFile").value = ""; if(fs.length) readFiles(fs); });
// drop a report anywhere on the map
document.addEventListener("dragover", ev => { if([...ev.dataTransfer.types].includes("Files")) ev.preventDefault(); });
document.addEventListener("drop", ev => { const fs = [...(ev.dataTransfer.files || [])]; if(!fs.length) return; ev.preventDefault();
  const json = fs.find(f => /\.json$/i.test(f.name)); if(json){ json.text().then(t => { const before = snap(); loadProject(JSON.parse(t)); undo.push(before); touched(); fitItems(); }).catch(e => alert(e.message)); return; }
  const ok = fs.filter(f => /pdf|image/.test(f.type) || /\.pdf$/i.test(f.name)); if(ok.length) readFiles(ok); });
