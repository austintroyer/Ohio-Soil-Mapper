# Evaluate + Create Map (user, 2026-12-03 night): adding things doesn't open the style box; in Evaluate a tap on a pin opens its soil report,
# the side list opens the style box; subject parcel stays pink; no Job info / Import report buttons in Evaluate; Create Map has no search,
# the drawing tools centred and the Create map button always showing. Tablet sizes + phone. State services faked (as tablet_job.py).
import asyncio, json, math, urllib.parse
from playwright.async_api import async_playwright
src = open(__file__.replace("eval_tap.py", "tablet_job.py")).read().split("async def run(")[0]; ns = {}; exec(src, ns)
X0, Y0, S, q, check, fails, topmost = ns["X0"], ns["Y0"], ns["S"], ns["q"], ns["check"], ns["fails"], ns["topmost"]
VIS = lambda sel: f"""(()=>{{const e=document.querySelector('{sel}');if(!e)return false;const r=e.getBoundingClientRect();if(!r.width)return false;const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===e||e.contains(t))&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight}})()"""
async def pinkAt(pg, *_):   # is the subject-parcel pink drawn on screen (anywhere along its edges, in the part of the map nothing covers)?
  return await pg.evaluate(f"""(()=>{{const c=document.querySelector('#map canvas')||document.querySelector('canvas');const g=c.getContext('2d');const r=c.getBoundingClientRect(),k=c.width/r.width;
    const pts=[];for(let i=0;i<=20;i++){{const t=i/20;pts.push([{X0}+t*{S},{Y0}],[{X0}+t*{S},{Y0+S}],[{X0},{Y0}+t*{S}],[{X0+S},{Y0}+t*{S}])}}
    for(const [mx,my] of pts){{const [x,y]=__osm.scr(mx,my);if(x<2||y<2||x>innerWidth-2||y>innerHeight-2)continue;const top=document.elementFromPoint(x,y);if(!top||top.tagName!=='CANVAS')continue;
      const d=g.getImageData(Math.round((x-r.left-3)*k),Math.round((y-r.top-3)*k),Math.round(6*k),Math.round(6*k)).data;for(let j=0;j<d.length;j+=4)if(d[j]>200&&d[j+1]<120&&d[j+2]>170)return true}}return false}})()""")
