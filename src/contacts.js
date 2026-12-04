/* ============================ Clients (called Contacts in the code; renamed by the user 2026-12-03) ============================
   Designers, contractors, clients, health-department staff… Repeat designers and installers are most of the business.
   Kept with the evaluator's settings (localStorage osm1-contacts, synced to the account like the profile). Each contact shows their jobs (jobs where they're the "Report goes to" contact, or that were sent to their email).
   Job info → "Report goes to" picks one (meta.designerId / designerName); the Send screen starts with their email. */
const CT_KEY = KEY + "-contacts";
function contacts(){ try { const a = JSON.parse(localStorage.getItem(CT_KEY) || "[]"); return Array.isArray(a) ? a : []; } catch(e){ return []; } }
function saveContacts(a){ try { localStorage.setItem(CT_KEY, JSON.stringify(a)); } catch(e){} if(typeof syncSoon === "function") syncSoon(); }
const ctById = id => contacts().find(c => c.id === id);
const ctLabel = c => [c.name, c.company].filter(Boolean).join(" · ") || c.email || c.phone || "Client";
let ctOpenId = null, ctPick = null;   // ctPick = callback when choosing a contact for a job
async function openContacts(pick, title){ ctPick = pick || null; ctOpenId = null; $("ctQ").value = ""; $("ctT").textContent = title || (pick ? "Pick a client" : "Clients");
  $("ctDlg").hidden = false; renderContacts();   // open straight away; each contact's jobs fill in a moment later
  ctJobs = (await JOBS.all()).filter(r => !r.deleted && r.data); renderContacts(); }
let ctJobs = [];
function jobsOf(c){ const em = String(c.email || "").toLowerCase();
  return ctJobs.filter(r => { const m = r.data.meta || {}; return m.designerId === c.id || (em && (m.sent || []).some(s => String(s.to || "").toLowerCase() === em)); }); }
function renderContacts(){
  const q = $("ctQ").value.trim().toLowerCase(), all = contacts().sort((a, b) => ctLabel(a).localeCompare(ctLabel(b)));
  let list = q ? all.filter(c => [c.name, c.company, c.email, c.phone, String(c.phone || "").replace(/\D/g, ""), c.addr, c.addr2, c.note].join(" ").toLowerCase().includes(q)) : all;
  $("ctBody").innerHTML = list.length ? list.map(c => { const open = c.id === ctOpenId, js = open ? jobsOf(c) : [];
      return `<div class="ctcard${open ? " open" : ""}" data-ct="${esc(c.id)}"><button type="button" class="cthead" data-cto="${esc(c.id)}"><span class="ctav">${esc((c.name || c.company || "?").trim().charAt(0).toUpperCase())}</span>` +
        `<span class="ctn"><b>${esc(c.name || c.company || c.email || "Client")}</b><span>${esc([c.name ? c.company : "", c.email || c.phone, ctPick ? [c.addr, c.addr2].filter(Boolean).join(", ") : ""].filter(Boolean).join(" · "))}</span></span></button>` +
        (ctPick ? `<button type="button" class="btn sm" data-ctpick="${esc(c.id)}">Pick</button>` : "") +
        (open ? `<div class="ctmore"><div class="ctacts"><button type="button" class="btn alt sm" data-cted="${esc(c.id)}">Edit</button></div>` +
          `${c.note ? `<p class="hint">${esc(c.note)}</p>` : ""}<p class="hint"><b>Jobs</b> — ${js.length ? "" : "none yet (pick them on a job’s Job info, or send them a report)"}</p>` +
          (js.length ? `<ul class="ctjobs">${js.map(r => `<li><button type="button" data-ctjob="${esc(r.id)}"><b>${esc(r.name)}</b><span>${esc(jobStatus(r.data.meta).label)}</span></button></li>`).join("")}</ul>` : "") + `</div>` : "") + `</div>`; }).join("")
    : `<p class="jempty">${all.length ? "No client matches “" + esc(q) + "”." : "No clients yet — tap <b>+ New client</b>. Save homeowners, designers and contractors once and fill them into jobs from then on."}</p>`; }
