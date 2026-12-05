/* ============================ Settings: account, evaluator profile, preferences (user, 2026-12-02) ============================
   One screen (⋯ → Settings…, or the gear on the Jobs page). The evaluator profile and preferences are saved to the account
   so every signed-in device gets them; device-only things (test GPS, install) stay on the device. */
const SET_KEYS = {profile: PROFILE_KEY, style2: KEY + "-style2", styles: LIB_KEY, activeStyle: KEY + "-activeStyle", sheet: KEY + "-sheet", dpi: KEY + "-dpi", layers: KEY + "-layers", contacts: KEY + "-contacts", limBlank: KEY + "-limblank", landuse: KEY + "-landuse", hzlist: KEY + "-hzlist", colmatrix: KEY + "-colmatrix", colconc: KEY + "-colconc", coldepl: KEY + "-coldepl", mailSubj: KEY + "-mailsubj", mailBody: KEY + "-mailbody", mailReply: KEY + "-mailreply", rfont: KEY + "-rfont", holeStyle: KEY + "-holestyle"};
function setSnapshot(){ const o = {}; for(const [k, ls] of Object.entries(SET_KEYS)){ try { const v = localStorage.getItem(ls); if(v != null) o[k] = v; } catch(e){} } return o; }
function setApply(o){   // write account settings onto this device and into the running app
  for(const [k, ls] of Object.entries(SET_KEYS)) if(o[k] != null) try { localStorage.setItem(ls, o[k]); } catch(e){}
  const P = s => { try { return JSON.parse(s); } catch(e){ return null; } };
  if(o.profile){ const p = P(o.profile); if(p){ for(const k of Object.keys(profile)) delete profile[k]; Object.assign(profile, p); } }
  if(typeof rfontApply === "function") rfontApply();
  if(o.style2){ const s = P(o.style2); if(s){ for(const k of Object.keys(styleMem)) delete styleMem[k]; Object.assign(styleMem, s); } }
  if(o.styles){ const s = P(o.styles); if(Array.isArray(s)) LIB = s.filter(x => x.group === "line"); }
  if(o.activeStyle){ const a = P(o.activeStyle) || {}; for(const k in activeStyle) activeStyle[k] = a[k] && LIB.find(s => s.id === a[k]) ? a[k] : null; }
  if(o.sheet){ const s = P(o.sheet) || {}; if(PAGES[s.page]) PV.page = s.page; }
  if(o.dpi && $("pvDpi").querySelector(`option[value="${o.dpi}"]`)) $("pvDpi").value = o.dpi;
  if(!$("profDlg").hidden) renderSettings(); }
async function settingsSync(uid){
  const ls = k => { try { return localStorage.getItem(KEY + k); } catch(e){ return null; } }, put = (k, v) => { try { localStorage.setItem(KEY + k, v); } catch(e){} };
  const srv = await apiCall("GET", "/api/settings"), server = srv.data || null, local = setSnapshot();
  const last = ls("-setuser") === uid ? JSON.parse(ls("-setlast") || "null") : null;   // what this device and the account last agreed on
  let merged;
  if(!last) merged = {...local, ...(server || {})};   // first time on this device: the account's settings win, anything it lacks comes from here
  else { merged = {}; for(const k of new Set([...Object.keys(local), ...Object.keys(server || {})])){
      const lc = local[k] !== last[k], sc = !!server && server[k] !== last[k];
      merged[k] = lc && !sc ? local[k] : sc ? server[k] : local[k]; if(merged[k] == null) delete merged[k]; } }
  const same = (a, b) => JSON.stringify(a, Object.keys(a || {}).sort()) === JSON.stringify(b, Object.keys(b || {}).sort());
  if(!server || !same(merged, server)) await apiCall("PUT", "/api/settings", {updated: Date.now(), data: merged});
  if(!same(merged, local)) setApply(merged);
  put("-setlast", JSON.stringify(merged)); put("-setuser", uid);
}
/* ---- the Settings screen ---- */
/* Settings (user, 2026-12-04): a full page (the dark Ohio Soil Mapper menu stays on the left on the Jobs page) with three sections you tap
   into — Evaluator profile, Preferences, This device */
