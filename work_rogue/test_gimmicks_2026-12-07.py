#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""2026-12-07 — 무한의 탑 4대 기믹(전체 메가스톤·다이맥스·테라스탈·Z기술) 검증

    python3 work_rogue/test_gimmicks_2026-12-07.py

① 데이터: 메가진화 93가지·메가스톤 92종, 거다이맥스 32종, 다이맥스 기술 18종,
   Z크리스탈 35종(타입 18 + 전용 17), 테라피스 18종 — 한국 정식 명칭 표본 검사
② 엔진: 메가진화(기존·Z-A·Z폼·화룡점정), 다이맥스(1.5배·3턴·복귀·전용기·다이월),
   테라스탈(방어 타입·자속 2배/1.5배·테라버스트), Z기술(1회·PP·전용 Z·타입 제한)
③ 보상·가방: 열쇠도구 우선 지급, 파티 메가스톤 50% 내외, 테라피스·다이버섯·상자
④ 화면·접근성: 기믹 버튼 aria-label·숫자 키 6~9, Z 패널, axe WCAG, 320px 넘침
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
    env['LD_LIBRARY_PATH'] = '/workspace/work_tmp/chromedeps/usr/lib/x86_64-linux-gnu'
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'], env=env)
        ctx = b.new_context(viewport={'width': 390, 'height': 844})
        pg = ctx.new_page()
        errs = []
        pg.on('console', lambda m: errs.append('console:' + m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)))
        pg.goto(url, wait_until='load')
        pg.wait_for_timeout(400)
        pg.evaluate("() => localStorage.removeItem('pokerogue_text_save_v1')")
        pg.reload()
        pg.wait_for_timeout(400)

        # ------------------------------------------------------------ ① 데이터
        print('\n[1] 데이터 — 전체 메가스톤·거다이맥스·Z크리스탈·테라피스')
        d = pg.evaluate("""() => {
          const forms = Object.values(MEGAS).reduce((a, x) => a.concat(x), []);
          return {
            megas: Object.keys(MEGAS).length, forms: forms.length, stones: Object.keys(MEGA_STONES).length,
            gmax: GMAX_SPECIES.length, maxMoves: Object.keys(MAX_MOVES).length,
            z: Object.keys(Z_CRYSTALS).length, zType: Object.keys(Z_MOVES).length,
            zEx: Object.keys(EXCLUSIVE_Z).length,
            tera: TERA_TYPES.length, items: Object.keys(ITEMS).length,
            badBase: forms.filter(f => !Array.isArray(f.base) || f.base.length !== 6).map(f => f.name),
            badType: forms.filter(f => f.types.some(t => !TYPES.includes(t))).map(f => f.name),
            badName: forms.filter(f => !f.name.startsWith('메가')).map(f => f.name),
            badStoneOwner: Object.keys(MEGA_STONES).filter(st => !SPECIES[MEGA_STONES[st]]),
            stoneList: Object.keys(MEGA_STONES),
            zList: Object.keys(Z_CRYSTALS),
            maxNames: Object.keys(MAX_MOVES).map(t => MAX_MOVES[t].name),
          };
        }""")
        check(d['forms'] == 93, '메가진화 93가지', d['forms'])
        check(d['megas'] == 87, '메가진화 포켓몬 87종', d['megas'])
        check(d['stones'] == 92, '메가스톤 92종', d['stones'])
        check(d['gmax'] == 32, '거다이맥스 32종', d['gmax'])
        check(d['maxMoves'] == 18, '다이맥스 기술 18종', d['maxMoves'])
        check(d['z'] == 35 and d['zType'] == 18 and d['zEx'] == 17, 'Z크리스탈 35종(타입 18+전용 17)', d['z'])
        check(d['tera'] == 18, '테라피스 18종', d['tera'])
        check(d['badBase'] == [] and d['badType'] == [] and d['badName'] == [], '모든 메가 폼 종족값·타입·이름 정상', d['badBase'] or d['badType'] or d['badName'])
        check(d['badStoneOwner'] == [], '모든 메가스톤이 실제 포켓몬과 연결', d['badStoneOwner'])

        want_stones = ['메가니움나이트', '염무왕나이트', '장크로다일나이트', '드닐레이브나이트', '한카리아스나이트Z',
                       '루카리오나이트Z', '앱솔나이트Z', '몰드류나이트', '망나뇽나이트', '라이츄나이트X', '라이츄나이트Y',
                       '후디나이트', '히드런나이트', '다크라이나이트', '싸리용나이트', '치렁나이트', '마기아나이트',
                       '제라오라나이트', '대여르나이트', '칼라마네로나이트', '거북손데스나이트', '아쿠스타나이트',
                       '플라엣테나이트', '냐오닉스나이트', '화염레오나이트', '뮤츠나이트X', '뮤츠나이트Y']
        miss = [x for x in want_stones if x not in d['stoneList']]
        check(miss == [], 'Z-A·DLC·챔피언스 신규 메가스톤 이름 표본 27종', miss)
        want_max = ['다이어택', '다이번', '다이스트림', '다이그래스', '다이썬더', '다이아이스', '다이너클',
                    '다이애시드', '다이어스', '다이제트', '다이사이코', '다이웜', '다이록', '다이할로우',
                    '다이드라군', '다이아크', '다이스틸', '다이페어리']
        miss = [x for x in want_max if x not in d['maxNames']]
        check(miss == [], '다이맥스 기술 18종 한국어 이름', miss)
        g = pg.evaluate("""() => ({
          names: GMAX_SPECIES.reduce((a, n) => a.concat([GMAX[n].move], (GMAX[n].alt || []).map(x => x.move)), []),
          bad: GMAX_SPECIES.filter(n => !SPECIES[n]),
        })""")
        want_g = ['거다이편달', '거다이옥염', '거다이포격', '거다이만뢰', '거다이환영', '거다이선율',
                  '거다이재생', '거다이포옹', '거다이금화', '거다이회심격', '거다이포말', '거다이천벌',
                  '거다이감쇠', '거다이일격', '거다이연격']
        miss = [x for x in want_g if x not in g['names']]
        check(miss == [] and g['bad'] == [], '거다이맥스 전용 기술 이름 표본 15종', miss or g['bad'])
        znames = pg.evaluate("() => Object.keys(EXCLUSIVE_Z).map(c => EXCLUSIVE_Z[c].name)")
        want_z = ['필살피카슛', '1000만볼트', '라이트닝서프라이드', '나인이볼부스트', '진심의공격', '오리진즈슈퍼노바',
                  '섀도애로우즈스트라이크', '하이퍼다크크러셔', '바다의심포니', '알로라의수호자', '투닥투닥프렌드타임',
                  '선샤인스매셔', '문라이트블래스터', '하늘을태우는멸망의빛', '칠성탈혼퇴', '레이디얼에지스톰',
                  '브레이징소울비트']
        miss = [x for x in want_z if x not in znames]
        check(miss == [], '전용 Z기술 17종 한국어 이름', miss)
        ztype_names = pg.evaluate("() => Object.values(Z_MOVES)")
        want_zt = ['울트라대시어택', '다이내믹풀플레임', '슈퍼아쿠아토네이도', '블룸샤인엑스트라', '스파킹기가볼트',
                   '레이징지오프리즈', '전력무쌍격렬권', '애시드포이즌딜리트', '라이징랜드오버', '파이널다이브클래시',
                   '맥시멈사이브레이커', '절대포식회전참', '월즈엔드폴', '무한암야로의유인', '얼티메이트드래곤번',
                   '블랙홀이클립스', '초월나선연격', '러블리스타임팩트']
        miss = [x for x in want_zt if x not in ztype_names]
        check(miss == [], '타입 Z기술 18종 한국어 이름', miss)

        # ------------------------------------------------------------ ② 엔진
        print('\n[2] 엔진 — 메가진화')
        r = pg.evaluate("""() => {
          __rogue.newRun(['리자몽']); const m = __rogue.S.run.party[0];
          __rogue.grantItem('리자몽나이트X'); __rogue.useBagItem('리자몽나이트X', 0);
          const enc = __rogue.makeEncounter(5); __rogue.startBattle(enc);
          const a = __rogue.act({ type: 'mega' });
          return { lines: a.lines, name: __rogue.speciesOf(m).name, types: __rogue.speciesOf(m).types, on: m.megaOn };
        }""")
        check(r['name'] == '메가리자몽X' and r['types'] == ['불꽃', '드래곤'] and r['on'], '기존 메가진화 — 메가리자몽X (불꽃/드래곤)', r)
        r = pg.evaluate("""() => {
          __rogue.newRun(['아쿠스타']); const m = __rogue.S.run.party[0];
          __rogue.grantItem('아쿠스타나이트'); __rogue.useBagItem('아쿠스타나이트', 0);
          const enc = __rogue.makeEncounter(5); __rogue.startBattle(enc);
          const a = __rogue.act({ type: 'mega' });
          return { lines: a.lines, name: __rogue.speciesOf(m).name, types: __rogue.speciesOf(m).types };
        }""")
        check(r['name'] == '메가아쿠스타' and r['types'] == ['물', '에스퍼'], 'Z-A 신규 메가진화 — 메가아쿠스타', r)
        r = pg.evaluate("""() => {
          __rogue.newRun(['한카리아스']); const m = __rogue.S.run.party[0];
          __rogue.grantItem('한카리아스나이트Z'); __rogue.useBagItem('한카리아스나이트Z', 0);
          const enc = __rogue.makeEncounter(5); __rogue.startBattle(enc);
          __rogue.act({ type: 'mega' });
          return { name: __rogue.speciesOf(m).name, types: __rogue.speciesOf(m).types };
        }""")
        check(r['name'] == '메가한카리아스Z' and r['types'] == ['드래곤'], 'Z폼 메가진화 — 메가한카리아스Z (드래곤 단일)', r)
        r = pg.evaluate("""() => {
          __rogue.newRun(['레쿠쟈']); const m = __rogue.S.run.party[0];
          const enc = __rogue.makeEncounter(5); __rogue.startBattle(enc);
          const a = __rogue.act({ type: 'mega' });
          return { lines: a.lines, name: __rogue.speciesOf(m).name, hasMove: m.moves.includes('화룡점정') };
        }""")
        check(r['name'] == '메가레쿠쟈' and r['hasMove'], '화룡점정으로 메가레쿠쟈 (메가스톤 없이)', r)
        r = pg.evaluate("""() => {
          __rogue.newRun(['리자몽']); const m = __rogue.S.run.party[0];
          const enc = __rogue.makeEncounter(5); __rogue.startBattle(enc);
          const a = __rogue.act({ type: 'mega' });
          return { lines: a.lines, on: m.megaOn };
        }""")
        check(r['on'] is False and '메가진화할 수 없다' in r['lines'][0], '스톤 없으면 메가진화 불가 안내', r['lines'])

        print('\n[3] 엔진 — 다이맥스·거다이맥스')
        r = pg.evaluate("""() => {
          __rogue.newRun(['리자몽']); const m = __rogue.S.run.party[0]; __rogue.S.run.keys.dyna = true;
          const enc = __rogue.makeEncounter(1); enc.foes[0].hp = 9999; enc.foes[0].max = 9999;
          __rogue.startBattle(enc); const before = { hp: m.hp, max: m.max };
          const a = __rogue.act({ type: 'dynamax' });
          return { before, mid: { hp: m.hp, max: m.max, on: m.dynaOn, turns: m.dynaTurns }, gmax: m.gmax, lines: a.lines };
        }""")
        check(r['mid']['max'] == int(r['before']['max'] * 1.5), '다이맥스 — 최대 체력 1.5배', r['mid'])
        check(r['mid']['on'] and r['mid']['turns'] == 3, '다이맥스 — 3턴 지속', r['mid'])
        check(r['gmax'] and '거다이옥염' in r['lines'][0], '리자몽은 거다이맥스 인자 보유', r['lines'][0])
        r = pg.evaluate("""() => {
          __rogue.newRun(['리자몽']); const m = __rogue.S.run.party[0]; __rogue.S.run.keys.dyna = true;
          m.moves[2] = '칼춤'; m.pp[2] = 20;
          const enc = __rogue.makeEncounter(1); enc.foes[0].hp = 9999; enc.foes[0].max = 9999;
          enc.foes[0].moves = ['울음소리']; enc.foes[0].pp = [40];
          __rogue.startBattle(enc); __rogue.act({ type: 'dynamax' });
          const r1 = __rogue.act({ type: 'move', index: 0 });
          const r2 = __rogue.act({ type: 'move', index: 2 });
          const r3 = __rogue.act({ type: 'move', index: 1 });
          const pick1 = (x) => x.lines.find(l => /다이[^ ]*!|거다이[^ ]*!/.test(l)) || x.lines[0];
          return { last: [pick1(r1), pick1(r2), pick1(r3)], end: r3.lines.filter(x => x.includes('다이맥스가 풀렸다')),
                   on: m.dynaOn, max: m.max };
        }""")
        check('거다이옥염' in r['last'][0], '불꽃 기술 → 거다이옥염', r['last'])
        check('다이월' in r['last'][1], '변화 기술 → 다이월', r['last'])
        check(r['on'] is False and r['end'] != [], '3턴 뒤 다이맥스 해제·체력 원복', r)
        r = pg.evaluate("""() => {
          __rogue.newRun(['리자몽', '꼬부기']); const m = __rogue.S.run.party[0]; __rogue.S.run.keys.dyna = true;
          const enc = __rogue.makeEncounter(1); __rogue.startBattle(enc); __rogue.act({ type: 'dynamax' });
          const a = __rogue.act({ type: 'switch', index: 1 });
          return { on: m.dynaOn, max: m.max, lines: a.lines.slice(0, 3) };
        }""")
        check(r['on'] is False and r['max'] == 24, '교체하면 다이맥스 해제·체력 원복', r)
        r = pg.evaluate("""() => {
          __rogue.newRun(['피카츄']); const m = __rogue.S.run.party[0];
          const enc = __rogue.makeEncounter(1); __rogue.startBattle(enc);
          const a = __rogue.act({ type: 'dynamax' });
          return { lines: a.lines, on: m.dynaOn };
        }""")
        check(r['on'] is False and '다이맥스밴드가 없다' in r['lines'][0], '밴드 없으면 다이맥스 불가', r['lines'])

        print('\n[4] 엔진 — 테라스탈')
        r = pg.evaluate("""() => {
          __rogue.newRun(['리자몽']); const m = __rogue.S.run.party[0]; m.teraType = '물'; __rogue.S.run.keys.tera = true;
          const enc = __rogue.makeEncounter(5); __rogue.startBattle(enc);
          const a = __rogue.act({ type: 'tera' });
          return { lines: a.lines, def: __rogue.defTypesOf(m), on: m.teraOn };
        }""")
        check(r['def'] == ['물'] and r['on'], '테라스탈 — 방어 타입이 테라 타입으로', r)
        r = pg.evaluate("""() => {
          __rogue.newRun(['리자몽']); const m = __rogue.S.run.party[0];
          const foe = __rogue.makeMon('이상해씨', { fixedLv: 20 });
          const old = Math.random; Math.random = () => 0.5;
          const fire = { type: '불꽃', cat: '특수', pow: 80, acc: 100, pp: 10 };
          const base = __rogue.damageOf(m, foe, fire).dmg;
          m.teraOn = true; m.teraType = '불꽃';
          const sameTera = __rogue.damageOf(m, foe, fire).dmg;
          m.teraType = '물';
          const otherTera = __rogue.damageOf(m, foe, fire).dmg;
          Math.random = old;
          /* 자속·반올림이 단계마다 floor 되므로, 같은 base 를 내는 기저 데미지 X 를 찾아 2배 기대값을 만든다
             (0.925 = 고정 난수 0.5, 효과 2배) */
          const expected = [];
          for (let X = 1; X <= 40; X++) {
            const sim = Math.floor(Math.floor(Math.floor(X * 1.5) * 2) * 0.925);
            if (sim === base) expected.push(Math.floor(Math.floor(X * 2) * 2 * 0.925));
          }
          return { base, sameTera, otherTera, expected };
        }""")
        check(r['sameTera'] in r['expected'] and min(r['expected']) > r['base'],
              '테라 자속 — 원래 타입과 같으면 2배(1.5→2, 정수 반올림 포함)', r)
        check(r['otherTera'] == r['base'], '테라 타입이 다르면 불꽃 자속은 그대로 1.5배', r)
        r = pg.evaluate("""() => {
          const a = __rogue.makeMon('리자몽', { fixedLv: 20 });
          const d = __rogue.makeMon('이상해씨', { fixedLv: 20 });
          a.teraOn = true; a.teraType = '물';
          const old = Math.random; Math.random = () => 0.5;
          const before = __rogue.damageOf(a, d, { type: '불꽃', cat: '특수', pow: 80, acc: 100, pp: 10 }).eff;
          d.teraOn = true; d.teraType = '물';
          const after = __rogue.damageOf(a, d, { type: '불꽃', cat: '특수', pow: 80, acc: 100, pp: 10 }).eff;
          Math.random = old;
          return { before, after };
        }""")
        check(r['before'] == 2 and r['after'] == 0.5, '테라 방어 — 불꽃이 물 테라 상대로 반감', r)
        r = pg.evaluate("""() => {
          __rogue.newRun(['리자몽']); const m = __rogue.S.run.party[0]; m.moves[0] = '테라버스트'; m.pp[0] = 10;
          __rogue.S.run.keys.tera = true; const enc = __rogue.makeEncounter(5);
          enc.foes[0].moves = ['울음소리']; enc.foes[0].pp = [40];
          __rogue.startBattle(enc);
          const a = __rogue.act({ type: 'tera' });
          const b = __rogue.act({ type: 'move', index: 0 });
          return { lines: b.lines, type: __rogue.speciesOf(m).types, pp: m.pp[0] };
        }""")
        check(any('테라버스트' in l for l in r['lines']), '테라버스트 사용 가능', r['lines'])
        check(r['pp'] == 9, '테라버스트 PP 1 소모', r['pp'])

        print('\n[5] 엔진 — Z기술')
        r = pg.evaluate("""() => {
          __rogue.newRun(['리자몽']); const m = __rogue.S.run.party[0]; __rogue.S.run.keys.z = true;
          __rogue.grantItem('불꽃Z'); __rogue.useBagItem('불꽃Z', 0);
          const enc = __rogue.makeEncounter(1); enc.foes[0].hp = 9999; enc.foes[0].max = 9999; __rogue.startBattle(enc);
          const pp0 = m.pp[0]; const a = __rogue.act({ type: 'zmove', index: 0 });
          const b = __rogue.act({ type: 'zmove', index: 0 });
          return { lines: a.lines, pp0, pp1: m.pp[0], used: __rogue.B.used.z, second: b.lines };
        }""")
        check('다이내믹풀플레임' in r['lines'][1] and r['pp1'] == r['pp0'] - 1, 'Z기술 — 다이내믹풀플레임, 기반 기술 PP 1 소모', r)
        check(r['used'] and '이미 Z기술' in r['second'][0], 'Z기술 — 배틀에 1번 제한', r['second'])
        r = pg.evaluate("""() => {
          __rogue.newRun(['피카츄']); const m = __rogue.S.run.party[0]; __rogue.S.run.keys.z = true;
          __rogue.grantItem('피카츄Z'); __rogue.useBagItem('피카츄Z', 0);
          const enc = __rogue.makeEncounter(5); __rogue.startBattle(enc);
          const a = __rogue.act({ type: 'zmove', index: -1 });
          return a.lines;
        }""")
        check('필살피카슛' in r[1], '전용 Z — 피카츄Z 필살피카슛', r[:2])
        r = pg.evaluate("""() => {
          __rogue.newRun(['리자몽']); const m = __rogue.S.run.party[0]; __rogue.S.run.keys.z = true;
          __rogue.grantItem('이브이Z'); const msg = __rogue.useBagItem('이브이Z', 0);
          return { msg, item: m.item };
        }""")
        check('이브이만 쓸 수 있는' in r['msg'][0] and r['item'] is None, '남의 전용 Z크리스탈은 지니게 할 수 없음', r)
        r = pg.evaluate("""() => {
          __rogue.newRun(['리자몽']); const m = __rogue.S.run.party[0]; __rogue.S.run.keys.z = true;
          __rogue.grantItem('물Z'); __rogue.useBagItem('물Z', 0);
          const enc = __rogue.makeEncounter(5); __rogue.startBattle(enc);
          const a = __rogue.act({ type: 'zmove', index: 0 });
          return a.lines;
        }""")
        check('물 타입 기술에만' in r[0], '타입 Z크리스탈은 같은 타입 기술에만', r[0])
        r = pg.evaluate("""() => {
          __rogue.newRun(['리자몽']); const m = __rogue.S.run.party[0];
          const enc = __rogue.makeEncounter(5); __rogue.startBattle(enc);
          const a = __rogue.act({ type: 'zmove', index: 0 });
          return a.lines;
        }""")
        check('Z링이 없다' in r[0], 'Z링 없으면 Z기술 불가', r[0])

        print('\n[6] 보상·가방')
        r = pg.evaluate("""() => {
          __rogue.newRun(['리자몽']); __rogue.S.run.wave = 1;
          const r1 = __rogue.rollRewards();
          __rogue.S.run.keys.dyna = true;
          const r2 = __rogue.rollRewards();
          __rogue.S.run.keys.z = true;
          const stones = [];
          for (let i = 0; i < 200; i++) stones.push(__rogue.rollRewards());
          const withStone = stones.filter(x => x.some(y => /나이트/.test(y))).length;
          return { r1, r2, withStone };
        }""")
        check(r['r1'][0] == '다이맥스밴드', '첫 보상에 다이맥스밴드 우선', r['r1'])
        check(r['r2'][0] == 'Z링', '다음 보상에 Z링 우선', r['r2'])
        check(70 <= r['withStone'] <= 130, '파티 메가스톤 보상 비율 약 50%', r['withStone'])
        r = pg.evaluate("""() => {
          __rogue.newRun(['아쿠스타']);
          __rogue.grantItem('물테라피스'); const a = __rogue.useBagItem('물테라피스', 0);
          __rogue.grantItem('다이버섯'); const b = __rogue.useBagItem('다이버섯', 0);
          __rogue.grantItem('다이맥스밴드'); const c = __rogue.useBagItem('다이맥스밴드');
          __rogue.grantItem('Z링'); const d = __rogue.useBagItem('Z링');
          __rogue.grantItem('메가스톤상자'); const e = __rogue.useBagItem('메가스톤상자');
          const m = __rogue.S.run.party[0];
          return { tera: m.teraType, gmax: m.gmax, keys: __rogue.S.run.keys, lines: [a[0], b[0], c[0], d[0], e[0]] };
        }""")
        check(r['tera'] == '물' and r['keys']['dyna'] and r['keys']['z'], '가방 — 테라피스·밴드·Z링 사용', r)
        check('아쿠스타나이트' in r['lines'][-1], '가방 — 메가스톤상자에서 파티 스톤', r['lines'][-1])
        r = pg.evaluate("""() => {
          __rogue.newRun(['리자몽']); const m = __rogue.S.run.party[0];
          __rogue.grantItem('리자몽나이트Y'); __rogue.useBagItem('리자몽나이트Y', 0);
          return { item: m.item };
        }""")
        check(r['item'] == '리자몽나이트Y', '가방 — 메가스톤 지니게 하기', r)

        # ------------------------------------------------------------ ③ 화면
        print('\n[7] 화면 — 기믹 버튼·숫자 키·Z 패널')
        pg.evaluate("""() => {
          __rogue.newRun(['리자몽']); const m = __rogue.S.run.party[0];
          __rogue.S.run.keys = { dyna: true, tera: true, z: true };
          __rogue.grantItem('불꽃Z'); __rogue.useBagItem('불꽃Z', 0);
          const enc = __rogue.makeEncounter(5); __rogue.startBattle(enc); __rogue.go('battle');
        }""")
        acts = pg.evaluate("""() => [...document.querySelectorAll('#battle-actions [data-act]')].map(b => ({ a: b.getAttribute('data-act'), k: b.getAttribute('data-k'), l: b.getAttribute('aria-label') }))""")
        by = {x['a']: x for x in acts}
        check('dynamax' in by and by['dynamax']['k'] == '7' and '다이맥스' in by['dynamax']['l'], '다이맥스 버튼 — aria-label·숫자 7', by.get('dynamax'))
        check('tera' in by and by['tera']['k'] == '8' and '테라스탈' in by['tera']['l'], '테라스탈 버튼 — aria-label·숫자 8', by.get('tera'))
        check('z-open' in by and by['z-open']['k'] == '9' and 'Z기술' in by['z-open']['l'], 'Z기술 버튼 — aria-label·숫자 9', by.get('z-open'))
        check(by.get('run', {}).get('k') is None and not any(x['k'] == '7' and x['a'] == 'run' for x in acts), '도망 버튼이 숫자 7을 가로채지 않음', by.get('run'))
        pg.keyboard.press('7')
        pg.wait_for_timeout(150)
        r = pg.evaluate("() => ({ dyna: __rogue.S.run.party[0].dynaOn, screen: __rogue.S.screen })")
        check(r['dyna'] is True, '숫자 키 7 = 다이맥스', r)
        pg.keyboard.press('8')
        pg.wait_for_timeout(150)
        r = pg.evaluate("() => ({ tera: __rogue.S.run.party[0].teraOn, type: __rogue.S.run.party[0].teraType })")
        check(r['tera'] is True, '숫자 키 8 = 테라스탈', r)
        pg.click('[data-act="z-open"]')
        pg.wait_for_timeout(150)
        r = pg.evaluate("""() => ({ hidden: document.getElementById('z-box').hidden,
            labels: [...document.querySelectorAll('#z-box button')].map(b => b.getAttribute('aria-label')),
            live: document.getElementById('announce').getAttribute('aria-live') })""")
        check(r['hidden'] is False and any(x and '다이내믹풀플레임' in x for x in r['labels']), 'Z 패널 — 기반 기술 목록·효과 낭독', r['labels'])
        check(r['live'] == 'polite', '전투 낭독 영역 aria-live=polite', r['live'])
        pg.click('[data-act="z-close"]')
        pg.wait_for_timeout(100)
        check(pg.evaluate("() => document.getElementById('z-box').hidden") is True, 'Z 패널 취소', None)
        r = pg.evaluate("""() => { const el = document.getElementById('battle-actions'); return { w: el.scrollWidth, cw: document.getElementById('scr-battle').clientWidth }; }""")
        check(r['w'] <= r['cw'] + 2, '390px 배틀 화면 가로 넘침 없음', r)
        pg.set_viewport_size({'width': 320, 'height': 640})
        pg.wait_for_timeout(150)
        r = pg.evaluate("""() => { const el = document.getElementById('battle-actions'); return { w: el.scrollWidth, cw: document.getElementById('scr-battle').clientWidth }; }""")
        check(r['w'] <= r['cw'] + 2, '320px 배틀 화면 가로 넘침 없음', r)
        pg.set_viewport_size({'width': 390, 'height': 844})

        print('\n[8] axe WCAG — 기믹 버튼이 있는 배틀 화면')
        axe = '/workspace/work_tmp/kart/axe.min.js'
        if os.path.isfile(axe):
            pg.add_script_tag(path=axe)
            run_axe = "async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});return r.violations.map(v=>v.id+':'+v.nodes.length);}"
            v = pg.evaluate(run_axe)
            check(v == [], '배틀(다이맥스·테라·Z 버튼) axe WCAG 위반 0건', v)
            pg.evaluate("() => { __rogue.go('map'); }")
            pg.wait_for_timeout(150)
            v = pg.evaluate(run_axe)
            check(v == [], '모험 화면(기믹 상태) axe WCAG 위반 0건', v)
            pg.evaluate("() => { const m = __rogue.S.run.party[0]; __rogue.S.run.keys.z = true; const enc = __rogue.makeEncounter(5); __rogue.startBattle(enc); __rogue.go('battle'); }")
            pg.wait_for_timeout(150)
            v = pg.evaluate(run_axe)
            check(v == [], 'Z 패널 닫힌 배틀 axe WCAG 위반 0건', v)
        else:
            print('  --   axe-core 없음')

        print('\n[9] 콘솔·페이지 오류')
        check(errs == [], '콘솔/페이지 오류 0건', errs[:4])
        b.close()

    print('\n결과: %d개 검사, 실패 %d개' % (checks[0], len(fails)))
    if fails:
        print('실패:', fails)
        raise SystemExit(1)


if __name__ == '__main__':
    main()
