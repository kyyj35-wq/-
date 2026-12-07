import os
from playwright.sync_api import sync_playwright
URL='https://kyyj35-wq.github.io/-/roguelike.html'
AXE='/workspace/work_tmp/kart/axe.min.js'
env=dict(os.environ); env['LD_LIBRARY_PATH']='/workspace/work_tmp/chromedeps/usr/lib/x86_64-linux-gnu'
fails=[]
def ck(c,m,x=None):
    print(('  OK   ' if c else '  FAIL ')+m+('' if x is None else '  → '+str(x)))
    if not c: fails.append(m)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--no-sandbox','--autoplay-policy=no-user-gesture-required'],env=env)
    ctx=b.new_context(viewport={'width':390,'height':844})
    pg=ctx.new_page(); errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.goto(URL, wait_until='load'); pg.wait_for_timeout(800)
    ck('무한의 탑' in pg.title(), '실서버 페이지 로드')
    ck(pg.evaluate("Object.keys(SPECIES).length")==1025, '전국도감 1025종', pg.evaluate("Object.keys(SPECIES).length"))
    pg.click('[data-act="new-run"]'); pg.wait_for_timeout(300)
    ck(pg.is_visible('#h-starter'), '스타터 화면')
    n=pg.eval_on_selector_all('#starter-grid button[data-act="pick-starter"]','e=>e.length')
    ck(n==27, ' 첫 화면 해금 스타터 27마리', n)
    pg.fill('#st-q','리자몽'); pg.wait_for_timeout(200)
    ck(pg.eval_on_selector_all('#starter-grid button[data-act="pick-starter"]','e=>e.length')==0, '미해금 리자몽 목록 제외')
    pg.fill('#st-q','파이리'); pg.wait_for_timeout(200)
    pg.click('#starter-grid button:not([disabled])'); pg.wait_for_timeout(150)
    pg.click('[data-act="start-run"]'); pg.wait_for_timeout(300)
    ck(pg.is_visible('#h-map'), '모험 시작')
    pg.click('[data-act="fight"]'); pg.wait_for_timeout(400)
    ck(pg.is_visible('#h-battle'), '배틀 진입')
    labels=pg.eval_on_selector_all('[data-act="move"]','e=>e.map(x=>x.getAttribute("aria-label"))')
    ck(1<=len(labels)<=4 and any('위력' in (x or '') and '명중' in (x or '') for x in labels), '기술 버튼 aria-label', (labels[0] or '')[:60])
    # 1번 기술(노말)이 고스트 상대에게 무효가 될 수 있어, 승리 흐름만 보도록 상대를 노말 상성으로 둔다
    pg.evaluate("()=>{__rogue.B.foeParty[0].name='이상해씨'; __rogue.B.foeParty[0].hp=1;}")
    for _ in range(3):
        if not pg.is_visible('#h-battle'): break
        pg.keyboard.press('1'); pg.wait_for_timeout(300)
    ck(pg.is_visible('#h-reward'), '승리 → 보상')
    ck(pg.eval_on_selector_all('[data-act="take-reward"]','e=>e.length')==3, '3택 보상')
    ck(pg.evaluate("document.documentElement.scrollWidth<=window.innerWidth+1"), '가로 넘침 없음')
    pg.add_script_tag(path=AXE)
    viol=pg.evaluate("""async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});return r.violations.map(v=>v.id);}""")
    ck(viol==[], 'axe WCAG 위반 0건', viol)
    ck(not errs, '콘솔/페이지 오류 0건', errs[:3])
    # BGM 모듈 — 보상 화면에서 승리 팡파르
    ck(pg.evaluate("Music.name") == 'victory', '승리 팡파르 트랙 재생', pg.evaluate("Music.name"))
    pg.click('[data-act="take-reward"]'); pg.wait_for_timeout(500)
    ck(pg.evaluate("Sound.ready") is True, 'Web Audio 준비')
    ck(pg.evaluate("Music.playing") is True or pg.evaluate("Music.name")=='victory', '칩튠 BGM 재생 중', pg.evaluate("Music.name"))
    b.close()
print('\n실서버 검사 %d건, 실패 %d' % (15, len(fails)))
if fails: raise SystemExit(1)