let setSec = "";
const SET_SECS = [["profile", "Evaluator profile", "Your name, company, certification, signature and stamp"],
  ["prefs", "Preferences", "Soil report menus, Styles library and Observations library — saved with your account"], ["device", "This device", "Layout, test GPS, install the app, app version"]];
/* Settings is a tree (user's sketches, 2026-12-04): the tab row shows one level; picking a tab with its own sections opens those as the next
   row ("keeps opening up"); the path shows in the side menu under Settings (and in the title on phones) to jump back up.
   Settings → Evaluator Profile (profile + signature & stamp on one page) · Preferences (Styles · Observations ·
   Soil Report Menus (Land Use / Vegetation · Limiting Conditions · …)) · This Device */
let setPath = [], setLevel = 0;   // setLevel = which row of tabs shows (only one at a time, user 2026-12-04); a big Back goes up a row   // ids from the top, e.g. ["prefs", "menus", "landuse"]; [] = the top row with nothing picked
const SET_TREE = [
  {id: "account", t: "Account", h4: "Account"},   // its own tab, first (user, 2026-12-04: Account · Evaluator Profile · Preferences · This Device)
  {id: "profile", t: "Evaluator Profile", h4: "Evaluator profile"},   // signature & stamp are on the same page (user, 2026-12-04)
  {id: "prefs", t: "Preferences", kids: [{id: "styles", t: "Styles", lib: "line"}, {id: "obs", t: "Observations", lib: "obs"},
    {id: "holestyle", t: "Test Hole Style", h4: "Test hole style"},
    {id: "menus", t: "Soil Report Menus", kids: [{id: "landuse", t: "Land Use / Vegetation", h4: "Land Use / Vegetation"}, {id: "lim", t: "Limiting Conditions", h4: "Limiting conditions"}, {id: "hz", t: "Horizons", h4: "Horizons"}, {id: "matrix", t: "Matrix Color", h4: "Matrix Color"}, {id: "conc", t: "Concentrations", h4: "Concentrations"}, {id: "depl", t: "Depletions", h4: "Depletions"}]}, {id: "rfont", t: "Report Font", h4: "Report font"}, {id: "email", t: "Email", h4: "Email"}]},
  {id: "device", t: "This Device"}];
const setNode = path => { let list = SET_TREE, n = null; for(const id of path){ n = (list || []).find(x => x.id === id); if(!n) return null; list = n.kids; } return n; };
function setOpen(path){ path = path.filter(Boolean); while(path.length && !setNode(path)) path.pop();   // the first tab is always picked, at every level (user)
  let n = setNode(path); if(!path.length){ path = [SET_TREE[0].id]; n = SET_TREE[0]; } while(n && n.kids){ path.push(n.kids[0].id); n = n.kids[0]; } setPath = path; }
const SET_ALIAS = {profile: ["profile"], details: ["profile"], prefs: ["prefs", "styles"], device: ["device"], sig: ["profile"], account: ["account"],
  styles: ["prefs", "styles"], obs: ["prefs", "obs"], email: ["prefs", "email"], rfont: ["prefs", "rfont"], holestyle: ["prefs", "holestyle"], menus: ["prefs", "menus"], landuse: ["prefs", "menus", "landuse"], lim: ["prefs", "menus", "lim"], hz: ["prefs", "menus", "hz"], matrix: ["prefs", "menus", "matrix"], conc: ["prefs", "menus", "conc"], depl: ["prefs", "menus", "depl"]};
function openSettings(sec){ const deep = typeof sec === "string" && sec; setOpen(deep ? (sec.includes("/") ? sec.split("/") : SET_ALIAS[sec] || [sec]) : []); setLevel = deep ? setPath.length - 1 : 0;
  renderSettings(); $("profDlg").hidden = false;
  if(sec === "sig") requestAnimationFrame(() => { const h = $("sgSec"); if(h) h.scrollIntoView({block: "start"}); }); }
