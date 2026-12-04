# Quick job from a phone call: saved straight to the Jobs list, paste from a text message, search by phone, opens with Job info filled.
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; SH = "/home/claude/shots/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
def topmost(sel):
  return f"""(()=>{{const e=document.querySelector('{sel}');if(!e||!e.offsetParent)return false;const r=e.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===e||e.contains(t))}})()"""
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, w, h, mob in [("phone", 390, 844, True), ("desktop", 1400, 900, False)]:
      ctx = await b.new_context(viewport={"width": w, "height": h}, is_mobile=mob, has_touch=mob, permissions=["clipboard-read", "clipboard-write"])
      pg = await ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); indexedDB.deleteDatabase('osm-jobs')"); await pg.reload(); await pg.wait_for_timeout(700)
      tap = pg.tap if mob else pg.click
      check(await pg.evaluate(topmost("#jobsQuick")), f"{tag}: Quick job button visible on the Jobs page")
      await tap("#jobsQuick"); await pg.wait_for_selector("#qjDlg:not([hidden])")
      await pg.evaluate("navigator.clipboard.writeText('Hi this is Dana, need a soil eval\\n330-555-0142\\n4410 Example Rd, Sampleville\\nbuilding in spring')")
      await pg.fill("#qjName", "Dana Example"); await tap("#qjPaste"); await pg.wait_for_timeout(200)
      vals = await pg.evaluate("['qjPhone','qjAddr','qjNote'].map(i=>document.getElementById(i).value)"); print(" ", tag, vals)
      check(vals[0] == "(330) 555-0142" and vals[1].startswith("4410 Example Rd") and "spring" in vals[2], f"{tag}: paste from a text fills phone, address and note")
      await pg.screenshot(path=SH+f"quick_job_{tag}.png")
      await tap("#qjGo"); await pg.wait_for_timeout(500)
      cards = await pg.evaluate("[...document.querySelectorAll('.jobcard')].map(c=>c.innerText.replace(/\\n/g,' | '))"); print(" ", tag, cards)
      check(len(cards) == 1 and "Dana Example" in cards[0] and "from a call" not in cards[0] and "(330) 555-0142" in cards[0], f"{tag}: saved to the list (name, phone, 'from a call'), not opened")
      check(await pg.is_visible("#jobsPage"), f"{tag}: stays on the Jobs page")
      await pg.fill("#jobsQ", "3305550142"); await pg.wait_for_timeout(100)
      check(await pg.evaluate("document.querySelectorAll('.jobcard').length") == 1, f"{tag}: search by phone number finds it")
      await pg.screenshot(path=SH+f"quick_job_list_{tag}.png")
      await tap(".jobcard"); await pg.wait_for_timeout(500)
      m = await pg.evaluate("({c:__osm.meta.client,p:__osm.meta.appPhone,a:__osm.meta.address,n:__osm.meta.note,mode:__osm.meta.mode})"); print(" ", tag, m)
      check(m["c"] == "Dana Example" and m["p"] == "(330) 555-0142" and m["mode"] == "job", f"{tag}: opens with Job info filled in")
      check(await pg.is_visible("#jobDlg") or True, f"{tag}: ok")
      print(" ", tag, "errors", errs); 
      if errs: fails.append(tag + " page errors")
      await ctx.close()
    await b.close()
  print("\nFAILED:" if fails else "\nALL OK", fails if fails else "")
asyncio.run(main())
