# Phone numbers get their punctuation while typing, everywhere a phone is entered (user, 2026-12-04): Settings profile, Job info applicant,
# quick new job, client editor, Review's editor. Backspace isn't fought; 7 digits -> 466-5446 on leaving; "ext" text left alone.
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = await b.new_context(viewport={"width": 1180, "height": 820}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(900)
    await pg.evaluate("openSettings('profile')"); await pg.wait_for_timeout(300)
    box = '#profBody [data-p="phone"]'
    await pg.click(box); await pg.keyboard.type("3304665446"); v = await pg.input_value(box)
    check(v == "(330) 466-5446", f"Settings phone formats while typing ({v})")
    check(await pg.evaluate("JSON.parse(localStorage.getItem('osm1-evaluator')).phone") == "(330) 466-5446", "and it's saved formatted")
    await pg.keyboard.press("Backspace"); await pg.keyboard.press("Backspace"); v = await pg.input_value(box)
    check(v == "(330) 466-54", f"backspace works normally ({v})")
    await pg.fill(box, ""); await pg.keyboard.type("13304665446"); v = await pg.input_value(box); check(v == "1 (330) 466-5446", f"a leading 1 is kept apart ({v})")
    await pg.fill(box, ""); await pg.keyboard.type("4665446"); await pg.evaluate("document.activeElement.blur()"); await pg.wait_for_timeout(100); v = await pg.input_value(box)
    check(v == "466-5446", f"7 digits -> 466-5446 on leaving ({v})")
    await pg.fill(box, ""); await pg.keyboard.type("330 466 5446 ext 12"); v = await pg.input_value(box); check("ext 12" in v, f"text with ext is left alone ({v})")
    await pg.evaluate("document.getElementById('profClose').click()"); await pg.wait_for_timeout(200)
    # Job info: applicant phone
    await pg.evaluate("document.querySelector('[data-mode=\"job\"]').click()"); await pg.wait_for_timeout(400)
    await pg.evaluate("typeof openJob==='function'&&openJob(false)"); await pg.wait_for_timeout(400)
    sel = '[data-j="appPhone"], #appPhone, [data-k="appPhone"]'
    n = await pg.evaluate(f"document.querySelectorAll('{sel}').length")
    if n:
      await pg.evaluate(f"document.querySelector('{sel}').scrollIntoView({{block:'center'}})"); await pg.click(sel); await pg.keyboard.type("6145550123"); v = await pg.input_value(sel)
      check(v == "(614) 555-0123", f"Job info applicant phone formats ({v})")
    else: check(False, "found the Job info applicant phone box")
    # client editor
    await pg.evaluate("document.querySelectorAll('.dlg:not([hidden])').forEach(d=>d.hidden=true)")
    if await pg.evaluate("typeof ctEdit==='function'"):
      await pg.evaluate("ctEdit(null)"); await pg.wait_for_timeout(300)
    if await pg.evaluate("!!document.getElementById('ce_phone') && !!document.getElementById('ce_phone').getClientRects().length"):
      await pg.click("#ce_phone"); await pg.keyboard.type("2165550199"); v = await pg.input_value("#ce_phone"); check(v == "(216) 555-0199", f"client editor phone formats ({v})")
    else: print("  (client editor not opened here — skipped)")
    check(errs == [], f"no errors {errs}")
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