const openProfile = () => openSettings("profile");   // older call sites ("fill in your profile")
function rfPreviewFaces(){ if($("rfFaces")) return; const st = document.createElement("style"); st.id = "rfFaces";   // each Report Font for its preview; only downloaded when shown
  st.textContent = RFONTS.map(f => `@font-face{font-family:"RF-${f.id}";src:url(fonts/report/${f.id}.ttf) format("truetype");font-display:swap}`).join(""); document.head.append(st); }
function renderSettings(){
  const signed = typeof ACC !== "undefined" && ACC.user, accOn = typeof ACC !== "undefined" && (ACC.pk || ACC.test);
  const parts = {}; let h = `<h4>Account</h4>`;
  if(signed) h += `<p>Signed in as <b>${esc(ACC.user.email || "")}</b></p><p class="hint">${esc(syncMsg || "")}${syncLast ? " · last backup " + new Date(syncLast).toLocaleTimeString([], {hour: "numeric", minute: "2-digit"}) : ""}</p>` +
      `<div class="row"><button type="button" class="btn alt sm" data-set="sync">Back up now</button><button type="button" class="btn alt sm" data-set="out">Sign out</button></div>`;
  else if(accOn) h += `<p class="hint">Sign in to back up your jobs and keep your profile and preferences on every device.</p><div class="row"><button type="button" class="btn sm" data-set="in">Sign in</button></div>`;
  else h += `<p class="hint">Accounts aren't available right now — everything is saved on this device.</p>`;
  h += `<h4>Evaluator profile</h4>` + PF.map(([k, l]) => fld(l, `<input class="inp" data-p="${k}" value="${esc(profile[k] || "")}" autocomplete="off"${k === "phone" ? ' inputmode="tel"' : ""}>`)).join("") +
    `<p class="hint">Printed on every soil evaluation form.${signed ? " Saved to your account." : " Saved on this device — sign in to keep it on every device."}</p>`;
  h += sigSettingsHTML();
  parts.profile = h; h = "";
  h += `<div class="row"><button type="button" class="btn alt sm" data-set="lib">Styles library</button><button type="button" class="btn alt sm" data-set="obslib">Observations library</button></div>` +
    `<p class="hint">Styles set how lines, areas, pins and labels look on the soil map. Your saved styles and the last style used for each drawing tool${signed ? " are saved to your account." : " are kept with your account once you sign in."}</p>`;
  h += `<h4>Land Use / Vegetation</h4>` + fld("Your choices — one per line", `<textarea class="inp" id="setLanduse" rows="${Math.min(14, Math.max(6, landUses().length + 1))}" aria-label="Land use / vegetation choices">${esc(landUses().join("\n"))}</textarea>`) +
    `<p class="hint">These are the choices in the soil log's Land Use / Vegetation list (Type… is always there too).</p><div class="row"><button type="button" class="btn alt sm" data-set="ludef">Back to the standard list</button></div>`;
  h += `<h4>Horizons</h4>` + fld("Your horizon names — one per line", `<textarea class="inp" id="setHzList" rows="${Math.min(14, Math.max(6, hzPrefs().length + 1))}" autocapitalize="none" spellcheck="false" placeholder="e.g.&#10;Ap&#10;Bt1&#10;Bt2" aria-label="Horizon names">${esc(hzPrefs().join("\n"))}</textarea>`) +
    `<p class="hint">Left empty, you type each horizon name in the soil log. Add names here and the Horizon box becomes a dropdown of them (Type… is always at the top for anything else).</p>`;
  for(const [k, title, hint] of [["matrix", "Matrix Color", "the soil log's Matrix Color list"], ["conc", "Concentrations", "the redox Concentrations list"], ["depl", "Depletions", "the redox Depletions list"]])
    h += `<h4>${title}</h4>` + fld("Munsell colors — one per line", `<textarea class="inp" data-col="${k}" rows="${Math.min(16, Math.max(8, colorList(k).length + 1))}" autocapitalize="characters" spellcheck="false" aria-label="${title} colors">${esc(colorList(k).join("\n"))}</textarea>`) +
      `<p class="hint">The choices in ${hint} (Type… is always there too). Write them as on the Munsell chart, e.g. 10YR 5/6, or N 5/ for neutral gray.</p><div class="row"><button type="button" class="btn alt sm" data-set="coldef" data-k="${k}">Back to the standard list</button></div>`;
  { const lb = limBlankPref(); h += `<h4>Limiting conditions</h4><div class="fld"><span>When one isn't found, fill it in as</span><div class="seg" role="radiogroup" aria-label="Limiting conditions not found">` +
      [["na", "N/A"], ["deep", "&gt; deepest depth"]].map(([v, l]) => `<label><input type="radio" name="limblank" value="${v}"${lb === v ? " checked" : ""}>${l}</label>`).join("") + `</div></div>` +
      `<p class="hint">“&gt; deepest depth” uses the bottom of each test hole's profile, e.g. &gt;60. You can still type a depth (or pick N/A) on any line.</p>`; }
  { const hs = holeStyle(), custom = !HOLE_PREFIXES.includes(hs.prefix);   // Test Hole Style (user, 2026-12-04)
    h += `<h4>Test hole style</h4><p class="hint">How new test holes look on the map and what they're called. Test holes you already have keep theirs.</p>` +
      `<div class="hsprev" id="hsPrev" aria-hidden="true"></div>` +
      `<div class="fld"><span>Name</span><div class="seg" role="radiogroup" aria-label="Test hole name">` +
        [...HOLE_PREFIXES, "custom"].map(v => `<label><input type="radio" name="hsPre" value="${v}"${(v === "custom" ? custom : hs.prefix === v) ? " checked" : ""}>${v === "custom" ? "Custom" : v}</label>`).join("") + `</div></div>` +
      `<div class="fld" id="hsCustW"${custom ? "" : " hidden"}><span>Your own (up to 8 letters — leave empty for just the number)</span><input class="inp" id="hsCust" maxlength="8" autocapitalize="characters" autocomplete="off" value="${esc(custom ? hs.prefix : "")}" placeholder="e.g. PIT"></div>` +
      `<div class="fld"><span>Icon</span><div class="seg hsshape" role="radiogroup" aria-label="Test hole icon">` + SHAPE_OPTS.map(([v, svg]) => `<label title="${v}"><input type="radio" name="hsShape" value="${v}"${hs.shape === v ? " checked" : ""}>${svg}</label>`).join("") + `</div></div>` +
      `<div class="fld"><span>Color</span><div class="swatches hssw">` + PRESETS.map(c => `<button type="button" data-hsc="${c}" style="background:${c}" aria-label="Color ${c}" aria-pressed="${c.toLowerCase() === hs.color.toLowerCase()}"></button>`).join("") +
        `<input type="color" id="hsColor" value="${esc(hs.color)}" aria-label="Custom color"></div></div>` +
      `<div class="fld"><span>Size</span><div class="hsrow"><input type="range" id="hsSize" min="4" max="16" step="1" value="${hs.size}" aria-label="Icon size"><b id="hsSizeV">${hs.size}</b></div></div>` +
      `<div class="row"><button type="button" class="btn alt sm" data-set="hsdef">Back to the standard (pink pin, TH)</button></div>`; }
  { const cur = rfont().id;   // Report Font (user, 2026-12-04): every choice shown in its own lettering
    h += `<h4>Report font</h4><p class="hint">The lettering for everything filled in on the report — on Review and in every PDF. Reports already signed keep theirs until you re-sign.</p>` +
      `<div class="rflist" role="radiogroup" aria-label="Report font">` + RFONTS.map(f => `<label class="rfo${cur === f.id ? " on" : ""}"><input type="radio" name="rfont" value="${f.id}"${cur === f.id ? " checked" : ""}>` +
        `<span class="rfn"><b>${esc(f.name)}</b>${f.note ? ` <i>${esc(f.note)}</i>` : ""}${f.id === RFONTS[0].id ? ` <i>· standard</i>` : ""}</span>` +
        `<span class="rfp" style="font-family:'RF-${f.id}',serif">Franklin · 6003 Abbey Chapel Dr · Dublin, OH 43017 · (330) 466-5446 · Ap 0-9 10YR 4/3 SIL</span></label>`).join("") + `</div>`; }
  h += `<h4>Email</h4><p class="hint">What fills in when you email a signed report from the app. You can still change any of it before it goes out. These fill themselves in: ` +
      MAIL_TAGS.map(t => `<b>[${t}]</b>`).join(" ") + ` — a line left empty is dropped.</p>` +
    fld("Subject", `<input class="inp" id="setMailSubj" value="${esc(mailTpl().subj)}" autocomplete="off">`) +
    fld("Message", `<textarea class="inp" id="setMailBody" rows="9" spellcheck="true">${esc(mailTpl().body)}</textarea>`) +
    fld("Replies go to", `<input class="inp" id="setMailReply" type="email" inputmode="email" value="${esc(mailTpl().reply)}" placeholder="${esc((signed && ACC.user.email) || "your email")}" autocomplete="email">`) +
    `<p class="hint">Reports are sent from the app's address; when the client hits Reply it comes to this email${signed && ACC.user.email ? ` (left empty: ${esc(ACC.user.email)})` : ""}.</p>` +
    `<div class="row"><button type="button" class="btn alt sm" data-set="maildef">Back to the standard subject and message</button></div>`;
  parts.prefs = h; h = "";
  const lp = layoutPref();
  h += `<div class="fld"><span>Layout</span><div class="seg" role="radiogroup" aria-label="Layout">${[["auto", "Automatic"], ["field", "Field"], ["office", "Office"]].map(([v, l]) => `<label><input type="radio" name="layout" value="${v}"${lp === v ? " checked" : ""}>${l}</label>`).join("")}</div></div>` +
    `<p class="hint">Field: Job info · Evaluate · Create Map · Review, for phones and tablets on site. Office: Job info · Create Map · Review, with each test hole's soil log beside the map. Automatic picks field on touch screens, office on computers${officeAuto() ? " (office here)" : " (field here)"}.</p>` +
    `<div class="row"><button type="button" class="btn alt sm" data-set="install">Install app on this device</button></div><p class="hint">App version ${esc(String(typeof APP_VER !== "undefined" ? APP_VER : "").replace("osm-shell-v", ""))} — new versions load by themselves.</p>`;
  parts.device = h;
  // split the long pages into the tree's sections by their headings
  const byH4 = html => { const out = {}, re = /<h4>([\s\S]*?)<\/h4>/g; let m, last = null, at = 0, lead = "";
    while((m = re.exec(html))){ if(last) out[last] = html.slice(at, m.index); else lead = html.slice(0, m.index); last = m[1].replace(/&amp;/g, "&").trim(); at = re.lastIndex; }
    if(last) out[last] = html.slice(at); out[""] = lead; return out; };
  const secs = {...byH4(parts.profile), ...byH4(parts.prefs)};
  const libBox = $("libBody"), libHome = $("libDlg").querySelector(".dbox");
  if(libBox.parentNode !== libHome) libHome.insertBefore(libBox, $("libFoot"));   // the library lives in its own box unless a Styles / Observations tab borrows it
  if(!setNode(setPath) || setNode(setPath).kids) setOpen(setPath);
  const leafN = setNode(setPath);
  // only the current row of tabs shows (user, 2026-12-04), with a big Back to the row above; the picked one is highlighted
  setLevel = Math.max(0, Math.min(setLevel, setPath.length - 1));
  const rowList = setLevel ? setNode(setPath.slice(0, setLevel)).kids : SET_TREE, pick = setPath[setLevel];
  $("profTabs").innerHTML = `<div class="strow" role="tablist">` + (setLevel ? `<button type="button" class="stback" data-back="1" aria-label="Back to ${esc(setNode(setPath.slice(0, setLevel)).t)}">‹ Back</button>` : "") +
    rowList.map(n => `<button type="button" role="tab" data-sid="${n.id}" aria-selected="${n.id === pick}">${esc(n.t)}${n.kids ? ' <i aria-hidden="true">›</i>' : ""}</button>`).join("") + `</div>`;
  // the path: in the side menu under Settings (tablets and computers), and as the title where there is no side menu
  const crumbs = [{t: "Settings", p: []}]; for(let i = 0; i < setPath.length; i++){ const n = setNode(setPath.slice(0, i + 1)); crumbs.push({t: n.t, p: setPath.slice(0, i + 1), leaf: !n.kids && i === setPath.length - 1}); }
  const sideOn = document.body.classList.contains("jdesk") && document.body.classList.contains("jobsopen");
  $("profT").innerHTML = sideOn ? "Settings" : crumbs.map((c, i) => c.leaf ? `<span>${esc(c.t)}</span>` : `<button type="button" class="crumb" data-sp="${c.p.join("/")}">${esc(c.t)}</button>`).join(`<i class="csep" aria-hidden="true">›</i>`);
  $("profBack").hidden = true;
  const side = $("jsSetPath"); if(side){ side.hidden = !sideOn || !setPath.length;
    side.innerHTML = crumbs.slice(1).map((c, i) => `<button type="button" data-sp="${c.p.join("/")}" style="padding-left:${18 + i*12}px"${c.leaf ? ' aria-current="true"' : ""}>${esc(c.t)}</button>`).join(""); }
  let body = "";
  if(!leafN) body = `<p class="hint setpick">Pick a section above.</p>`;
  else if(leafN.lib) body = `<div id="setLibSlot"></div>`;
  else if(leafN.h4) body = `<h4>${esc(leafN.h4)}</h4>` + (secs[leafN.h4] || "");
  else if(leafN.id === "device") body = parts.device;
  if(leafN && leafN.id === "styles") body = (secs[""] ? `<div class="hint">${secs[""].replace(/<div class="row">[\s\S]*?<\/div>/, "")}</div>` : "") + body;
  $("profBody").innerHTML = body;
  if(leafN && leafN.lib){ $("setLibSlot").replaceWith(libBox); libKind = leafN.lib; libEditing = null; libBackTo = null; renderLibrary(); }
  $("profBody").scrollTop = 0; if($("sgPv")) requestAnimationFrame(sgPvDraw); if($("profBody").querySelector(".rflist")) rfPreviewFaces(); hsDraw(); }   // no Report Numbers section any more (user, 2026-12-04); the signature / stamp preview sizes itself once showing
