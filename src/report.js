/* ---------- soil report reading: find coordinates, test-hole numbers and header fields in text lines ---------- */
/* a page = {page, lines:[string], ocr:bool}; lines keep column gaps as runs of spaces */
const COORD_NUM = /((?<![A-Za-z])[NSEWnsew]\s*)?(-\s*)?(\d{1,3}\.\d{4,})(\s*°)?(\s*[NSEWnsew](?![a-z]))?/g;
function dmsToDec(line){   // 40°32'50.4"N  /  40° 32.840' N  → decimal with hemisphere letter kept
  return line.replace(/(\d{1,3})\s*°\s*(\d{1,2}(?:\.\d+)?)\s*['′’]\s*(?:(\d{1,2}(?:\.\d+)?)\s*(?:["″”]|''))?\s*([NSEWnsew])?/g, (m, d, mi, s, h) => {
    const v = +d + (+mi)/60 + (s ? +s/3600 : 0); return v.toFixed(7) + (h ? " " + h.toUpperCase() : "");
  });
}
function coordPairs(line){
  const t = dmsToDec(line), nums = [];
  for(const m of t.matchAll(COORD_NUM)){
    const pre = (m[1]||"").trim().toUpperCase(), post = (m[5]||"").trim().toUpperCase();
    nums.push({v: parseFloat(m[3]), neg: !!m[2], hemi: pre || post, start: m.index, end: m.index + m[0].length});
  }
  const out = [];
  for(let i = 0; i < nums.length - 1; i++){
    const a = nums[i], b = nums[i+1], gap = t.slice(a.end, b.start);
    const g = gap.replace(/\b(?:long(?:itude)?|lng|lon)\b\.?\s*:?/i, " ");
    if(g.length > 14 || !/^[\s,;\/|°NSEWnsew]*$/.test(g)) continue;
    let lat, lon, la = a, lo = b;
    if(a.v > 60 && b.v <= 60) [la, lo] = [b, a];                // longitude written first
    lat = la.v * ((la.neg || la.hemi === "S") ? -1 : 1);
    lon = lo.v * ((lo.neg || lo.hemi === "W" || !lo.hemi) ? -1 : 1);   // no sign: western hemisphere
    if(lo.hemi === "E") lon = Math.abs(lo.v);
    if(lat < 24 || lat > 50 || lon > -66 || lon < -125){ continue; }
    out.push({lat, lon, start: Math.min(a.start, b.start), end: Math.max(a.end, b.end), text: t});
    i++;
  }
  return out;
}
const HOLE_RE = /\b(test\s*hole|test\s*pit|soil\s*pit|boring|bore\s*hole|pit|auger\s*hole|T\.?H\.?|T\.?B\.?|T\.?P\.?|B)\s*(?:#|no\.?|number)?\s*[:|.\-#]*\s*(\d{1,3}[A-Za-z]?)\b/i;
function holeNumber(s){
  const m = s.match(HOLE_RE); if(!m) return null;
  if(/^b$/i.test(m[1]) && !/^\s*B\s*-?\s*\d/i.test(s.slice(m.index))) return null;   // a bare "B" only as B-1 / B1
  return m[2].toUpperCase();
}
const HEADER_FIELDS = [
  ["county",    /\bCounty\s*:\s*(.*)/i],
  ["township",  /\bTownship(?:\s*\/\s*Sec\.?)?\s*:\s*(.*)/i],
  ["address",   /\bProperty\s*(?:Address)?\s*\/?\s*(?:Location)?\s*:\s*(.*)/i],
  ["client",    /\bApplicant\s*(?:Name)?\s*:\s*(.*)/i],
  ["parcel",    /\b(?:Lot|Parcel)\s*#?\s*(?:No\.?)?\s*:\s*(.*)/i],
  ["date",      /\bDate(?:\s*Evaluated)?\s*:\s*(.*)/i],
  ["evaluator", /\bEvaluator\s*:\s*(.*)/i]];
const firstCell = s => s.split(/\s{3,}|\t|\|/).map(x => x.trim()).filter(Boolean)[0] || "";
function readReport(pages){
  const found = [], meta = {}, seen = new Set();
  for(const pg of pages){
    const L = pg.lines;
    for(let i = 0; i < L.length; i++){
      const line = L[i];
      for(const [k, re] of HEADER_FIELDS){ if(meta[k]) continue; const m = line.match(re);
        if(m){ let v = firstCell(m[1]);
          if(!v && pg.ocr){ const nx = L.slice(i + 1, i + 4).map(x => x.trim()).find(Boolean) || ""; if(!/:/.test(nx) && nx.length < 45) v = firstCell(nx); } if(k === "county") v = v.replace(/\s*county\s*$/i, "");
          if(v && !/^[_\s.:-]*$/.test(v) && v.length < 80) meta[k] = v; } }
      if(/map\s*center/i.test(line)) continue;
      for(const c of coordPairs(line)){
        const key = c.lat.toFixed(6) + "," + c.lon.toFixed(6); if(seen.has(key)) continue; seen.add(key);
        const before = c.text.slice(0, c.start), after = c.text.slice(c.end);
        const near = L.slice(Math.max(0, i - 3), i).join(" ");
        const isHole = /lat|long|gps|coord/i.test(before) || (/lat|long/i.test(near) && !before.trim());
        let num = null;
        if(isHole){ num = holeNumber(before);
          for(let k = i; num === null && k >= Math.max(0, i - 30); k--){ const n = holeNumber(k === i ? before : L[k]); if(n) num = n; } }
        let label = "";
        if(!isHole){ const cells = before.split(/\s{3,}|\t|\|/).map(s => s.trim()).filter(Boolean);
          label = cells.length ? cells[cells.length-1] : firstCell(after);
          label = label.replace(/[:\-–,]+$/, "").trim().slice(0, 40); }
        // a well mentioned with the coordinates (same line, or the line just above) → imports as a well, not a pin
        const WELL = /\bwells?\b/i, NOT_WELL = /well[\s-]*(?:drained|sorted|graded|defined|known|suited)|\bas\s+well\b/i, prev = i > 0 ? L[i-1] : "";
        const isWell = (WELL.test(before) && !NOT_WELL.test(before)) || (!before.trim() && WELL.test(prev) && !NOT_WELL.test(prev) && prev.trim().length < 60);
        // PSWT (perched seasonal water table) bores: placed like test holes (pink pins), labelled "PSWT 1", "PSWT 2"…
        const PSWT = /\bP\.?\s?S\.?\s?W\.?\s?T\b\.?[\s-]*(?:bore(?:\s*hole)?|boring|hole|test)?\s*(?:#|no\.?|number)?\s*[:.\-#]*\s*(\d{1,3}[A-Za-z]?)?/i;
        const pm = before.match(PSWT) || (!before.trim() && prev.trim().length < 60 ? prev.match(PSWT) : null);
        if(pm){ found.push({kind: "pswt", num: pm[1] ? pm[1].toUpperCase() : null, label: "", lat: c.lat, lon: c.lon, page: pg.page, ocr: !!pg.ocr, line: line.trim().replace(/\s{2,}/g, "  ").slice(0, 140)}); continue; }
        if(isWell){ found.push({kind: "well", num: null, label: "WELL", lat: c.lat, lon: c.lon, page: pg.page, ocr: !!pg.ocr, line: line.trim().replace(/\s{2,}/g, "  ").slice(0, 140)}); continue; }
        found.push({kind: isHole ? "hole" : "other", num, label, lat: c.lat, lon: c.lon, page: pg.page, ocr: !!pg.ocr, line: line.trim().replace(/\s{2,}/g, "  ").slice(0, 140)});
      }
    }
  }
  // number unlabeled test holes after the highest number found
  let next = Math.max(0, ...found.filter(f => f.num && /^\d+$/.test(f.num)).map(f => +f.num)) + 1;
  for(const f of found) if(f.kind === "hole" && !f.num) f.num = String(next++);
  for(const f of found) if(f.kind === "hole") f.label = (typeof holePrefix === "function" && holePrefix() ? holePrefix() + " " : "") + f.num;
  let nextP = Math.max(0, ...found.filter(f => f.kind === "pswt" && f.num && /^\d+$/.test(f.num)).map(f => +f.num)) + 1;
  for(const f of found) if(f.kind === "pswt"){ if(!f.num) f.num = String(nextP++); f.label = "PSWT " + f.num; }
  found.forEach((f, i) => { if(!f.label) f.label = "Point " + (i + 1); });
  // flag points far from the rest (likely typo or OCR misread)
  if(found.length > 2){ const med = a => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length/2)]; };
    const mLat = med(found.map(f => f.lat)), mLon = med(found.map(f => f.lon));
    for(const f of found){ const ft = Math.hypot((f.lat - mLat)*364000, (f.lon - mLon)*364000*Math.cos(mLat*Math.PI/180)); if(ft > 3000) f.far = Math.round(ft); } }
  return {points: found, meta};
}
/* rebuild text lines from pdf.js text items, keeping column gaps as runs of spaces */
function linesFromItems(items){
  const rows = [];
  for(const it of items){ if(!it.str || !it.str.trim()) continue;
    const x = it.transform[4], y = it.transform[5], h = Math.hypot(it.transform[2], it.transform[3]) || 10, w = it.width || it.str.length*h*0.5;
    let row = rows.find(r => Math.abs(r.y - y) < Math.max(2, h*0.45));
    if(!row){ row = {y, h, items: []}; rows.push(row); }
    row.items.push({x, w, s: it.str, cw: w/Math.max(1, it.str.length)}); }
  rows.sort((a, b) => b.y - a.y);
  return rows.map(r => { r.items.sort((a, b) => a.x - b.x); let s = "", end = null;
    for(const it of r.items){ if(end !== null){ const gap = it.x - end, cw = Math.max(2, it.cw);
        s += gap > cw*0.3 ? " ".repeat(Math.max(1, Math.min(12, Math.round(gap/cw)))) : ""; }
      s += it.s; end = it.x + it.w; }
    return s; });
}
