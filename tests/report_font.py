# Settings → Preferences → Report Font (user, 2026-12-04): between Soil Report Menus and Email; every font listed with a preview in its own
# lettering; picking one changes Review's filled-in text and the font inside the PDF; remembered. Tablet both ways + phone.
import asyncio, subprocess
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True, accept_downloads=True); pg = await ctx.new_page(); errs = []
      pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1'); localStorage.setItem('osm1-evaluator', JSON.stringify({name:'Test Evaluator',company:'Test Co'}))"); await pg.reload(); await pg.wait_for_timeout(900)
      await pg.evaluate("openSettings('prefs')"); await pg.wait_for_timeout(300)
      tabs = await pg.evaluate("[...document.querySelectorAll('#profTabs [data-sid]')].map(b=>b.textContent.replace('›','').trim())")
      check(tabs[-3:] == ["Soil Report Menus", "Report Font", "Email"], f"{tag}: Report Font sits between Soil Report Menus and Email ({tabs})")
      await pg.tap('#profTabs [data-sid="rfont"]'); await pg.wait_for_timeout(1500)
      n = await pg.evaluate("document.querySelectorAll('.rfo').length")
      fams = await pg.evaluate("[...document.querySelectorAll('.rfo .rfp')].map(e=>getComputedStyle(e).fontFamily)")
      loaded = await pg.evaluate("(async()=>{await document.fonts.ready;return [...document.querySelectorAll('.rfo .rfp')].filter(e=>document.fonts.check('19px '+getComputedStyle(e).fontFamily.split(',')[0])).length})()")
      check(n >= 12 and len(set(fams)) == n, f"{tag}: {n} fonts, each previewed in its own lettering")
      check(loaded == n, f"{tag}: every preview font loaded ({loaded}/{n})")
      widths = await pg.evaluate("[...document.querySelectorAll('.rfo .rfp')].map(e=>{const r=document.createRange();r.selectNodeContents(e);return Math.round(r.getBoundingClientRect().width)})")
      check(len(set(widths)) > n//2, f"{tag}: the previews really look different ({len(set(widths))} different widths)")
      check(await pg.evaluate("document.querySelector('.rfo input:checked').value") == "times", f"{tag}: Liberation Serif (Times look) is the standard")
      ov = await pg.evaluate("[...document.querySelectorAll('.rfo')].every(l=>{const r=l.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1})")
      check(ov, f"{tag}: the list fits the screen")
      await pg.evaluate("document.querySelector('.rfo input[value=arial]').scrollIntoView({block:'center'})"); await pg.tap(".rfo:has(input[value=arial])"); await pg.wait_for_timeout(300)
      check(await pg.evaluate("localStorage.getItem('osm1-rfont')") == "arial" and await pg.evaluate("document.querySelector('.rfo.on input').value") == "arial", f"{tag}: picking one saves it")
      await pg.screenshot(path=f"/home/claude/shots/rfont_{tag.replace(' ', '_')}.png")
      await pg.evaluate("document.getElementById('profClose').click()"); await pg.wait_for_timeout(200)
      if tag == "tablet":
        await pg.evaluate("document.querySelector('[data-mode=\"evaluate\"]').click()"); await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]')?.click()"); await pg.wait_for_timeout(200)
        await pg.evaluate("document.getElementById('evHole').click()"); await pg.wait_for_timeout(300); await pg.evaluate("document.getElementById('hnAdd')?.click()"); await pg.wait_for_timeout(400); await pg.evaluate("document.getElementById('logClose')?.click()")
        await pg.evaluate("(()=>{const H=__osm.items.filter(i=>i.type==='pin');H[0].field.hz=[{hz:'Ap',top:'0',bot:'9',matrix:'10YR 4/3',tex:'sil',sug:[]}];Object.assign(__osm.meta,{county:'Franklin'});__osm.commit(__osm.snap());})()")
        await pg.evaluate("document.querySelector('[data-mode=\"finalize\"]').click()"); await pg.wait_for_timeout(800)
        ff = await pg.evaluate("getComputedStyle(document.querySelector('.ff')).fontFamily")
        check(ff.startswith("ReportFont") and "liberation" not in ff.lower(), f"{tag}: Review uses the Report Font ({ff[:40]})")
        async with pg.expect_download() as d: await pg.evaluate("__osm.formPDF()")
        dl = await d.value; await dl.save_as("/tmp/rfont.pdf")
        fonts = subprocess.run(["pdffonts", "/tmp/rfont.pdf"], capture_output=True, text=True).stdout
        check("LiberationSans" in fonts and " yes " in [l for l in fonts.splitlines() if "LiberationSans" in l][0], f"{tag}: the PDF has the picked font inside it")
        await pg.reload(); await pg.wait_for_timeout(800)
        check(await pg.evaluate("document.getElementById('rfStyle').textContent.includes('arial.ttf')"), f"{tag}: remembered after reopening")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
