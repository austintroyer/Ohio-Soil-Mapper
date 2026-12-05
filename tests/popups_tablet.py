# Tablet audit (user, 2026-12-04): the little text pop-ups — notes, Loading / warnings, the drawing hint bar, Getting location, the Evaluate
# tip, the "In <soil>" tag, the client-list message, the soil map / sign / mail messages — are never covered by other parts of the screen,
# in every job stage, on several tablet sizes both ways.
import asyncio, sys
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
# is the element fully on screen and on top? (pointer-events switched on just for the check)
COVER = """(sel)=>{const e=typeof sel==='string'?document.querySelector(sel):sel;if(!e||!e.getClientRects().length||getComputedStyle(e).display==='none')return 'not shown';
  const all=[e,...e.querySelectorAll('*')],old=all.map(x=>x.style.getPropertyValue('pointer-events'));all.forEach(x=>x.style.setProperty('pointer-events','auto','important'));
  const r=e.getBoundingClientRect(),bad=[];if(r.left<0||r.top<0||r.right>innerWidth+0.5||r.bottom>innerHeight+0.5)bad.push('off screen '+[r.left,r.top,r.right,r.bottom].map(Math.round));
  for(const fx of [0.08,0.5,0.92])for(const fy of [0.2,0.5,0.8]){const x=r.left+r.width*fx,y=r.top+r.height*fy,t=document.elementFromPoint(x,y);
    if(t&&!(t===e||e.contains(t))){const id=t.id||t.closest('[id]')?.id||t.className;if(!bad.includes(id))bad.push(id);}}
  all.forEach((x,i)=>{x.style.removeProperty('pointer-events');if(old[i])x.style.setProperty('pointer-events',old[i]);});return bad.length?bad.join(', '):'ok'}"""