function ctEdit(c){ c = c || {}; $("ceT").textContent = c.id ? "Edit client" : "New client"; $("ceDel").hidden = !c.id; $("ceDlg").dataset.id = c.id || "";
  for(const k of ["email", "phone", "addr", "addr2", "note"]) $("ce_" + k).value = c[k] || "";
  $("ce_name").value = c.name && c.company ? `${c.name} (${c.company})` : c.name || c.company || "";   // one Name / company box (user); older contacts' company folds in
  $("ceMsg").hidden = true; $("ceDlg").hidden = false; setTimeout(() => $("ce_name").focus(), 30); }
function ctSave(){ const id = $("ceDlg").dataset.id, v = k => $("ce_" + k).value.trim();
  const c = {id: id || Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: v("name"), email: v("email"), phone: v("phone"), addr: v("addr"), addr2: v("addr2"), note: v("note")};
  if(!c.name && !c.email && !c.phone){ $("ceMsg").hidden = false; $("ceMsg").textContent = "Put in at least a name or company, an email or a phone."; return; }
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
$("ceGo").addEventListener("click", ctSave);
$("ceX").addEventListener("click", () => { $("ceDlg").hidden = true; ceDone = null; });
$("ceDel").addEventListener("click", () => { const id = $("ceDlg").dataset.id, c = ctById(id); if(!c || !confirm(`Delete ${ctLabel(c)} from your clients? Jobs keep their name.`)) return;
  saveContacts(contacts().filter(x => x.id !== id)); $("ceDlg").hidden = true; ctOpenId = null; renderContacts(); });
$("jobsCt").addEventListener("click", () => openContacts());
/* ---- Job info → Applicant: saved clients (user: "repeat customers don't need their info typed in every time") ----
   Pick one (fills name, mailing address, city, phone), or Save as client from what's typed. Typing a saved client's name fills the rest. */
function useClient(c, onlyEmpty){ const set = (k, v) => { if(!v || (onlyEmpty && meta[k])) return; meta[k] = v; confirmM(k); };
  set("client", c.name || c.company); set("appAddr", c.addr); set("appAddr2", c.addr2); set("appPhone", c.phone); meta.clientId = c.id; touched(); jobsSaveCurrent(); }
function clientTyped(name){ const n = String(name || "").trim().toLowerCase(); if(!n) return; const c = contacts().find(x => String(x.name || "").trim().toLowerCase() === n); if(!c) return;
  useClient(c, true); openJob(false, `Filled in from your saved client ${c.name}.`); }
function saveAsClient(){ if(!meta.client && !meta.appPhone){ note("Type the applicant's name first", 3000); return; }
  const all = contacts(), i = all.findIndex(x => x.id === meta.clientId);
  const c = {...(i >= 0 ? all[i] : {id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5)}), name: meta.client || "", phone: meta.appPhone || "", addr: meta.appAddr || "", addr2: meta.appAddr2 || ""};
  if(i >= 0) all[i] = c; else all.push(c); saveContacts(all); meta.clientId = c.id; touched(); jobsSaveCurrent(); openJob(false, i >= 0 ? `Updated ${c.name} in your client list.` : `Saved ${c.name || "this applicant"} to your client list — next time, pick them from the Applicant name list.`); }
$("jobBody").addEventListener("click", ev => { const b = ev.target.closest("[data-cl]"); if(!b) return;
  if(b.dataset.cl === "save") saveAsClient();
  if(b.dataset.cl === "open"){ if($("clDrop").hidden) clDrop(""); else clHide(); } });   // the list only — no keyboard (user, 2026-12-04)
