import asyncio, json, math
from playwright.async_api import async_playwright
RE=6378137
def ll(x,y): return (x/RE*180/math.pi, (2*math.atan(math.exp(y/RE))-math.pi/2)*180/math.pi)
cx,cy=-9103000,4987000
def poly(pts): return "POLYGON((" + ", ".join(f"{a} {b}" for a,b in [ll(x,y) for x,y in pts+[pts[0]]]) + "))"
P1=[(cx-400,cy-300),(cx+20,cy-300),(cx-30,cy+60),(cx+60,cy+300),(cx-400,cy+300)]
P2=[(cx+20,cy-300),(cx+400,cy-300),(cx+400,cy+300),(cx+60,cy+300),(cx-30,cy+60)]
rows=[["101","WoB","Wooster silt loam, 2 to 6 percent slopes","Well drained","Partially hydric",poly(P1)],
      ["102","Ra","Ravenna silt loam, 0 to 2 percent slopes","Somewhat poorly drained","Partially hydric",poly(P2)]]
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = await b.new_context(viewport={"width":1500,"height":900}); n={"q":0}
    async def h(route):
      n["q"]+=1; q=json.loads(route.request.post_data)["query"]; assert "mupolygongeo.STIntersects" in q
      await route.fulfill(body=json.dumps({"Table":rows}), content_type="application/json", headers={"Access-Control-Allow-Origin":"*"})
    await ctx.route("**/tabular/post.rest", h)
    pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.add_init_script("localStorage.setItem('osm1-layout','field')"); await pg.goto("http://localhost:8765/"); await pg.wait_for_timeout(800)
    await pg.evaluate("indexedDB.deleteDatabase('osm-cache')")
    await pg.evaluate("document.getElementById('L_soils').checked = true; document.getElementById('L_soils').dispatchEvent(new Event('change'))")
    await pg.evaluate(f"__osm.view = {{cx:{cx}, cy:{cy}, z:17.3}}"); await pg.wait_for_timeout(2500)
    await pg.screenshot(path="/home/claude/shots/soil.png", clip={"x":440,"y":150,"width":1000,"height":700})
    await pg.mouse.click(820, 700); await pg.wait_for_timeout(300)
    await pg.screenshot(path='/home/claude/shots/soilpop.png'); note = 'no pop-up' if await pg.is_hidden('#soilDlg') else await pg.inner_text('#soilDlg')   # a tap in a soil area opens nothing now (user, 2026-12-04); labels do — tests/soil_info.py
    print("SDA queries:", n["q"], "| click note:", note, errs); await b.close()
asyncio.run(main())