$("profBack").addEventListener("click", () => { setOpen([]); setLevel = 0; renderSettings(); });
$("profTabs").addEventListener("click", ev => { if(ev.target.closest("[data-back]")){ setLevel = Math.max(0, setLevel - 1); renderSettings(); return; }
  const b = ev.target.closest("button[data-sid]"); if(!b) return; const L = setLevel, n = (L ? setNode(setPath.slice(0, L)).kids : SET_TREE).find(x => x.id === b.dataset.sid); if(!n) return;
  setOpen([...setPath.slice(0, L), n.id]); if(n.kids) setLevel = L + 1;   // a tab with its own sections opens their row
  renderSettings(); });
const setCrumb = ev => { const b = ev.target.closest("[data-sp]"); if(!b) return; const p = b.dataset.sp ? b.dataset.sp.split("/") : [];
  setOpen(p); setLevel = p.length ? Math.min(p.length, setPath.length - 1) : 0;
  renderSettings(); };
$("profT").addEventListener("click", setCrumb); $("jsSetPath").addEventListener("click", setCrumb);
$("profClose").addEventListener("click", () => { $("jsSetPath").hidden = true; const lb = $("libBody"), home = $("libDlg").querySelector(".dbox"); if(lb.parentNode !== home) home.insertBefore(lb, $("libFoot")); });
$("profBody").addEventListener("click", async ev => { const sb = ev.target.closest("button[data-sec]"); if(sb){ setSec = sb.dataset.sec; renderSettings(); return; }
  const b = ev.target.closest("button[data-set]"); if(!b) return; const a = b.dataset.set;
  if(a === "sync"){ await syncNow(); renderSettings(); }
  if(a === "in"){ $("profDlg").hidden = true; openAccount(); }
  if(a === "out"){ $("profDlg").hidden = true; await syncNow();
    if(ACC.test){ try { localStorage.removeItem(KEY + "-testuser"); } catch(e){} ACC.test = null; ACC.user = null; syncSet(""); }
    else if(window.Clerk) await Clerk.signOut(); }
  if(a === "coldef"){ const nm = {matrix: "Matrix Color", conc: "Concentrations", depl: "Depletions"}[b.dataset.k] || "this";
    if(!confirm(`Put the ${nm} list back to the standard Munsell colors?\n\nYour own list of colors here is replaced with the standard one (on every device you sign in on). Soil logs you've already filled in keep their colors.`)) return; try { localStorage.removeItem(COLOR_KEY(b.dataset.k)); } catch(e){} if(typeof syncSoon === "function") syncSoon(); renderSettings(); }
  if(a === "hsdef"){ if(!confirm("Put Test Hole Style back to the standard?\n\nNew test holes go back to the pink pin, size 8, called TH 1, TH 2… Test holes you already have keep their look and names.")) return; try { localStorage.removeItem(HOLE_STYLE_KEY); } catch(e){} if(typeof syncSoon === "function") syncSoon(); renderSettings(); }
  if(a === "maildef"){ if(!confirm("Put the email subject and message back to the standard ones?\n\nWhat you wrote for the subject and message is replaced with the standard wording. Your Replies go to address stays.")) return; for(const k of ["-mailsubj", "-mailbody"]) try { localStorage.removeItem(KEY + k); } catch(e){} if(typeof syncSoon === "function") syncSoon(); renderSettings(); }
  if(a === "ludef"){ if(!confirm("Put Land Use / Vegetation back to the standard list?\n\nYour own choices here are replaced with the standard list (on every device you sign in on). Soil logs you've already filled in keep what they say.")) return; try { localStorage.removeItem(LANDUSE_KEY); } catch(e){} if(typeof syncSoon === "function") syncSoon(); renderSettings(); }
  if(a === "lib"){ $("profDlg").hidden = true; openLibrary(); }
  if(a === "obslib"){ $("profDlg").hidden = true; openLibrary("obs"); }
  if(a === "install" && window.__installApp) window.__installApp(); });
