/* ============================ accounts + job sync (Clerk sign-in, Cloudflare D1 behind /api) ============================
   Offline first: the phone is the source of truth while you work. Whenever there's a connection and you're signed in,
   changed jobs go up and jobs changed on another device come down. The newest edit wins; the server keeps the
   version it replaced. Sign-in is optional — without it everything still works on this phone only. */
const CLERK_JS = "@clerk/clerk-js@6", CLERK_UI = "@clerk/ui@1";   // loaded from your Clerk app's own address
const ACC = {pk: "", user: null, ready: false, test: null};
let syncing = false, syncT = 0, syncLast = 0, syncMsg = "";
const syncSignedIn = () => !!ACC.user;
function syncSoon(ms = 4000){ clearTimeout(syncT); syncT = setTimeout(syncNow, ms); }
function syncSet(t){ syncMsg = t; const el = $("syncState"); if(el) el.textContent = t; if($("oSync")) $("oSync").textContent = t; if(typeof jsAccRender === "function") jsAccRender();
  const b = $("jobsAcc"); if(b) b.hidden = !!ACC.user || !(ACC.pk || ACC.test); }   // "Sign in" on the Jobs page only while signed out
function syncBadge(r){ if(!ACC.user) return ""; if(r.owner && r.owner !== ACC.user.id) return " · other account"; return r.dirty ? " · not backed up yet" : ""; }   // no "backed up" on every job card (user, 2026-12-04) — only a job still waiting says so
async function accToken(){ if(ACC.test) return "test:" + ACC.test; try { return window.Clerk && Clerk.session ? await Clerk.session.getToken() : null; } catch(e){ return null; } }
async function apiCall(method, path, body){
  const t = await accToken(); if(!t) throw Object.assign(new Error("signed out"), {status: 401});
  const r = await fetch(path, {method, headers: {authorization: "Bearer " + t, "content-type": "application/json"}, body: body ? JSON.stringify(body) : undefined});
  let j = null; try { j = await r.json(); } catch(e){}
  if(r.status === 409) return {conflict: true, ...(j || {})};
  if(!r.ok) throw Object.assign(new Error((j && j.error) || "Server error " + r.status), {status: r.status});
  return j || {};
}
function adoptOpen(rec, why){   // the open job changed on another device and nothing here is unsaved: show the new version
  if(!rec || rec.id !== meta.jobId) return;
  if(rec.deleted || !rec.data){ startBlankJob(); note("That job was deleted on another device", 4000); return; }
  loadProject(rec.data); meta.jobId = rec.id; jobLastSaved = JSON.stringify({meta: rec.data.meta, items: rec.data.items, subject: rec.data.subject});
  applyMode(); if(curMode() === "finalize") openFin(); note(why || "Updated from your other device", 3000); }