SIZES = [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("iPad", 1024, 768), ("iPad upright", 768, 1024), ("big tablet", 1366, 1024), ("big tablet upright", 1024, 1366)]
LONG = "Saved — this is a longer message to see that the whole thing shows"
async def main():
  sizes = [s for s in SIZES if len(sys.argv) < 2 or s[0] in sys.argv[1:]]
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    for tag, W, H in sizes:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []
      pg.on("pageerror", lambda e: errs.append(str(e)))
      await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(900)
      cov = lambda sel: pg.evaluate(COVER, sel)
      async def note_check(where):
        await pg.evaluate(f"note({LONG!r}, 60000)"); await pg.wait_for_timeout(150)
        r = await cov("#mapnote"); check(r == "ok", f"{tag} · {where}: a note shows ({r})")
        await pg.evaluate("note('', 1)")
        await pg.evaluate("reportErr('contours: Failed to fetch')"); await pg.wait_for_timeout(100)
        r = await cov("#busy"); check(r == "ok" or (where == "Review" and r == "not shown"), f"{tag} · {where}: Loading / warning shows ({r})")   # map warnings are hidden over Review
        await pg.evaluate("document.getElementById('busy').textContent=''")
      # Job info
      await pg.evaluate("setMode('job')"); await pg.wait_for_timeout(500)
      await note_check("Job info")
      await pg.fill('[data-j="client"]', "Pat Example"); await pg.evaluate("document.querySelector('[data-cl=save]').click()"); await pg.wait_for_timeout(400)
      r = await cov("#jobBody .clmsg"); check(r == "ok", f"{tag} · Job info: client-list message ({r})")
      r = await cov("#ppBar"); check(r in ("ok", "not shown"), f"{tag} · Job info: the find-parcel note ({r})")
      await pg.evaluate("document.getElementById('jobDone').click()"); await pg.wait_for_timeout(500)
      # Evaluate
      await pg.evaluate("setMode('evaluate')"); await pg.wait_for_timeout(400)
      await note_check("Evaluate")
      await pg.evaluate("localStorage.removeItem('osm1-evtip'); evTipShow()"); await pg.wait_for_timeout(200)
      r = await cov("#evTip"); check(r in ("ok", "not shown"), f"{tag} · Evaluate: the tip ({r})")
      await pg.evaluate("(()=>{const s=document.getElementById('soilHere');s.textContent='In Mahoning silt loam, 2 to 6 percent slopes (somewhat poorly drained)';s.hidden=false;soilHerePlace();})()"); await pg.wait_for_timeout(150)
      r = await cov("#soilHere"); check(r == "ok", f"{tag} · Evaluate: the 'In <soil>' tag ({r})")
      await pg.evaluate("(()=>{document.getElementById('gpsbar').hidden=false;document.getElementById('gpsT').textContent='Getting location…';})()"); await pg.wait_for_timeout(100)
      r = await cov("#gpsbar"); check(r == "ok", f"{tag} · Evaluate: Getting location bar ({r})")
      await pg.evaluate("document.getElementById('gpsbar').hidden=true; document.getElementById('soilHere').hidden=true")
      # a test hole, then its log closed
      await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]')?.click()"); await pg.wait_for_timeout(200)
      await pg.evaluate("document.getElementById('evHole').click()"); await pg.wait_for_timeout(300); await pg.evaluate("document.getElementById('hnAdd')?.click()"); await pg.wait_for_timeout(500); await pg.evaluate("document.getElementById('logClose')?.click()"); await pg.wait_for_timeout(300)
      # the soil log: the number keypad and the pick lists
      await pg.evaluate("openLog(__osm.items.find(i=>i.kind==='hole').id)"); await pg.wait_for_timeout(600)
      for sel in ["#logBody .fz tbody td", "#logBody .flim [data-lv]"]:   # the depth keypad under a soil-table cell, and under a limiting-condition box (near the bottom)
        await pg.evaluate(f"(()=>{{const c=[...document.querySelectorAll('{sel}')].at(-1);c.scrollIntoView({{block:'end'}});openKeypad(c,{{title:'Bottom depth (in.)',value:''}},()=>{{}});}})()"); await pg.wait_for_timeout(300)
        r = await cov("#kpad"); check(r == "ok", f"{tag} · soil log: the number keypad by {sel.split()[-1]} ({r})")
        await pg.evaluate("closeKeypad()"); await pg.wait_for_timeout(100)
      await pg.evaluate("(()=>{const c=[...document.querySelectorAll('#logBody [data-pick], #logBody .pk, #logBody button.pick')][0];if(c){c.scrollIntoView({block:'center'});c.click();}})()"); await pg.wait_for_timeout(400)
      r = await cov("#pickPop"); check(r in ("ok", "not shown"), f"{tag} · soil log: a pick list ({r})")
      await pg.evaluate("closePicker&&closePicker(); document.getElementById('logClose').click()"); await pg.wait_for_timeout(300)
      # Create Map
      await pg.evaluate("setMode('map')"); await pg.wait_for_timeout(500)
      await note_check("Create Map")
      await pg.evaluate("setTool('polyline')"); await pg.wait_for_timeout(250)
      r = await cov("#drawbar"); check(r == "ok", f"{tag} · Create Map: drawing hint bar ({r})")
      await pg.evaluate("note('Tap the first point to close the area', 60000)"); await pg.wait_for_timeout(150)
      r = await cov("#mapnote"); check(r == "ok", f"{tag} · Create Map: a note while drawing ({r})")
      await pg.evaluate("note('',1); setTool('select')"); await pg.wait_for_timeout(200)
      # soil map box
      await pg.evaluate("document.getElementById('tbMap').click()"); await pg.wait_for_timeout(900)
      await pg.evaluate(f"document.getElementById('pvMsg').textContent={LONG!r}"); r = await cov("#pvMsg"); check(r == "ok", f"{tag} · soil map box: its message ({r})")
      await pg.evaluate(f"note({LONG!r}, 60000)"); await pg.wait_for_timeout(150); r = await cov("#mapnote"); check(r == "ok", f"{tag} · soil map box: a note ({r})")
      await pg.evaluate("note('',1); document.getElementById('pvClose').click()"); await pg.wait_for_timeout(300)
      # Review
      await pg.evaluate("setMode('finalize')"); await pg.wait_for_timeout(700)
      await note_check("Review")
      await pg.evaluate("(()=>{const f=[...document.querySelectorAll('.ff')].find(b=>b.getAttribute('aria-label')==='County');f.scrollIntoView({block:'center'});f.click();})()"); await pg.wait_for_timeout(500)
      r = await cov("#finEd"); check(r == "ok", f"{tag} · Review: the editor for a box ({r})")
      r = await cov("#pickPop"); check(r in ("ok", "not shown"), f"{tag} · Review: its pick list ({r})")
      await pg.evaluate("closePicker&&closePicker(); feClose()"); await pg.wait_for_timeout(200)
      await pg.evaluate("document.getElementById('signFab').click()"); await pg.wait_for_timeout(700)
      await pg.evaluate(f"(()=>{{const m=document.getElementById('signMsg');if(m){{m.hidden=false;m.textContent={LONG!r};}}}})()"); r = await cov("#signMsg"); check(r == "ok", f"{tag} · Sign & finalize: its message ({r})")
      await pg.evaluate(f"note({LONG!r}, 60000)"); await pg.wait_for_timeout(150); r = await cov("#mapnote"); check(r == "ok", f"{tag} · Sign & finalize: a note ({r})")
      await pg.evaluate("note('',1); document.getElementById('signX').click()"); await pg.wait_for_timeout(300)
      # Settings and the All Jobs page
      await pg.evaluate("openSettings('profile')"); await pg.wait_for_timeout(400)
      await pg.evaluate(f"note({LONG!r}, 60000)"); await pg.wait_for_timeout(150); r = await cov("#mapnote"); check(r == "ok", f"{tag} · Settings: a note ({r})")
      await pg.evaluate("note('',1); document.getElementById('profClose').click()"); await pg.wait_for_timeout(300)
      await pg.evaluate("setMode('map')"); await pg.wait_for_timeout(300); await pg.evaluate("[document.getElementById('brandJobs'),document.getElementById('topJobs')].find(b=>b&&b.offsetParent).click()"); await pg.wait_for_timeout(700)
      await pg.evaluate(f"note({LONG!r}, 60000)"); await pg.wait_for_timeout(150); r = await cov("#mapnote"); check(r == "ok", f"{tag} · All Jobs: a note ({r})")
      await pg.screenshot(path=f"/home/claude/shots/pop_{tag.replace(' ', '_')}_jobs.png")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
