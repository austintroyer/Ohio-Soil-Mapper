# Slope / shape / position at a new test hole (user, 2026-12-04: "it stopped autofilling"): the USGS elevation service was failing, so the
# elevation now comes from Ohio's own lidar DEM (maps.ohio.gov OSIPI_DEM, feet) first, USGS only if that fails. Here the Ohio DEM answers a
# 5% plane and the USGS service is broken (502): the hole still gets 5% slope, Linear, Hillslope as soon as it's placed.
import asyncio, struct
from urllib.parse import parse_qs
from playwright.async_api import async_playwright
U = "http://localhost:8765/"; fails = []
def check(ok, what):
  print(("  ok  " if ok else "  FAIL ") + what)
  if not ok: fails.append(what)
def tiff(w, h, vals):   # a plain uncompressed float32 TIFF
  data = struct.pack("<%df" % (w*h), *vals); tags = [(256, 4, 1, w), (257, 4, 1, h), (258, 3, 1, 32), (259, 3, 1, 1), (262, 3, 1, 1), (273, 4, 1, 0), (277, 3, 1, 1), (278, 4, 1, h), (279, 4, 1, len(data)), (339, 3, 1, 3)]
  ifd_off = 8 + len(data); out = b"II*\x00" + struct.pack("<I", ifd_off) + data + struct.pack("<H", len(tags))
  for t, ty, n, v in tags:
    if t == 273: v = 8
    out += struct.pack("<HHI", t, ty, n) + (struct.pack("<HH", v, 0) if ty == 3 else struct.pack("<I", v))
  return out + b"\x00\x00\x00\x00"
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for tag, W, H in [("tablet", 1180, 820), ("phone", 390, 844)]:
      ctx = await b.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True); pg = await ctx.new_page(); errs = []; usgs = []; oh = []
      pg.on("pageerror", lambda e: errs.append(str(e)))
      async def ohdem(route):
        q = parse_qs(route.request.post_data or ""); w, h = map(int, q["size"][0].split(",")); bb = list(map(float, q["bbox"][0].split(","))); cell = (bb[2] - bb[0])/w
        oh.append(1); await route.fulfill(status=200, body=tiff(w, h, [1000 + 0.05*i*cell for j in range(h) for i in range(w)]), headers={"content-type": "image/tiff", "access-control-allow-origin": "*"})
      async def bad(route): usgs.append(1); await route.fulfill(status=502, body="Bad Gateway", headers={"access-control-allow-origin": "*"})
      await ctx.route("https://maps.ohio.gov/image/rest/services/OSIPI_DEM/**", ohdem)
      await ctx.route("https://elevation.nationalmap.gov/**", bad)
      await pg.goto(U); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(900)
      await pg.evaluate("[...document.querySelectorAll('[data-mode=\"evaluate\"]')].find(b=>b.offsetParent).click()"); await pg.wait_for_timeout(200)
      await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await pg.wait_for_timeout(200)
      await pg.tap("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])"); await pg.tap("#hnAdd"); await pg.wait_for_selector("#logDlg:not([hidden])")
      await pg.wait_for_function("(()=>{const f=__osm.items.find(i=>i.type==='pin').field;return f&&f.autoAt})()", timeout=30000); await pg.wait_for_timeout(300)
      f = await pg.evaluate("(({slope,shape,position,terrAt})=>({slope,shape,position,terr:!!terrAt}))(__osm.items.find(i=>i.type==='pin').field)"); print("  ", f, "| Ohio DEM asked", len(oh), "| USGS asked", len(usgs))
      check(f["slope"] == "5" and f["shape"] == "Linear" and f["position"] == "Hillslope" and f["terr"], f"{tag}: slope, shape and position fill in as soon as the hole is placed")
      check(len(oh) >= 1, f"{tag}: from Ohio's lidar, even with the USGS service failing")
      shown = await pg.evaluate("[...document.querySelectorAll('#logBody .sitetop [data-st]')].map(b=>b.dataset.st+'='+b.textContent.trim())")
      check("slope=5" in shown and "shape=Linear" in shown and "position=Hillslope" in shown, f"{tag}: and they show on the soil log ({shown})")
      check(errs == [], f"{tag}: no errors {errs}")
      await ctx.close()
    await b.close()
  print("FAILS:", fails)
asyncio.run(main())