async function syncNow(){
  if(syncing || !ACC.user) return;
  if(!navigator.onLine){ syncSet("Offline — will back up when there's signal"); return; }
  syncing = true; syncSet("Backing up…");
  try {
    await jobsSaveCurrent();
    const uid = ACC.user.id, {jobs: remote = []} = await apiCall("GET", "/api/jobs");
    // 1) send this phone's changes up (jobs made while signed out join this account)
    const sent = new Set();   // jobs sent up just now: the list fetched above is older than them, so step 2 leaves them alone
    for(const r of await JOBS.all()){
      if(!r.dirty || (r.owner && r.owner !== uid)) continue; sent.add(r.id);
      const res = await apiCall("PUT", "/api/jobs/" + encodeURIComponent(r.id), {base_rev: r.rev || 0, updated: r.updated, deleted: !!r.deleted, name: r.name, sub: r.sub, data: r.data});
      const now = await JOBS.get(r.id);
      if(res.conflict){ jobRevSeen[r.id] = res.job.rev; const s = res.job, rec = {...now, id: s.id, name: s.name, sub: s.sub, updated: s.updated, rev: s.rev, deleted: !!s.deleted, data: s.data, dirty: false, owner: uid};
        if(rec.deleted) await JOBS.del(r.id); else await JOBS.put(rec); adoptOpen(rec, "A newer version from your other device was kept"); continue; }
      jobRevSeen[r.id] = res.rev;   // a save that started before this answer came back must not put the older number back (jobsSaveCurrent)
      if(!now) continue;
      if(now.updated === r.updated){ if(now.deleted) await JOBS.del(r.id); else await JOBS.put({...now, dirty: false, rev: res.rev, owner: uid}); }
      else await JOBS.put({...now, rev: res.rev, owner: uid});   // edited again while uploading: stays "not backed up", goes up next time
    }
    // 1b) saved soil map pictures (only once the job itself is on the account)
    for(const r of await JOBS.all()){
      if(!r.mapDirty || r.deleted || !r.rev || (r.owner && r.owner !== uid)) continue;
      const m = await IDB.get("rmap:" + r.id, Infinity);
      if(m && m.jpg){ const t = await accToken(); const res = await fetch("/api/jobs/" + encodeURIComponent(r.id) + "/map", {method: "PUT", body: m.jpg,
          headers: {authorization: "Bearer " + t, "content-type": "image/jpeg", "x-map-updated": String(r.mapAt || Date.now()), "x-map-meta": JSON.stringify({w: m.w, h: m.h, pw: m.pw, ph: m.ph})}});
        if(!res.ok) continue; }
      const now = await JOBS.get(r.id); if(now && now.mapAt === r.mapAt) await JOBS.put({...now, mapDirty: false});
    }
    // 1c) signed report PDFs (never replaced on the account; only once the job itself is there)
    for(const r of await JOBS.all()){
      if(!(r.repDirty || []).length || r.deleted || !r.rev || (r.owner && r.owner !== uid)) continue;
      for(const v of r.repDirty){ const p = await IDB.get(`rpt:${r.id}:${v}`, Infinity); let ok = !p;   // gone from the device: nothing to send
        if(p){ const t = await accToken(); const res = await fetch(`/api/jobs/${encodeURIComponent(r.id)}/reports/${v}`, {method: "PUT", body: p.pdf,
            headers: {authorization: "Bearer " + t, "content-type": "application/pdf", "x-report-at": String(p.at || Date.now()), "x-report-meta": encodeURIComponent(JSON.stringify({file: p.file, at: p.at}))}});
          ok = res.ok; }
        if(ok){ const now = await JOBS.get(r.id); if(now) await JOBS.put({...now, repDirty: (now.repDirty || []).filter(x => x !== v)}); } }
    }
    // 1d) files added in a job's Documents area (and ones deleted here)
    for(const r of await JOBS.all()){
      if(r.deleted || !r.rev || (r.owner && r.owner !== uid) || !((r.docDirty || []).length || (r.docGone || []).length)) continue;
      const t = await accToken(), base = `/api/jobs/${encodeURIComponent(r.id)}/docs/`, done = [], gone = [];
      for(const d of r.docDirty || []){ const f = await IDB.get(`doc:${r.id}:${d}`, Infinity); if(!f){ done.push(d); continue; }
        const res = await fetch(base + encodeURIComponent(d), {method: "PUT", body: f.bytes, headers: {authorization: "Bearer " + t, "content-type": "application/octet-stream"}}); if(res.ok) done.push(d); }
      for(const d of r.docGone || []){ const res = await fetch(base + encodeURIComponent(d), {method: "DELETE", headers: {authorization: "Bearer " + t}}); if(res.ok) gone.push(d); }
      const now = await JOBS.get(r.id); if(now) await JOBS.put({...now, docDirty: (now.docDirty || []).filter(x => !done.includes(x)), docGone: (now.docGone || []).filter(x => !gone.includes(x))});
    }
    // 2) bring down what changed elsewhere
    for(const s of remote){
      if(sent.has(s.id)) continue;   // (user: "why do I always have to delete jobs twice" — a just-deleted job came back from that older list)
      const l = await JOBS.get(s.id); if(l && (l.dirty || (l.owner && l.owner !== uid))) continue;
      if(l && (l.rev || 0) >= s.rev) continue;
      if(s.deleted){ if(l){ await JOBS.del(s.id); adoptOpen({...l, deleted: true}); } continue; }
      const full = await apiCall("GET", "/api/jobs/" + encodeURIComponent(s.id));
      if(full.deleted || !full.data){ if(l){ await JOBS.del(s.id); adoptOpen({...l, deleted: true}); } continue; }   // deleted on the account meanwhile: never bring it back empty
      jobRevSeen[s.id] = full.rev; const rec = {...(l || {}), id: s.id, name: full.name, sub: full.sub, updated: full.updated, rev: full.rev, deleted: false, data: full.data, dirty: false, owner: uid};
      await JOBS.put(rec); adoptOpen(rec);
    }
    // 2b) map pictures saved on another device
    for(const s of remote){
      if(s.deleted || !s.map_at) continue; const l = await JOBS.get(s.id);
      if(!l || l.mapDirty || (l.owner && l.owner !== uid) || (l.mapAt || 0) >= s.map_at) continue;
      const t = await accToken(), res = await fetch("/api/jobs/" + encodeURIComponent(s.id) + "/map", {headers: {authorization: "Bearer " + t}});
      if(!res.ok) continue;
      let mm = {}; try { mm = JSON.parse(res.headers.get("x-map-meta") || "{}"); } catch(e){}
      await IDB.put("rmap:" + s.id, {jpg: new Uint8Array(await res.arrayBuffer()), w: mm.w, h: mm.h, pw: mm.pw, ph: mm.ph});
      const now = await JOBS.get(s.id); if(now) await JOBS.put({...now, mapAt: s.map_at});
    }
    // 2c) signed reports made on another device
    for(const s of remote){
      if(s.deleted || !s.reps) continue; const l = await JOBS.get(s.id); if(!l || (l.owner && l.owner !== uid)) continue;
      const have = new Set(l.reps || []), want = String(s.reps).split(",").map(Number).filter(v => v && !have.has(v));
      for(const v of want){ const t = await accToken(), res = await fetch(`/api/jobs/${encodeURIComponent(s.id)}/reports/${v}`, {headers: {authorization: "Bearer " + t}});
        if(!res.ok) continue; let m = {}; try { m = JSON.parse(decodeURIComponent(res.headers.get("x-report-meta") || "%7B%7D")); } catch(e){}
        await IDB.put(`rpt:${s.id}:${v}`, {...m, rev: v, pdf: new Uint8Array(await res.arrayBuffer())});
        const now = await JOBS.get(s.id); if(now) await JOBS.put({...now, reps: [...new Set([...(now.reps || []), v])]}); }
    }
    try { await settingsSync(uid); } catch(e){}   // evaluator profile + preferences (settings.js)
    syncLast = Date.now(); syncSet("All jobs backed up"); if(typeof refreshPast === "function") refreshPast();
    try { localStorage.setItem(KEY + "-syncuser", uid); } catch(e){}
  } catch(e){
    syncSet(e.status === 401 ? "Signed out — sign in to back up" : navigator.onLine ? "Couldn't back up just now — will try again" : "Offline — will back up when there's signal");
  } finally { syncing = false; if(!$("jobsPage").hidden) openJobs(); }
}
addEventListener("online", () => syncSoon(500));
document.addEventListener("visibilitychange", () => { if(!document.hidden) syncSoon(800); });
setInterval(() => { if(ACC.user && Date.now() - syncLast > 110e3) syncNow(); }, 30e3);

