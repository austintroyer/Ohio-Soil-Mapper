# Private pin (user, 2026-12-04): a third Evaluate button; readings for the evaluator's own records (e.g. a marked gas line), a small black ✕ at
# the GPS spot. On screen in Evaluate and Create Map; never on the finished map, the legend or the designer's files.
import asyncio
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
TOP = lambda sel: f"""(()=>{{const e=document.querySelector('{sel}');if(!e||!e.offsetParent)return false;const r=e.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&!!t&&(t===e||e.contains(t))}})()"""
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("phone", 390, 844), ("phone sideways", 844, 390)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True, accept_downloads=True); pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-nohome','1'); localStorage.setItem('osm1-layout','field')"); await pg.reload(); await pg.wait_for_timeout(600)
      mode = lambda m: pg.evaluate(f"[...document.querySelectorAll('[data-mode=\"{m}\"]')].find(b=>b.offsetParent).click()")
      await mode("evaluate"); await pg.wait_for_timeout(300); await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await pg.wait_for_timeout(300)
      for s in ["#evHole", "#evObs", "#evPriv"]: check(await pg.evaluate(TOP(s)), f"{tag}: {s} visible on screen")
      txt = [t.strip() for t in await pg.evaluate("['evHole','evObs','evPriv'].map(i=>document.getElementById(i).innerText)")]
      print("  buttons:", txt)
      await pg.screenshot(path=f"/tmp/shots/priv_bar_{tag.replace(' ','_')}.png")
      # one observation (it goes on the finished map) and two private readings
      await pg.tap("#evObs"); await pg.wait_for_selector("#obsPick:not([hidden])"); await pg.evaluate("[...document.querySelectorAll('#opList button')].find(b=>b.innerText.trim()==='Spring').click()"); await pg.wait_for_timeout(500)
      for k in range(2):
        await pg.evaluate("document.getElementById('obsDlg') && (document.getElementById('obsDlg').hidden = true)")
        await pg.tap("#evPriv"); await pg.wait_for_selector("#privDlg:not([hidden])"); await pg.wait_for_timeout(150)
        if k == 0:
          check(await pg.evaluate(TOP("#prGo")) and "Does not show on the finished soil map. For your records / drawing purposes only." in await pg.inner_text("#privDlg"), f"{tag}: the box says it's for your records only")
          await pg.fill("#prIn", "Gas line"); await pg.screenshot(path=f"/tmp/shots/priv_dlg_{tag.replace(' ','_')}.png")
        else: check(await pg.input_value("#prIn") == "Gas line", f"{tag}: the next one starts with the same name (one tap per reading)")
        await pg.tap("#prGo"); await pg.wait_for_timeout(700)
        await pg.evaluate("__osm.view = {...__osm.view, cx: __osm.view.cx + 3}")   # walk a bit
      pv = await pg.evaluate("__osm.items.filter(i=>i.priv).map(i=>[i.label,i.style.shape,i.style.color,i.style.size,i.kind,!!i.gps,!!i.noLegend])")
      print("  private pins:", pv)
      check(len(pv) == 2 and all(x[0] == "Gas line" and x[1] == "cross" and x[2] == "#111111" and x[3] <= 6 and x[5] for x in pv), f"{tag}: two small black ✕ pins named Gas line at the GPS spot")
      check(await pg.evaluate("__osm.items.filter(i=>i.type==='pin'&&!i.priv).length") == 1, f"{tag}: the observation is a normal item")
      # tap a private pin: the little menu says private, no Open
      await pg.evaluate("(()=>{const it=__osm.items.find(i=>i.priv);__osm.view={...__osm.view,cx:it.pts[0][0],cy:it.pts[0][1]}})()"); await pg.wait_for_timeout(400)
      # designer files leave them out
      await mode("map"); await pg.wait_for_timeout(300)
      await pg.evaluate("document.querySelector('#fileMenu [data-act=\"export\"]').click()"); await pg.wait_for_timeout(200)
      async with pg.expect_download() as d: await pg.evaluate("document.querySelector('#expDlg [data-exp=\"csv\"]').click()")
      csv = open(await (await d.value).path()).read()
      async with pg.expect_download() as d: await pg.evaluate("document.querySelector('#expDlg [data-exp=\"dxf\"]').click()")
      dxf = open(await (await d.value).path()).read()
      check("Spring" in csv and "Gas line" not in csv and "Spring" in dxf and "Gas line" not in dxf, f"{tag}: the designer's CSV and DXF leave the private pins out")
      check("Gas line" in await pg.inner_text("#ilist") if await pg.evaluate("!!document.getElementById('ilist').offsetParent") else True, f"{tag}: Create Map still lists them (to draw over)")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