document.addEventListener("pointerdown", ev => { const d = $("clDrop"); if(d && !d.hidden && !ev.target.closest(".clwrap")) clHide(); }, true);
/* Applicant name: a compact list of saved clients under the box (user, 2026-12-03) — pick one, or just type a one-time applicant */
let clAt = -1;
function clDrop(q){ const d = $("clDrop"); if(!d) return; const n = String(q || "").trim().toLowerCase();
  const list = contacts().filter(c => c.name && (!n || c.name.toLowerCase().includes(n) || String(c.addr || "").toLowerCase().includes(n))).sort((a, b) => a.name.localeCompare(b.name));
  if(!list.length || reportLocked()){ clHide(); return; }
  clAt = -1; d.innerHTML = list.map(c => `<button type="button" role="option" data-cid="${esc(c.id)}" tabindex="-1">${esc(c.name)}</button>`).join("");
  d.hidden = false; const el = $("jobBody").querySelector('[data-j="client"]'); if(el) el.setAttribute("aria-expanded", "true"); }
function clHide(){ const d = $("clDrop"); if(d) d.hidden = true; clAt = -1; const el = $("jobBody").querySelector('[data-j="client"]'); if(el) el.setAttribute("aria-expanded", "false"); }
function clPick(id){ const c = ctById(id); if(!c) return; clHide(); useClient(c, false); openJob(false, `Filled in from your saved client ${c.name}.`); }
$("jobBody").addEventListener("pointerdown", ev => { const o = ev.target.closest("#clDrop [data-cid]"); if(o){ ev.preventDefault(); clPick(o.dataset.cid); } else if(ev.target.closest('[data-cl="open"]')) ev.preventDefault(); });
$("jobBody").addEventListener("focusin", ev => { if(ev.target.dataset.j === "client") clDrop(ev.target.value); });
$("jobBody").addEventListener("focusout", ev => { if(ev.target.dataset.j === "client") setTimeout(clHide, 120); });
$("jobBody").addEventListener("input", ev => { if(ev.target.dataset.j === "client") clDrop(ev.target.value); });
$("jobBody").addEventListener("keydown", ev => { if(ev.target.dataset.j !== "client") return; const d = $("clDrop"); if(!d) return;
  if(ev.key === "ArrowDown" && d.hidden){ clDrop(ev.target.value); ev.preventDefault(); return; }
  if(d.hidden) return; const os = [...d.children];
  if(ev.key === "ArrowDown" || ev.key === "ArrowUp"){ ev.preventDefault(); clAt = (clAt + (ev.key === "ArrowDown" ? 1 : -1) + os.length) % os.length; os.forEach((o, i) => o.classList.toggle("on", i === clAt)); os[clAt].scrollIntoView({block: "nearest"}); }
  else if(ev.key === "Enter" && clAt >= 0){ ev.preventDefault(); clPick(os[clAt].dataset.cid); }
  else if(ev.key === "Escape"){ ev.stopPropagation(); clHide(); } });

/* Job info: who the report goes to */
function rgHTML(){ const c = meta.designerId && ctById(meta.designerId);
  return `<div class="rgrow"><span class="rglab">Report goes to</span>${meta.designerId ? `<span class="rgname"><b>${esc(c ? ctLabel(c) : meta.designerName || "Client")}</b>${c && c.email ? `<span>${esc(c.email)}</span>` : ""}</span><button type="button" class="btn alt sm" data-rg="pick">Change</button><button type="button" class="btn alt sm" data-rg="clear">Remove</button>`
    : `<span style="flex:1"></span><button type="button" class="btn alt sm" data-rg="pick">Pick client</button><button type="button" class="btn alt sm" data-rg="new">+ New</button>`}</div>`; }
function rgSet(c){ meta.designerId = c ? c.id : ""; meta.designerName = c ? ctLabel(c) : ""; touched(); jobsSaveCurrent(); openJob(false); }
$("jobBody").addEventListener("click", ev => { const b = ev.target.closest("[data-rg]"); if(!b) return; const a = b.dataset.rg;
  if(a === "clear") rgSet(null);
  if(a === "pick"){ $("jobDlg").hidden = true; openContacts(c => rgSet(c)); }
  if(a === "new"){ ceDone = c => rgSet(c); ctEdit({}); } });
