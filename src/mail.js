/* ============================ email a signed report straight from the app (user, 2026-12-04) ============================
   Email (All Jobs → a completed job's report, or the signed panel in Review) opens a small email screen: To (the applicant's email — the
   client picked in Job info), Subject and Message filled in from Settings → Preferences → Email ([Client], [Street] … filled in), and the
   signed PDF attached. Everything can be changed before Send (evaluators often add a note). Sent by the app's server (/api/email, Resend);
   replies go to the evaluator. Needs signal and the account; if sending isn't possible, "Share instead" opens the share sheet. */
const MAIL_SUBJ_DEF = "[Street] Soil Report";
const MAIL_BODY_DEF = "Hello [Client],\n\nAttached is the soil evaluation report for [Address].\n\nThank you,\n[My name]\n[Company]\n[Phone]";
const MAIL_TAGS = ["Client", "Street", "City", "Address", "County", "Job", "My name", "Company", "Phone"];
function mailTpl(){ const g = k => { try { return localStorage.getItem(KEY + k) || ""; } catch(e){ return ""; } };
  return {subj: g("-mailsubj") || MAIL_SUBJ_DEF, body: g("-mailbody") || MAIL_BODY_DEF, reply: g("-mailreply")}; }
function mailFill(tpl, vals){ const out = [];
  for(const l of String(tpl).replace(/\r/g, "").split("\n")){ const had = /\[[^\]]+\]/.test(l), only = had && !l.replace(/\[[^\]]+\]/g, "").trim();
    let v = l.replace(/\[([^\]]+)\]/g, (m, k) => { const key = k.trim().toLowerCase(); return key in vals ? vals[key] : m; });
    v = v.replace(/[ \t]+([,.;:!?])/g, "$1").replace(/[ \t]{2,}/g, " ").replace(/[ \t]+$/, "");
    if(only && !v.trim()) continue; out.push(v); }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim(); }
function mailVals(m){ const street = String(m.address || "").trim(), city = String(m.address2 || "").split(",")[0].replace(/\s+(OH|Ohio)\b.*$/i, "").replace(/\s*\d{5}(-\d{4})?\s*$/, "").trim();
  return {"client": m.client || "", "street": street, "city": city, "address": [street, m.address2].filter(Boolean).join(", "), "county": m.county ? (/county$/i.test(m.county) ? m.county : m.county + " County") : "",
    "job": jobName(m), "my name": profile.name || "", "company": profile.company || "", "phone": typeof fmtPhone === "function" ? fmtPhone(profile.phone || "") : profile.phone || ""}; }
let mailSt = null;
function openMailer(m, pdf, name, msg){ m = {...m}; tidyMeta(m); const v = mailVals(m), T = mailTpl();
  mailSt = {m, pdf, name, msg: msg || (() => {})};
  $("mlTo").value = reportEmailTo(m); $("mlSub").value = mailFill(T.subj, v).replace(/\s+/g, " ").trim() || "Soil Report"; $("mlMsg").value = mailFill(T.body, v);
  $("mlFile").textContent = `${name} · ${fmtSize(pdf.length)}`;
  const seen = new Set(); $("mlList").innerHTML = contacts().filter(c => c.email && !seen.has(c.email.toLowerCase()) && seen.add(c.email.toLowerCase())).map(c => `<option value="${esc(c.email)}">${esc(ctLabel(c))}</option>`).join("");
  mailOut(""); $("mlShare").hidden = true; $("mlSend").disabled = false; $("mlSend").textContent = "Send"; $("mailDlg").hidden = false; }
function mailOut(t, bad){ const o = $("mlOut"); o.hidden = !t; o.textContent = t || ""; o.classList.toggle("bad", !!bad); o.classList.toggle("ok", !!t && !bad); }
function mailB64(u){ let s = ""; for(let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
async function mailSend(){ if(!mailSt) return; const to = $("mlTo").value.trim(), subject = $("mlSub").value.trim(), body = $("mlMsg").value;
  if(!/^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/.test(to)){ mailOut(to ? "That email address doesn't look right." : "Put in the email address to send it to.", true); return; }
  if(!subject){ mailOut("Put in a subject.", true); return; }
  const fail = t => { mailOut(t, true); $("mlShare").hidden = false; $("mlSend").disabled = false; $("mlSend").textContent = "Send"; };
  if(!(typeof ACC !== "undefined" && ACC.user)){ fail("Sending from the app needs your account — sign in (Settings → Account), or Share instead."); return; }
  if(!navigator.onLine){ fail("No signal — try again when you have it, or Share instead."); return; }
  $("mlSend").disabled = true; $("mlSend").textContent = "Sending…"; mailOut("");
  try { const T = mailTpl(), st = mailSt;
    await apiCall("POST", "/api/email", {to, subject, body, replyTo: T.reply || ACC.user.email || "", fromName: profile.company || profile.name || "", file: st.name, pdf: mailB64(st.pdf)});
    $("mlSend").textContent = "Sent ✓"; mailOut(`Sent to ${to}.`); st.msg(`Emailed to ${to}.`);
    setTimeout(() => { if(mailSt === st) $("mailDlg").hidden = true; }, 1400);
  } catch(e){ fail(e.status === 503 ? "Sending email from the app isn't set up yet — Share instead for now." : e.status === 401 ? "You're signed out — sign in (Settings → Account), or Share instead." : (e.message || "Couldn't send it") + " — try again, or Share instead."); } }
$("mlSend").addEventListener("click", mailSend);
$("mlX").addEventListener("click", () => { $("mailDlg").hidden = true; mailSt = null; });
$("mlShare").addEventListener("click", () => { if(!mailSt) return; const st = mailSt; shareReport(st.m, st.pdf, st.name, t => mailOut(t)); });