/* ---- sign-in (Clerk). The app never waits on this: no signal = no sign-in, everything else still works ---- */
async function accStart(){
  try { const r = await fetch("/api/config", {cache: "no-store"}); if(r.ok) ACC.pk = (await r.json()).clerk || ""; } catch(e){}
  if(!ACC.pk) try { const t = localStorage.getItem(KEY + "-testuser"); if(t) ACC.test = t; } catch(e){}   // local test server only (the real server rejects these)
  if(ACC.test && !ACC.pk){ ACC.user = {id: ACC.test, email: ACC.test + " (test)"}; ACC.ready = true; syncSet(""); syncSoon(300); return; }
  if(!ACC.pk){ syncSet(""); return; }   // accounts aren't switched on yet
  syncSet("");
  const host = (() => { try { return atob(ACC.pk.split("_")[2]).replace(/\$$/, ""); } catch(e){ return ""; } })(); if(!host) return;
  // Clerk's current browser setup: the UI bundle first, then the SDK (with the publishable key), both from your Clerk app's address
  const add = (src, pk) => new Promise(res => { const el = document.createElement("script"); el.src = src; el.async = false; el.crossOrigin = "anonymous";
    if(pk) el.dataset.clerkPublishableKey = pk; el.onload = () => res(true); el.onerror = () => res(false); document.head.appendChild(el); });
  await add(`https://${host}/npm/${CLERK_UI}/dist/ui.browser.js`); await add(`https://${host}/npm/${CLERK_JS}/dist/clerk.browser.js`, ACC.pk);
  if(!window.Clerk) return;
  try { await Clerk.load({ui: {ClerkUI: window.__internal_ClerkUICtor}}); } catch(e){ return; }
  ACC.ready = true;
  const onUser = () => { const u = Clerk.user; const was = ACC.user && ACC.user.id;
    ACC.user = u ? {id: u.id, email: (u.primaryEmailAddress && u.primaryEmailAddress.emailAddress) || u.username || ""} : null;
    syncSet(ACC.user ? "" : "Sign in to back up your jobs");
    if(ACC.user && ACC.user.id !== was) syncSoon(300); };
  Clerk.addListener(onUser); onUser();
}
function openAccount(){   // signed in: Settings; signed out: Clerk's sign-in window
  if(ACC.user){ openSettings("account"); return; }
  if(window.Clerk && ACC.ready){ if(typeof Clerk.openSignIn === "function") Clerk.openSignIn({}); else { openSettings("profile"); $("profBody").insertAdjacentHTML("afterbegin", '<div id="accMount"></div>'); Clerk.mountSignIn($("accMount")); } }
  else note(navigator.onLine ? "Sign-in isn't available right now — try again in a moment" : "Sign in needs a connection — your jobs are safe on this phone", 4000); }
