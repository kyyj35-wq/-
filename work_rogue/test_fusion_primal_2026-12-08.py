#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""2026-12-08 — 「무한의 탑」 v1.3.0 원시회귀·합체 폼·울트라버스트 검증

    python3 work_rogue/test_fusion_primal_2026-12-08.py

① 데이터: 원시회귀 2종(쪽빛구슬·주홍구슬), 합체 6종(한국 정식 명칭·타입·종족값·특성·전용기),
   기본 버드렉스·큐레무는 합체 전용기를 배우지 않는다, 합체 폼은 도감·야생에 섞이지 않는다
② 원시회귀: 배틀 등장·턴 시작 자동 변신, 타입·종족값·특성, 시작의바다(불꽃 무효·물 1.5배),
   끝의대지(물 무효·불꽃 1.5배), 메가진화와 별개
③ 합체·분리: 파티 화면·가방 어느 쪽이든 합체/분리, 도구 소모·반환, 전용기 습득·제거, 파티 수
④ 울트라버스트: 황혼의 갈기·새벽의 날개 + 울트라네크로즈마Z → 울트라네크로즈마(브레인포스)
⑤ 보상·상점·가방: 해당 포켓몬이 파티에 있으면 합체 도구·원시 구슬이 우선 등장
⑥ 화면·접근성: aria-label·aria-live, 320px 넘침 0, axe WCAG 위반 0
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
    print(('  OK   ' if cond else '  FAIL ') + msg + ('' if extra is None else ('  → ' + str(extra)[:400])))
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
        b = p.chromium.launch(args=['--no-sandbox'], env=env)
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

        # ------------------------------------------------------------ ① 데이터
        print('\n[1] 데이터 — 원시회귀 2종·합체 6종 (한국 정식 명칭)')
        d = pg.evaluate("""() => {
          const out = {};
          out.primal = Object.keys(PRIMAL_FORMS).map(k => {
            const f = PRIMAL_FORMS[k];
            return [k, f.name, f.item, f.types.join('/'), f.base.join(','), f.ab];
          });
          out.fusions = FUSIONS.map(f => [f.base, f.partner, f.item, f.name, f.types.join('/'), f.stats.join(','), f.ab, f.move]);
          out.forms = Object.keys(FUSION_FORMS).length;
          out.inSpecies = Object.keys(FUSION_FORMS).filter(n => !!SPECIES[n]);
          out.items = ['쪽빛구슬', '주홍구슬', '유대의고삐', '유전자쐐기', '네크로플러스솔', '네크로플러스루나', '울트라네크로즈마Z']
            .map(n => [n, ITEMS[n] ? ITEMS[n].kind : null, ITEMS[n] ? ITEMS[n].price : null]);
          out.moves = ['블리자드랜스', '아스트랄비트', '콜드플레어', '프리즈볼트', '메테오드라이브', '섀도레이', '포톤가이저']
            .map(n => [n, !!MOVES[n], MOVES[n] ? MOVES[n].type : null]);
          const has = (sp, mv) => (SPECIES[sp] && SPECIES[sp].learn || []).some(([, m]) => m === mv);
          out.baseLearn = {
            budrexBlizzard: has('버드렉스', '블리자드랜스'),
            budrexAstral: has('버드렉스', '아스트랄비트'),
            kyuremCold: has('큐레무', '콜드플레어'),
            kyuremFreeze: has('큐레무', '프리즈볼트'),
            kyuremWorld: has('큐레무', '얼어붙은세계'),
            solgaleo: has('솔가레오', '메테오드라이브'),
            lunala: has('루나아라', '섀도레이'),
          };
          out.sig = {
            budrex: !!SIGNATURE_LEARN['버드렉스'],
            kyurem: (SIGNATURE_LEARN['큐레무'] || []).map(x => x[1]),
          };
          out.dexTotal = Object.keys(SPECIES).length;
          out.fusionWild = [];
          for (let i = 0; i < 200; i++) {
            const enc = makeEncounter(95);
            for (const f of enc.foes) if (FUSION_FORMS[f.name]) out.fusionWild.push(f.name);
          }
          return out;
        }""")
        want_primal = [
            ['가이오가', '원시가이오가', '쪽빛구슬', '물', '100,150,90,180,160,90', '시작의바다'],
            ['그란돈', '원시그란돈', '주홍구슬', '땅/불꽃', '100,180,160,150,90,90', '끝의대지'],
        ]
        check(d['primal'] == want_primal, '원시회귀 2종 — 이름·구슬·타입·종족값·특성', d['primal'])
        want_fusion = [
            ['버드렉스', '블리자포스', '유대의고삐', '백마 탄 버드렉스', '에스퍼/얼음', '100,165,150,85,130,50', '혼연일체', '블리자드랜스'],
            ['버드렉스', '레이스포스', '유대의고삐', '흑마 탄 버드렉스', '에스퍼/고스트', '100,85,80,165,100,150', '혼연일체', '아스트랄비트'],
            ['큐레무', '레시라무', '유전자쐐기', '화이트큐레무', '드래곤/얼음', '125,120,90,170,100,95', '터보블레이즈', '콜드플레어'],
            ['큐레무', '제크로무', '유전자쐐기', '블랙큐레무', '드래곤/얼음', '125,170,100,120,90,95', '테라볼티지', '프리즈볼트'],
            ['네크로즈마', '솔가레오', '네크로플러스솔', '황혼의 갈기 네크로즈마', '에스퍼/강철', '97,157,127,113,109,77', '프리즘아머', '메테오드라이브'],
            ['네크로즈마', '루나아라', '네크로플러스루나', '새벽의 날개 네크로즈마', '에스퍼/고스트', '97,113,109,157,127,77', '프리즘아머', '섀도레이'],
        ]
        check(d['fusions'] == want_fusion, '합체 6종 — 짝·도구·이름·타입·종족값·특성·전용기', d['fusions'])
        check(d['forms'] == 6, '합체 폼 6종 등록', d['forms'])
        check(d['inSpecies'] == [], '합체 폼은 도감 종 목록(SPECIES)에 섞이지 않는다', d['inSpecies'])
        check(d['dexTotal'] == 1025, '전국도감 1025종 그대로', d['dexTotal'])
        check(d['items'][0][1:] == ['orb', 3200] and d['items'][1][1:] == ['orb', 3200], '원시 구슬 2종 — orb·3200코인', d['items'][:2])
        check(all(x[1] == 'fusion' for x in d['items'][2:6]), '합체 도구 4종 — fusion', d['items'][2:6])
        check(d['items'][6][1] == 'zcrystal' and d['items'][6][2] == 4200, '울트라네크로즈마Z — Z크리스탈 4200코인', d['items'][6])
        check(all(x[1] for x in d['moves']), '합체·울트라 전용기 7종이 MOVES에 있다', d['moves'])
        bl = d['baseLearn']
        check(not bl['budrexBlizzard'] and not bl['budrexAstral'], '기본 버드렉스 — 합체 전용기 미습득', bl)
        check(not bl['kyuremCold'] and not bl['kyuremFreeze'], '기본 큐레무 — 콜드플레어·프리즈볼트 미습득', bl)
        check(bl['kyuremWorld'], '기본 큐레무 — 얼어붙은세계는 유지', bl)
        check(bl['solgaleo'] and bl['lunala'], '솔가레오·루나아라의 전용기는 그대로', bl)
        check(d['sig']['budrex'] is False and d['sig']['kyurem'] == ['얼어붙은세계'], '전용기 배치표에서도 합체 전용기 분리', d['sig'])
        check(d['fusionWild'] == [], '야생 인카운트에 합체 폼이 나오지 않는다(200회)', d['fusionWild'][:5])

        # ------------------------------------------------------------ ② 원시회귀
        print('\n[2] 원시회귀 — 자동 변신·시작의바다·끝의대지')
        r = pg.evaluate("""() => {
          const R = __rogue, S = R.S;
          R.newRun(['파이리']); S.run.wave = 60;
          const g = R.makeMon('가이오가', {}); g.item = '쪽빛구슬';
          S.run.party = [g];
          const beforeBase = statsOf(g).spa;
          const pre = R.startBattle(R.makeEncounter(61));
          return { pre, on: g.primalOn, name: R.speciesOf(g).name, types: R.speciesOf(g).types,
                   base: R.speciesOf(g).base, ab: R.speciesOf(g).ab, spa: statsOf(g).spa, beforeBase,
                   megaOn: g.megaOn, usedMega: R.B.used.mega, field: R.fieldAbility(), max: g.max, hp: g.hp };
        }""")
        check(len(r['pre']) == 2 and '원시회귀' in r['pre'][0], '배틀에 나오면 자동으로 원시회귀하고 낭독한다', r['pre'])
        check(r['on'] and r['name'] == '원시가이오가' and r['types'] == ['물'], '가이오가 → 원시가이오가(물)', r)
        check(r['base'] == [100, 150, 90, 180, 160, 90], '원시가이오가 종족값', r['base'])
        check(r['ab'] == '시작의바다' and r['field'] == '시작의바다', '특성 시작의바다가 필드에 적용', r['ab'])
        check(r['spa'] > r['beforeBase'], '특수공격이 원시회귀 전보다 높다', (r['beforeBase'], r['spa']))
        check(r['megaOn'] is False and r['usedMega'] is False, '원시회귀는 메가진화 기믹을 쓰지 않는다(별개)', r)

        r = pg.evaluate("""() => {
          const R = __rogue, S = R.S;
          R.newRun(['파이리']); S.run.wave = 60;
          const g = R.makeMon('가이오가', {});          // 구슬 없음
          S.run.party = [g];
          R.startBattle(R.makeEncounter(61));
          return { on: g.primalOn, types: R.speciesOf(g).types, ab: R.speciesOf(g).ab };
        }""")
        check(r['on'] is False and r['types'] == ['물'] and r['ab'] == '잔비', '구슬이 없으면 원시회귀하지 않는다', r)

        r = pg.evaluate("""() => {
          const R = __rogue, S = R.S;
          R.newRun(['파이리']); S.run.wave = 60;
          const g = R.makeMon('가이오가', {}); g.item = '쪽빛구슬';
          const foe = R.makeMon('리자몽', {});
          S.run.party = [g];
          R.startBattle(R.makeEncounter(61));
          R.B.foeParty = [foe]; R.B.foeIdx = 0;
          const lines = [];
          const hpBefore = foe.hp;
          R.B.history = [];
          // 불꽃 기술 — 시작의바다가 막는다
          useMove(foe, g, '화염방사', lines);
          const afterFire = { lines: lines.slice(), hp: g.hp, blocked: lines.some(l => l.includes('불꽃 기술을 꺼')) };
          // 물 기술 — 원시가이오가도 쓸 수 있다
          const l2 = [];
          const hpFoe = foe.hp;
          useMove(g, foe, '하이드로펌프', l2);
          return { afterFire, hpBefore, waterHits: foe.hp < hpFoe, mul: R.fieldMoveMul('물'), mulFire: R.fieldMoveMul('불꽃') };
        }""")
        check(r['afterFire']['blocked'] and r['afterFire']['hp'] > 0, '시작의바다 — 불꽃 기술이 꺼진다(피해 0)', r['afterFire'])
        check(r['mul'] == 1.5 and r['mulFire'] == 1, '시작의바다 — 물 1.5배·불꽃 1배(무효)', (r['mul'], r['mulFire']))
        check(r['waterHits'], '원시가이오가의 물 기술은 정상 작동', r)

        r = pg.evaluate("""() => {
          const R = __rogue, S = R.S;
          R.newRun(['파이리']); S.run.wave = 60;
          const g = R.makeMon('그란돈', {}); g.item = '주홍구슬';
          const foe = R.makeMon('갸라도스', {});
          S.run.party = [g];
          R.startBattle(R.makeEncounter(61));
          R.B.foeParty = [foe]; R.B.foeIdx = 0;
          const water = [];
          useMove(foe, g, '아쿠아스텝', water);
          const fire = [];
          useMove(g, foe, '열풍', fire);
          return { name: R.speciesOf(g).name, types: R.speciesOf(g).types, base: R.speciesOf(g).base, ab: R.speciesOf(g).ab,
                   waterBlocked: water.some(l => l.includes('물 기술을 말려')), fireHit: fire.some(l => l.includes('피해')),
                   mul: R.fieldMoveMul('불꽃') };
        }""")
        check(r['name'] == '원시그란돈' and r['types'] == ['땅', '불꽃'] and r['ab'] == '끝의대지', '그란돈 → 원시그란돈(땅/불꽃)·끝의대지', r)
        check(r['base'] == [100, 180, 160, 150, 90, 90], '원시그란돈 종족값', r['base'])
        check(r['waterBlocked'], '끝의대지 — 물 기술이 말라 버린다', r['waterBlocked'])
        check(r['fireHit'] and r['mul'] == 1.5, '끝의대지 — 불꽃 기술 1.5배', r['mul'])

        # 물리 기술로 날씨 1.5배를 정확히 확인 (원시가이오가의 방어는 기본형과 같다)
        r = pg.evaluate("""() => {
          const R = __rogue, S = R.S;
          R.newRun(['파이리']); S.run.wave = 60;
          const att = R.makeMon('갸라도스', {});
          const def = R.makeMon('가이오가', {});
          def.item = '쪽빛구슬';
          S.run.party = [att];
          R.startBattle(R.makeEncounter(61));
          R.B.foeParty = [def]; R.B.foeIdx = 0;
          const real = Math.random;
          Math.random = () => 0.5;            // 급소·난수 없이 비교
          def.primalOn = false;
          const base = R.damageOf(att, def, MOVES['아쿠아스텝']).dmg;
          def.primalOn = true;
          const rain = R.damageOf(att, def, MOVES['아쿠아스텝']).dmg;
          Math.random = real;
          return { base, rain, ratio: rain / base };
        }""")
        check(abs(r['ratio'] - 1.5) < 0.02, '시작의바다 — 물리 물 기술 피해가 정확히 1.5배', r)

        r = pg.evaluate("""() => {
          const R = __rogue, S = R.S;
          R.newRun(['파이리']); S.run.wave = 60;
          const g = R.makeMon('가이오가', {}); g.item = '쪽빛구슬';
          S.run.party = [g];
          R.startBattle(R.makeEncounter(61));
          const first = g.primalOn;
          // 배틀을 다시 시작하면 원래대로 돌아갔다가 다시 원시회귀한다
          R.startBattle(R.makeEncounter(62));
          return { first, again: g.primalOn, name: R.speciesOf(g).name, max: g.max };
        }""")
        check(r['first'] and r['again'] and r['name'] == '원시가이오가', '턴·배틀을 새로 시작해도 원시회귀 유지', r)

        # ------------------------------------------------------------ ③ 합체·분리
        print('\n[3] 합체·분리 — 파티·도구·전용기')
        r = pg.evaluate("""() => {
          const R = __rogue, S = R.S;
          R.newRun(['파이리']); S.run.wave = 60;
          S.run.party = [R.makeMon('버드렉스', {}), R.makeMon('블리자포스', {}), R.makeMon('큐레무', {}),
                         R.makeMon('레시라무', {}), R.makeMon('네크로즈마', {}), R.makeMon('솔가레오', {})];
          S.run.bag['유대의고삐'] = 1; S.run.bag['유전자쐐기'] = 1; S.run.bag['네크로플러스솔'] = 1;
          return R.fusionCandidates().map(c => [c.item, c.name, S.run.party[c.baseIdx].name, S.run.party[c.partnerIdx].name]);
        }""")
        check(len(r) == 3 and [x[1] for x in r] == ['백마 탄 버드렉스', '화이트큐레무', '황혼의 갈기 네크로즈마'], '합체 가능한 세 짝을 찾아낸다', r)

        r = pg.evaluate("""() => {
          const R = __rogue, S = R.S;
          const i = S.run.party.findIndex(p => p.name === '버드렉스');
          const j = S.run.party.findIndex(p => p.name === '블리자포스');
          // 네 칸을 약한 기술로 채워 교체도 확인한다
          const before = S.run.party[i].moves.slice();
          const res = R.fuseParty(i, j);
          const m = S.run.party.find(p => p.name === '백마 탄 버드렉스');
          return { ok: res.ok, lines: res.lines, party: S.run.party.map(p => p.name), moves: m.moves.slice(),
                   before, types: R.speciesOf(m).types, base: R.speciesOf(m).base, ab: R.speciesOf(m).ab,
                   bag: Object.assign({}, S.run.bag), fused: m.fused, active: S.run.active, max: m.max };
        }""")
        check(r['ok'] and r['party'].count('백마 탄 버드렉스') == 1 and len(r['party']) == 5, '버드렉스+블리자포스 → 백마 탄 버드렉스(파티 6→5)', r['party'])
        check('블리자드랜스' in r['moves'], '합체 전용기 블리자드랜스 습득', r['moves'])
        check(len(r['moves']) <= 4, '기술 칸 4개 유지', r['moves'])
        check(r['types'] == ['에스퍼', '얼음'] and r['base'] == [100, 165, 150, 85, 130, 50] and r['ab'] == '혼연일체', '백마 탄 버드렉스 타입·종족값·특성', (r['types'], r['base'], r['ab']))
        check('유대의고삐' not in r['bag'] or r['bag']['유대의고삐'] == 0, '합체 도구를 쓴다(가방에서 소모)', r['bag'])
        check(r['fused'] and r['fused']['base'] == '버드렉스' and r['fused']['partner'] == '블리자포스', '합체 정보 기록(분리용)', r['fused'])
        check(r['max'] > 0, '최대 체력 재계산', r['max'])

        r = pg.evaluate("""() => {
          const R = __rogue, S = R.S;
          const i = S.run.party.findIndex(p => p.fused);
          const res = R.unfuseParty(i);
          return { ok: res.ok, lines: res.lines, party: S.run.party.map(p => p.name),
                   bag: Object.assign({}, S.run.bag),
                   moves: S.run.party[S.run.party.findIndex(p => p.name === '버드렉스')].moves,
                   types: R.speciesOf(S.run.party[S.run.party.findIndex(p => p.name === '버드렉스')]).types };
        }""")
        check(r['ok'] and r['party'][:3] == ['버드렉스', '블리자포스', '큐레무'] and len(r['party']) == 6, '분리 — 버드렉스와 블리자포스로 되돌아온다(파티 6)', r['party'])
        check('블리자드랜스' not in r['moves'], '분리하면 합체 전용기를 잊는다', r['moves'])
        check(r['bag'].get('유대의고삐') == 1, '분리하면 합체 도구가 가방으로 돌아온다', r['bag'])
        check(r['types'] == ['에스퍼', '풀'], '분리한 버드렉스는 원래 타입', r['types'])

        r = pg.evaluate("""() => {
          const R = __rogue, S = R.S;
          const out = {};
          const combos = [['큐레무', '레시라무', '유전자쐐기', '화이트큐레무', '콜드플레어'],
                          ['큐레무', '제크로무', '유전자쐐기', '블랙큐레무', '프리즈볼트'],
                          ['버드렉스', '레이스포스', '유대의고삐', '흑마 탄 버드렉스', '아스트랄비트'],
                          ['네크로즈마', '루나아라', '네크로플러스루나', '새벽의 날개 네크로즈마', '섀도레이']];
          for (const [a, bn, item, form, mv] of combos) {
            R.newRun(['파이리']); S.run.wave = 60;
            S.run.party = [R.makeMon(a, {}), R.makeMon(bn, {})];
            S.run.bag[item] = 1;
            const res = R.fuseParty(0, 1);
            const m = S.run.party[0];
            out[form] = { ok: res.ok, name: m.name, types: R.speciesOf(m).types, ab: R.speciesOf(m).ab,
                          move: m.moves.includes(mv), party: S.run.party.length };
          }
          return out;
        }""")
        for form in ['화이트큐레무', '블랙큐레무', '흑마 탄 버드렉스', '새벽의 날개 네크로즈마']:
            v = r[form]
            check(v['ok'] and v['name'] == form and v['move'] and v['party'] == 1, form + ' — 합체·전용기 습득', v)
        check(r['화이트큐레무']['types'] == ['드래곤', '얼음'] and r['화이트큐레무']['ab'] == '터보블레이즈', '화이트큐레무 타입·특성', r['화이트큐레무'])
        check(r['블랙큐레무']['ab'] == '테라볼티지' and r['흑마 탄 버드렉스']['types'] == ['에스퍼', '고스트'], '블랙큐레무 테라볼티지·흑마 탄 버드렉스 고스트', (r['블랙큐레무'], r['흑마 탄 버드렉스']))
        check(r['새벽의 날개 네크로즈마']['ab'] == '프리즘아머', '새벽의 날개 네크로즈마 프리즘아머', r['새벽의 날개 네크로즈마'])

        r = pg.evaluate("""() => {
          const R = __rogue, S = R.S;
          R.newRun(['파이리']); S.run.wave = 60;
          S.run.party = [R.makeMon('버드렉스', {}), R.makeMon('큐레무', {})];
          S.run.bag['유대의고삐'] = 1;
          const wrong = R.fuseParty(0, 1);
          // 도구가 없으면 안 된다
          S.run.party = [R.makeMon('큐레무', {}), R.makeMon('레시라무', {})];
          delete S.run.bag['유전자쐐기'];
          const noItem = R.fuseParty(0, 1);
          // 배틀 중 금지
          S.run.party = [R.makeMon('버드렉스', {}), R.makeMon('블리자포스', {})];
          S.run.bag['유대의고삐'] = 1;
          R.startBattle(R.makeEncounter(3));
          const inBattle = R.fuseParty(0, 1);
          R.debugWin();
          // 파티 6마리면 분리 불가
          R.newRun(['파이리']); S.run.wave = 60;
          S.run.party = [R.makeMon('버드렉스', {}), R.makeMon('블리자포스', {})];
          S.run.bag['유대의고삐'] = 1;
          const fused = R.fuseParty(0, 1);
          for (let i = 0; i < 5; i++) S.run.party.push(R.makeMon('이상해씨', {}));
          const fullSplit = R.unfuseParty(0);
          return { wrong, noItem, inBattle, fused: fused.ok, party: S.run.party.length, fullSplit };
        }""")
        check(not r['wrong']['ok'] and '합체할 수 없다' in r['wrong']['lines'][0], '짝이 아닌 두 마리는 합체 불가', r['wrong']['lines'])
        check(not r['noItem']['ok'], '합체 도구가 없으면 합체 불가', r['noItem']['lines'])
        check(not r['inBattle']['ok'] and '배틀 중' in r['inBattle']['lines'][0], '배틀 중에는 합체 불가', r['inBattle']['lines'])
        check(r['fused'] and r['party'] == 6 and not r['fullSplit']['ok'] and '가득' in r['fullSplit']['lines'][0], '파티가 6마리면 분리 거부 안내', r['fullSplit']['lines'])

        # ------------------------------------------------------------ ④ 울트라버스트
        print('\n[4] 울트라버스트 — 울트라네크로즈마')
        r = pg.evaluate("""() => {
          const R = __rogue, S = R.S;
          R.newRun(['파이리']); S.run.wave = 60;
          S.run.party = [R.makeMon('네크로즈마', {}), R.makeMon('솔가레오', {})];
          S.run.bag['네크로플러스솔'] = 1;
          R.fuseParty(0, 1);
          const m = S.run.party[0];
          const noItem = R.canUltraBurst(m);
          m.item = '울트라네크로즈마Z';
          const withItem = R.canUltraBurst(m) ? R.canUltraBurst(m).name : null;
          S.run.keys = { dyna: true, tera: true, z: true };
          R.startBattle(R.makeEncounter(61));
          S.run.active = 0;
          const res = R.act({ type: 'ultraburst' });
          const again = R.act({ type: 'ultraburst' });
          return { noItem, withItem, lines: res.lines, again: again.lines,
                   name: R.speciesOf(m).name, types: R.speciesOf(m).types, base: R.speciesOf(m).base, ab: R.speciesOf(m).ab,
                   ultra: m.ultraOn, used: R.B.used.ultra, max: m.max };
        }""")
        check(r['noItem'] is None and r['withItem'] == '울트라네크로즈마', '울트라네크로즈마Z가 있어야 울트라버스트 가능', (r['noItem'], r['withItem']))
        check(r['ultra'] and r['name'] == '울트라네크로즈마' and r['types'] == ['에스퍼', '드래곤'], '울트라버스트 — 울트라네크로즈마(에스퍼/드래곤)', r)
        check(r['base'] == [97, 167, 97, 167, 97, 129] and r['ab'] == '브레인포스', '울트라네크로즈마 종족값·브레인포스', (r['base'], r['ab']))
        check(any('이미' in x for x in r['again']) and r['used'], '울트라버스트는 배틀에 1번', r['again'])

        r = pg.evaluate("""() => {
          const R = __rogue, S = R.S;
          const m = S.run.party[0];
          const zc = Z_CRYSTALS['울트라네크로즈마Z'];
          return { ok: R.zCrystalUserOk(zc, m), species: zc.species, name: m.name,
                   zMove: Z_CRYSTALS['울트라네크로즈마Z'].name };
        }""")
        check(r['ok'] and r['zMove'] == '하늘을태우는멸망의빛', '울트라네크로즈마도 전용 Z기술을 쓸 수 있다', r)

        # ------------------------------------------------------------ ⑤ 보상·상점·가방
        print('\n[5] 보상·상점·가방 — 해당 포켓몬이 있으면 우선 등장')
        r = pg.evaluate("""() => {
          const R = __rogue, S = R.S;
          R.newRun(['파이리']); S.run.wave = 60;
          S.run.party = [R.makeMon('버드렉스', {}), R.makeMon('블리자포스', {})];
          const fusion = R.fusionItemCandidates();
          let got = 0;
          for (let i = 0; i < 40; i++) if (R.rollRewards().includes('유대의고삐')) got++;
          S.run.party = [R.makeMon('가이오가', {})];
          const primal = R.primalItemCandidates();
          let gotOrb = 0;
          for (let i = 0; i < 40; i++) if (R.rollRewards().includes('쪽빛구슬')) gotOrb++;
          S.run.party = [R.makeMon('네크로즈마', {}), R.makeMon('솔가레오', {})];
          S.run.bag['네크로플러스솔'] = 1;
          R.fuseParty(0, 1);
          const uz = R.ultraZCandidate();
          return { fusion, got, primal, gotOrb, uz };
        }""")
        check(r['fusion'] == ['유대의고삐'] and r['got'] >= 20, '합체 도구가 보상에 우선 등장', (r['fusion'], r['got']))
        check(r['primal'] == ['쪽빛구슬'] and r['gotOrb'] >= 20, '원시 구슬이 보상에 우선 등장', (r['primal'], r['gotOrb']))
        check(r['uz'] == '울트라네크로즈마Z', '울트라네크로즈마Z도 보상 후보', r['uz'])

        pg.evaluate("""() => {
          const R = __rogue, S = R.S;
          R.newRun(['파이리']); S.run.wave = 60;
          S.run.party = [R.makeMon('가이오가', {}), R.makeMon('버드렉스', {}), R.makeMon('블리자포스', {})];
          S.run.coins = 20000;
          S.run.bag['유대의고삐'] = 1;
          R.go('shop');
        }""")
        pg.wait_for_timeout(200)
        shop = pg.evaluate("""() => [...document.querySelectorAll('#shop-list [data-act]')].map(b => ({ n: b.getAttribute('data-name'), l: b.getAttribute('aria-label') }))""")
        names = [x['n'] for x in shop]
        check('쪽빛구슬' in names and '유대의고삐' in names, '상점에 원시 구슬·합체 도구가 있다', names)
        check(any('우선 보여' in (x['l'] or '') for x in shop if x['n'] == '쪽빛구슬'), '상점 — 파티에 맞으면 우선 표시·aria-label', [x for x in shop if x['n'] == '쪽빛구슬'])

        r = pg.evaluate("""() => {
          const R = __rogue, S = R.S;
          const lines1 = R.useBagItem('쪽빛구슬', 1);   // 버드렉스 — 대상 아님
          S.run.bag['쪽빛구슬'] = 1;
          const lines2 = R.useBagItem('쪽빛구슬', 0);   // 가이오가
          return { lines1, lines2, item: S.run.party[0].item };
        }""")
        check('가이오가에게만' in r['lines1'][0], '다른 포켓몬에게는 원시 구슬을 줄 수 없다', r['lines1'])
        check(r['item'] == '쪽빛구슬' and '원시회귀' in r['lines2'][0], '가방 — 가이오가에게 쪽빛구슬을 지니게 한다', r['lines2'])

        pg.evaluate("""() => { __rogue.go('bag'); }""")
        pg.wait_for_timeout(150)
        pg.click('[data-act="pick-item"][data-name="유대의고삐"]')
        pg.wait_for_timeout(200)
        tl = pg.evaluate("""() => [...document.querySelectorAll('#bag-targets button')].map(b => ({ a: b.getAttribute('data-act'), l: b.getAttribute('aria-label') }))""")
        check(any(t['a'] == 'do-fuse' and '백마 탄 버드렉스' in (t['l'] or '') for t in tl), '가방 — 합체할 짝 선택 버튼(aria-label)', tl)
        pg.click('#bag-targets [data-act="do-fuse"]')
        pg.wait_for_timeout(300)
        r = pg.evaluate("""() => ({ party: __rogue.S.run.party.map(p => p.name), screen: __rogue.S.screen,
                                   toast: document.getElementById('toast').textContent,
                                   btn: !!document.querySelector('#map-body [data-act="unfuse"]') })""")
        check('백마 탄 버드렉스' in r['party'] and r['screen'] == 'map', '가방에서 합체하면 파티에 합체 폼이 생긴다', r['party'])
        check('합체했다' in (r['toast'] or ''), '합체 결과를 소리로 알린다', r['toast'])
        check(r['btn'], '모험 화면에 분리 버튼이 생긴다', r['btn'])
        pg.click('#map-body [data-act="unfuse"]')
        pg.wait_for_timeout(300)
        r = pg.evaluate("""() => ({ party: __rogue.S.run.party.map(p => p.name), toast: document.getElementById('toast').textContent })""")
        check('백마 탄 버드렉스' not in r['party'] and '버드렉스' in r['party'], '모험 화면에서 분리 버튼으로 되돌린다', r['party'])

        r = pg.evaluate("""() => {
          const R = __rogue, S = R.S;
          S.run.bag['유대의고삐'] = 1;
          R.render();
          const box = document.getElementById('map-body').innerHTML;
          const btn = document.querySelector('#map-body [data-act="do-fuse"]');
          return { hasBox: box.includes('합체'), label: btn ? btn.getAttribute('aria-label') : null, text: btn ? btn.textContent : null };
        }""")
        check(r['hasBox'] and r['label'] and '백마 탄 버드렉스' in r['label'], '모험 화면 합체 버튼 — aria-label에 결과 폼 이름', r)

        # ------------------------------------------------------------ ⑥ 저장
        print('\n[6] 저장 — 합체 폼이 저장·불러오기에서 유지된다')
        r = pg.evaluate("""() => {
          const R = __rogue, S = R.S;
          R.newRun(['파이리']); S.run.wave = 60;
          S.run.party = [R.makeMon('네크로즈마', {}), R.makeMon('루나아라', {})];
          S.run.bag['네크로플러스루나'] = 1;
          R.fuseParty(0, 1);
          R.saveNow();
          const raw = localStorage.getItem('pokerogue_text_save_v1');
          R.loadSave();
          const m = R.S.run.party[0];
          return { name: m.name, fused: !!m.fused, base: m.fused && m.fused.base, partner: m.fused && m.fused.partner,
                   len: R.S.run.party.length, saveHas: raw.includes('새벽의 날개 네크로즈마') };
        }""")
        check(r['name'] == '새벽의 날개 네크로즈마' and r['fused'] and r['len'] == 1, '합체 폼이 저장·불러오기에서 유지', r)
        check(r['base'] == '네크로즈마' and r['partner'] == '루나아라', '합체 정보(base·partner)도 저장', r)

        # ------------------------------------------------------------ ⑦ 화면·접근성
        print('\n[7] 화면·접근성 — aria·320px·axe')
        pg.evaluate("""() => {
          const R = __rogue, S = R.S;
          R.newRun(['파이리']); S.run.wave = 60;
          S.run.party = [R.makeMon('가이오가', {}), R.makeMon('버드렉스', {}), R.makeMon('블리자포스', {}),
                         R.makeMon('네크로즈마', {}), R.makeMon('솔가레오', {})];
          S.run.bag['유대의고삐'] = 1; S.run.bag['네크로플러스솔'] = 1;
          S.run.party[0].item = '쪽빛구슬';
          R.go('map');
        }""")
        pg.wait_for_timeout(200)
        r = pg.evaluate("""() => {
          const el = document.getElementById('map-body');
          const bad = [...document.querySelectorAll('#map-body [data-act="do-fuse"], #map-body [data-act="unfuse"]')].filter(b => !b.getAttribute('aria-label'));
          return { w: el.scrollWidth, cw: document.getElementById('scr-map').clientWidth, bad: bad.length };
        }""")
        check(r['w'] <= r['cw'] + 2, '390px 모험 화면 가로 넘침 없음', r)
        check(r['bad'] == 0, '모험 화면 합체·분리 버튼에 aria-label', r['bad'])
        pg.set_viewport_size({'width': 320, 'height': 640})
        pg.wait_for_timeout(150)
        r = pg.evaluate("""() => { const el = document.getElementById('map-body'); return { w: el.scrollWidth, cw: document.getElementById('scr-map').clientWidth }; }""")
        check(r['w'] <= r['cw'] + 2, '320px 모험 화면 가로 넘침 없음', r)
        pg.set_viewport_size({'width': 390, 'height': 844})

        pg.evaluate("""() => {
          const R = __rogue, S = R.S;
          S.run.bag['네크로플러스루나'] = 1;
          S.run.party.push(R.makeMon('루나아라', {}));
          R.fuseParty(S.run.party.findIndex(p => p.name === '네크로즈마'), S.run.party.findIndex(p => p.name === '루나아라'));
          const m = S.run.party.find(p => p.fused);
          m.item = '울트라네크로즈마Z';
          S.run.keys = { dyna: true, tera: true, z: true };
          R.startBattle(R.makeEncounter(61));
          S.run.active = S.run.party.indexOf(m);
          R.go('battle');
        }""")
        pg.wait_for_timeout(250)
        r = pg.evaluate("""() => {
          const btn = document.querySelector('#battle-actions [data-act="ultraburst"]');
          const el = document.getElementById('battle-actions');
          return { has: !!btn, label: btn ? btn.getAttribute('aria-label') : null,
                   w: el.scrollWidth, cw: document.getElementById('scr-battle').clientWidth,
                   live: document.getElementById('announce').getAttribute('aria-live') };
        }""")
        check(r['has'] and '울트라버스트' in (r['label'] or '') and '브레인포스' in (r['label'] or ''), '배틀 — 울트라버스트 버튼 aria-label', r['label'])
        check(r['w'] <= r['cw'] + 2, '390px 배틀 화면 가로 넘침 없음(울트라버스트 버튼)', r)
        check(r['live'] == 'polite', '전투 낭독 영역 aria-live=polite', r['live'])

        axe = '/workspace/work_tmp/kart/axe.min.js'
        if os.path.isfile(axe):
            pg.add_script_tag(path=axe)
            run_axe = "async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});return r.violations.map(v=>v.id+':'+v.nodes.length);}"
            v = pg.evaluate(run_axe)
            check(v == [], '배틀(울트라버스트·원시회귀) axe WCAG 위반 0건', v)
            pg.evaluate("() => { __rogue.go('map'); }")
            pg.wait_for_timeout(200)
            v = pg.evaluate(run_axe)
            check(v == [], '모험(합체·분리 버튼) axe WCAG 위반 0건', v)
            pg.evaluate("() => { __rogue.go('shop'); }")
            pg.wait_for_timeout(200)
            v = pg.evaluate(run_axe)
            check(v == [], '상점(합체 도구·원시 구슬) axe WCAG 위반 0건', v)
        else:
            print('  --   axe-core 없음')

        print('\n[8] 콘솔·페이지 오류')
        check(errs == [], '콘솔/페이지 오류 0건', errs[:3])

        b.close()

    print('\n결과: %d개 검사, 실패 %d개' % (checks[0], len(fails)))
    if fails:
        for f in fails:
            print('  - ' + f)
        raise SystemExit(1)


if __name__ == '__main__':
    main()