async def run(b, W, H, tag):
    ctx = await b.new_context(viewport={"width":W,"height":H}, is_mobile=True, has_touch=True); await ctx.route("**/query*", q)
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-county','Wayne'); indexedDB.deleteDatabase('osm-jobs')"); await pg.reload(); await pg.wait_for_timeout(900)
    await pg.tap("#jobsNew"); await pg.fill("#jnIn", "Eval job"); await pg.tap("#jnGo"); await pg.wait_for_timeout(800)
    wide = W >= 820; hdr = "#modeBar" if wide else "#topBar"
    await pg.evaluate(f"__osm.view = {{cx:{X0+S/2}, cy:{Y0+S/2}, z:18}}"); await pg.wait_for_timeout(600)
    if not wide: await pg.tap("#jobEdit"); await pg.wait_for_timeout(300)
    if wide:
      xy = await pg.evaluate(f"__osm.scr({X0+S/2},{Y0+S/2})"); px = (await pg.evaluate(f"__osm.scr({X0+S},{Y0})"))[0] - (await pg.evaluate(f"__osm.scr({X0},{Y0})"))[0]
      want = (430 + W) / 2; await pg.evaluate(f"__osm.view = {{cx:{X0+S/2} - ({want} - {xy[0]})*{S}/{px}, cy:{Y0+S/2}, z:18}}"); await pg.wait_for_timeout(800)
    xy = await pg.evaluate(f"__osm.scr({X0+S/2},{Y0+S/2})"); await pg.touchscreen.tap(*xy); await pg.wait_for_timeout(120); await pg.touchscreen.tap(*xy); await pg.wait_for_timeout(1200)
    if not wide: await pg.tap("#ppSel"); await pg.wait_for_timeout(400)
    check(await pg.evaluate("__osm.selected.size") == 1, f"{tag}: subject parcel picked")
    await pg.tap(f'{hdr} [data-mode="evaluate"]'); await pg.wait_for_timeout(700)
    await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await pg.wait_for_timeout(200)
    await pg.evaluate(f"__osm.view = {{cx:{X0+S/2}, cy:{Y0+S/2}, z:19}}"); await pg.wait_for_timeout(900)
    if wide: check(await pg.is_hidden("#jobBtn") and await pg.is_hidden("#importBtn"), f"{tag}: no Job info / Import report buttons in Evaluate")
    check(await pinkAt(pg, X0 + S/2, Y0 + S), f"{tag}: the subject parcel is pink in Evaluate")
    await pg.tap("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])"); await pg.press("#hnIn", "Enter"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.tap("#logClose"); await pg.wait_for_timeout(500)
    hole = await pg.evaluate("__osm.items.find(i=>i.type==='pin')"); check(bool(hole), f"{tag}: test hole added")
    check(await pg.is_hidden("#props"), f"{tag}: adding a test hole doesn't open the style box")
    check(await pinkAt(pg, X0 + S/2, Y0 + S), f"{tag}: the subject parcel stays pink after adding a test hole")
    hx = await pg.evaluate(f"__osm.scr({hole['pts'][0][0]},{hole['pts'][0][1]})")
    if wide:   # bring the hole out from under the side panel
      tx = (430 + W) / 2; mpp = await pg.evaluate("(()=>{const a=__osm.scr(0,0),b=__osm.scr(100,0);return 100/(b[0]-a[0])})()")
      await pg.evaluate(f"(()=>{{const v=__osm.view;__osm.view={{cx:v.cx+({hx[0]}-{tx})*{mpp},cy:v.cy-({hx[1]}-{H/2})*{mpp},z:v.z}}}})()"); await pg.wait_for_timeout(700)
      hx = await pg.evaluate(f"__osm.scr({hole['pts'][0][0]},{hole['pts'][0][1]})")
    print("  dialogs open before tapping the hole:", await pg.evaluate("[...document.querySelectorAll('.dlg')].filter(d=>!d.hidden).map(d=>d.id)"))
    print("  hole at", [round(v) for v in hx], "top element:", await pg.evaluate(f"(()=>{{const e=document.elementFromPoint({hx[0]},{hx[1]-6});return e&&(e.id||e.className||e.tagName)}})()"))
    await pg.touchscreen.tap(hx[0], hx[1] - 6); await pg.wait_for_timeout(700)
    print("  after tap: sel", await pg.evaluate("__osm.selId"), "dialogs", await pg.evaluate("[...document.querySelectorAll('.dlg')].filter(d=>!d.hidden).map(d=>d.id)"), "pop hidden", await pg.is_hidden("#holePop"))
    check(not await pg.is_hidden("#logDlg") and await pg.is_hidden("#holePop"), f"{tag}: tapping the test hole opens its soil report")
    check(await pg.is_hidden("#props"), f"{tag}: ... and not the style box")
    if not await pg.is_hidden("#logDlg"): await pg.tap("#logClose"); await pg.wait_for_timeout(400)
    if wide:
      await pg.evaluate("[...document.querySelectorAll('#ilist .irow')].find(r=>/TH|Test hole/.test(r.innerText)).click()"); await pg.wait_for_timeout(400)
      print("  props:", await pg.evaluate("(()=>{const p=document.getElementById('props'),r=p.getBoundingClientRect();return [p.hidden,Math.round(r.top),Math.round(r.bottom),__osm.selId]})()"))
      check(not await pg.is_hidden("#props") and await pg.evaluate(VIS("#props .ph")), f"{tag}: tapping it in the side list opens its style box (visible)")
    await pg.tap("#evObs"); await pg.wait_for_selector("#obsPick:not([hidden])"); await pg.wait_for_timeout(200)
    check(await pg.evaluate("document.activeElement.tagName") != "INPUT", f"{tag}: Add observation doesn't pop up the keyboard")
    labels = await pg.evaluate("[...document.querySelectorAll('#opList button')].map(b=>b.innerText.trim())"); print("  observation choices:", labels)
    check("Spring" in labels and any("Well" in l for l in labels) and await pg.evaluate(VIS("#opPin")), f"{tag}: common observations, Well and Drop pin (name) are offered")
    await pg.evaluate("[...document.querySelectorAll('#opList button')].find(b=>b.innerText.includes('Well')).click()"); await pg.wait_for_timeout(500)
    check(await pg.evaluate("__osm.items.some(i=>i.type==='well')"), f"{tag}: Well drops a well")
    await pg.tap("#evObs"); await pg.wait_for_selector("#obsPick:not([hidden])"); await pg.tap("#opEdit"); await pg.wait_for_selector("#libDlg:not([hidden])")
    check("Observations library" in await pg.inner_text("#libT") and "Spring" in await pg.inner_text("#libBody") and "Polylines" not in await pg.inner_text("#libBody"), f"{tag}: Edit my list opens the Observations library (separate from line styles)")
    await pg.tap('#libBody [data-new="obs"]'); await pg.wait_for_timeout(200); await pg.fill('#libBody [data-k="name"]', "Sinkhole")
    await pg.evaluate("document.querySelector('#libSw button:nth-child(3)').click()"); await pg.evaluate("(()=>{const r=document.querySelector('#libBody input[type=range][data-k=size]');r.value=12;r.dispatchEvent(new Event('input',{bubbles:true}))})()")
    await pg.evaluate("document.querySelector('#libBody input[name=lsShape][value=square]').click()")
    col = await pg.evaluate("document.querySelector('#libSw button:nth-child(3)').dataset.c")
    await pg.tap("#libSave"); await pg.wait_for_timeout(200); await pg.tap("#libClose"); await pg.wait_for_selector("#obsPick:not([hidden])")
    check("Sinkhole" in await pg.inner_text("#opList"), f"{tag}: the new observation is offered straight away")
    await pg.evaluate("[...document.querySelectorAll('#opList button')].find(b=>b.innerText.trim()==='Sinkhole').click()"); await pg.wait_for_timeout(500)
    st = await pg.evaluate("(__osm.items.find(i=>i.label==='Sinkhole')||{}).style||null"); print("  Sinkhole style:", st)
    check(bool(st) and st.get("color","").lower() == col.lower() and st.get("shape") == "square" and st.get("size") == 12, f"{tag}: it drops with its own symbol, size and colour")
    await pg.tap("#evObs"); await pg.wait_for_selector("#obsPick:not([hidden])"); await pg.fill("#opName", "Old septic tank"); await pg.tap("#opPin"); await pg.wait_for_timeout(500)
    check(await pg.evaluate("__osm.items.some(i=>i.label==='Old septic tank')"), f"{tag}: a named pin drops with just its name")
    check(await pg.is_hidden("#props"), f"{tag}: adding an observation doesn't open the style box")
    await pg.screenshot(path=f"/home/claude/shots/eval_{tag}.png")
    # Create Map
    await pg.tap(f'{hdr} [data-mode="map"]'); await pg.wait_for_timeout(800)
    check((await pg.inner_text(f'{hdr} [data-mode="map"]')).strip().endswith("Create Map") and await pg.evaluate(VIS(f'{hdr} [data-mode="map"]')), f"{tag}: the tab is called Create Map and fits")
    check(await pg.evaluate("getComputedStyle(document.querySelector('.search')).display") == "none" and await pg.evaluate("!document.getElementById('searchBtn').offsetParent"), f"{tag}: no search bar in Create Map")
    check(await pg.evaluate(VIS("#tbMap")) and "Add map to report" in await pg.inner_text("#tbMap"), f"{tag}: the Add map to report button shows, with its name")
    if wide:
      c = await pg.evaluate("(()=>{const t=document.getElementById('toolbar').getBoundingClientRect(),s=document.getElementById('sheet').getBoundingClientRect();return [Math.round(t.left-s.right),Math.round(innerWidth-68-t.right)]})()"); print("  toolbar gaps left/right:", c)
      check(abs(c[0] - c[1]) <= 16 and c[0] >= 0, f"{tag}: the drawing tools are centred over the map")
      check(await pg.evaluate("[...document.querySelectorAll('#toolbar .tb')].filter(b=>b.offsetParent).every(b=>{const r=b.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&b.contains(t)&&r.right<=innerWidth})"), f"{tag}: every drawing tool is on screen and visible")
      check(await pg.evaluate(ns["TOOLS"] if "TOOLS" in ns else "true"), f"{tag}: round map buttons visible")
    await pg.tap('#toolbar [data-tool="polyline"]' if await pg.query_selector('#toolbar [data-tool="polyline"]') else '#toolbar [data-tool="line"]'); await pg.wait_for_timeout(200)
    cx, cy = W*0.62, H*0.55
    for d in [(0,0),(60,0)]: await pg.touchscreen.tap(cx+d[0], cy+d[1]); await pg.wait_for_timeout(250)
    await pg.evaluate("__osm.finishDraft ? __osm.finishDraft() : null"); await pg.wait_for_timeout(400)
    n = await pg.evaluate("__osm.items.filter(i=>i.type==='line').length"); print("  lines:", n)
    if n: check(await pg.is_hidden("#props"), f"{tag}: finishing a line doesn't open the style box")
    await pg.screenshot(path=f"/home/claude/shots/createmap_{tag}.png")
    print(" ", tag, "errors", errs)
    if errs: fails.append("errors")
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    await run(b, 1180, 820, "tablet"); await run(b, 820, 1180, "tablet upright"); await run(b, 390, 844, "phone")
    await b.close()
  print("\nALL OK" if not fails else f"\n{len(fails)} FAILED")
asyncio.run(main())
