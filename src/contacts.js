/* ============================ Contacts (user, 2026-12-03) ============================
   Designers, contractors, clients, health-department staff… Repeat designers and installers are most of the business.
   Kept with the evaluator's settings (localStorage osm1-contacts, synced to the account like the profile). Tap to call, text or
   email; each contact shows their jobs (jobs where they're the "Report goes to" contact, or that were sent to their email).
   Job info → "Report goes to" picks one (meta.designerId / designerName); the Send screen starts with their email. */
const CT_KEY = KEY + "-contacts";
const CT_ROLES = ["Designer", "Contractor", "Client", "Realtor", "Health dept", "Other"];
function contacts(){ try { const a = JSON.parse(localStorage.getItem(CT_KEY) || "[]"); return Array.isArray(a) ? a : []; } catch(e){ return []; } }
function saveContacts(a){ try { localStorage.setItem(CT_KEY, JSON.stringify(a)); } catch(e){} if(typeof syncSoon === "function") syncSoon(); }
const ctById = id => contacts().find(c => c.id === id);
const ctLabel = c => [c.name, c.company].filter(Boolean).join(" · ") || c.email || c.phone || "Contact";
const ICON_PH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 3.5l2.6 3.2c.4.5.4 1.2-.1 1.7L7.6 9.9a12 12 0 0 0 6.5 6.5l1.5-1.5c.5-.5 1.2-.5 1.7-.1l3.2 2.6c.5.4.6 1.2.1 1.7l-1.6 1.7c-.8.8-2 1.1-3.1.7A18 18 0 0 1 3.5 9.2c-.4-1.1-.1-2.3.7-3.1l1.7-1.6c.5-.5 1.3-.4 1.7 0z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
const ICON_TX = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
const ICON_EM = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.5 6.5l8.5 6.5 8.5-6.5" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
let ctOpenId = null, ctPick = null, ctPickRole = "";   // ctPick = callback when choosing a contact for a job
async function openContacts(pick, role, title){ ctPick = pick || null; ctPickRole = role || ""; ctOpenId = null; $("ctQ").value = ""; $("ctT").textContent = title || (pick ? "Pick a contact" : "Contacts");
  ctJobs = (await JOBS.all()).filter(r => !r.deleted && r.data); $("ctDlg").hidden = false; renderContacts(); }
let ctJobs = [];
function jobsOf(c){ const em = String(c.email || "").toLowerCase();
  return ctJobs.filter(r => { const m = r.data.meta || {}; return m.designerId === c.id || (em && (m.sent || []).some(s => String(s.to || "").toLowerCase() === em)); }); }
function renderContacts(){
  const q = $("ctQ").value.trim().toLowerCase(), all = contacts().sort((a, b) => ctLabel(a).localeCompare(ctLabel(b)));
  let list = q ? all.filter(c => [c.name, c.company, c.role, c.email, c.phone, String(c.phone || "").replace(/\D/g, ""), c.addr, c.addr2, c.note].join(" ").toLowerCase().includes(q)) : all;
  if(ctPickRole) list = [...list.filter(c => c.role === ctPickRole), ...list.filter(c => c.role !== ctPickRole)];   // picking a client: clients first
  $("ctBody").innerHTML = list.length ? list.map(c => { const open = c.id === ctOpenId, tel = String(c.phone || "").replace(/[^\d+]/g, ""), js = open ? jobsOf(c) : [];
      return `<div class="ctcard${open ? " open" : ""}" data-ct="${esc(c.id)}"><button type="button" class="cthead" data-cto="${esc(c.id)}"><span class="ctav">${esc((c.name || c.company || "?").trim().charAt(0).toUpperCase())}</span>` +
        `<span class="ctn"><b>${esc(c.name || c.company || c.email || "Contact")}</b><span>${esc([c.name ? c.company : "", c.email || c.phone, ctPick ? [c.addr, c.addr2].filter(Boolean).join(", ") : ""].filter(Boolean).join(" · "))}</span></span>${c.role ? `<i class="jst">${esc(c.role)}</i>` : ""}</button>` +
        (ctPick ? `<button type="button" class="btn sm" data-ctpick="${esc(c.id)}">Pick</button>` : "") +
        (open ? `<div class="ctmore"><div class="ctacts">${tel ? `<a class="btn alt sm" href="tel:${esc(tel)}">${ICON_PH}Call</a><a class="btn alt sm" href="sms:${esc(tel)}">${ICON_TX}Text</a>` : ""}${c.email ? `<a class="btn alt sm" href="mailto:${esc(c.email)}">${ICON_EM}Email</a>` : ""}<button type="button" class="btn alt sm" data-cted="${esc(c.id)}">Edit</button></div>` +
          `${c.note ? `<p class="hint">${esc(c.note)}</p>` : ""}<p class="hint"><b>Jobs</b> — ${js.length ? "" : "none yet (pick them as “Report goes to” on a job, or send them a report)"}</p>` +
          (js.length ? `<ul class="ctjobs">${js.map(r => `<li><button type="button" data-ctjob="${esc(r.id)}"><b>${esc(r.name)}</b><span>${esc(jobStatus(r.data.meta).label)}</span></button></li>`).join("")}</ul>` : "") + `</div>` : "") + `</div>`; }).join("")
    : `<p class="jempty">${all.length ? "No contact matches “" + esc(q) + "”." : "No contacts yet — tap <b>+ New contact</b>. Add the designers and contractors you send reports to."}</p>`; }
