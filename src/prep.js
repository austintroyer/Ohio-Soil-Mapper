/* ============================ where the job is, review checks (user, 2026-12-03; site-visit dates removed 2026-12-04) ============================
   The sign check gets the soil-log checks (depth gaps, clay vs texture, water table vs redox, limits deeper than the hole). */
function jobPlace(){   // where the site is: first test hole, else the subject parcel, else the address
  const h = holes()[0]; if(h){ const [lon, lat] = toLL(...h.pts[0]); return {lat, lon}; }
  if(selected.size){ const [lon, lat] = toLL(...[...selected.values()][0].c); return {lat, lon}; }
  const a = [meta.address, meta.address2].filter(Boolean).join(", "); return a ? {q: a + (/\bOH\b|Ohio/i.test(a) ? "" : ", Ohio")} : null; }
function fitBox(bb){ const pad = 0.3*Math.max(bb[2] - bb[0], bb[3] - bb[1], 400); fit([bb[0] - pad, bb[1] - pad, bb[2] + pad, bb[3] + pad], 18); }

/* ---- the sign check's soil-log checks: the log's own ones (clay vs texture, depth gaps) + water table vs redox + limits below the hole ---- */
function holeChecks(it){ const f = it.field; if(!f || !(f.hz || []).length) return []; const out = [];
  try { out.push(...checks(f)); } catch(e){}
  const deep = hzDeep(f), firstD = f.hz.find(z => z.depl), p = limOf(f, "pswt");
  if(firstD && p.blank) out.push(`Depletions start at ${firstD.top}" (${firstD.hz || "a horizon"}) but the perched seasonal water table is NA.`);
  if(!firstD && !f.hz.some(z => z.conc) && p.present) out.push(`Perched seasonal water table at ${p.v}" but no redox features are logged.`);
  for(const [k, name] of LIMS){ const l = limOf(f, k), v = numOr(l.v); if(l.present && v != null && deep != null && v > deep) out.push(`${name} at ${v}" is deeper than the hole (${deep}").`); }
  return out; }
