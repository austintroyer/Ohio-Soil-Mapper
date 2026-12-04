# Signature and stamp placement (user, 2026-12-04): Settings → Evaluator Profile → Signature & Stamp shows the report's corner with the
# signature and stamp where they'll print; drag to move, Size and Turn for the one picked, Put back; saved with the profile. Tablet + phone.
import asyncio, json
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
VIS = "(el)=>{if(!el||!el.getClientRects().length)return false;const r=el.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===el||el.contains(t))}"
from PIL import Image, ImageDraw
import base64, io
def _url(im):
  b = io.BytesIO(); im.save(b, "PNG"); return "data:image/png;base64," + base64.b64encode(b.getvalue()).decode()
_sig = Image.new("RGBA", (600, 160), (0, 0, 0, 0)); ImageDraw.Draw(_sig).line([(10, 120)] + [(30 + i*28, 40 if i % 2 else 130) for i in range(20)], fill=(20, 20, 60, 255), width=7)
_st = Image.new("RGBA", (400, 400), (0, 0, 0, 0)); _d = ImageDraw.Draw(_st); _d.ellipse((10, 10, 390, 390), outline=(150, 20, 30, 255), width=14); _d.ellipse((60, 60, 340, 340), outline=(150, 20, 30, 255), width=5)
PROF = json.dumps({"name": "Test Evaluator", "cert": "SE-0000", "stampText": "Certified Soil Evaluator\nSE-0000", "sigImg": {"src": _url(_sig), "w": 600, "h": 160}, "stampImg": {"src": _url(_st), "w": 400, "h": 400}})
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []
      pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto(U); await pg.evaluate("(p)=>{localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1'); localStorage.setItem('osm1-evaluator', p);}", PROF); await pg.reload(); await pg.wait_for_timeout(900)
      await pg.evaluate("openSettings('sig')"); await pg.wait_for_timeout(500)
      await pg.evaluate("document.getElementById('sgPv').scrollIntoView({block:'center'})"); await pg.wait_for_timeout(200)
      check(await pg.evaluate(f"({VIS})(document.querySelector('.sgimg[data-sg=sig]'))") and await pg.evaluate(f"({VIS})(document.querySelector('.sgimg[data-sg=stp]'))"), f"{tag}: the preview shows the signature and stamp on the report corner")
      await pg.screenshot(path=f"/home/claude/shots/sigplace_{tag.replace(' ', '_')}.png")
      # drag the signature right and down
      r = await pg.evaluate("(()=>{const e=document.querySelector('.sgimg[data-sg=sig]').getBoundingClientRect();return [e.left+e.width/2,e.top+e.height/2,document.getElementById('sgPv').clientWidth/346]})()")
      await pg.mouse.move(r[0], r[1]); await pg.mouse.down(); await pg.mouse.move(r[0] + 30, r[1] + 12, steps=5); await pg.mouse.up(); await pg.wait_for_timeout(600)
      pos = await pg.evaluate("JSON.parse(localStorage.getItem('osm1-evaluator')).sigPos")
      check(pos and abs(pos["dx"] - 30/r[2]) < 1.5 and abs(pos["dy"] - 12/r[2]) < 1.5, f"{tag}: dragging the signature moves it and it's saved ({pos})")
      await pg.evaluate("document.querySelector('input[name=sgpick][value=stp]')?.click()"); await pg.wait_for_timeout(100)
      for _ in range(2): await pg.evaluate("document.querySelector('[data-sgs=\"5\"]').click()")
      await pg.evaluate("document.querySelector('[data-sgr=\"1\"]').click()"); await pg.wait_for_timeout(600)
      sp = await pg.evaluate("JSON.parse(localStorage.getItem('osm1-evaluator')).stpPos")
      check(sp and abs(sp["s"] - 1.1) < 0.01 and sp["r"] == 1, f"{tag}: the stamp's size and turn change and are saved ({sp})")
      tr = await pg.evaluate("document.querySelector('.sgimg[data-sg=stp]').style.transform"); check(tr == "rotate(1deg)", f"{tag}: the preview shows it turned ({tr})")
      for sel in ["#sgSize", "#sgRot", "[data-sgreset]"]: check(await pg.evaluate(f"(()=>{{const e=document.querySelector('{sel}');e.scrollIntoView({{block:'center'}});return ({VIS})(e)}})()"), f"{tag}: {sel} visible")
      await pg.evaluate("document.querySelector('[data-sgreset]').click()"); await pg.wait_for_timeout(600)
      sp = await pg.evaluate("JSON.parse(localStorage.getItem('osm1-evaluator')).stpPos"); check(sp == {"dx": 0, "dy": 0, "s": 1, "r": 0}, f"{tag}: Put back resets the stamp")
      # one spot (user, 2026-12-04): the profile and the signature tool are one page; an empty spot is a dashed box — adding a picture there places it
      check(not await pg.evaluate("[...document.querySelectorAll('#profTabs button')].some(b=>/Signature/.test(b.textContent))"), f"{tag}: no separate Signature & Stamp tab")
      check(await pg.evaluate("!!document.querySelector('#profBody [data-p=name]') && !!document.getElementById('sgPv')"), f"{tag}: name and the signature tool are on the Evaluator Profile page")
      pg.once("dialog", lambda d: asyncio.ensure_future(d.accept()))
      await pg.evaluate("(()=>{document.querySelector('input[name=sgpick][value=sig]').click(); sgSet('sig',{dx:40,dy:-20,s:2,r:5}); document.querySelector('[data-imgx=sig]').click()})()"); await pg.wait_for_timeout(500)
      add = await pg.evaluate(f"(()=>{{const e=document.querySelector('.sgadd[data-sgadd=sig]');if(!e)return null;e.scrollIntoView({{block:'center'}});return ({VIS})(e)}})()")
      check(add, f"{tag}: with no signature, a dashed '+ Add signature' box sits on the signature line")
      await pg.screenshot(path=f"/home/claude/shots/sigplace_empty_{tag.replace(' ', '_')}.png")
      async with pg.expect_file_chooser() as fc: await pg.tap(".sgadd[data-sgadd=sig]")
      await (await fc.value).set_files("/tmp/testimg/signature.jpg"); await pg.wait_for_timeout(1800)
      st = await pg.evaluate("(()=>{const p=JSON.parse(localStorage.getItem('osm1-evaluator'));const L=sigLayout(p.sigImg,p.stampImg);return {pos:p.sigPos,w:L.sig.w,h:L.sig.h,x:L.sig.x,y:L.sig.y}})()")
      check(st["pos"] == {"dx": 0, "dy": 0, "s": 1, "r": 0} and st["w"] > 100 and abs(st["y"] + st["h"] - 181) < 0.5, f"{tag}: the new signature lands on the signature line at full size ({st})")
      check(await pg.evaluate(f"({VIS})(document.querySelector('.sgimg[data-sg=sig]'))"), f"{tag}: and shows in the preview right away")
      await pg.screenshot(path=f"/home/claude/shots/sigplace_added_{tag.replace(' ', '_')}.png")
      ph = await pg.evaluate("document.querySelector('.sgpick').getBoundingClientRect().height"); check(ph > 30, f"{tag}: the Signature / Stamp picker isn't squashed ({ph}px)")
      # the Sign & finalize window shows them on the report corner too (user, 2026-12-04: "the signature doesn't show as added in that window")
      await pg.evaluate("document.getElementById('profClose').click()"); await pg.wait_for_timeout(300)
      await pg.evaluate("document.querySelector('#topBar [data-mode=\"finalize\"]').click()"); await pg.wait_for_timeout(600)
      await pg.evaluate("document.getElementById('signFab').click()"); await pg.wait_for_selector("#signDlg:not([hidden])"); await pg.wait_for_timeout(1200)
      vis = await pg.evaluate(f"(()=>{{const r={{}};for(const k of ['sig','stp']){{const e=document.querySelector('#signBody .sgpv.ro [data-sg='+k+']');if(e)e.scrollIntoView({{block:'center'}});r[k]=!!e&&e.getBoundingClientRect().width>20&&({VIS.replace('t===el||el.contains(t)','t===el||el.contains(t)||t.closest(\'.sgpv\')')})(e)}}return r}})()")
      check(vis.get("sig") and vis.get("stp"), f"{tag}: Sign & finalize shows the signature and stamp on the report corner ({vis})")
      await pg.screenshot(path=f"/home/claude/shots/sigplace_signdlg_{tag.replace(' ', '_')}.png")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
