# Settings → Preferences → Test Hole Style (user, 2026-12-04): name TH / TP / TB / custom, icon, color, size, with a preview; new test holes
# use it; "Use it on this job's test holes" updates the open job; the form's Test Hole # is just the number. Tablet both ways + phone.
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
VIS = "(el)=>{if(!el||!el.getClientRects().length)return false;const r=el.getBoundingClientRect();if(r.right>innerWidth+1)return false;const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===el||el.contains(t))}"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []
      pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
      await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(900)
      # one test hole made the standard way first
      await pg.evaluate("document.querySelector('[data-mode=\"evaluate\"]').click()"); await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]')?.click()"); await pg.wait_for_timeout(200)
      await pg.evaluate("document.getElementById('evHole').click()"); await pg.wait_for_timeout(300); await pg.evaluate("document.getElementById('hnAdd')?.click()"); await pg.wait_for_timeout(400); await pg.evaluate("document.getElementById('logClose')?.click()"); await pg.wait_for_timeout(300)
      await pg.evaluate("openSettings('prefs')"); await pg.wait_for_timeout(300)
      tabs = await pg.evaluate("[...document.querySelectorAll('#profTabs [data-sid]')].map(b=>b.textContent.replace('›','').trim())")
      check("Test Hole Style" in tabs, f"{tag}: Preferences has a Test Hole Style tab ({tabs})")
      await pg.tap('#profTabs [data-sid="holestyle"]'); await pg.wait_for_timeout(300)
      check(await pg.evaluate(f"({VIS})(document.getElementById('hsPrev'))") and "TH 1" in await pg.inner_text("#hsPrev"), f"{tag}: a preview shows TH 1")
      await pg.tap("label:has(input[name=hsPre][value=TP])"); await pg.wait_for_timeout(150)
      check("TP 1" in await pg.inner_text("#hsPrev"), f"{tag}: TP picked: the preview says TP 1")
      await pg.tap("label:has(input[name=hsPre][value=custom])"); await pg.wait_for_timeout(200)
      await pg.fill("#hsCust", ""); await pg.keyboard.type("pit"); await pg.wait_for_timeout(150)
      check("PIT 1" in await pg.inner_text("#hsPrev"), f"{tag}: custom: PIT 1")
      await pg.evaluate("document.querySelector('input[name=hsShape][value=square]').closest('label').scrollIntoView({block:'center'})")
      await pg.tap("label:has(input[name=hsShape][value=square])"); await pg.tap("[data-hsc='#0a84ff']")
      await pg.evaluate("(()=>{const r=document.getElementById('hsSize');r.value=12;r.dispatchEvent(new Event('input',{bubbles:true}))})()"); await pg.wait_for_timeout(150)
      hs = await pg.evaluate("JSON.parse(localStorage.getItem('osm1-holestyle'))")
      check(hs == {"prefix": "PIT", "shape": "square", "color": "#0a84ff", "size": 12}, f"{tag}: saved ({hs})")
      allvis = await pg.evaluate(f"['hsPrev','hsCust','hsSize','hsColor'].every(id=>{{const e=document.getElementById(id);e.scrollIntoView({{block:'center'}});return ({VIS})(e)}})")
      check(allvis, f"{tag}: every control visible on screen")
      await pg.screenshot(path=f"/home/claude/shots/holestyle_{tag.replace(' ', '_')}.png")
      check(not await pg.evaluate("!!document.querySelector('[data-set=hsapply]')"), f"{tag}: no 'Use it on this job's test holes' button (user)")
      h1 = await pg.evaluate("(()=>{const h=__osm.items.find(i=>i.kind==='hole');return [h.label,h.style.shape]})()")
      check(h1 == ["TH 1", "pin"], f"{tag}: test holes already made keep theirs ({h1})")
      await pg.evaluate("document.getElementById('profClose').click()"); await pg.wait_for_timeout(200)
      await pg.evaluate("document.getElementById('evHole').click()"); await pg.wait_for_timeout(300)
      nx = await pg.input_value("#hnIn"); check(nx == "TH 2", f"{tag}: in a job that already uses TH, the next one keeps counting TH ({nx})")
      await pg.fill("#hnIn", "PIT 2")
      await pg.evaluate("document.getElementById('hnAdd')?.click()"); await pg.wait_for_timeout(400); await pg.evaluate("document.getElementById('logClose')?.click()"); await pg.wait_for_timeout(300)
      h2 = await pg.evaluate("(()=>{const h=__osm.items.filter(i=>i.kind==='hole').at(-1);return [h.label,h.style.shape,h.style.color,h.style.size]})()")
      check(h2 == ["PIT 2", "square", "#0a84ff", 12], f"{tag}: a new test hole gets the style ({h2})")
      await pg.evaluate("document.querySelector('[data-mode=\"finalize\"]').click()"); await pg.wait_for_timeout(700)
      th = await pg.evaluate("[...document.querySelectorAll('.ff')].filter(b=>b.getAttribute('aria-label')==='Test hole #').map(b=>b.textContent.trim())")
      check(th[:2] == ["1", "2"], f"{tag}: the form's Test Hole # is just the number ({th})")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