$("profBody").addEventListener("input", ev => { const k = ev.target.dataset && ev.target.dataset.col; if(!k || !COLOR_DEF[k]) return;
  const a = ev.target.value.split("\n").map(x => x.trim().replace(/\s+/g, " ")).filter(Boolean);
  try { if(a.length && a.join("|") !== COLOR_DEF[k].join("|")) localStorage.setItem(COLOR_KEY(k), JSON.stringify(a)); else localStorage.removeItem(COLOR_KEY(k)); } catch(e){}
  clearTimeout(setTplT); setTplT = setTimeout(() => { if(typeof syncSoon === "function") syncSoon(); }, 800); });
$("profBody").addEventListener("input", ev => { if(ev.target.id !== "setHzList") return; const a = ev.target.value.split("\n").map(x => x.trim()).filter(Boolean);
  try { if(a.length) localStorage.setItem(HZ_LIST_KEY, JSON.stringify(a)); else localStorage.removeItem(HZ_LIST_KEY); } catch(e){}
  clearTimeout(setTplT); setTplT = setTimeout(() => { if(typeof syncSoon === "function") syncSoon(); }, 800); });
$("profBody").addEventListener("input", ev => { if(ev.target.id !== "setLanduse") return; const a = ev.target.value.split("\n").map(x => x.trim()).filter(Boolean);
  try { if(a.length && a.join("|") !== LANDUSE_DEF.join("|")) localStorage.setItem(LANDUSE_KEY, JSON.stringify(a)); else localStorage.removeItem(LANDUSE_KEY); } catch(e){}
  clearTimeout(setTplT); setTplT = setTimeout(() => { if(typeof syncSoon === "function") syncSoon(); }, 800); });
