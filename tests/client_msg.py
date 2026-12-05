# Job info (user, 2026-12-04): "Updated … in your client list" / "Saved … to your client list" / "Filled in from your saved client …" show by
# the client list button, not at the top of the window — and on screen. Tablet both ways + phone.
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
VIS = "(el)=>{if(!el||!el.getClientRects().length)return false;const r=el.getBoundingClientRect();if(r.bottom>innerHeight||r.top<0)return false;const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===el||el.contains(t))}"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []
      pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(900)
      await pg.evaluate("[...document.querySelectorAll('[data-mode=\"job\"]')].find(b=>b.offsetParent).click()"); await pg.wait_for_selector("#jobDlg:not([hidden])"); await pg.wait_for_timeout(300)
      await pg.fill('[data-j="client"]', "Pat Example"); await pg.fill('[data-j="appPhone"]', "3305550123"); await pg.wait_for_timeout(200)
      await pg.evaluate("document.querySelector('[data-cl=save]').click()"); await pg.wait_for_timeout(400)
      pos = await pg.evaluate("(()=>{const m=document.querySelector('#jobBody .clmsg'),b=document.querySelector('[data-cl=save]');if(!m)return null;return [Math.round(m.getBoundingClientRect().top-b.getBoundingClientRect().bottom), !!document.querySelector('#jobBody > .jobmsg:first-child')]})()")
      check(pos and 0 <= pos[0] < 30 and not pos[1], f"{tag}: Saved message right under the client list button, not at the top ({pos})")
      check(await pg.evaluate(f"({VIS})(document.querySelector('#jobBody .clmsg'))"), f"{tag}: and on screen")
      await pg.evaluate("document.querySelector('[data-cl=save]').click()"); await pg.wait_for_timeout(400)
      t = await pg.inner_text("#jobBody .clmsg"); check("Updated Pat Example" in t, f"{tag}: Update client list: '{t}' by the button")
      await pg.screenshot(path=f"/home/claude/shots/clmsg_{tag.replace(' ', '_')}.png")
      # pick the saved client in a fresh job
      await pg.evaluate("(()=>{__osm.meta.client='';__osm.meta.appPhone='';__osm.meta.clientId=null;})()")
      await pg.evaluate("clPick(JSON.parse(localStorage.getItem('osm1-contacts'))[0].id)"); await pg.wait_for_timeout(400)
      t = await pg.inner_text("#jobBody .clmsg"); check("Filled in from your saved client" in t and await pg.evaluate(f"({VIS})(document.querySelector('#jobBody .clmsg'))"), f"{tag}: '{t}' by the button, on screen")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
