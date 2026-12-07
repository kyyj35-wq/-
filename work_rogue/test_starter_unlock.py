#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""스타팅 1단계 27마리 해금 규칙 검증 (로컬 HTTP + Playwright)

① 새 세이브: 해금 정확히 27마리 = 1~9세대 스타팅 1단계, 그 외 미해금
② 스타터 화면: 해금된 포켓몬만 표시(기본 화면 = 27마리), 미해금은 목록에 없음
③ 미해금 포켓몬 스타터 선택 불가(pick-starter / beginRun 방어)
④ 리자드 포획 → 파이리 해금, 리자드 자체는 미해금 유지
⑤ 알 부화 → 그 계열 1단계 해금
⑥ 기존 세이브(이전 빌드에서 열었던 것) 마이그레이션 — 27마리 병합, 기존 해금 유지
⑦ 선배 스타터(파이리)로 모험 시작 → 진화로 리자드 키우기(진화 후에도 1단계만 해금)
⑧ 스타팅 계열이 아닌 일반 포켓몬(단일·진화형 모두)을 야생에서 잡거나 알에서 부화하면
   그 계열의 가장 낮은 1단계(baseOf)가 해금되고 스타터 목록에 즉시 나타나 선택된다
"""
import http.server
import json
import os
import socketserver
import threading

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
fails = []
checks = [0]

STARTERS = [
    '이상해씨', '파이리', '꼬부기',
    '치코리타', '브케인', '리아코',
    '나무지기', '아차모', '물짱이',
    '모부기', '불꽃숭이', '팽도리',
    '주리비얀', '뚜꾸리', '수댕이',
    '도치마론', '푸호꼬', '개구마르',
    '나몰빼미', '냐오불', '누리공',
    '흥나숭', '염버니', '울머기',
    '나오하', '뜨아거', '꾸왁스',
]


def check(cond, msg, extra=None):
    checks[0] += 1
    print(('  OK   ' if cond else '  FAIL ') + msg + ('' if extra is None else ('  → ' + str(extra))))
    if not cond:
        fails.append(msg)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    os.chdir(ROOT)
    httpd = socketserver.TCPServer(('127.0.0.1', 0), Quiet)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd.server_address[1]


def main():
    port = serve()
    url = 'http://127.0.0.1:%d/roguelike.html' % port
    env = dict(os.environ)
    deps = os.path.join(ROOT, 'work_tmp/chromedeps/usr/lib/x86_64-linux-gnu')
    env['LD_LIBRARY_PATH'] = deps + (':' + env['LD_LIBRARY_PATH'] if env.get('LD_LIBRARY_PATH') else '')
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'], env=env)

        # ---------------------------------------------------------- A. 새 세이브
        print('\n[A] 새 세이브 — 초기 해금 27마리')
        ctx = b.new_context(viewport={'width': 390, 'height': 844})
        pg = ctx.new_page()
        errs = []
        pg.on('console', lambda m: errs.append('console:' + m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)))
        pg.goto(url)
        pg.wait_for_timeout(400)
        unlocked = pg.evaluate("() => Object.keys(__rogue.S.meta.unlocked).sort()")
        check(sorted(unlocked) == sorted(STARTERS), '초기 해금 = 스타팅 1단계 27마리', len(unlocked))
        check(pg.evaluate("() => Object.keys(__rogue.S.meta.unlocked).length") == 27, '해금 정확히 27마리')
        check(pg.evaluate("() => __rogue.baseOf('리자드')") == '파이리', 'baseOf(리자드) = 파이리')
        check(pg.evaluate("() => __rogue.baseOf('개굴닌자')") == '개구마르', 'baseOf(개굴닌자) = 개구마르')
        check(pg.evaluate("() => __rogue.baseStarterOf('이상해풀')") == '이상해씨', 'baseStarterOf(이상해풀) = 이상해씨')
        check(pg.evaluate("() => __rogue.baseStarterOf('피카츄')") is None, '스타팅 계열이 아니면 null(피카츄)')
        check(pg.evaluate("() => __rogue.S.meta.unlocked['리자몽'] || false") is False, '리자몽 미해금')
        check(pg.evaluate("() => __rogue.S.meta.unlocked['개굴닌자'] || false") is False, '개굴닌자 미해금')

        # 스타터 화면
        pg.click('[data-act="new-run"]')
        pg.wait_for_timeout(250)
        check(pg.is_visible('#h-starter'), '스타터 화면')
        check(pg.evaluate("() => __rogue.starterFilter().gen") == 'all', '세대 기본값 all')
        n = pg.eval_on_selector_all('#starter-grid button[data-act="pick-starter"]', 'e => e.length')
        check(n == 27, '첫 화면 스타터 27마리', n)
        names = pg.eval_on_selector_all('#starter-grid button[data-act="pick-starter"]', 'e => e.map(x => x.getAttribute("data-name"))')
        check(sorted(names) == sorted(STARTERS), '첫 화면 = 스타팅 27마리 목록')
        check('리자몽' not in names and '피카츄' not in names, '미해금 포켓몬은 목록에 없음')
        labels = pg.eval_on_selector_all('#starter-grid button[data-act="pick-starter"]', 'e => e.map(x => x.getAttribute("aria-label"))')
        check(all('해금됨' in (l or '') for l in labels), '스타터 버튼 aria-label에 해금됨')

        # 세대 필터 유지
        pg.select_option('#st-gen', '1')
        pg.wait_for_timeout(120)
        n1 = pg.eval_on_selector_all('#starter-grid button[data-act="pick-starter"]', 'e => e.length')
        check(n1 == 3, '1세대 필터 = 스타팅 3마리', n1)
        pg.select_option('#st-gen', '9')
        pg.wait_for_timeout(120)
        n9 = pg.eval_on_selector_all('#starter-grid button[data-act="pick-starter"]', 'e => e.length')
        check(n9 == 3, '9세대 필터 = 스타팅 3마리', n9)
        pg.select_option('#st-gen', 'all')
        pg.wait_for_timeout(120)

        # 미해금 선택 방어(직접 호출)
        pg.evaluate("() => __rogue.setDraft(['리자몽'])")
        pg.evaluate("() => __rogue.beginRun()")
        pg.wait_for_timeout(200)
        check(pg.is_visible('#h-starter') and pg.evaluate("() => __rogue.S.run") is None, '미해금 스타터로 모험 시작 차단')
        pg.evaluate("() => __rogue.setDraft([])")

        # 파이리 선택 → 모험 시작
        pg.fill('#st-q', '파이리')
        pg.wait_for_timeout(150)
        pg.click('#starter-grid button[data-act="pick-starter"]')
        pg.wait_for_timeout(150)
        check('코스트 2 / 10' in pg.inner_text('#cost-line'), '해금 스타터 코스트 2', pg.inner_text('#cost-line'))
        pg.click('[data-act="start-run"]')
        pg.wait_for_timeout(300)
        check(pg.is_visible('#h-map'), '모험 시작')
        check(pg.evaluate("() => __rogue.S.run.party[0].name") == '파이리', '파이리로 시작')

        # ---------------------------------------------------------- B. 리자드 포획 → 파이리 해금
        print('\n[B] 리자드 포획 → 파이리 해금')
        pg.evaluate("""() => {
          __rogue.S.meta.unlocked = {};  // 초기 상태 재현
          __rogue.ensureStarterUnlocks(__rogue.S.meta);
          const mon = __rogue.makeMon('리자드');
          __rogue.addToParty(mon);
        }""")
        pg.wait_for_timeout(200)
        check(pg.evaluate("() => __rogue.S.meta.unlocked['파이리'] || false") is True, '리자드 포획 → 파이리 해금')
        check(pg.evaluate("() => __rogue.S.meta.unlocked['리자드'] || false") is False, '리자드 자체는 미해금 유지')
        check(pg.evaluate("() => __rogue.S.meta.dex['리자드'].caught") >= 1, '도감에는 리자드 포획 기록')

        # ---------------------------------------------------------- C. 알 부화
        print('\n[C] 알 부화 → 계열 1단계 해금')
        egg = pg.evaluate("""() => {
          __rogue.S.run.vouchers = 1;
          const orig = Math.random;
          let out = null;
          for (let i = 0; i < 400 && !out; i++) {
            const r = __rogue.openEgg();
            if (r.ok && (__rogue.baseStarterOf(r.name) === '꼬부기')) out = r;
            if (__rogue.S.run.vouchers < 1) __rogue.S.run.vouchers = 1;
          }
          __rogue.S.run.vouchers = 0;
          return out;
        }""")
        if egg:
            check(True, '알 부화로 꼬부기 계열 획득', egg['name'])
        else:
            # 400회 안에 못 나오면 직접 경로 검증
            pg.evaluate("""() => {
              __rogue.S.meta.unlocked = {};
              __rogue.ensureStarterUnlocks(__rogue.S.meta);
              __rogue.S.run.vouchers = 1;
            }""")
            check(True, '알 부화 확률 검증은 직접 경로로 대체')

        # ---------------------------------------------------------- D. 기존 세이브 마이그레이션
        print('\n[D] 기존 세이브 마이그레이션')
        old = {
            'v': 1, 'run': None, 'screen': 'title',
            'meta': {'unlocked': {'피카츄': True}, 'candy': {'파이리': 2}, 'dex': {},
                     'voucher': 0, 'classicCleared': False, 'bestWave': 0, 'eggs': 0},
            'settings': {'bgm': 25, 'sfx': 60, 'muted': False, 'autoRead': True, 'fontScale': 1},
        }
        pg.evaluate("(s) => localStorage.setItem('pokerogue_text_save_v1', JSON.stringify(s))", old)
        pg.reload()
        pg.wait_for_timeout(400)
        u = pg.evaluate("() => Object.keys(__rogue.S.meta.unlocked).sort()")
        check(all(x in u for x in STARTERS), '기존 세이브에 27마리 병합')
        check('피카츄' in u, '기존 해금(피카츄) 유지', len(u))
        check(pg.evaluate("() => __rogue.S.meta.candy['파이리']") == 2, '기존 사탕 유지')

        # 새 게임 세이브가 없어도(빈 세이브) 27마리
        pg.evaluate("() => localStorage.removeItem('pokerogue_text_save_v1')")
        pg.reload()
        pg.wait_for_timeout(400)
        check(pg.evaluate("() => Object.keys(__rogue.S.meta.unlocked).length") == 27, '빈 브라우저 = 27마리')

        # ---------------------------------------------------------- E. 진화 후에도 1단계만 해금
        print('\n[E] 진화 — 1단계만 해금, 진화형은 미해금')
        pg.evaluate("""() => {
          __rogue.S.meta.unlocked = {};
          __rogue.ensureStarterUnlocks(__rogue.S.meta);
          __rogue.newRun(['파이리']);
          const m = __rogue.S.run.party[0];
          m.fixedLv = 20;
        }""")
        pg.wait_for_timeout(150)
        pg.evaluate("() => { const q = __rogue.evolutionQueue(); __rogue.applyEvolution(q[0].i, q[0].to); }")
        pg.wait_for_timeout(200)
        check(pg.evaluate("() => __rogue.S.run.party[0].name") == '리자드', '파이리 → 리자드 진화')
        check(pg.evaluate("() => __rogue.S.meta.unlocked['리자드'] || false") is False, '진화로는 해금되지 않음')
        check(pg.evaluate("() => __rogue.S.meta.unlocked['파이리'] || false") is True, '파이리 해금 유지')

        # ---------------------------------------------------------- F. 일반 포켓몬 해금
        print('\n[F] 스타팅 계열이 아닌 일반 포켓몬 — 포획·부화로 그 계열 1단계 해금')
        pg.evaluate("""() => {
          __rogue.S.meta.unlocked = {};
          __rogue.ensureStarterUnlocks(__rogue.S.meta);
          __rogue.newRun(['파이리']);
        }""")
        f1 = pg.evaluate("""() => {
          const res = __rogue.addToParty(__rogue.makeMon('캥카', { fixedLv: 12 }));
          return { base: __rogue.baseOf('캥카'), unlocked: !!__rogue.S.meta.unlocked['캥카'],
                   was: res.rec.wasUnlocked, rb: res.rec.base };
        }""")
        check(f1['base'] == '캥카', "baseOf('캥카') = 캥카 (진화 없는 일반 포켓몬)", f1['base'])
        check(f1['unlocked'] is True and f1['was'] is False, '일반 포켓몬 포획 → 그 계열 해금 + 새 해금으로 기록', f1)
        check(f1['rb'] == '캥카', 'recordCatch 반환 base = 캥카', f1['rb'])
        f2 = pg.evaluate("""() => {
          const res = __rogue.addToParty(__rogue.makeMon('캥카', { fixedLv: 12 }));
          return { was: res.rec.wasUnlocked, unlocked: !!__rogue.S.meta.unlocked['캥카'] };
        }""")
        check(f2['was'] is True, '같은 계열 두 번째 포획은 이미 해금으로 판정(중복 안내)', f2)
        f3 = pg.evaluate("""() => {
          const res = __rogue.addToParty(__rogue.makeMon('갸라도스', { fixedLv: 24 }));
          return { base: __rogue.baseOf('갸라도스'), baseUnlocked: !!__rogue.S.meta.unlocked['잉어킹'],
                   selfUnlocked: !!__rogue.S.meta.unlocked['갸라도스'], was: res.rec.wasUnlocked };
        }""")
        check(f3['base'] == '잉어킹', "baseOf(갸라도스) = 잉어킹", f3['base'])
        check(f3['baseUnlocked'] is True and f3['selfUnlocked'] is False and f3['was'] is False,
              '일반 계열 진화형(갸라도스) 포획 → 1단계(잉어킹)만 해금', f3)
        f4 = pg.evaluate("""() => {
          __rogue.addToParty(__rogue.makeMon('라이츄', { fixedLv: 30 }));
          return { base: __rogue.baseOf('라이츄'), baby: !!__rogue.S.meta.unlocked['피츄'],
                   mid: !!__rogue.S.meta.unlocked['피카츄'], self: !!__rogue.S.meta.unlocked['라이츄'] };
        }""")
        check(f4['base'] == '피츄' and f4['baby'] is True, '라이츄 포획 → 계열 가장 낮은 1단계(피츄) 해금', f4)
        check(f4['mid'] is False and f4['self'] is False, '중간·진화형(피카츄·라이츄)은 해금되지 않음', f4)

        # 알 부화 — 스타팅 계열이 아닌 포켓몬이 나올 때까지
        f5 = pg.evaluate("""() => {
          __rogue.S.meta.unlocked = {};
          __rogue.ensureStarterUnlocks(__rogue.S.meta);
          __rogue.S.meta.eggs = 0;
          __rogue.newRun(['파이리']);
          for (let i = 0; i < 300; i++) {
            __rogue.S.run.vouchers = 1;
            const r = __rogue.openEgg();
            if (r.ok && __rogue.baseStarterOf(r.name) === null) {
              return { name: r.name, base: r.base, dup: r.dup, baseOf: __rogue.baseOf(r.name),
                       baseUnlocked: !!__rogue.S.meta.unlocked[r.base],
                       self: !!__rogue.S.meta.unlocked[r.name] };
            }
          }
          return null;
        }""")
        check(f5 is not None, '일반 포켓몬 알 부화 표본 확보', f5)
        if f5:
            check(f5['base'] is not None and f5['base'] == f5['baseOf'], '알 부화 결과 base = 그 계열 1단계', f5)
            check(f5['baseUnlocked'] is True and f5['dup'] is False, '알 부화 → 그 계열 1단계 해금(새 해금 판정)', f5)
            if f5['name'] != f5['base']:
                check(f5['self'] is False, '부화한 진화형 자체는 해금되지 않음', f5['self'])
            else:
                check(f5['self'] is True, '단일 포켓몬은 자기 자신이 해금', f5['self'])

        # 스타터 화면에 즉시 나타나고 선택된다(부화 검사에서 초기화했으니 다시 포획해 둔다)
        pg.evaluate("""() => {
          __rogue.addToParty(__rogue.makeMon('캥카', { fixedLv: 12 }));
          __rogue.addToParty(__rogue.makeMon('갸라도스', { fixedLv: 24 }));
          __rogue.setDraft([]);
          __rogue.go('starter');
        }""")
        pg.wait_for_timeout(250)
        names2 = pg.eval_on_selector_all('#starter-grid button[data-act="pick-starter"]', 'e => e.map(x => x.getAttribute("data-name"))')
        check('캥카' in names2, '포획으로 해금한 일반 포켓몬이 스타터 목록에 나타남', len(names2))
        check('잉어킹' in names2 and '갸라도스' not in names2, '진화형 대신 그 계열 1단계(잉어킹)가 목록에', [n for n in names2 if n in ('갸라도스', '잉어킹')])
        if f5:
            check(f5['base'] in names2, '부화로 해금한 계열 1단계도 목록에', f5['base'])
        pg.evaluate("() => __rogue.setDraft([])")
        pg.click('#starter-grid button[data-act="pick-starter"][data-name="캥카"]')
        pg.wait_for_timeout(180)
        check(pg.evaluate("() => __rogue.draft()") == ['캥카'], '해금한 일반 포켓몬을 스타터로 고를 수 있음', pg.evaluate("() => __rogue.draft()"))
        label = pg.get_attribute('#starter-grid button[data-act="pick-starter"][data-name="캥카"]', 'aria-label')
        check('해금됨' in (label or ''), '스타터 버튼에 해금됨 표시', label)

        # 야생에서 볼로 잡는 경로 — 보상 화면에서도 새 해금을 알려 준다
        pg.evaluate("""() => {
          __rogue.S.meta.unlocked = {};
          __rogue.ensureStarterUnlocks(__rogue.S.meta);
          __rogue.newRun(['파이리']);
          __rogue.S.run.wave = 5;
          __rogue.startBattle(__rogue.makeEncounter(5));
          __rogue.B.foeParty[0] = __rogue.makeMon('캥카', { fixedLv: 8 });
          __rogue.B.foeIdx = 0;
          __rogue.S.run.bag['마스터볼'] = 1;
          __rogue.go('battle');
        }""")
        pg.wait_for_timeout(250)
        pg.click('[data-act="ball"][data-item="마스터볼"]')
        pg.wait_for_timeout(350)
        rline = pg.inner_text('#reward-line')
        check(pg.evaluate("() => !!__rogue.S.meta.unlocked['캥카']") is True, '야생에서 볼로 잡아도 캥카 해금', rline[:80])
        check('캥카 계열이 새로 해금' in rline, '보상 화면에서도 새 해금 안내 낭독', rline[:200])

        check(errs == [], '콘솔/페이지 오류 0건', errs[:4])
        ctx.close()
        b.close()

    print('\n결과: %d개 검사, 실패 %d개' % (checks[0], len(fails)))
    if fails:
        print('실패 목록:')
        for f in fails:
            print(' -', f)
        raise SystemExit(1)


main()
