#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""2026-12-07 수정 검증 — 로컬 HTTP + Playwright

① 레벨 고정 버그: 잡은 포켓몬이 고정되지 않고 웨이브·이상한사탕을 따라 오른다
② 기존 세이브(fixedLv > 0) 마이그레이션 — 현재 레벨 유지 + 이후로는 오름
③ 포획 결과: 파티가 6마리 미만이면 묻지 않고 자동으로 파티에 들어가고 보상 화면에 정보가 나온다
④ 포획 결과: 파티가 가득 차면 #scr-catch 에서 6마리 중 교체 / 넣지 않기를 고른다
⑤ 알: 마지막 바우처로 뽑아도 부화 결과 문구가 지워지지 않고, 부화 기록이 남아 새로고침 후에도 보인다
⑥ 회귀: 콘솔 오류 0, 주요 화면 접근성(aria-label·제목 포커스) 확인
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
        ctx = b.new_context(viewport={'width': 390, 'height': 844})
        pg = ctx.new_page()
        errs = []
        pg.on('console', lambda m: errs.append('console:' + m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)))
        pg.goto(url)
        pg.wait_for_timeout(400)
        pg.evaluate("() => localStorage.removeItem('pokerogue_text_save_v1')")
        pg.reload()
        pg.wait_for_timeout(400)

        # ------------------------------------------------------- ① 레벨 고정 버그
        print('\n[1] 잡은 포켓몬 레벨 — 웨이브·이상한사탕을 따라 오른다')
        r = pg.evaluate("""() => {
          __rogue.newRun(['파이리']);
          __rogue.S.run.wave = 10;
          const foe = __rogue.makeMon('모래두지', { fixedLv: 12 });
          const before = __rogue.levelOf(foe);
          const res = __rogue.addToParty(foe);
          const mon = __rogue.S.run.party[1];
          return { before, after: __rogue.levelOf(mon), fixedLv: mon.fixedLv, lvBonus: mon.lvBonus,
                   caughtLv: mon.caughtLv, idx: res.index, added: res.added };
        }""")
        catch_lv = r['before']
        check(r['added'] is True and r['idx'] == 1, 'addToParty 가 2번째 자리에 넣음', r)
        check(r['after'] == catch_lv, '잡은 웨이브에서는 잡을 때 레벨 그대로 (Lv.%d)' % catch_lv, r['after'])
        check(r['fixedLv'] == 0, '파티원 fixedLv = 0 (고정 아님)', r['fixedLv'])
        check(r['caughtLv'] == catch_lv, 'caughtLv 기록', r['caughtLv'])

        lv = pg.evaluate("""() => {
          const mon = __rogue.S.run.party[1];
          __rogue.S.run.wave = 11; const w11 = __rogue.levelOf(mon);
          __rogue.S.run.wave = 12; const w12 = __rogue.levelOf(mon);
          __rogue.nextWave();               // 13웨이브로
          const w13 = __rogue.levelOf(mon);
          return { w11, w12, w13 };
        }""")
        check(lv['w11'] == catch_lv + 1, '웨이브 +1 → 레벨 +1', lv['w11'])
        check(lv['w12'] == catch_lv + 2, '웨이브 +2 → 레벨 +2', lv['w12'])
        check(lv['w13'] == catch_lv + 3, 'nextWave 후에도 +3', lv['w13'])

        lv2 = pg.evaluate("""() => {
          __rogue.S.run.bag['이상한사탕'] = 1;
          const mon = __rogue.S.run.party[1];
          const before = __rogue.levelOf(mon);
          const lines = __rogue.useBagItem('이상한사탕', 1);
          return { before, after: __rogue.levelOf(mon), line: lines.join(' ') };
        }""")
        check(lv2['after'] == lv2['before'] + 1, '이상한사탕으로 잡은 포켓몬도 레벨 +1', lv2)
        check('레벨이 1 올랐다' in lv2['line'], '사탕 문구', lv2['line'])

        lv3 = pg.evaluate("""() => {
          /* 사탕(영구 성장)이 10개 꽉 찬 종을 잡아도 레벨이 튀지 않는다 */
          __rogue.S.run.wave = 20;
          __rogue.S.meta.candy['꼬렛'] = 10;
          const foe = __rogue.makeMon('꼬렛', { fixedLv: 22 });
          const before = __rogue.levelOf(foe);
          __rogue.addToParty(foe);
          const mon = __rogue.S.run.party[__rogue.S.run.party.length - 1];
          const after = __rogue.levelOf(mon);
          __rogue.S.run.wave = 21;
          return { before, after, next: __rogue.levelOf(mon) };
        }""")
        check(lv3['after'] == lv3['before'], '사탕 10개 종도 잡은 레벨 그대로', lv3)
        check(lv3['next'] == lv3['before'] + 1, '사탕 10개 종도 다음 웨이브에 +1', lv3)

        lv4 = pg.evaluate("""() => {
          /* 진화 대기열도 잡은 포켓몬 레벨을 따라간다 */
          __rogue.newRun(['파이리']);
          __rogue.S.run.wave = 14;
          const foe = __rogue.makeMon('모래두지', { fixedLv: 16 });
          __rogue.addToParty(foe);
          const mon = __rogue.S.run.party[1];
          mon.fixedLv = 0; mon.lvBonus = 100;   // 아주 높은 레벨
          return { lv: __rogue.levelOf(mon), evo: __rogue.evolutionQueue().length };
        }""")
        check(lv4['lv'] == 100, '레벨 상한 100', lv4)

        # ------------------------------------------------------- ② 기존 세이브 마이그레이션
        print('\n[2] 기존 세이브 마이그레이션 (fixedLv > 0 → lvBonus)')
        old_save = {
            'v': 1, 'screen': 'map',
            'run': {
                'wave': 12, 'coins': 300, 'active': 0, 'bag': {'상처약': 1}, 'vouchers': 0,
                'amulet': False, 'cleared': False, 'endless': False, 'startedAt': 1,
                'lastReward': None, 'biome': '풀숲', 'totalCaught': 3, 'eggsOpened': 0,
                'party': [
                    {'name': '파이리', 'nature': '용감', 'moves': ['할퀴기'], 'pp': [35], 'hp': 20, 'max': 30,
                     'lvBonus': 0, 'fixedLv': 0, 'shiny': False, 'item': None, 'status': None, 'sleepTurns': 0,
                     'confTurns': 0, 'toxicN': 0, 'stages': {'atk': 0, 'def': 0, 'spa': 0, 'spd': 0, 'spe': 0, 'acc': 0, 'eva': 0},
                     'megaOn': False, 'bondOn': False, 'protect': False, 'charging': False, 'lvSeen': 10, 'bond': False},
                    {'name': '모래두지', 'nature': '용감', 'moves': ['할퀴기'], 'pp': [35], 'hp': 20, 'max': 30,
                     'lvBonus': 0, 'fixedLv': 27, 'shiny': False, 'item': None, 'status': None, 'sleepTurns': 0,
                     'confTurns': 0, 'toxicN': 0, 'stages': {'atk': 0, 'def': 0, 'spa': 0, 'spd': 0, 'spe': 0, 'acc': 0, 'eva': 0},
                     'megaOn': False, 'bondOn': False, 'protect': False, 'charging': False, 'lvSeen': 27, 'bond': False},
                ],
            },
            'meta': {'unlocked': {'파이리': True}, 'candy': {}, 'dex': {}, 'voucher': 0,
                     'classicCleared': False, 'bestWave': 12, 'eggs': 0},
            'settings': {'bgm': 25, 'sfx': 60, 'muted': False, 'autoRead': True, 'fontScale': 1},
        }
        pg.evaluate("(s) => localStorage.setItem('pokerogue_text_save_v1', JSON.stringify(s))", old_save)
        pg.reload()
        pg.wait_for_timeout(450)
        m = pg.evaluate("""() => {
          const mon = __rogue.S.run.party[1];
          const atLoad = __rogue.levelOf(mon);
          __rogue.S.run.wave = 13;
          const next = __rogue.levelOf(mon);
          const saved = JSON.parse(localStorage.getItem('pokerogue_text_save_v1')).run.party[1];
          return { fixedLv: mon.fixedLv, atLoad, next, savedFixedLv: saved.fixedLv, lvBonus: mon.lvBonus };
        }""")
        check(m['fixedLv'] == 0, '불러올 때 fixedLv → 0 으로 이관', m)
        check(m['atLoad'] == 27, '지금 레벨은 27 그대로 (얼어 있지 않음)', m['atLoad'])
        check(m['next'] == 28, '다음 웨이브에는 28로 오름', m['next'])
        check(m['savedFixedLv'] == 0, '마이그레이션 결과가 저장에 즉시 반영', m['savedFixedLv'])
        check(pg.is_visible('#h-map'), '불러온 뒤 모험 화면', pg.inner_text('#map-body')[:40])

        # ------------------------------------------------------- ③ 자동으로 파티에 (6마리 미만)
        print('\n[3] 포획 — 6마리 미만이면 자동으로 파티에 들어간다')
        pg.evaluate("""() => {
          __rogue.newRun(['파이리']);
          __rogue.S.run.wave = 5;
          __rogue.S.run.bag['마스터볼'] = 1;
          const enc = __rogue.makeEncounter(5);
          __rogue.startBattle(enc);
          __rogue.go('battle');
        }""")
        pg.wait_for_timeout(250)
        before = pg.evaluate("() => ({ party: __rogue.S.run.party.length, candy: __rogue.S.meta.candy[__rogue.B.foeParty[0].name] || 0, foe: __rogue.B.foeParty[0].name, lv: __rogue.levelOf(__rogue.B.foeParty[0]) })")
        pg.click('[data-act="ball"][data-item="마스터볼"]')
        pg.wait_for_timeout(300)
        after = pg.evaluate("""() => {
          const last = __rogue.S.run.party[__rogue.S.run.party.length - 1];
          return { party: __rogue.S.run.party.length, screen: __rogue.S.screen,
                   caught: __rogue.S.meta.dex['%s'] ? __rogue.S.meta.dex['%s'].caught : 0,
                   candy: __rogue.S.meta.candy['%s'] || 0,
                   lastLv: __rogue.levelOf(last), lastFixed: last.fixedLv,
                   line: document.getElementById('reward-line').textContent,
                   catchScreenHidden: document.getElementById('scr-catch').hidden };
        }""" % (before['foe'], before['foe'], before['foe']))
        check(after['party'] == before['party'] + 1, '포획 즉시 파티에 들어감 (%d → %d)' % (before['party'], after['party']), after)
        check(after['screen'] == 'reward' and pg.is_visible('#h-reward'), '바로 보상 화면으로 (선택 화면 없음)', after['screen'])
        check(after['catchScreenHidden'] is True, '#scr-catch 는 열리지 않음')
        check(after['caught'] == 1, '도감 잡은 횟수 +1', after['caught'])
        check(after['candy'] >= 1, '사탕 1개 기록', after['candy'])
        check(after['lastFixed'] == 0 and after['lastLv'] == before['lv'], '파티에 들어간 포켓몬 레벨 = 잡을 때 레벨', (before['lv'], after['lastLv']))
        check('파티에 들어왔습니다' in after['line'], '보상 화면에 파티 합류 안내', after['line'][:120])
        check(before['foe'] in after['line'] and '타입' in after['line'] and '특성' in after['line'] and '기술' in after['line'],
              '보상 화면 안내에 이름·타입·특성·기술 포함', after['line'][:120])
        check(pg.evaluate("() => __rogue.lastCatch") is None, '처리 후 lastCatch 정리')

        # ------------------------------------------------------- ④ 파티 가득 — 교체/넣지 않기
        print('\n[4] 포획 — 파티가 가득 차면 교체/넣지 않기를 고른다')
        pg.evaluate("""() => {
          __rogue.newRun(['파이리']);
          __rogue.S.run.wave = 8;
          const extra = ['꼬부기', '치코리타', '브케인', '리아코', '나무지기'];
          for (const n of extra) __rogue.addToParty(__rogue.makeMon(n, { fixedLv: 10 }));
          __rogue.S.run.bag['마스터볼'] = 2;
        }""")
        count = pg.evaluate("() => __rogue.S.run.party.length")
        check(count == 6, '파티 6마리 준비', count)
        pg.evaluate("""() => { const enc = __rogue.makeEncounter(8); __rogue.startBattle(enc); __rogue.go('battle'); }""")
        pg.wait_for_timeout(200)
        foe = pg.evaluate("() => ({ name: __rogue.B.foeParty[0].name, lv: __rogue.levelOf(__rogue.B.foeParty[0]) })")
        pg.click('[data-act="ball"][data-item="마스터볼"]')
        pg.wait_for_timeout(300)
        check(pg.is_visible('#h-catch'), '파티가 가득 차면 #scr-catch 선택 화면', pg.evaluate("() => __rogue.S.screen"))
        body = pg.inner_text('#catch-body')
        check(foe['name'] in body, '잡은 포켓몬 이름 표시', foe['name'])
        check('Lv.' + str(foe['lv']) in body, '레벨 표시', foe['lv'])
        check('타입' in body and '특성' in body and '기술' in body, '타입·특성·기술 표시', body[:160].replace('\n', ' / '))
        check(('색이 다른' in body or '이로치' in body or '평범한 색' in body), '색이 다른지(이로치) 여부 표시', body[:200].replace('\n', ' / '))
        labels = pg.eval_on_selector_all('#catch-actions button', 'e => e.map(x => x.textContent.trim())')
        check(any('교체' in l for l in labels) and any('넣지 않기' in l for l in labels), '교체 / 넣지 않기 버튼', labels)
        check(pg.evaluate("() => __rogue.S.run.party.length") == 6, '아직 파티는 그대로 6마리')

        # 교체 화면
        pg.click('[data-act="catch-swap"]')
        pg.wait_for_timeout(200)
        swap_labels = pg.eval_on_selector_all('[data-act="catch-replace"]', 'e => e.map(x => x.getAttribute("aria-label"))')
        check(len(swap_labels) == 6 and all(swap_labels), '교체 후보 6마리 (aria-label 포함)', len(swap_labels))
        old_first = pg.evaluate("() => __rogue.S.run.party[0].name")
        pg.click('[data-act="catch-replace"][data-idx="0"]')
        pg.wait_for_timeout(300)
        rep = pg.evaluate("""() => ({ party: __rogue.S.run.party.length, first: __rogue.S.run.party[0].name,
                    fixed: __rogue.S.run.party[0].fixedLv, lv: __rogue.levelOf(__rogue.S.run.party[0]),
                    screen: __rogue.S.screen, line: document.getElementById('reward-line').textContent })""")
        check(rep['party'] == 6, '교체 후에도 6마리', rep['party'])
        check(rep['first'] == foe['name'], '0번 자리가 잡은 포켓몬으로 교체', rep['first'])
        check(rep['fixed'] == 0 and rep['lv'] == foe['lv'], '교체된 포켓몬 레벨 = 잡을 때 레벨', (rep['lv'], foe['lv']))
        check(rep['screen'] == 'reward' and '대신' in rep['line'], '보상 화면에 교체 안내', rep['line'][:140])
        check(old_first in rep['line'], '누구를 대신했는지 안내', old_first)

        # 넣지 않기
        pg.evaluate("() => { const enc = __rogue.makeEncounter(8); __rogue.startBattle(enc); __rogue.go('battle'); }")
        pg.wait_for_timeout(200)
        foe2 = pg.evaluate("() => __rogue.B.foeParty[0].name")
        dex_before = pg.evaluate("(n) => (__rogue.S.meta.dex[n] || {caught:0}).caught", foe2)
        candy_before = pg.evaluate("(n) => __rogue.S.meta.candy[n] || 0", foe2)
        pg.click('[data-act="ball"][data-item="마스터볼"]')
        pg.wait_for_timeout(300)
        check(pg.is_visible('#h-catch'), '두 번째 포획도 선택 화면')
        pg.click('[data-act="catch-skip"]')
        pg.wait_for_timeout(300)
        skip = pg.evaluate("""() => ({ party: __rogue.S.run.party.length, screen: __rogue.S.screen,
                   line: document.getElementById('reward-line').textContent })""")
        check(skip['party'] == 6 and skip['screen'] == 'reward', '넣지 않기 → 파티 그대로, 보상 화면', skip)
        check('넣지 않고' in skip['line'], '넣지 않기 안내', skip['line'][:140])
        check(pg.evaluate("(n) => (__rogue.S.meta.dex[n] || {caught:0}).caught", foe2) == dex_before + 1, '넣지 않아도 도감 등록', dex_before)
        check(pg.evaluate("(n) => __rogue.S.meta.candy[n] || 0", foe2) >= candy_before + (0 if candy_before >= 10 else 1), '넣지 않아도 사탕 기록')

        # 새로고침 복구(선택 화면에서 앱을 닫은 경우)
        pg.evaluate("""() => {
          __rogue.S.run.bag['마스터볼'] = 1;
          const enc = __rogue.makeEncounter(9); __rogue.startBattle(enc); __rogue.go('battle');
        }""")
        pg.wait_for_timeout(200)
        pg.click('[data-act="ball"][data-item="마스터볼"]')
        pg.wait_for_timeout(300)
        has_screen = pg.evaluate("() => __rogue.S.screen === 'catch' && !!__rogue.lastCatch")
        pg.reload()
        pg.wait_for_timeout(450)
        restored = pg.evaluate("() => ({ screen: __rogue.S.screen, last: !!__rogue.lastCatch })")
        check(has_screen is True, '선택 화면 상태가 저장됨', has_screen)
        check(restored['screen'] == 'catch' and restored['last'] is True, '새로고침해도 선택 화면 유지', restored)
        if restored['screen'] == 'catch':
            pg.click('[data-act="catch-skip"]')
            pg.wait_for_timeout(300)
            check(pg.is_visible('#h-reward'), '복구된 화면에서도 보상으로 진행')

        # ------------------------------------------------------- ⑤ 알
        print('\n[5] 알 — 마지막 바우처 부화 결과가 지워지지 않고 기록이 남는다')
        pg.evaluate("""() => {
          __rogue.newRun(['파이리']);
          __rogue.S.run.wave = 10;
          __rogue.S.run.vouchers = 1;
          __rogue.S.meta.eggs = 0;
          __rogue.S.meta.eggHistory = [];
          __rogue.go('egg');
        }""")
        pg.wait_for_timeout(250)
        check(pg.is_visible('#h-egg'), '알 화면')
        info = pg.inner_text('#egg-info')
        check('바우처 1장' in info, '바우처 1장 표시', info)
        btn = pg.inner_text('[data-act="open-egg"]')
        check('바로 부화' in btn, '버튼 문구에 바로 부화 안내', btn)
        check('즉시' in btn or '바로 부화' in btn, '즉시 부화 설명', btn)
        pg.click('[data-act="open-egg"]')
        pg.wait_for_timeout(300)
        msg = pg.inner_text('#egg-msg')
        check(msg.startswith('알에서'), '부화 결과 문구가 남아 있음', msg)
        check('남은 바우처 0장' in msg, '마지막 바우처 사용 후 남은 0장 안내', msg)
        check('바우처가 없습니다' not in msg, '결과를 "바우처가 없습니다"로 덮어쓰지 않음', msg)
        hist = pg.evaluate("() => __rogue.S.meta.eggHistory")
        check(len(hist) == 1 and {'name', 'base', 'dup', 'wave', 'at'} <= set(hist[0].keys()), 'eggHistory 1건 기록', hist)
        hist_txt = pg.inner_text('#egg-history')
        check(hist[0]['name'] in hist_txt, '알 화면에 부화 기록 목록 표시', hist_txt.replace('\n', ' / '))
        check('웨이브 10' in hist_txt, '기록에 웨이브 표시', hist_txt[:120])
        saved_hist = pg.evaluate("() => JSON.parse(localStorage.getItem('pokerogue_text_save_v1')).meta.eggHistory.length")
        check(saved_hist == 1, '부화 기록이 저장에 남음', saved_hist)
        pg.reload()
        pg.wait_for_timeout(450)
        pg.evaluate("() => __rogue.go('egg')")
        pg.wait_for_timeout(250)
        hist_after = pg.inner_text('#egg-history')
        check(hist[0]['name'] in hist_after, '새로고침 후에도 부화 기록 확인 가능', hist_after[:120])

        # 기록 20개 제한
        many = pg.evaluate("""() => {
          __rogue.S.meta.eggHistory = [];
          for (let i = 0; i < 25; i++) {
            __rogue.S.run.vouchers = 1;
            __rogue.openEgg();
          }
          return __rogue.S.meta.eggHistory.length;
        }""")
        check(many == 20, 'eggHistory 최근 20개만 유지', many)

        # 사탕 재고가 0인 상태(부화 직후) 화면 재진입
        pg.evaluate("() => { __rogue.S.run.vouchers = 0; __rogue.renderEgg(); }")
        pg.wait_for_timeout(150)
        check('바우처가 없습니다' in pg.inner_text('#egg-msg'), '바우처 0으로 새로 들어가면 안내 문구', pg.inner_text('#egg-msg')[:60])
        check(pg.evaluate("() => __rogue.S.meta.eggHistory.length") == 20, '기록은 그대로 유지')

        # ------------------------------------------------------- ⑥ 회귀
        print('\n[6] 회귀 — 콘솔 오류·주요 화면')
        pg.evaluate("() => { localStorage.removeItem('pokerogue_text_save_v1'); }")
        pg.reload()
        pg.wait_for_timeout(450)
        pg.click('[data-act="new-run"]')
        pg.wait_for_timeout(200)
        pg.click('#starter-grid button:not([disabled])')
        pg.wait_for_timeout(120)
        pg.click('[data-act="start-run"]')
        pg.wait_for_timeout(300)
        pg.click('[data-act="fight"]')
        pg.wait_for_timeout(300)
        labels = pg.eval_on_selector_all('#battle-actions button[data-act="move"]', 'e => e.map(x => x.getAttribute("aria-label"))')
        check(1 <= len(labels) <= 4 and all(labels), '배틀 기술 버튼 aria-label', labels[:1])
        check(errs == [], '콘솔/페이지 오류 0건', errs[:4])

        # ------------------------------------------------------- ⑦ 새 화면 레이아웃·조작
        print('\n[7] 새 화면 — 320/390 넘침 0, 제목 포커스, 숫자 키 조작')
        for w, h in ((320, 640), (390, 844), (1280, 800)):
            pg.set_viewport_size({'width': w, 'height': h})
            pg.evaluate("""() => {
              __rogue.newRun(['파이리']);
              __rogue.S.run.wave = 8;
              for (const n of ['꼬부기', '치코리타', '브케인', '리아코', '나무지기']) __rogue.addToParty(__rogue.makeMon(n, { fixedLv: 10 }));
              __rogue.S.run.bag['마스터볼'] = 1;
              const enc = __rogue.makeEncounter(8); __rogue.startBattle(enc); __rogue.go('battle');
            }""")
            pg.wait_for_timeout(150)
            pg.click('[data-act="ball"][data-item="마스터볼"]')
            pg.wait_for_timeout(250)
            ov = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
            check(ov <= 0, '%dx%d 포획 선택 화면 가로 넘침 없음' % (w, h), ov)
            if w == 390:
                check(pg.evaluate("() => document.activeElement && document.activeElement.id") == 'h-catch',
                      '포획 화면 진입 시 제목(h-catch)으로 포커스', pg.evaluate("() => document.activeElement && document.activeElement.id"))
                live = pg.get_attribute('#catch-msg', 'aria-live')
                role = pg.get_attribute('#catch-msg', 'role')
                check(live == 'polite' and role == 'status', '포획 안내 aria-live=polite / role=status', (live, role))
                pg.click('[data-act="catch-swap"]')
                pg.wait_for_timeout(150)
                ov2 = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
                check(ov2 <= 0, '교체 후보 화면 가로 넘침 없음', ov2)
                pg.click('[data-act="catch-swap-cancel"]')
                pg.wait_for_timeout(100)
                pg.keyboard.press('2')   # 넣지 않기 (data-k="2")
                pg.wait_for_timeout(250)
                check(pg.is_visible('#h-reward'), '숫자 키 2 = 넣지 않기 동작', pg.evaluate("() => __rogue.S.screen"))
                pg.evaluate("() => { __rogue.S.run.vouchers = 3; __rogue.go('egg'); }")
                pg.wait_for_timeout(200)
                ov3 = pg.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
                check(ov3 <= 0, '알 화면 가로 넘침 없음', ov3)
                check(pg.evaluate("() => document.activeElement && document.activeElement.id") == 'h-egg',
                      '알 화면 제목 포커스', pg.evaluate("() => document.activeElement && document.activeElement.id"))
                pg.keyboard.press('1')   # 알 뽑기 (data-k="1")
                pg.wait_for_timeout(250)
                check(pg.inner_text('#egg-msg').startswith('알에서'), '숫자 키 1 = 알 뽑기', pg.inner_text('#egg-msg')[:40])
                check(pg.get_attribute('#egg-msg', 'aria-live') == 'polite', '알 결과 aria-live=polite')
                if pg.evaluate("() => __rogue.S.run.vouchers") > 0:
                    pg.click('[data-act="open-egg"]')
                    pg.wait_for_timeout(250)
                    check(pg.inner_text('#egg-msg').startswith('알에서'), '연속 부화에서도 최신 결과 유지', pg.inner_text('#egg-msg')[:40])
        pg.set_viewport_size({'width': 390, 'height': 844})
        check(errs == [], '새 화면 포함 콘솔/페이지 오류 0건', errs[:4])

        # ------------------------------------------------------- ⑧ axe 접근성
        print('\n[8] axe WCAG 검사 — 새 화면')
        axe = '/workspace/work_tmp/kart/axe.min.js'
        if os.path.isfile(axe):
            pg.set_viewport_size({'width': 390, 'height': 844})
            pg.evaluate("""() => {
              __rogue.newRun(['파이리']); __rogue.S.run.wave = 8;
              for (const n of ['꼬부기','치코리타','브케인','리아코','나무지기']) __rogue.addToParty(__rogue.makeMon(n,{fixedLv:10}));
              __rogue.S.run.bag['마스터볼']=1;
              const enc=__rogue.makeEncounter(8); __rogue.startBattle(enc); __rogue.go('battle');
            }""")
            pg.wait_for_timeout(150)
            pg.click('[data-act="ball"][data-item="마스터볼"]')
            pg.wait_for_timeout(300)
            pg.add_script_tag(path=axe)
            run_axe = """async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});return r.violations.map(v=>v.id+':'+v.nodes.length);}"""
            v1 = pg.evaluate(run_axe)
            check(v1 == [], '포획 선택 화면 axe WCAG 위반 0건', v1)
            pg.click('[data-act="catch-swap"]')
            pg.wait_for_timeout(150)
            v2 = pg.evaluate(run_axe)
            check(v2 == [], '교체 후보 화면 axe WCAG 위반 0건', v2)
            pg.click('[data-act="catch-swap-cancel"]')
            pg.wait_for_timeout(100)
            pg.evaluate("() => { __rogue.S.run.vouchers = 2; __rogue.go('egg'); }")
            pg.wait_for_timeout(200)
            pg.click('[data-act="open-egg"]')
            pg.wait_for_timeout(250)
            v3 = pg.evaluate(run_axe)
            check(v3 == [], '알·부화 기록 화면 axe WCAG 위반 0건', v3)
        else:
            print('  --   axe-core 없음 — 수동 접근성 검사로 대체')
        ctx.close()
        b.close()

    print('\n결과: %d개 검사, 실패 %d개' % (checks[0], len(fails)))
    if fails:
        print('실패 목록:')
        for f in fails:
            print(' -', f)
        raise SystemExit(1)


main()
