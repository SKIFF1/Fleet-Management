import re
exec(open('test_resp.py').read().split("with sync_playwright")[0])
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1280,'height':800},service_workers='block'); pg=ctx.new_page()
    pg.on('pageerror',lambda e: print('ERR',e))
    ctx.route(re.compile(r'https://[a-z0-9]+\.supabase\.co/.*'),handle)
    pg.goto('http://127.0.0.1:8791/index.html'); pg.wait_for_selector('#lgForm'); pg.fill('#lgUser','office1')
    for d in '1234': pg.click(f'#login .pad [data-k="{d}"]')
    pg.wait_for_selector('#login',state='hidden'); pg.wait_for_selector('.atbl')
    pg.click('[data-go="docs"]'); pg.wait_for_selector('[data-dtg]')
    t=pg.query_selector('[data-dtg][data-t="Controle Technique"][data-k="c"]')
    if not t:
        pg.click('.dcard >> nth=0'); t=pg.query_selector('[data-dtg][data-t="Controle Technique"][data-k="c"]')
    id=t.get_attribute('data-dtg'); t.click(); pg.wait_for_timeout(300)
    print(pg.evaluate("(id)=>{const a=JSON.parse(localStorage.getItem('assetRegister.v2')); const x=(a.assets||a).find(x=>x.id===id); return [x.inFolder, JSON.stringify(x.dh||{})]}", id))
    b.close()
