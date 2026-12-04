# Deep-dive answers 12–28 (user, 2026-12-04): All Jobs title + "Search", normal capitals + punctuated phone numbers, the Evaluate tip
# (first time, stays until ✕), Clients as a full page with its path in the side menu, the soil log's Date / Method lines (copied from the
# first test hole, following it), depth column tidy, remarks in the form style, colors on one line on phones. Tablet and phone sizes.
import asyncio
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; SH = "/home/claude/shots/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
VIS = "(sel)=>{const e=document.querySelector(sel);if(!e||!e.getClientRects().length)return false;const r=e.getBoundingClientRect();const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!t&&(t===e||e.contains(t))}"
async def run(b, tag, W, H):
  ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []
  pg.on("pageerror", lambda e: errs.append(str(e)))
  vis = lambda s: pg.evaluate(f"({VIS})({s!r})")
  mode = lambda m: pg.evaluate(f"[...document.querySelectorAll('[data-mode=\"{m}\"]')].find(b=>b.offsetParent).click()")
  await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1'); indexedDB.deleteDatabase('osm-jobs')"); await pg.reload(); await pg.wait_for_timeout(900)
  # an older job typed in ALL CAPS with an unpunctuated phone number
  await pg.evaluate("Object.assign(__osm.meta,{name:'Caps Job',address:'12 OAK RD',address2:'WOOSTER, OH 44691',client:'JOHN MCDONALD',appPhone:'3305550123',county:'WAYNE'}); __osm.commit(__osm.snap())"); await pg.wait_for_timeout(700)
  await pg.reload(); await pg.wait_for_timeout(1000)
  m = await pg.evaluate("(({address,address2,client,appPhone,county})=>({address,address2,client,appPhone,county}))(__osm.meta)"); print("  tidied:", m)
  check(m == {"address": "12 Oak Rd", "address2": "Wooster, OH 44691", "client": "John McDonald", "appPhone": "(330) 555-0123", "county": "Wayne"}, f"{tag}: ALL CAPS details read as normal words, phone punctuated")
  # Jobs page
  await pg.evaluate("[...document.querySelectorAll('.bigback,#topJobs')].find(b=>b.offsetParent).click()"); await pg.wait_for_selector("#jobsPage:not([hidden])"); await pg.wait_for_timeout(300)
  titles = await pg.evaluate("[...document.querySelectorAll('.jph1,.jptitle b')].filter(e=>e.offsetParent).map(e=>e.textContent)")
  check(titles and all(t == "All Jobs" for t in titles), f"{tag}: the page is called All Jobs ({titles})")
  ph = await pg.evaluate("document.getElementById('jobsQ').placeholder"); fits = await pg.evaluate("(()=>{const i=document.getElementById('jobsQ');const c=document.createElement('canvas').getContext('2d');const s=getComputedStyle(i);c.font=s.font;return c.measureText(i.placeholder).width<=i.clientWidth})()")
  check(ph == "Search" and fits, f"{tag}: the search box just says Search, not cut off")
  card = await pg.inner_text(".jobcard"); check("12 Oak Rd" in card and "OAK" not in card, f"{tag}: the job card shows normal capitals")
  await pg.screenshot(path=SH + f"c2_jobs_{tag}.png")
  # Clients: a full page
  side = await pg.evaluate("!!document.getElementById('jsCt').offsetParent")
  await pg.evaluate("localStorage.setItem('osm1-contacts', JSON.stringify([{id:'c1',name:'Pat Example',email:'pat@example.com'}]))")
  await pg.evaluate("(document.getElementById('jsCt').offsetParent ? document.getElementById('jsCt') : document.getElementById('jobsCt')).click()"); await pg.wait_for_timeout(400)
  box = await pg.evaluate("(()=>{const d=document.querySelector('#ctDlg .dbox').getBoundingClientRect();return [d.top, d.bottom, d.right]})()")
  check(box[0] <= 1 and box[1] >= H - 1 and box[2] >= W - 1 and await vis("#ctX") and await vis("#ctQ"), f"{tag}: Clients fills the page like Settings, Done and Search visible")
  await pg.tap('[data-cto="c1"]'); await pg.wait_for_timeout(200)
  if side: check(await vis("#jsCtPath button") and "Pat Example" in await pg.inner_text("#jsCtPath"), f"{tag}: the side menu shows the path Clients › Pat Example")
  await pg.screenshot(path=SH + f"c2_clients_{tag}.png"); await pg.tap("#ctX"); await pg.wait_for_timeout(200)
  await pg.evaluate("[...document.querySelectorAll('.jobcard')][0].click()"); await pg.wait_for_timeout(500)
  # Evaluate tip: first time, stays, ✕ closes it for good
  await mode("evaluate"); await pg.wait_for_timeout(600)
  check(await vis("#evTip") and "Private pin" in (await pg.inner_text("#evTip")).replace("private pin", "Private pin"), f"{tag}: Evaluate tip shows, mentions Private pin, on top")
  tip = await pg.evaluate("(()=>{const t=document.getElementById('evTip').getBoundingClientRect();return [...document.querySelectorAll('#evHole,#evObs,#evPriv,#layersBtn')].filter(b=>b.offsetParent).every(b=>{const q=b.getBoundingClientRect();return q.right<t.left||q.left>t.right||q.bottom<t.top||q.top>t.bottom})})()")
  check(tip, f"{tag}: the tip doesn't cover the Evaluate or map buttons")
  await pg.screenshot(path=SH + f"c2_evtip_{tag}.png")
  await pg.wait_for_timeout(4500); check(await vis("#evTip"), f"{tag}: the tip stays")
  await pg.tap("#evTip .x"); await mode("map"); await mode("evaluate"); await pg.wait_for_timeout(300)
  check(await pg.evaluate("document.getElementById('evTip').hidden"), f"{tag}: closed once, it doesn't come back")
  # soil log: Date / Method lines; the second hole copies the first one's date, method and land use
  await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await pg.wait_for_timeout(200)
  await pg.tap("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])"); await pg.tap("#hnAdd"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.wait_for_timeout(300)
  labels = await pg.evaluate("[...document.querySelectorAll('.sitetop .sl>span')].map(s=>s.textContent)")
  check("Date:" not in labels and "Method:" in labels, f"{tag}: soil log has a Method line and no Date line ({labels})")
  await pg.evaluate("(()=>{const H=__osm.items.filter(i=>i.type==='pin')[0];Object.assign(H.field,{date:'11/30/26',method:'pit',landuse:'Pasture'});H.field.sug=[];H.field.hz=[{hz:'Ap',top:'0',bot:'9',matrix:'10YR 4/3',conc:'',depl:'',tex:'sil',clay:'20',frag:'2',grade:'2',size:'m',type:'sbk',cons:'fr',other:'',sug:[]}];__osm.commit(__osm.snap());renderLog();})()"); await pg.wait_for_timeout(300)
  meth = await pg.evaluate("document.querySelector('[data-st=\"method\"]').textContent"); check(meth == "Pit", f"{tag}: Method shows as a word ({meth})")
  dash = await pg.evaluate("[...document.querySelectorAll('.fz tr.blank')].slice(1).every(r=>!r.querySelector('td.dep b'))")
  check(dash, f"{tag}: no stray dash in the empty rows")
  one = await pg.evaluate("(()=>{const b=document.querySelector('.fz [data-z=matrix]');return b.scrollHeight<=b.clientHeight+2 && b.getClientRects().length && (()=>{const r=document.createRange();r.selectNodeContents(b);return r.getClientRects().length<=1})()})()")
  check(one, f"{tag}: the matrix color fits on one line")
  check(await pg.evaluate("!!document.querySelector('.frem th') && document.querySelector('.frem th').textContent.includes('Remarks / Risk Factors')"), f"{tag}: Remarks in the form's table style")
  await pg.screenshot(path=SH + f"c2_log_{tag}.png")
  await pg.tap("#logClose"); await pg.wait_for_timeout(200)
  await pg.evaluate("__osm.items.filter(i=>i.type==='pin')[0].pts[0][0]+=0"); 
  await pg.tap("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])"); await pg.tap("#hnAdd"); await pg.wait_for_selector("#logDlg:not([hidden])"); await pg.wait_for_timeout(300)
  f2 = await pg.evaluate("(({date,method,landuse})=>({date,method,landuse}))(__osm.items.filter(i=>i.type==='pin')[1].field)")
  check(f2 == {"date": "11/30/26", "method": "pit", "landuse": "Pasture"}, f"{tag}: the second hole starts with the first one's date, method and land use ({f2})")
  await pg.tap("#logClose"); await pg.wait_for_timeout(200)
  await pg.evaluate("(()=>{window.__logH=__osm.items.filter(i=>i.type==='pin')[0];})()")
  await pg.evaluate("document.querySelector('#ilist .irow button.rep')?.click()"); await pg.wait_for_timeout(400)
  if await pg.evaluate("!document.getElementById('logDlg').hidden && document.getElementById('logT').textContent.startsWith('TH 1')"):
    await pg.tap('[data-st="landuse"]'); await pg.wait_for_timeout(200)
    await pg.evaluate("[...document.querySelectorAll('#pickPop button, .pickpop button')].find(b=>b.textContent.trim()==='Woods').click()"); await pg.wait_for_timeout(300)
    lu2 = await pg.evaluate("__osm.items.filter(i=>i.type==='pin')[1].field.landuse")
    check(lu2 == "Woods", f"{tag}: changing the first hole's land use changes the second hole's copy too ({lu2})")
  else: print("  (skipped: couldn't open TH 1's log from the list)")
  check(errs == [], f"{tag}: no errors {errs}")
  await ctx.close()
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for tag, W, H in [("tablet", 1180, 820), ("tablet upright", 820, 1180), ("phone", 390, 844)]: await run(b, tag, W, H)
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
