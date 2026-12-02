import asyncio, json, urllib.parse, struct, math, sys
from playwright.async_api import async_playwright
sys.path.insert(0,"/tmp")
def tiff(w, h, bbox):
  x0,y0,x1,y1 = bbox; data = bytearray()
  for j in range(h):
    for i in range(w):
      x = x0 + (x1-x0)*i/max(1,w-1); y = y1 - (y1-y0)*j/max(1,h-1)
      data += struct.pack("<f", 350 + math.sin(x/23.0)*2.5 + math.cos(y/31.0)*2.5 + math.sin((x+y)/57.0)*3)
  tags = [(256,4,1,w),(257,4,1,h),(258,3,1,32),(259,3,1,1),(273,4,1,8),(277,3,1,1),(278,4,1,h),(279,4,1,len(data)),(339,3,1,3)]
  out = b"II" + struct.pack("<HI", 42, 8 + len(data)) + bytes(data) + struct.pack("<H", len(tags))
  for t,ty,c,v in tags: out += struct.pack("<HHI", t, ty, c) + (struct.pack("<HH", v, 0) if ty==3 else struct.pack("<I", v))
  return out + struct.pack("<I", 0)
INIT = """(()=>{ const o = window.requestAnimationFrame.bind(window); window.__rt = [];
  window.requestAnimationFrame = cb => o(t => { const s = performance.now(); cb(t); window.__rt.push(performance.now() - s); }); })()"""
async def run(port, b):
  ctx = await b.new_context(viewport={"width":1600,"height":900}); await ctx.add_init_script(INIT)
  async def q(route):
    d = dict(urllib.parse.parse_qsl(route.request.post_data or ""))
    if "geometry" in d and "OBJECTID" in d.get("outFields","").upper() and "Pacels" in route.request.url:
      g = json.loads(d["geometry"]); x0,y0,x1,y1 = g["xmin"],g["ymin"],g["xmax"],g["ymax"]; fs=[]; k=0
      for i in range(12):
        for j in range(12):
          cx = x0+(x1-x0)*(i+.5)/12; cy = y0+(y1-y0)*(j+.5)/12; rr=(x1-x0)/26
          ring=[[cx+rr*math.cos(a/40*6.283), cy+rr*math.sin(a/40*6.283)] for a in range(41)]
          k+=1; fs.append({"attributes":{"OBJECTID":int(abs(cx))%1000000*1000+k},"geometry":{"rings":[ring]}})
      return await route.fulfill(body=json.dumps({"features":fs}), content_type="application/json", headers={"Access-Control-Allow-Origin":"*"})
    await route.fulfill(body='{"features":[]}', content_type="application/json", headers={"Access-Control-Allow-Origin":"*"})
  await ctx.route("**/query", q)
  async def dem(route):
    d = dict(urllib.parse.parse_qsl(route.request.post_data or "")); w,h = map(int, d["size"].split(","))
    await route.fulfill(body=tiff(w,h,list(map(float,d["bbox"].split(",")))), content_type="image/tiff")
  await ctx.route("**/3DEPElevation/ImageServer/exportImage", dem)
  pg = await ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
  await pg.goto(f"http://localhost:{port}/"); await pg.wait_for_timeout(800)
  await pg.evaluate("indexedDB.deleteDatabase('osm-cache')")
  await pg.evaluate("__osm.view = {cx:-9103000, cy:4987000, z:17.5}"); await pg.wait_for_timeout(6000)
  await pg.evaluate("(()=>{ const v=__osm.view; __osm.addPin([v.cx, v.cy],'TH 1'); __osm.commit(__osm.snap()); })()"); await pg.wait_for_timeout(500)
  await pg.mouse.move(800+400,450); await pg.wait_for_timeout(300)
  # pin is at screen centre of map area
  cxs = await pg.evaluate("(()=>{const r=document.getElementById('map').getBoundingClientRect(); return [r.left+r.width/2, r.top+r.height/2]})()")
  await pg.mouse.move(*cxs); await pg.mouse.down(); await pg.evaluate("window.__rt = []")
  for k in range(80): await pg.mouse.move(cxs[0]+k*3, cxs[1]+k*2)
  await pg.wait_for_timeout(300); await pg.mouse.up()
  rt = await pg.evaluate("window.__rt"); rt = [x for x in rt if x > 0.05]
  rt.sort(); n=len(rt)
  print(f"port {port}: frames {n}, median {rt[n//2]:.1f} ms, 90th pct {rt[int(n*.9)]:.1f} ms", errs)
  await ctx.close()
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    await run(8766, b); await run(8765, b); await b.close()
asyncio.run(main())