function ctEdit(c){ c = c || {}; $("ceT").textContent = c.id ? "Edit contact" : "New contact"; $("ceDel").hidden = !c.id; $("ceDlg").dataset.id = c.id || "";
  for(const k of ["name", "company", "email", "phone", "addr", "addr2", "note"]) $("ce_" + k).value = c[k] || "";
  $("ceRoles").innerHTML = CT_ROLES.map(r => `<button type="button" data-v="${r}" aria-pressed="${c.role === r}">${r}</button>`).join("");
  $("ceMsg").hidden = true; $("ceDlg").hidden = false; setTimeout(() => $("ce_name").focus(), 30); }
function ctSave(){ const id = $("ceDlg").dataset.id, v = k => $("ce_" + k).value.trim(), role = ($("ceRoles").querySelector('[aria-pressed="true"]') || {}).dataset;
  const c = {id: id || Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: v("name"), company: v("company"), email: v("email"), phone: v("phone"), addr: v("addr"), addr2: v("addr2"), note: v("note"), role: role ? role.v : ""};
  if(!c.name && !c.company && !c.email && !c.phone){ $("ceMsg").hidden = false; $("ceMsg").textContent = "Put in at least a name, company, email or phone."; return; }
  if(c.email && !/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(c.email)){ $("ceMsg").hidden = false; $("ceMsg").textContent = "That email address doesn't look right."; return; }
  const all = contacts(), i = all.findIndex(x => x.id === c.id); if(i >= 0) all[i] = c; else all.push(c); saveContacts(all);
  if(meta.designerId === c.id){ meta.designerName = ctLabel(c); touched(); }
  $("ceDlg").hidden = true; ctOpenId = c.id; if(!$("ctDlg").hidden) renderContacts(); if(ceDone){ const f = ceDone; ceDone = null; f(c); } }
let ceDone = null;
$("ctBody").addEventListener("click", async ev => { const b = ev.target.closest("[data-cto],[data-cted],[data-ctjob],[data-ctpick]"); if(!b) return;
  if(b.dataset.ctpick){ const c = ctById(b.dataset.ctpick), f = ctPick; $("ctDlg").hidden = true; ctPick = null; if(f && c) f(c); return; }
  if(b.dataset.cto){ ctOpenId = ctOpenId === b.dataset.cto ? null : b.dataset.cto; renderContacts(); }
  if(b.dataset.cted) ctEdit(ctById(b.dataset.cted));
  if(b.dataset.ctjob){ $("ctDlg").hidden = true; closeJobs(); if(b.dataset.ctjob !== meta.jobId) await openJobRec(b.dataset.ctjob); } });
