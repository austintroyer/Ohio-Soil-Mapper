parts = ["keys.js","core.js","report.js","engine.js","app.js","search.js","import.js","lib.js","export.js","pv.js","field.js","jobs.js","suggest.js","sync.js","settings.js","sign.js","docs.js","contacts.js","nearby.js","prep.js","offline.js","exports.js","office.js","desk.js"]
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "public", "index.html")
import json
FD = json.load(open(os.path.join(HERE, "field-defaults.json")))
for k in ["_about", "qaChecks", "fieldPatterns", "countyNote"]: FD.pop(k, None)
js = "const FD = " + json.dumps(FD, separators=(",", ":")) + ";\nconst ODH = " + open(os.path.join(HERE, "odh-form.json")).read() + ";\n" + "\n".join(open(os.path.join(HERE, p)).read() for p in parts)
tail = '''
/* ---------- install as an app ---------- */
{
  const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const snoozed = () => { try { return Date.now() < +(localStorage.getItem("osm-install-snooze") || 0); } catch(e){ return false; } };
  const snooze = days => { try { localStorage.setItem("osm-install-snooze", Date.now() + days*864e5); } catch(e){} };
  let deferred = null;
  const show = () => { if(!standalone && !snoozed()) $("install").hidden = false; };
  if("serviceWorker" in navigator && window.isSecureContext && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
  window.addEventListener("beforeinstallprompt", ev => { ev.preventDefault(); deferred = ev; show(); });
  window.addEventListener("appinstalled", () => { $("install").hidden = true; snooze(3650); });
  if(ios && !standalone){
    $("instxt").innerHTML = 'Tap <svg class="ios-share" viewBox="0 0 24 24" aria-label="Share"><path d="M12 3v12M8 7l4-4 4 4M5 11v9h14v-9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg> Share, then <b style="display:inline;font-size:inherit">Add to Home Screen</b>.';
    $("instgo").hidden = true; setTimeout(show, 4000);
  }
  $("instgo").addEventListener("click", async () => { if(!deferred) return; deferred.prompt(); const r = await deferred.userChoice.catch(() => null);
    deferred = null; $("install").hidden = true; if(!r || r.outcome !== "accepted") snooze(7); });
  $("instx").addEventListener("click", () => { $("install").hidden = true; snooze(7); });
  window.__installApp = async () => {   // ⋯ → Install app: always available, ignores the "not now" snooze
    if(standalone){ note("Soil Mapper is already installed — you're using the app", 3500); return; }
    if(deferred){ deferred.prompt(); const r = await deferred.userChoice.catch(() => null); deferred = null; $("install").hidden = true; if(r && r.outcome === "accepted") snooze(3650); return; }
    if(!ios){ $("instxt").textContent = "Open your browser's menu (⋮) and tap Install app or Add to Home screen."; $("instgo").hidden = true; }
    $("install").hidden = false; };
}
if(wide()) sheet.classList.add("open");
window.addEventListener("beforeunload", () => { clearTimeout(saveTimer); saveLocal(); });
resize(); loadCounties(); applyMode(); if(curMode() === "finalize") openFin(); autoLocate(); accStart(); touched(); try { if(localStorage.getItem(KEY + "-nohome") !== "1") openJobs(); } catch(e){ openJobs(); } layoutToolbar(); if(document.fonts && document.fonts.ready) document.fonts.ready.then(layoutToolbar);
window.__osm = {get items(){ return items; }, get me(){ return me; }, get locating(){ return watchId !== null; }, gpsStart: () => gpsStart(), pvSave: k => pvSave(k), mapCount: () => mapCount(), reportPages: () => reportPages().then(r => ({n: r.pages.length, maps: r.maps})), formPDF: () => formPDF(), syncNow: () => syncNow(), jobsAll: () => JOBS.all(), get acc(){ return ACC; }, get past(){ return pastHoles; }, mailParts, ownerName, refreshPast: () => refreshPast(), get selId(){ return selId; }, get tool(){ return tool; }, hit: (x, y) => { const h = hitTest(x, y, 14); return h ? h.kind + ":" + h.item.id : null; }, meta, readReport, linesFromItems, coordPairs, projectJSON, loadProject, get LIB(){ return LIB; }, PV, pvFrame, makeSheet, setTool, get view(){ return view; }, set view(v){ view = v; changed(); }, toMerc, addPin, commit, snap, fitItems, selected, store, scr: (x, y) => { const r = resAt(view.z), e = ext(), b = mapEl.getBoundingClientRect(); return [b.left + (x - e[0])/r, b.top + (e[3] - y)/r]; }};
'''
html = open(os.path.join(HERE, "head.html")).read() + "<script>\n{\n" + js + tail + "\n}\n</script>\n</body>\n</html>\n"
open(OUT,"w").write(html)
print(len(html.splitlines()), "lines")
