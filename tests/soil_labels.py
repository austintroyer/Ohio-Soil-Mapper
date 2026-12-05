# Soil survey symbols always show (user, 2026-12-04): a soil area whose usual label spot is off screen still gets its symbol inside the part
# that's showing, and tapping it still opens the description; Layers → Labels → "Soil survey symbols" turns them off. Also the Trash:
# the keypad has no > / ✕ keys; test holes list first. Deleting a test hole / observation sends it to the job's Trash, it can be restored, and the Trash empties itself after 30 days.
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, W, H in [("tablet", 1180, 820), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []
      pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(900)
      await pg.evaluate("[...document.querySelectorAll('[data-mode=\"map\"]')].find(b=>b.offsetParent).click()"); await pg.wait_for_timeout(300)
      # a long soil area: its usual label spot is 600 m east of where we look
      await pg.evaluate("""(()=>{document.getElementById('L_soils').checked=true;const c=__osm.toMerc(-81.95,40.79);
        addSoil('T1','MkB','Test silt loam','Moderately well drained','',[[[c[0]-200,c[1]-120],[c[0]+1600,c[1]-120],[c[0]+1600,c[1]+120],[c[0]-200,c[1]+120],[c[0]-200,c[1]-120]]]);
        __osm.view={cx:c[0],cy:c[1],z:18};})()"""); await pg.wait_for_timeout(800)
      st = await pg.evaluate("(()=>{const s=__osm.store.soils.get('T1');const c=__osm.toMerc(-81.95,40.79);return {lab:Math.round(s.lab[0]-c[0]),v:s.vlab&&[...__osm.scr(s.vlab[0],s.vlab[1])].map(Math.round)}})()")
      print("  ", st)
      ok = st["v"] and 0 < st["v"][0] < W and 0 < st["v"][1] < H
      check(st["lab"] > 400 and ok, f"{tag}: the symbol shows on screen even though its usual spot is off screen")
      if ok:
        hit = await pg.evaluate(f"soilLabelAt({st['v'][0]},{st['v'][1]})?.sym")
        check(hit == "MkB", f"{tag}: tapping that symbol finds its soil")
      lay = await pg.evaluate("(()=>{const e=document.getElementById('T_soils');return e&&e.closest('label').textContent.trim()})()")
      check(lay == "Soil survey symbols", f"{tag}: Layers has a Soil survey symbols switch under Labels")
      await pg.evaluate("document.getElementById('T_soils').click()"); await pg.wait_for_timeout(500)
      off = await pg.evaluate("[__osm.store.soils.get('T1').vlab, soilLabelAt(10,10)]")
      check(off == [None, None], f"{tag}: switched off, no symbols")
      await pg.evaluate("document.getElementById('T_soils').click()"); await pg.wait_for_timeout(300)
      # Trash
      await pg.evaluate("(()=>{const b=__osm.snap();const it=__osm.addPin(__osm.toMerc(-81.95,40.79),'TH 1','hole');it.field={hz:[{hz:'Ap',top:'0',bot:'9'}],lim:{}};__osm.commit(b);})()"); await pg.wait_for_timeout(300)
      pg.once("dialog", lambda d: asyncio.ensure_future(d.accept()))
      await pg.evaluate("document.getElementById('sheet').classList.add('open')"); await pg.wait_for_timeout(200)
      await pg.evaluate("document.querySelector('#ilist .irow .del').click()"); await pg.wait_for_timeout(400)
      check(await pg.evaluate("__osm.items.length") == 0 and await pg.evaluate("__osm.meta.trash.length") == 1, f"{tag}: a deleted test hole goes to the Trash")
      tb = await pg.evaluate("(()=>{const b=document.querySelector('#ilist .trashbtn');return b&&b.textContent})()"); check(tb == "Trash (1)", f"{tag}: the list shows Trash (1) ({tb})")
      await pg.evaluate("document.querySelector('#ilist .trashbtn').click()"); await pg.wait_for_selector("#trashDlg:not([hidden])")
      t = await pg.inner_text("#trashBody"); print("  ", t.replace("\n", " | "))
      check("TH 1" in t and "with its soil report" in t, f"{tag}: the Trash lists it")
      vis = await pg.evaluate("(()=>{const e=document.querySelector('[data-tr]');const r=e.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return e.contains(t)})()")
      check(vis, f"{tag}: the Restore button is visible")
      await pg.screenshot(path=f"/home/claude/shots/trash_{tag}.png")
      await pg.tap("[data-tr]"); await pg.wait_for_timeout(300)
      back = await pg.evaluate("__osm.items.map(i=>[i.label,(i.field.hz||[]).length])")
      check(back == [["TH 1", 1]] and await pg.evaluate("__osm.meta.trash.length") == 0, f"{tag}: Restore brings it back with its soil report ({back})")
      await pg.tap("#trashX")
      await pg.evaluate("(()=>{__osm.meta.trash=[{at:Date.now()-31*864e5,it:{id:99,type:'pin',kind:'obs',label:'Old',pts:[[0,0]],style:{color:'#000'}}}];})()")
      check(await pg.evaluate("trashList().length") == 0, f"{tag}: things over 30 days old leave the Trash")
      keys = await pg.evaluate("[...document.querySelectorAll('#kpad button')].map(b=>b.dataset.k)")
      check(">" not in keys and "x" not in keys and "ok" in keys and "-" in keys, f"{tag}: the small keypad has no > or ✕ key ({keys})")
      await pg.evaluate("(()=>{const c=__osm.toMerc(-81.95,40.79),b=__osm.snap();__osm.addPin([c[0]+5,c[1]],'Spring','obs');__osm.addPin([c[0]+12,c[1]],'TH 2','hole');__osm.commit(b);})()"); await pg.wait_for_timeout(300)
      order = await pg.evaluate("[...document.querySelectorAll('#ilist .irow b')].map(e=>e.textContent)")
      check(order[:3] == ["TH 1", "TH 2", "Spring"], f"{tag}: test holes always first in Test holes and points ({order})")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
