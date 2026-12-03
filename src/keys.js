/* ---- search keys, shared with the index builder (tools/index/keys.mjs loads this file): typed text and the indexed
   records are turned into the same plain form, so "18488 Shifferly Road" finds "18488 SHIFFERLY RD" ---- */
const ST_WORDS = {ROAD: "RD", STREET: "ST", AVENUE: "AVE", AV: "AVE", DRIVE: "DR", LANE: "LN", COURT: "CT", BOULEVARD: "BLVD", CIRCLE: "CIR", PLACE: "PL",
  TRAIL: "TRL", PARKWAY: "PKWY", TERRACE: "TER", HIGHWAY: "HWY", NORTH: "N", SOUTH: "S", EAST: "E", WEST: "W", NORTHEAST: "NE", NORTHWEST: "NW",
  SOUTHEAST: "SE", SOUTHWEST: "SW", TOWNSHIP: "TWP"};
const plainKey = s => String(s || "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
function canonStreet(s){   // "State Route 83" / "St Rt 83" → "SR 83", "County Road 22" → "CR 22", "Township Road 447" → "TR 447"
  return (" " + plainKey(s) + " ").replace(/ (STATE|ST) (ROUTE|RT|RTE|HWY|HIGHWAY|ROAD|RD) /g, " SR ").replace(/ COUNTY (ROAD|RD|RT|ROUTE|HWY|HIGHWAY) /g, " CR ")
    .replace(/ (TOWNSHIP|TWP) (ROAD|RD|HWY) /g, " TR ").replace(/ US (ROUTE|RT|RTE|HWY|HIGHWAY) /g, " US ").trim(); }
function normA(s){ return plainKey(canonStreet(s)).split(" ").map(w => ST_WORDS[w] || w).join(" "); }   // addresses
function normO(s){ return plainKey(s); }                                                                    // owner names, as written (last name first)
function normP(s){ return String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }                        // parcel #s: letters and digits only
function situsSplit(raw){   // statewide parcel layer: "817  SYLVAN SHORES DR  SOUTH VIENNA 45369" → ["817 SYLVAN SHORES DR", "SOUTH VIENNA 45369"]
  const segs = String(raw || "").trim().split(/\s{2,}/).map(x => x.replace(/\s+/g, " ").trim()).filter(Boolean); if(!segs.length) return ["", ""];
  const last = segs[segs.length - 1];
  if(segs.length > 1 && /^[A-Za-z][A-Za-z .'-]*\s+\d{5}(-\d{4})?$/.test(last)){ segs.pop(); return [segs.join(" "), last]; }
  if(segs.length > 2 && /^\d{5}(-\d{4})?$/.test(last) && /^[A-Za-z][A-Za-z .'-]*$/.test(segs[segs.length - 2])){ const z = segs.pop(), c = segs.pop(); return [segs.join(" "), c + " " + z]; }
  return [segs.join(" "), ""]; }
