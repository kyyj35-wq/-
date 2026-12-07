#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""실서버(https://kyyj35-wq.github.io/-/roguelike.html)에서 '일반 포켓몬 해금' 수정 확인.

스타팅 계열이 아닌 일반 포켓몬(단일·진화형)을 야생에서 잡거나 알에서 부화했을 때
그 계열의 가장 낮은 1단계(baseOf)가 해금되고, 스타터 목록에 즉시 나타나 고를 수 있는지 본다.

    python3 work_rogue/test_live_unlock_2026-12-07.py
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
    pg.wait_for_timeout(700)

    ck('v1.1.1' in pg.inner_text('footer'), '실서버: 페이지 버전 v1.1.1', pg.inner_text('footer')[:40])

    # 1) 진화형(갸라도스) 포획 → 잉어킹 해금, 갸라도스 자체는 미해금
    r = pg.evaluate("""() => {
      __rogue.S.meta.unlocked = {}; __rogue.ensureStarterUnlocks(__rogue.S.meta);
      __rogue.newRun(['파이리']);
      const res = __rogue.addToParty(__rogue.makeMon('갸라도스', { fixedLv: 24 }));
      return { ing: !!__rogue.S.meta.unlocked['잉어킹'], self: !!__rogue.S.meta.unlocked['갸라도스'],
               base: res.rec.base, was: res.rec.wasUnlocked };
    }""")
    ck(r['ing'] is True and r['self'] is False, '실서버: 갸라도스 포획 → 잉어킹만 해금', r)
    ck(r['base'] == '잉어킹' and r['was'] is False, '실서버: 새 해금으로 기록', r)

    # 2) 단일 일반 포켓몬(캥카) 포획 → 캥카 해금
    r2 = pg.evaluate("""() => {
      __rogue.addToParty(__rogue.makeMon('캥카', { fixedLv: 12 }));
      return { unlocked: !!__rogue.S.meta.unlocked['캥카'] };
    }""")
    ck(r2['unlocked'] is True, '실서버: 일반 포켓몬(캥카) 포획 → 해금', r2)

    # 3) 스타터 화면 — 새로 해금한 포켓몬이 곧바로 보이고 골라진다
    pg.evaluate("() => { __rogue.setDraft([]); __rogue.go('starter'); }")
    pg.wait_for_timeout(300)
    names = pg.eval_on_selector_all('[data-act="pick-starter"]', 'e => e.map(x => x.getAttribute("data-name"))')
    ck('캥카' in names and '잉어킹' in names, '실서버: 새 해금이 스타터 목록에 나타남', (len(names), [n for n in names if n in ('캥카', '잉어킹')]))
    ck('갸라도스' not in names, '실서버: 진화형은 목록에 없음')
    pg.evaluate("() => __rogue.setDraft([])")
    pg.click('[data-act="pick-starter"][data-name="캥카"]')
    pg.wait_for_timeout(200)
    ck(pg.evaluate("() => __rogue.draft()") == ['캥카'], '실서버: 해금한 일반 포켓몬을 스타터로 선택', pg.evaluate("() => __rogue.draft()"))

    # 4) 알 부화 — 스타팅 계열이 아닌 포켓몬이 나오면 그 계열 1단계 해금
    egg = pg.evaluate("""() => {
      __rogue.S.meta.unlocked = {}; __rogue.ensureStarterUnlocks(__rogue.S.meta);
      __rogue.newRun(['파이리']);
      for (let i = 0; i < 300; i++) {
        __rogue.S.run.vouchers = 1;
        const r = __rogue.openEgg();
        if (r.ok && __rogue.baseStarterOf(r.name) === null) {
          return { name: r.name, base: r.base, dup: r.dup, unlocked: !!__rogue.S.meta.unlocked[r.base] };
        }
      }
      return null;
    }""")
    ck(egg is not None and egg['unlocked'] is True and egg['dup'] is False,
       '실서버: 일반 포켓몬 알 부화 → 계열 1단계 해금', egg)

    # 5) 야생에서 볼로 잡는 경로 — 보상 화면에서도 새 해금 안내
    pg.evaluate("""() => {
      __rogue.S.meta.unlocked = {}; __rogue.ensureStarterUnlocks(__rogue.S.meta);
      __rogue.newRun(['파이리']); __rogue.S.run.wave = 5;
      __rogue.startBattle(__rogue.makeEncounter(5));
      __rogue.B.foeParty[0] = __rogue.makeMon('캥카', { fixedLv: 8 }); __rogue.B.foeIdx = 0;
      __rogue.S.run.bag['마스터볼'] = 1; __rogue.go('battle');
    }""")
    pg.wait_for_timeout(250)
    pg.click('[data-act="ball"][data-item="마스터볼"]')
    pg.wait_for_timeout(400)
    line = pg.inner_text('#reward-line')
    ck('캥카 계열이 새로 해금' in line, '실서버: 보상 화면에서도 새 해금 안내', line[:160])

    ck(not errs, '실서버: 콘솔/페이지 오류 0건', errs[:3])
    b.close()

print('\n실서버 해금 검사 완료 — 실패 %d건' % len(fails))
if fails:
    print('실패 목록:', fails)
    raise SystemExit(1)
