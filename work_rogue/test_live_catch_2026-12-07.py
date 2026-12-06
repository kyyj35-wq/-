#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""실서버(https://kyyj35-wq.github.io/-/roguelike.html)에서 2026-12-07 수정 사항 확인.

    python3 work_rogue/test_live_catch_2026-12-07.py
"""
import os

from playwright.sync_api import sync_playwright

URL = 'https://kyyj35-wq.github.io/-/roguelike.html'
env = dict(os.environ)
env['LD_LIBRARY_PATH'] = '/workspace/work_tmp/chromedeps/usr/lib/x86_64-linux-gnu'
fails = []


def ck(c, m, x=None):
    print(('  OK   ' if c else '  FAIL ') + m + ('' if x is None else ('  → ' + str(x))))
    if not c:
        fails.append(m)


with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'], env=env)
    ctx = b.new_context(viewport={'width': 390, 'height': 844})
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto(URL, wait_until='load')
    pg.wait_for_timeout(700)
    pg.evaluate("()=>localStorage.removeItem('pokerogue_text_save_v1')")
    pg.reload()
    pg.wait_for_timeout(600)

    # 1) 6마리 미만 — 자동 합류 + 레벨이 웨이브를 따라 오름
    pg.evaluate("""() => {
      __rogue.newRun(['파이리']); __rogue.S.run.wave = 5; __rogue.S.run.bag['마스터볼']=1;
      const enc=__rogue.makeEncounter(5); __rogue.startBattle(enc); __rogue.go('battle');
    }""")
    pg.wait_for_timeout(200)
    pg.click('[data-act="ball"][data-item="마스터볼"]')
    pg.wait_for_timeout(350)
    r1 = pg.evaluate("()=>({party:__rogue.S.run.party.length,screen:__rogue.S.screen,line:document.getElementById('reward-line').textContent})")
    ck(r1['party'] == 2 and r1['screen'] == 'reward' and '파티에 들어왔습니다' in r1['line'],
       '실서버: 6마리 미만 자동 합류', r1['line'][:90])
    ck(pg.evaluate("()=>__rogue.S.run.party[1].fixedLv") == 0, '실서버: 잡은 포켓몬 fixedLv 0')
    lv = pg.evaluate("""()=>{const m=__rogue.S.run.party[1];const a=__rogue.levelOf(m);__rogue.S.run.wave=6;const c=__rogue.levelOf(m);__rogue.S.run.wave=5;return [a,c];}""")
    ck(lv[1] == lv[0] + 1, '실서버: 다음 웨이브에 레벨 +1', lv)

    # 2) 파티 가득 — 선택 화면 → 교체
    pg.evaluate("""() => {
      __rogue.newRun(['파이리']); __rogue.S.run.wave=8;
      for (const n of ['꼬부기','치코리타','브케인','리아코','나무지기']) __rogue.addToParty(__rogue.makeMon(n,{fixedLv:10}));
      __rogue.S.run.bag['마스터볼']=1;
      const enc=__rogue.makeEncounter(8); __rogue.startBattle(enc); __rogue.go('battle');
    }""")
    pg.wait_for_timeout(200)
    pg.click('[data-act="ball"][data-item="마스터볼"]')
    pg.wait_for_timeout(350)
    ck(pg.is_visible('#h-catch'), '실서버: 파티 가득 → 포획 선택 화면')
    ck(pg.eval_on_selector_all('[data-act="catch-swap"],[data-act="catch-skip"]', 'e=>e.length') == 2,
       '실서버: 교체/넣지 않기 버튼')
    pg.click('[data-act="catch-swap"]')
    pg.wait_for_timeout(200)
    ck(pg.eval_on_selector_all('[data-act="catch-replace"]', 'e=>e.length') == 6, '실서버: 교체 후보 6마리')
    pg.click('[data-act="catch-replace"][data-idx="2"]')
    pg.wait_for_timeout(350)
    r2 = pg.evaluate("()=>({party:__rogue.S.run.party.length,screen:__rogue.S.screen,line:document.getElementById('reward-line').textContent})")
    ck(r2['party'] == 6 and r2['screen'] == 'reward' and '대신' in r2['line'], '실서버: 교체 후 보상 화면', r2['line'][:100])

    # 3) 알 — 마지막 바우처 부화 결과 유지 + 기록
    pg.evaluate("()=>{__rogue.S.run.vouchers=1;__rogue.S.meta.eggHistory=[];__rogue.go('egg');}")
    pg.wait_for_timeout(250)
    pg.click('[data-act="open-egg"]')
    pg.wait_for_timeout(300)
    msg = pg.inner_text('#egg-msg')
    ck(msg.startswith('알에서') and '남은 바우처 0장' in msg, '실서버: 마지막 바우처 부화 결과 유지', msg[:70])
    ck(len(pg.evaluate("()=>__rogue.S.meta.eggHistory")) == 1, '실서버: 부화 기록 1건')
    ck('부화 기록' in pg.inner_text('#egg-history'), '실서버: 부화 기록 목록 표시')
    ck(not errs, '실서버: 콘솔/페이지 오류 0건', errs[:3])
    b.close()

print('\n실서버 검사 %d건, 실패 %d' % (12, len(fails)))
if fails:
    raise SystemExit(1)
