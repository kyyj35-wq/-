import http.server, socketserver, threading, os
from playwright.sync_api import sync_playwright
ROOT='/workspace'
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
def serve():
    os.chdir(ROOT); h=socketserver.TCPServer(('127.0.0.1',0),Q)
    threading.Thread(target=h.serve_forever,daemon=True).start(); return h.server_address[1]
port=serve()
env=dict(os.environ); env['LD_LIBRARY_PATH']='/workspace/work_tmp/chromedeps/usr/lib/x86_64-linux-gnu'
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox'],env=env)
    pg=b.new_context(viewport={'width':390,'height':844}).new_page()
    errs=[]
    pg.on('pageerror',lambda e:errs.append('pageerror: '+str(e)))
    pg.on('console',lambda m:errs.append('console: '+m.text) if m.type=='error' else None)
    pg.goto('http://127.0.0.1:%d/roguelike.html'%port,wait_until='load')
    pg.wait_for_timeout(400)
    pg.evaluate("()=>localStorage.removeItem('pokerogue_text_save_v1')")
    pg.reload(); pg.wait_for_timeout(400)
    # UI로 새 모험
    pg.click('[data-act="new-run"]'); pg.wait_for_timeout(200)
    print('screen starter:',pg.evaluate("()=>__rogue.S.screen"))
    pg.click('#starter-grid button[data-name="파이리"]'); pg.wait_for_timeout(150)
    pg.click('[data-act="start-run"]'); pg.wait_for_timeout(250)
    print('screen map:',pg.evaluate("()=>__rogue.S.screen"))
    # 기믹 준비 (테스트용 지급)
    pg.evaluate("""()=>{const m=__rogue.S.run.party[0]; __rogue.grantItem('다이맥스밴드'); __rogue.grantItem('불꽃Z');
      __rogue.S.run.keys={dyna:true,tera:true,z:true}; __rogue.useBagItem('불꽃Z',0); __rogue.S.run.wave=21; __rogue.syncLevels(); __rogue.render();}""")
    pg.click('[data-act="fight"]'); pg.wait_for_timeout(300)
    print('battle:',pg.evaluate("()=>__rogue.S.screen"))
    print('announce:',pg.evaluate("()=>document.getElementById('announce').textContent")[:80])
    # 메가(스톤 없으면 없음) / 다이맥스 클릭
    pg.click('[data-act="dynamax"]'); pg.wait_for_timeout(250)
    print('dyna:',pg.evaluate("()=>({on:__rogue.S.run.party[0].dynaOn,txt:document.getElementById('announce').textContent.slice(0,60)})"))
    pg.click('[data-act="tera"]'); pg.wait_for_timeout(250)
    print('tera:',pg.evaluate("()=>({on:__rogue.S.run.party[0].teraOn,txt:document.getElementById('announce').textContent.slice(0,60)})"))
    pg.click('[data-act="z-open"]'); pg.wait_for_timeout(200)
    print('z buttons:',pg.evaluate("()=>[...document.querySelectorAll('#z-box button')].map(b=>b.textContent.trim().slice(0,40))"))
    pg.click('#z-box button[data-act="zmove"]'); pg.wait_for_timeout(350)
    print('after z:',pg.evaluate("()=>({used:__rogue.B?__rogue.B.used.z:null,screen:__rogue.S.screen,txt:document.getElementById('announce').textContent.slice(0,90)})"))
    # 기술 계속 → 승리까지
    for i in range(12):
        if pg.evaluate("()=>__rogue.S.screen")!='battle': break
        pg.evaluate("()=>{const b=document.querySelector('#battle-actions [data-act=\"move\"]:not([disabled])'); if(b) b.click();}")
        pg.wait_for_timeout(200)
    print('after battle:',pg.evaluate("()=>({screen:__rogue.S.screen,line:(document.getElementById('reward-line')||{}).textContent})"))
    # 보상 받기
    if pg.evaluate("()=>__rogue.S.screen")=='reward':
        pg.click('[data-act="take-reward"]'); pg.wait_for_timeout(350)
        print('after reward:',pg.evaluate("()=>({screen:__rogue.S.screen,wave:__rogue.S.run.wave,keys:__rogue.S.run.keys})"))
    pg.screenshot(path='/workspace/work_rogue/shots/gimmick_battle.png')
    print('errors:',errs[:10])
    b.close()
