/* ============================ office prep checklist, site-visit scheduling, review checks (user, 2026-12-03) ============================
   Job info opens with a short prep checklist (parcel found, applicant, report goes to, visit set, saved for offline, past test holes
   within a mile, soils preview) and a Site visit section (optional date + time — no separate "Scheduled" stage; Add to calendar
   = an .ics file the phone/computer calendar opens; Directions = Google Maps to the test hole / parcel / address).
   The Jobs page shows the visit on each card, an "Upcoming visits" filter and a "Today" line. The sign check gets the soil-log
   checks (depth gaps, clay vs texture, water table vs redox, limits deeper than the hole). */
function visitWhen(m){ if(!m || !m.visitDate) return null; const [y, mo, d] = m.visitDate.split("-").map(Number); if(!y) return null;
  const [hh, mm] = String(m.visitTime || "").split(":").map(Number); return new Date(y, mo - 1, d, isFinite(hh) ? hh : 0, isFinite(mm) ? mm : 0); }
function visitText(m, short){ const t = visitWhen(m); if(!t) return ""; const today = new Date(), tm = new Date(Date.now() + 864e5);
  const day = t.toDateString() === today.toDateString() ? "Today" : t.toDateString() === tm.toDateString() ? "Tomorrow" : t.toLocaleDateString("en-US", {weekday: "short", month: "short", day: "numeric"});
  return (short ? "" : "Visit ") + day + (m.visitTime ? " " + t.toLocaleTimeString([], {hour: "numeric", minute: "2-digit"}) : ""); }
const visitPast = m => { const t = visitWhen(m); if(!t) return true; const end = new Date(t); end.setHours(23, 59, 59); return end < new Date(); };   // a visit counts as upcoming all of its day
function jobPlace(){   // where the site is: first test hole, else the subject parcel, else the address
  const h = holes()[0]; if(h){ const [lon, lat] = toLL(...h.pts[0]); return {lat, lon}; }
  if(selected.size){ const [lon, lat] = toLL(...[...selected.values()][0].c); return {lat, lon}; }
  const a = [meta.address, meta.address2].filter(Boolean).join(", "); return a ? {q: a + (/\bOH\b|Ohio/i.test(a) ? "" : ", Ohio")} : null; }
function prepHTML(){
  const near = typeof pastWithin === "function" ? pastWithin(1) : null, rg = !!meta.designerId, off = meta.offlineAt;
  const items = [
    [!!meta.parcel, "Parcel found", meta.parcel ? "Parcel # " + meta.parcel : "Find parcel fills in parcel #, address, county, township", meta.parcel ? "" : `<button type="button" class="btn alt sm" data-prep="parcel">Find parcel</button>`],
    [!!(meta.client && meta.appPhone), "Applicant name and phone", meta.client && meta.appPhone ? meta.client + " · " + meta.appPhone : "Fill in below", ""],
    [rg, "Report goes to", rg ? meta.designerName : "Pick the designer or contractor (below)", ""],
    [!!meta.visitDate, "Site visit set", meta.visitDate ? visitText(meta) : "Optional — date and time below", ""],
    [!!off, "Saved for offline", off ? "Map saved " + fmtDate(off) + " — works without signal" : "For sites with no signal", `<button type="button" class="btn alt sm" data-prep="offline">${off ? "Save again" : "Save for offline"}</button>`],
    [null, "Past test holes within a mile", near == null ? "Shows once the parcel is found" : near.length ? `${near.length} of yours — grey dots on the map` : "None of yours", near && near.length ? `<button type="button" class="btn alt sm" data-prep="map">Show</button>` : ""],
    [null, "Soils preview", "The NRCS soil survey map units on the map", `<button type="button" class="btn alt sm" data-prep="soils">Show soils</button>`]];
  const done = items.filter(i => i[0] === true).length, of = items.filter(i => i[0] !== null).length;
  return `<details class="prep"${done < of && !reportLocked() ? " open" : ""}><summary><b>Office prep</b><span>${done} of ${of} done</span></summary><ul class="preplist">${items.map(([ok, t, sub, act]) =>
    `<li class="${ok === true ? "ok" : ok === false ? "todo" : "info"}"><span class="pk" aria-hidden="true">${ok === true ? "✓" : ok === false ? "" : "i"}</span><div><b>${esc(t)}</b><span>${esc(sub)}</span></div>${act}</li>`).join("")}</ul></details>`; }
function visitHTML(){ return `<h4>Site visit</h4><div class="g2">` + fld("Date", `<input class="inp" type="date" data-j="visitDate" value="${esc(meta.visitDate || "")}">`) + fld("Time", `<input class="inp" type="time" data-j="visitTime" value="${esc(meta.visitTime || "")}">`) + `</div>` +
  `<div class="row prow"><button type="button" class="btn alt sm" data-prep="ics"${meta.visitDate ? "" : " disabled"}>Add to calendar</button><button type="button" class="btn alt sm" data-prep="dir">Directions</button>${meta.visitDate ? `<button type="button" class="btn alt sm" data-prep="novisit">Clear</button>` : ""}</div>`; }
