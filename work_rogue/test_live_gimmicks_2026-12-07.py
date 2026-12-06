import os
from playwright.sync_api import sync_playwright
URL='https://kyyj35-wq.github.io/-/roguelike.html'
env=dict(os.environ); env['LD_LIBRARY_PATH']='/workspace/work_tmp/chromedeps/usr/lib/x86_64-linux-gnu'
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'],env=env)
    pg=b.new_context(viewport={'width':390,'height':844}).new_page()
    errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    pg.goto(URL,wait_until='load'); pg.wait_for_timeout(800)
    pg.evaluate("()=>localStorage.removeItem('pokerogue_text_save_v1')"); pg.reload(); pg.wait_for_timeout(700)
    d=pg.evaluate("()=>({forms:Object.values(MEGAS).reduce((a,x)=>a+x.length,0),stones:Object.keys(MEGA_STONES).length,gmax:GMAX_SPECIES.length,z:Object.keys(Z_CRYSTALS).length,footer:document.querySelector('footer p').textContent.slice(0,20)})")
    print('live data',d)
    pg.evaluate("""()=>{__rogue.newRun(['리자몽']); const m=__rogue.S.run.party[0]; __rogue.S.run.keys={dyna:true,tera:true,z:true};
      __rogue.grantItem('리자몽나이트X'); __rogue.useBagItem('리자몽나이트X',0);
      const enc=__rogue.makeEncounter(5); __rogue.startBattle(enc); __rogue.go('battle');}""")
    pg.wait_for_timeout(200)
    labels=pg.evaluate("()=>[...document.querySelectorAll('#battle-actions [data-act]')].map(b=>b.getAttribute('data-act')+':'+b.getAttribute('data-k'))")
    print('buttons',labels)
    pg.click('[data-act="mega"]'); pg.wait_for_timeout(250)
    print('mega',pg.evaluate("()=>({name:__rogue.speciesOf(__rogue.S.run.party[0]).name,ann:document.getElementById('announce').textContent.slice(0,50)})"))
    print('errors',errs[:5])
    b.close()