$("profBody").addEventListener("input", ev => { const id = ev.target.id, k = {setMailSubj: "-mailsubj", setMailBody: "-mailbody", setMailReply: "-mailreply"}[id]; if(!k) return;
  const v = ev.target.value, def = id === "setMailSubj" ? MAIL_SUBJ_DEF : id === "setMailBody" ? MAIL_BODY_DEF : "";
  try { if(v.trim() && v !== def) localStorage.setItem(KEY + k, v); else localStorage.removeItem(KEY + k); } catch(e){}
  clearTimeout(setTplT); setTplT = setTimeout(() => { if(typeof syncSoon === "function") syncSoon(); }, 800); });
let setTplT = 0;
/* Test Hole Style: save, preview */
function hsSave(ch){ const o = {...holeStyle(), ...ch}; try { localStorage.setItem(HOLE_STYLE_KEY, JSON.stringify(o)); } catch(e){} if(typeof syncSoon === "function") syncSoon(); hsDraw(); }
function hsDraw(){ const b = $("hsPrev"); if(!b) return; const hs = holeStyle(), svg = (SHAPE_OPTS.find(o => o[0] === hs.shape) || SHAPE_OPTS[0])[1], px = 10 + hs.size*2.4;
  b.innerHTML = `<span class="hsic" style="color:${hs.color};width:${px}px;height:${px}px">${svg}</span><b>${esc((hs.prefix ? hs.prefix + " " : "") + "1")}</b><span class="hsic" style="color:${hs.color};width:${px}px;height:${px}px">${svg}</span><b>${esc((hs.prefix ? hs.prefix + " " : "") + "2")}</b>`;
  for(const x of $("profBody").querySelectorAll("[data-hsc]")) x.setAttribute("aria-pressed", String(x.dataset.hsc.toLowerCase() === hs.color.toLowerCase())); if($("hsColor")) $("hsColor").value = hs.color; if($("hsSizeV")) $("hsSizeV").textContent = hs.size; }
