/* ============================ Settings: account, evaluator profile, preferences (user, 2026-12-02) ============================
   One screen (⋯ → Settings…, or the gear on the Jobs page). The evaluator profile and preferences are saved to the account
   so every signed-in device gets them; device-only things (test GPS, install) stay on the device. */
const SET_KEYS = {profile: PROFILE_KEY, style2: KEY + "-style2", styles: LIB_KEY, activeStyle: KEY + "-activeStyle", sheet: KEY + "-sheet", dpi: KEY + "-dpi", layers: KEY + "-layers", contacts: KEY + "-contacts", emailTpl: KEY + "-emailtpl", limBlank: KEY + "-limblank", landuse: KEY + "-landuse"};
function setSnapshot(){ const o = {}; for(const [k, ls] of Object.entries(SET_KEYS)){ try { const v = localStorage.getItem(ls); if(v != null) o[k] = v; } catch(e){} } return o; }
function setApply(o){   // write account settings onto this device and into the running app
  for(const [k, ls] of Object.entries(SET_KEYS)) if(o[k] != null) try { localStorage.setItem(ls, o[k]); } catch(e){}
  const P = s => { try { return JSON.parse(s); } catch(e){ return null; } };
  if(o.profile){ const p = P(o.profile); if(p){ for(const k of Object.keys(profile)) delete profile[k]; Object.assign(profile, p); } }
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
const SET_SECS = [["profile", "Evaluator profile", "Your account, name, company, certification, signature and stamp, report numbers"],
  ["prefs", "Preferences", "Land use choices, limiting conditions, email message, Styles library and Observations library — saved with your account"], ["device", "This device", "Layout, test GPS, install the app, app version"]];
function openSettings(sec){ setSec = typeof sec === "string" && SET_SECS.some(x => x[0] === sec) ? sec : "profile"; renderSettings(); $("profDlg").hidden = false; }
const openProfile = openSettings;   // older call sites ("fill in your profile")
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
    `<p class="hint">Your saved styles, the last style used for each drawing tool, the map print size and resolution, and which map layers are on${signed ? " are saved to your account." : " are kept with your account once you sign in."}</p>`;
  h += `<h4>Land Use / Vegetation</h4>` + fld("Your choices — one per line", `<textarea class="inp" id="setLanduse" rows="${Math.min(14, Math.max(6, landUses().length + 1))}" aria-label="Land use / vegetation choices">${esc(landUses().join("\n"))}</textarea>`) +
    `<p class="hint">These are the choices in the soil log's Land Use / Vegetation list (Custom… is always there too).</p><div class="row"><button type="button" class="btn alt sm" data-set="ludef">Back to the standard list</button></div>`;
  { const lb = limBlankPref(); h += `<h4>Limiting conditions</h4><div class="fld"><span>When one isn't found, fill it in as</span><div class="seg" role="radiogroup" aria-label="Limiting conditions not found">` +
      [["na", "N/A"], ["deep", "&gt; deepest depth"]].map(([v, l]) => `<label><input type="radio" name="limblank" value="${v}"${lb === v ? " checked" : ""}>${l}</label>`).join("") + `</div></div>` +
      `<p class="hint">“&gt; deepest depth” uses the bottom of each test hole's profile, e.g. &gt;60. You can still type a depth (or pick N/A) on any line.</p>`; }
  h += `<h4>Email settings</h4>` + fld("Email message", `<textarea class="inp" id="setEmailTpl" rows="8" spellcheck="true" aria-label="Email message">${esc(emailTpl())}</textarea>`) +
    `<p class="hint">Used when you email a signed report from Review. The subject is the street address + “Soil Report” (e.g. 386 Crawford St Soil Report). ` +
    `These fill in by themselves: <b>[Client]</b> <b>[Address]</b> <b>[Report number]</b> <b>[My name]</b> <b>[Company]</b> <b>[Phone]</b> — a line left empty is dropped.</p>` +
    `<div class="row"><button type="button" class="btn alt sm" data-set="tpldef">Back to the standard message</button></div>`;
  parts.prefs = h; h = "";
  const lp = layoutPref();
  h += `<div class="fld"><span>Layout</span><div class="seg" role="radiogroup" aria-label="Layout">${[["auto", "Automatic"], ["field", "Field"], ["office", "Office"]].map(([v, l]) => `<label><input type="radio" name="layout" value="${v}"${lp === v ? " checked" : ""}>${l}</label>`).join("")}</div></div>` +
    `<p class="hint">Field: Job info · Evaluate · Create Map · Review, for phones and tablets on site. Office: Job info · Create Map · Review, with each test hole's soil log beside the map. Automatic picks field on touch screens, office on computers${officeAuto() ? " (office here)" : " (field here)"}.</p><label class="chk"><input type="checkbox" data-set="sim"${simGps ? " checked" : ""}> Simulate GPS (testing) — a blue dot you can drag instead of the real GPS</label>` +
    `<div class="row"><button type="button" class="btn alt sm" data-set="install">Install app on this phone</button></div><p class="hint">App version ${esc(String(typeof APP_VER !== "undefined" ? APP_VER : "").replace("osm-shell-v", ""))} — new versions load by themselves.</p>`;
  parts.device = h;
  if(!SET_SECS.some(x => x[0] === setSec)) setSec = "profile";
  $("profT").textContent = "Settings"; $("profBack").hidden = true;   // tabs instead of a menu (user's sketch, 2026-12-04)
  for(const b of $("profTabs").querySelectorAll("button[data-sec]")) b.setAttribute("aria-selected", String(b.dataset.sec === setSec));
  $("profBody").innerHTML = parts[setSec];
  $("profBody").scrollTop = 0; if(setSec === "profile") rnRender(); }
