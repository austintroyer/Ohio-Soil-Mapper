# Settings → Evaluator Profile → Signature & Stamp (user, 2026-12-04): the form's "Certification Stamp or Certification #" box gets the stamp,
# the certification #, or both — and only what's chosen is required to sign. Phone numbers are written (330) 555-0123.
import asyncio
from playwright.async_api import async_playwright
fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for tag, W, H in [("tablet", 1180, 820), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-nohome','1'); localStorage.setItem('osm1-layout','field')"); await pg.reload(); await pg.wait_for_timeout(600)
      mode = lambda m: pg.evaluate(f"[...document.querySelectorAll('[data-mode=\"{m}\"]')].find(b=>b.offsetParent).click()")
      await mode("evaluate"); await pg.wait_for_timeout(300); await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await pg.wait_for_timeout(300)
      await pg.tap("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])"); await pg.tap("#hnAdd"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.tap("#logClose")
      # phone formatting
      await pg.evaluate("openSettings('profile')"); await pg.wait_for_timeout(300)
      await pg.fill('#profBody [data-p="phone"]', "3305550123"); await pg.evaluate("document.querySelector('#profBody [data-p=phone]').blur()"); await pg.wait_for_timeout(200)
      check(await pg.input_value('#profBody [data-p="phone"]') == "(330) 555-0123" and await pg.evaluate("JSON.parse(localStorage.getItem('osm1-evaluator')).phone") == "(330) 555-0123", f"{tag}: evaluator phone becomes (330) 555-0123")
      await pg.fill('#profBody [data-p="name"]', "Test Evaluator")
      await pg.evaluate("openSettings('sig')"); await pg.wait_for_timeout(300)
      seg = await pg.evaluate("[...document.querySelectorAll('#profBody input[name=certshow]')].map(r=>r.value+(r.checked?'*':''))")
      check(seg == ["stamp", "cert", "both*"], f"{tag}: Stamp / Certification # / Both, Both to start ({seg})")
      vis = await pg.evaluate("(()=>{const e=document.querySelector('#profBody input[name=certshow]').closest('.seg'),r=e.getBoundingClientRect(),t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&e.contains(t)&&r.right<=innerWidth})()")
      check(vis, f"{tag}: the choice is visible")
      await pg.screenshot(path=f"/tmp/shots/certshow_{tag}.png")
      async def blockers():
        await pg.tap("#profClose"); await mode("finalize"); await pg.wait_for_selector("#finView:not([hidden])"); await pg.wait_for_timeout(500)
        await pg.tap("#signFab"); await pg.wait_for_selector("#signDlg:not([hidden])"); await pg.wait_for_timeout(300)
        r = await pg.evaluate("[...document.querySelectorAll('.sglist.blk .sgl')].map(e=>e.textContent).join(' | ')"); await pg.tap("#signX"); await pg.wait_for_timeout(200)
        cert_field = await pg.evaluate("[...document.querySelectorAll('.ff')].some(b=>/Certification #/.test(b.getAttribute('aria-label')))")
        await pg.evaluate("document.querySelector('#topBar [data-mode=\"map\"]').click()"); await pg.wait_for_timeout(200); return r, cert_field
      r, cf = await blockers()
      check("stamp" in r and "certification" in r and cf, f"{tag}: Both — stamp and certification # are both needed")
      for v, want_stamp, want_cert in [("cert", False, True), ("stamp", True, False)]:
        await pg.evaluate("openSettings('sig')"); await pg.wait_for_timeout(200); await pg.evaluate(f"document.querySelector('#profBody input[name=certshow][value={v}]').click()"); await pg.wait_for_timeout(200)
        r, cf = await blockers()
        check(("stamp" in r) == want_stamp and ("certification" in r) == want_cert and cf == want_cert, f"{tag}: {v} only — stamp needed: {want_stamp}, cert # needed / on the form: {want_cert} ({r})")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