$("ctQ").addEventListener("input", renderContacts);
$("ctNew").addEventListener("click", () => ctEdit({}));
$("ctX").addEventListener("click", () => { $("ctDlg").hidden = true; ctPick = null; });
$("ceRoles").addEventListener("click", ev => { const b = ev.target.closest("button[data-v]"); if(!b) return; const on = b.getAttribute("aria-pressed") !== "true"; for(const x of $("ceRoles").children) x.setAttribute("aria-pressed", x === b && on); });
$("ceGo").addEventListener("click", ctSave);
$("ceX").addEventListener("click", () => { $("ceDlg").hidden = true; ceDone = null; });
$("ceDel").addEventListener("click", () => { const id = $("ceDlg").dataset.id, c = ctById(id); if(!c || !confirm(`Delete ${ctLabel(c)} from your contacts? Jobs keep their name.`)) return;
  saveContacts(contacts().filter(x => x.id !== id)); $("ceDlg").hidden = true; ctOpenId = null; renderContacts(); });
$("jobsCt").addEventListener("click", () => openContacts());
/* ---- Job info → Applicant: saved clients (user: "repeat customers don't need their info typed in every time") ----
   Pick one (fills name, mailing address, city, phone), or Save as client from what's typed. Typing a saved client's name fills the rest. */
const clientOptions = () => contacts().filter(c => c.name).map(c => `<option value="${esc(c.name)}">${esc([c.role, c.addr, c.phone].filter(Boolean).join(" · "))}</option>`).join("");
function useClient(c, onlyEmpty){ const set = (k, v) => { if(!v || (onlyEmpty && meta[k])) return; meta[k] = v; confirmM(k); };
  set("client", c.name || c.company); set("appAddr", c.addr); set("appAddr2", c.addr2); set("appPhone", c.phone); meta.clientId = c.id; touched(); jobsSaveCurrent(); }
function clientTyped(name){ const n = String(name || "").trim().toLowerCase(); if(!n) return; const c = contacts().find(x => String(x.name || "").trim().toLowerCase() === n); if(!c) return;
  useClient(c, true); openJob(false, `Filled in from your saved client ${c.name}.`); }
function saveAsClient(){ if(!meta.client && !meta.appPhone){ note("Type the applicant's name first", 3000); return; }
  const all = contacts(), i = all.findIndex(x => x.id === meta.clientId);
  const c = {...(i >= 0 ? all[i] : {id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), role: "Client"}), name: meta.client || "", phone: meta.appPhone || "", addr: meta.appAddr || "", addr2: meta.appAddr2 || ""};
  if(i >= 0) all[i] = c; else all.push(c); saveContacts(all); meta.clientId = c.id; touched(); jobsSaveCurrent(); openJob(false, i >= 0 ? `Updated your saved client ${c.name}.` : `Saved ${c.name || "this applicant"} to your clients — pick them next time with Saved clients.`); }
$("jobBody").addEventListener("click", ev => { const b = ev.target.closest("[data-cl]"); if(!b) return;
  if(b.dataset.cl === "save") saveAsClient();
  if(b.dataset.cl === "pick"){ $("jobDlg").hidden = true; openContacts(c => { useClient(c, false); openJob(false, `Filled in from your saved client ${c.name || c.company}.`); }, "Client", "Pick a client"); } });

/* Job info: who the report goes to */
function rgHTML(){ const c = meta.designerId && ctById(meta.designerId);
  return `<h4>Report goes to</h4><div class="rgrow">${meta.designerId ? `<span class="rgname"><b>${esc(c ? ctLabel(c) : meta.designerName || "Contact")}</b>${c && c.email ? `<span>${esc(c.email)}</span>` : ""}</span><button type="button" class="btn alt sm" data-rg="pick">Change</button><button type="button" class="btn alt sm" data-rg="clear">Remove</button>`
    : `<span class="hint" style="flex:1">The designer or contractor who gets the report.</span><button type="button" class="btn alt sm" data-rg="pick">Pick contact</button><button type="button" class="btn alt sm" data-rg="new">+ New</button>`}</div>`; }
function rgSet(c){ meta.designerId = c ? c.id : ""; meta.designerName = c ? ctLabel(c) : ""; touched(); jobsSaveCurrent(); openJob(false); }
$("jobBody").addEventListener("click", ev => { const b = ev.target.closest("[data-rg]"); if(!b) return; const a = b.dataset.rg;
  if(a === "clear") rgSet(null);
  if(a === "pick"){ $("jobDlg").hidden = true; openContacts(c => rgSet(c)); }
  if(a === "new"){ ceDone = c => rgSet(c); ctEdit({role: "Designer"}); } });