$("profBack").addEventListener("click", () => { setSec = "profile"; renderSettings(); });
$("profTabs").addEventListener("click", ev => { const b = ev.target.closest("button[data-sec]"); if(!b || b.dataset.sec === setSec) return; setSec = b.dataset.sec; renderSettings(); });
$("profBody").addEventListener("click", async ev => { const sb = ev.target.closest("button[data-sec]"); if(sb){ setSec = sb.dataset.sec; renderSettings(); return; }
  const b = ev.target.closest("button[data-set]"); if(!b) return; const a = b.dataset.set;
  if(a === "sync"){ await syncNow(); renderSettings(); }
  if(a === "in"){ $("profDlg").hidden = true; openAccount(); }
  if(a === "out"){ $("profDlg").hidden = true; await syncNow();
    if(ACC.test){ try { localStorage.removeItem(KEY + "-testuser"); } catch(e){} ACC.test = null; ACC.user = null; syncSet(""); }
    else if(window.Clerk) await Clerk.signOut(); }
  if(a === "ludef"){ try { localStorage.removeItem(LANDUSE_KEY); } catch(e){} if(typeof syncSoon === "function") syncSoon(); renderSettings(); }
  if(a === "tpldef"){ try { localStorage.removeItem(EMAIL_TPL_KEY); } catch(e){} if(typeof syncSoon === "function") syncSoon(); renderSettings(); }
  if(a === "lib"){ $("profDlg").hidden = true; openLibrary(); }
  if(a === "obslib"){ $("profDlg").hidden = true; openLibrary("obs"); }
  if(a === "install" && window.__installApp) window.__installApp(); });
$("profBody").addEventListener("input", ev => { if(ev.target.id !== "setLanduse") return; const a = ev.target.value.split("\n").map(x => x.trim()).filter(Boolean);
  try { if(a.length && a.join("|") !== LANDUSE_DEF.join("|")) localStorage.setItem(LANDUSE_KEY, JSON.stringify(a)); else localStorage.removeItem(LANDUSE_KEY); } catch(e){}
  clearTimeout(setTplT); setTplT = setTimeout(() => { if(typeof syncSoon === "function") syncSoon(); }, 800); });
$("profBody").addEventListener("input", ev => { if(ev.target.id !== "setEmailTpl") return; const v = ev.target.value;
  try { if(v.trim() && v !== EMAIL_TPL_DEF) localStorage.setItem(EMAIL_TPL_KEY, v); else localStorage.removeItem(EMAIL_TPL_KEY); } catch(e){}
  clearTimeout(setTplT); setTplT = setTimeout(() => { if(typeof syncSoon === "function") syncSoon(); }, 800); });
let setTplT = 0;
$("profBody").addEventListener("change", ev => { if(ev.target.name === "limblank"){ try { localStorage.setItem(LIMBLANK_KEY, ev.target.value); } catch(e){} if(typeof syncSoon === "function") syncSoon(); touched(); } if(ev.target.dataset.set === "sim") simSet(ev.target.checked); if(ev.target.name === "layout") setLayout(ev.target.value); });
$("jobsSet").addEventListener("click", openSettings);