function icsFile(){ const t = visitWhen(meta); if(!t) return null; const p = jobPlace(), pad = n => String(n).padStart(2, "0");
  const d = x => `${x.getFullYear()}${pad(x.getMonth() + 1)}${pad(x.getDate())}`, dt = x => d(x) + "T" + pad(x.getHours()) + pad(x.getMinutes()) + "00";
  const end = new Date(t.getTime() + 90*60e3), esc2 = s => String(s || "").replace(/([,;\\])/g, "\\$1").replace(/\n/g, "\\n");
  const where = [meta.address, meta.address2].filter(Boolean).join(", ") || (p && p.lat ? `${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}` : "");
  const desc = [meta.client && "Applicant: " + meta.client, meta.appPhone && "Phone: " + meta.appPhone, meta.parcel && "Parcel: " + meta.parcel, meta.note].filter(Boolean).join("\n");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Ohio Soil Mapper//EN", "BEGIN:VEVENT", `UID:${meta.jobId || Date.now()}-visit@soilmapper`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    meta.visitTime ? `DTSTART:${dt(t)}` : `DTSTART;VALUE=DATE:${d(t)}`, meta.visitTime ? `DTEND:${dt(end)}` : `DTEND;VALUE=DATE:${d(new Date(t.getTime() + 864e5))}`,
    `SUMMARY:${esc2("Soil evaluation – " + jobName(meta))}`, `LOCATION:${esc2(where)}`, `DESCRIPTION:${esc2(desc)}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n"); }
function directionsURL(){ const p = jobPlace(); if(!p) return null;
  return "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(p.lat != null ? `${p.lat.toFixed(6)},${p.lon.toFixed(6)}` : p.q); }
$("jobBody").addEventListener("click", ev => { const b = ev.target.closest("[data-prep]"); if(!b) return; const a = b.dataset.prep;
  if(a === "parcel"){ touched(); startParcelPick(); }
  if(a === "map"){ $("jobDlg").hidden = true; if(curMode() === "map") setMode("evaluate"); const near = pastWithin(1) || []; if(near.length){ const xs = near.map(h => h.p[0]), ys = near.map(h => h.p[1]); fitBox([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]); } }
  if(a === "soils"){ $("jobDlg").hidden = true; if(!$("L_soils").checked){ $("L_soils").checked = true; $("L_soils").dispatchEvent(new Event("change")); } note("Soil survey on — map unit symbols show when zoomed in. Layers to turn it off.", 4000); }
  if(a === "offline" && typeof saveOffline === "function") saveOffline();
  if(a === "ics"){ const s = icsFile(); if(s) save(new Blob([s], {type: "text/calendar"}), `Visit_${fileBase()}.ics`, "text/calendar"); }
  if(a === "dir"){ const u = directionsURL(); if(!u){ note("Add the property address or find the parcel first", 3500); return; } window.open(u, "_blank"); }
  if(a === "novisit"){ delete meta.visitDate; delete meta.visitTime; touched(); openJob(false); } });
$("jobBody").addEventListener("change", ev => { const k = ev.target.dataset && ev.target.dataset.j; if(k === "visitDate" || k === "visitTime"){ meta[k] = ev.target.value; touched(); jobsSaveCurrent();
  const b = $("jobBody").querySelector('[data-prep="ics"]'); if(b) b.disabled = !meta.visitDate; } });
function fitBox(bb){ const pad = 0.3*Math.max(bb[2] - bb[0], bb[3] - bb[1], 400); fit([bb[0] - pad, bb[1] - pad, bb[2] + pad, bb[3] + pad], 18); }

/* ---- the sign check's soil-log checks: the log's own ones (clay vs texture, depth gaps) + water table vs redox + limits below the hole ---- */
function holeChecks(it){ const f = it.field; if(!f || !(f.hz || []).length) return []; const out = [];
  try { out.push(...checks(f)); } catch(e){}
  const deep = hzDeep(f), firstD = f.hz.find(z => z.depl), p = limOf(f, "pswt");
  if(firstD && p.blank) out.push(`Depletions start at ${firstD.top}" (${firstD.hz || "a horizon"}) but the perched seasonal water table is NA.`);
  if(!firstD && !f.hz.some(z => z.conc) && p.present) out.push(`Perched seasonal water table at ${p.v}" but no redox features are logged.`);
  for(const [k, name] of LIMS){ const l = limOf(f, k), v = numOr(l.v); if(l.present && v != null && deep != null && v > deep) out.push(`${name} at ${v}" is deeper than the hole (${deep}").`); }
  return out; }

/* ---- Jobs page: the visit on each card, "Upcoming visits", and a line for today's visits ---- */
function jobsTodayHTML(list){ const today = list.filter(r => { const m = recMeta(r), t = visitWhen(m); return t && t.toDateString() === new Date().toDateString() && !jobStatus(m).done; })
    .sort((a, b) => visitWhen(recMeta(a)) - visitWhen(recMeta(b)));
  return today.length ? `<button type="button" class="jtoday" data-today="1"><b>Today</b> ${today.map(r => esc(`${jobName(recMeta(r))}${recMeta(r).visitTime ? " " + visitWhen(recMeta(r)).toLocaleTimeString([], {hour: "numeric", minute: "2-digit"}) : ""}`)).join(" · ")}</button>` : ""; }
