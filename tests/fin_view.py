import asyncio, sys
from playwright.async_api import async_playwright
SH = "/home/claude/shots/"
async def run(b, w, h, tag):
    mob = w < 820
    ctx = await b.new_context(viewport={"width":w,"height":h}, is_mobile=mob, has_touch=mob); pg = await ctx.new_page(); errs=[]
    pg.on("pageerror", lambda e: errs.append(str(e)+" @ "+(e.stack or "")[:200]))
    await pg.goto("http://localhost:8765/"); await pg.evaluate("localStorage.clear(); localStorage.setItem('osm1-layout','field'); localStorage.setItem('osm1-nohome','1')"); await pg.reload(); await pg.wait_for_timeout(500)
    click = (lambda s: pg.tap(s)) if mob else (lambda s: pg.click(s))
    bar = "#topBar" if mob else "#modeBar"
    await click(f'{bar} [data-mode="evaluate"]'); await pg.wait_for_timeout(150)
    await pg.evaluate("document.querySelector('#fileMenu [data-act=\"simgps\"]').click()"); await pg.wait_for_timeout(150)
    for k in range(2):
        await click("#evHole"); await pg.wait_for_selector("#hnDlg:not([hidden])"); await click("#hnAdd"); await pg.wait_for_selector("#logDlg:not([hidden])"); await click("#logClose"); await pg.wait_for_timeout(200)
    await pg.evaluate("""(()=>{const H=__osm.items.filter(i=>i.type==='pin');const row=(hz,t,b,m,tex,cl)=>({hz,top:t,bot:b,matrix:m,conc:'',depl:'',tex,clay:cl,frag:'2',grade:'2',size:'m',type:'sbk',cons:'fr',other:'',sug:[]});
      H[0].field.hz=[row('Ap','0','9','10YR 4/3','sil','20'),row('Bt1','9','22','10YR 5/4','sicl','32'),row('Bt2','22','40','10YR 5/4','sicl','34')]; H[0].field.hz[2].depl='10YR 6/2'; H[0].field.hz[2].cons='';
      H[0].field.lim={pswt:{v:'22',note:'depletions',set:true}}; H[0].field.remarks='Seasonal water table at 22 in. on a gentle footslope; tile line reported near the road.';
      H[1].field.hz=[row('A','0','8','10YR 3/2','sil','18')];})()""")
    await pg.screenshot(path=SH+f"{tag}_eval.png")
    tools = await pg.evaluate("(()=>{const r=[...document.querySelectorAll('.tools button')].filter(b=>b.offsetParent).map(b=>b.getBoundingClientRect().bottom);return [Math.max(...r), innerHeight]})()")
    eb = await pg.evaluate("(()=>{const r=document.getElementById('evalBar').getBoundingClientRect();return [Math.round(r.left),Math.round(r.bottom),Math.round(r.width),Math.round(r.height)]})()")
    print(tag, "| right buttons bottom / screen:", tools, "| evaluate buttons (left,bottom,w,h):", eb)
    await click(f'{bar} [data-mode="finalize"]'); await pg.wait_for_selector("#finView:not([hidden])"); await pg.wait_for_timeout(400)
    await pg.screenshot(path=SH+f"{tag}_fin.png")
    info = await pg.evaluate("(()=>{const p=document.querySelector('.fpg').getBoundingClientRect();return {pageW:Math.round(p.width),screenW:innerWidth,pages:document.querySelectorAll('.fpg').length,holes:[...document.querySelectorAll('.fincap b')].map(b=>b.textContent),orange:document.querySelectorAll('.ff.miss').length,centred:Math.round(p.left - (innerWidth - p.right))}})()")
    print(tag, "| finalize:", info)
    # tap the empty consistence cell of TH1 row 3 and pick FI
    n = await pg.evaluate("(()=>{const b=[...document.querySelectorAll('.ff')].find(b=>b.getAttribute('aria-label').includes('row 3 · Consistence'));b.scrollIntoView({block:'center',inline:'center'});return b.dataset.n})()")
    await pg.wait_for_timeout(100); await click(f'.ff[data-n="{n}"]'); await pg.wait_for_timeout(200)
    await pg.screenshot(path=SH+f"{tag}_fin_edit.png")
    print(tag, "| editor:", await pg.inner_text("#feLbl"), "| choices:", await pg.evaluate("document.querySelectorAll('#pickPop button').length"))
    await click('#pickPop button[data-v="fi"]'); await pg.wait_for_timeout(250)
    print(tag, "| after pick:", await pg.evaluate("__osm.items[0].field.hz[2].cons"), "| editor now on:", await pg.inner_text("#feLbl"))
    # type a new horizon into the blank row (row 4 depth)
    n = await pg.evaluate("[...document.querySelectorAll('.ff')].find(b=>b.getAttribute('aria-label').includes('TH 1 · row 4 · Depth')).dataset.n")
    await click(f'.ff[data-n="{n}"]'); await pg.wait_for_timeout(150)
    if await pg.is_visible("#kpad"):
        for k in ["5","2","ok"]: await click(f'#kpad [data-k="{k}"]'); await pg.wait_for_timeout(60)
        print(tag, "| small keypad used for the number")
    else:
        if await pg.is_visible("#pickPop"):
            print(tag, "| dropdown choices:", (await pg.evaluate("[...document.querySelectorAll('#pickPop button')].map(b=>b.textContent).join(',')"))[:120])
            await click('#pickPop button[data-v="__other"]'); await pg.wait_for_timeout(150)
            if await pg.is_visible("#kpad"):
                for k in ["5","2","ok"]: await click(f'#kpad [data-k="{k}"]'); await pg.wait_for_timeout(60)
                print(tag, "| type… opened the small keypad")
            else:
                await pg.fill("#feIn", "52"); await pg.press("#feIn", "Enter")
        else:
            await pg.fill("#feIn", "52"); await pg.press("#feIn", "Enter")
    await pg.wait_for_timeout(250)
    print(tag, "| new row:", await pg.evaluate("JSON.stringify(__osm.items[0].field.hz.map(z=>z.top+'-'+z.bot))"), "| PSWT text:", await pg.evaluate("[...document.querySelectorAll('.ff')].find(b=>b.getAttribute('aria-label').startsWith('Bedrock — depth')).textContent"))
    # applicant name on the page
    n = await pg.evaluate("[...document.querySelectorAll('.ff')].find(b=>b.getAttribute('aria-label')==='Applicant name').dataset.n")
    await click(f'.ff[data-n="{n}"]'); await pg.fill("#feIn", "Jane Tester"); await pg.wait_for_timeout(100)
    print(tag, "| applicant:", await pg.evaluate("__osm.meta.client"), "| shown on both pages:", await pg.evaluate("[...document.querySelectorAll('.ff')].filter(b=>b.getAttribute('aria-label')==='Applicant name').map(b=>b.textContent)"))
    await click("#feDone"); await pg.wait_for_timeout(150)
    y2 = await pg.evaluate("(()=>{const c=[...document.querySelectorAll('.fincap')].find(c=>c.textContent.startsWith('TH 2'));const box=document.getElementById('finPages');const before=box.scrollTop;c.scrollIntoView();return [before, box.scrollTop]})()")
    await pg.wait_for_timeout(150); await pg.screenshot(path=SH+f"{tag}_fin2.png")
    print(tag, "| scroll down to TH 2:", y2, "| applicant on TH 2:", await pg.evaluate("[...document.querySelectorAll('.ff')].filter(b=>b.getAttribute('aria-label')==='Applicant name').map(b=>b.textContent)"))
    hdr = await pg.evaluate("(()=>{const v=document.getElementById('finView').getBoundingClientRect();return [Math.round(v.top),Math.round(v.left),Math.round(v.bottom),innerHeight]})()")
    print(tag, "| Review covers the whole screen, no header bar (top, left, bottom, screen):", hdr)
    print(tag, "| red X visible, top right (user, 2026-12-04):", await pg.evaluate("(()=>{const e=document.getElementById('finX'),r=e.getBoundingClientRect(),t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return innerWidth-r.right<40&&r.top<70&&!!t&&e.contains(t)&&getComputedStyle(e).backgroundColor})()"))
    await click('#finX')
    await pg.wait_for_timeout(300); print(tag, "| X -> back to Create Map:", await pg.evaluate("document.body.dataset.mode"), "| Review hidden:", await pg.is_hidden("#finView"))
    await pg.screenshot(path=SH+f"{tag}_map.png")
    print(tag, "errors", errs); await ctx.close()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        for w,h,t in [(390,844,"portrait"),(780,360,"landscape"),(1400,900,"desktop")]: await run(b,w,h,t)
        await b.close()
asyncio.run(main())