$("profBody").addEventListener("click", ev => { const c = ev.target.closest("[data-hsc]"); if(c) hsSave({color: c.dataset.hsc}); });
$("profBody").addEventListener("input", ev => { const t = ev.target;
  if(t.id === "hsSize") hsSave({size: +t.value}); if(t.id === "hsColor") hsSave({color: t.value});
  if(t.id === "hsCust"){ const v = t.value.replace(/[^A-Za-z.\-]/g, "").toUpperCase().slice(0, 8); if(t.value !== v) t.value = v; hsSave({prefix: v}); } });
$("profBody").addEventListener("change", ev => { if(ev.target.name === "rfont"){ try { localStorage.setItem(RFONT_KEY, ev.target.value); } catch(e){} rfontApply();
    for(const l of $("profBody").querySelectorAll(".rfo")) l.classList.toggle("on", l.querySelector("input").checked);
    if(typeof syncSoon === "function") syncSoon(); if(typeof finOpen === "function" && finOpen()) renderFin(); return; }
  if(ev.target.name === "hsPre"){ const v = ev.target.value; $("hsCustW").hidden = v !== "custom"; if(v === "custom"){ hsSave({prefix: ($("hsCust").value || "").toUpperCase()}); setTimeout(() => $("hsCust").focus(), 30); } else hsSave({prefix: v}); return; }
  if(ev.target.name === "hsShape"){ hsSave({shape: ev.target.value}); return; }
  if(ev.target.name === "certshow"){ profile.certShow = ev.target.value; saveProfile(); if(typeof syncSoon === "function") syncSoon(); renderSettings(); return; } if(ev.target.name === "limblank"){ try { localStorage.setItem(LIMBLANK_KEY, ev.target.value); } catch(e){} if(typeof syncSoon === "function") syncSoon(); touched(); } if(ev.target.name === "layout") setLayout(ev.target.value); });
$("jobsSet").addEventListener("click", openSettings);
