#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""2026-12-07 — 「무한의 탑」 1~9세대 전체 전용기 검증

    python3 work_rogue/test_signature_moves_2026-12-07.py

① 데이터: 전용기 211종 추가(총 320기술)·215종 251개 학습 연결,
   한국 정식 명칭 표본, 타입·분류·위력·명중·PP, 변화 기술 전부 fx 보유
② 진화 전 오배정 없음: 1단계·중간 진화는 최종 진화 전용기를 1레벨에 배우지 않는다
③ 학습·사용: 야생·보스·플레이어가 전용기를 실제로 들고 나온다, 진화 직후 습득
④ 배틀: 211종 전부 실행(예외 0), 대표 효과(필중 급소·3연타·절반 피해·타입 추가 등)
⑤ 화면·접근성: 기술 버튼 aria-label, 320px 넘침 0, axe WCAG 위반 0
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
        b = p.chromium.launch(args=['--no-sandbox'], env=env)
        ctx = b.new_context(viewport={'width': 390, 'height': 844})
        pg = ctx.new_page()
        errs = []
        pg.on('console', lambda m: errs.append('console:' + m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)))
        pg.goto(url)
        pg.wait_for_timeout(500)
        pg.evaluate("() => localStorage.removeItem('pokerogue_text_save_v1')")
        pg.reload()
        pg.wait_for_timeout(500)

        # ------------------------------------------------------------ ① 데이터
        print('\n[1] 데이터 — 전용기 211종·215종 연결')
        d = pg.evaluate("""() => {
          const names = Object.keys(NEW_SIGNATURE_MOVES);
          const badStat = names.filter(n => {
            const m = MOVES[n];
            if (!m) return true;
            if (!TYPES.includes(m.type)) return 'type:' + n;
            if (!['물리', '특수', '변화'].includes(m.cat)) return 'cat:' + n;
            if (m.cat !== '변화' && (!(m.pow > 0) || m.pow > 250)) return 'pow:' + n;
            if (!(m.pp > 0 && m.pp <= 40)) return 'pp:' + n;
            if (!(m.acc === null || (m.acc > 0 && m.acc <= 100))) return 'acc:' + n;
            return false;
          });
          const badLink = [];
          for (const sp of Object.keys(SIGNATURE_LEARN)) {
            if (!SPECIES[sp]) badLink.push('종 ' + sp);
            for (const [lv, mv] of SIGNATURE_LEARN[sp]) {
              if (!MOVES[mv]) badLink.push('기술 ' + mv);
              if (!(lv >= 1 && lv <= 100)) badLink.push('레벨 ' + sp + ' ' + mv + ' ' + lv);
            }
          }
          const noFx = names.filter(n => MOVES[n].cat === '변화' && !MOVES[n].fx);
          const gen = {};
          for (const sp of Object.keys(SIGNATURE_LEARN)) {
            const g = (SPECIES[sp] && SPECIES[sp].gen) || 0;
            gen[g] = (gen[g] || 0) + 1;
          }
          const sample = {};
          for (const n of ['거대해머', '트릭플라워', '플레어송', '아쿠아스텝', '수류연타', '암흑강타', '거수참', '거수탄',
                           '다이맥스포', '블리자드랜스', '아스트랄비트', '카타스트로피', '엑셀브레이크', '라이트닝드라이브',
                           '블러드문', '골드러시', '비검천중파', '대검돌격', '니힐레이저', '성스러운불꽃', '자연의분노']) {
            sample[n] = MOVES[n] ? [MOVES[n].type, MOVES[n].cat, MOVES[n].pow, MOVES[n].acc, MOVES[n].pp] : null;
          }
          return {
            moves: Object.keys(MOVES).length, sig: names.length,
            species: Object.keys(SIGNATURE_LEARN).length,
            links: Object.values(SIGNATURE_LEARN).reduce((a, x) => a + x.length, 0),
            badStat, badLink, noFx, gen, sample,
          };
        }""")
        check(d['moves'] == 320, '기술 총 320종(기존 112 + 전용기 208)', d['moves'])
        check(d['sig'] == 211, '전용기 211종', d['sig'])
        # v1.3.0 — 버드렉스·큐레무의 합체 전용기(블리자드랜스·아스트랄비트·콜드플레어·프리즈볼트)는
        # 기본형이 아니라 합체 폼(FUSION_FORMS)만 배우므로 215→214종, 251→247개 연결.
        check(d['species'] == 214 and d['links'] == 247, '전용기 배치 214종·247개 연결(합체 전용기 4개는 합체 폼 전용)', (d['species'], d['links']))
        check(d['badStat'] == [], '모든 전용기 타입·분류·위력·명중·PP 정상', d['badStat'])
        check(d['badLink'] == [], '모든 매핑 종·기술·레벨이 유효', d['badLink'])
        check(d['noFx'] == [], '변화 기술 43종 모두 효과(fx) 보유', d['noFx'])
        check(all(d['gen'].get(str(g), 0) > 0 for g in range(1, 10)), '1~9세대 전부 전용기 보유(23/13/7/17/20/19/32/37/47종)', d['gen'])
        check(d['gen'].get('9', 0) >= 45, '9세대 전용기 45종 이상', d['gen'].get('9'))

        want = {
            '거대해머': ['강철', '물리', 160, 100, 5],
            '트릭플라워': ['풀', '물리', 70, None, 10],
            '플레어송': ['불꽃', '특수', 80, 100, 10],
            '아쿠아스텝': ['물', '물리', 80, 100, 10],
            '수류연타': ['물', '물리', 25, 100, 5],
            '암흑강타': ['악', '물리', 75, 100, 5],
            '거수참': ['강철', '물리', 100, 100, 5],
            '거수탄': ['강철', '물리', 100, 100, 5],
            '다이맥스포': ['드래곤', '특수', 100, 100, 5],
            '블리자드랜스': ['얼음', '물리', 120, 100, 5],
            '아스트랄비트': ['고스트', '특수', 120, 100, 5],
            '카타스트로피': ['악', '특수', 1, 90, 10],
            '엑셀브레이크': ['격투', '물리', 100, 100, 5],
            '라이트닝드라이브': ['전기', '특수', 100, 100, 5],
            '블러드문': ['노말', '특수', 140, 100, 5],
            '골드러시': ['강철', '특수', 120, 100, 5],
            '비검천중파': ['악', '물리', 65, 90, 15],
            '대검돌격': ['드래곤', '물리', 120, 100, 5],
            '니힐레이저': ['드래곤', '특수', 100, 100, 10],
            '성스러운불꽃': ['불꽃', '물리', 100, 95, 5],
            '자연의분노': ['페어리', '특수', 1, 90, 10],
        }
        bad = {k: (v, d['sample'].get(k)) for k, v in want.items() if d['sample'].get(k) != v}
        check(bad == {}, '한국 정식 명칭·수치 표본 21종 일치', bad)

        # ------------------------------------------------------------ ② 진화 전 오배정
        print('\n[2] 진화 전 포켓몬은 최종 진화 전용기를 배우지 않는다')
        pre = pg.evaluate("""() => {
          const pairs = [['나오하', '트릭플라워'], ['나로테', '트릭플라워'], ['뜨아거', '플레어송'], ['액스번', '플레어송'],
                          ['꾸왁스', '아쿠아스텝'], ['어리짱', '거대해머'], ['벼리짱', '거대해머'],
                          ['깜지곰', '블러드문'], ['모으령', '골드러시'], ['누리공', '물거품아리아'],
                          ['개구마르', '수류연타'], ['흥나숭', '드럼어택'], ['염버니', '화염볼'],
                          ['울머기', '노려맞히기'], ['치코리타', '리프블레이드']];
          return pairs.map(([sp, mv]) => [sp, mv, !!(SPECIES[sp] && SPECIES[sp].learn.some(([, m]) => m === mv))]);
        }""")
        check(all(not x[2] for x in pre), '1·중간 진화 15종의 오배정 없음', [x for x in pre if x[2]])
        ev = pg.evaluate("""() => {
          const out = {};
          for (const sp of ['마스카나', '라우드본', '웨이니발', '두드리짱', '다투곰', '타부자고']) {
            const s = SPECIES[sp];
            out[sp] = s.sig || [];
          }
          return out;
        }""")
        check(all(ev.values()), '최종 진화형은 전용기를 학습 목록(sig)에 보유', {k: v for k, v in ev.items() if not v})
        levels = pg.evaluate("""() => {
          const out = {};
          for (const sp of ['두드리짱', '마스카나', '라우드본', '웨이니발', '다투곰', '타부자고', '대검귀']) {
            out[sp] = SPECIES[sp].sig.map(m => (SPECIES[sp].learn.find(([, x]) => x === m) || [0])[0]);
          }
          return out;
        }""")
        check(all(all(1 <= lv <= 100 for lv in v) for v in levels.values()), '전용기 습득 레벨 1~100', levels)

        # ------------------------------------------------------------ ③ 학습·사용
        print('\n[3] 학습·사용 — 야생·보스·플레이어')
        r = pg.evaluate("""() => {
          __rogue.newRun(['나오하']);
          __rogue.S.run.wave = 40;
          const out = {};
          out.maskana = __rogue.makeMon('마스카나', { fixedLv: 42 }).moves;
          out.tinkaton = __rogue.makeMon('두드리짱', { fixedLv: 42 }).moves;
          out.zacian = __rogue.makeMon('자시안', { fixedLv: 55 }).moves;
          out.hooh = __rogue.makeMon('칠색조', { fixedLv: 55 }).moves;
          out.thwackey = __rogue.makeMon('고릴타', { fixedLv: 42 }).moves;
          /* 진화 직후 습득: 두드리(Lv.38) → 두드리짱 */
          const p = __rogue.makeMon('벼리짱', { fixedLv: 38 });
          __rogue.S.run.party = [p];
          const q = __rogue.evolutionQueue();
          __rogue.applyEvolution(0, '두드리짱');
          out.evo = { queue: q.map(x => x.to), name: __rogue.S.run.party[0].name, moves: __rogue.S.run.party[0].moves };
          /* 보스·야생 인카운트 */
          __rogue.S.run.wave = 55;
          const enc = __rogue.makeEncounter(55);
          out.wild = enc.foes.map(f => f.moves);
          return out;
        }""")
        check('트릭플라워' in r['maskana'], '마스카나가 트릭플라워 사용', r['maskana'])
        check('거대해머' in r['tinkaton'], '두드리짱이 거대해머 사용', r['tinkaton'])
        check('거수참' in r['zacian'], '자시안이 거수참 사용', r['zacian'])
        check('성스러운불꽃' in r['hooh'], '칠색조가 성스러운불꽃 사용', r['hooh'])
        check('드럼어택' in r['thwackey'], '고릴타가 드럼어택 사용', r['thwackey'])
        check(r['evo']['name'] == '두드리짱' and '거대해머' in r['evo']['moves'],
              '벼리짱 → 두드리짱 진화 직후 거대해머 습득', r['evo'])
        check(all(len(m) >= 1 for m in r['wild']), '야생 인카운트 기술 정상', r['wild'])

        # ------------------------------------------------------------ ④ 배틀
        print('\n[4] 배틀 — 전용기 211종 전부 실행')
        e = pg.evaluate("""() => {
          __rogue.newRun(['파이리']);
          __rogue.S.run.wave = 50;
          const bad = [];
          let n = 0;
          for (const m of Object.keys(NEW_SIGNATURE_MOVES)) {
            const att = __rogue.makeMon('리자몽', { fixedLv: 50 });
            const def = __rogue.makeMon('이상해꽃', { fixedLv: 50 });
            const lines = [];
            try { useMove(att, def, m, lines); n++; } catch (err) { bad.push('예외 ' + m + ': ' + err.message); continue; }
            if (!lines.length) bad.push('대사 없음 ' + m);
            if (MOVES[m].cat === '변화' && lines.some(l => l.includes('아무 일도'))) bad.push('효과 없음 ' + m);
            if (MOVES[m].cat !== '변화' && !lines.some(l => /피해|빗나|효과가 없다|막았다|폭발/.test(l))) bad.push('피해 없음 ' + m);
          }
          return { n, total: Object.keys(NEW_SIGNATURE_MOVES).length, bad };
        }""")
        check(e['n'] == e['total'] and e['bad'] == [], '전용기 %d종 예외·무효과 0건' % e['total'], e['bad'][:10])

        fx = pg.evaluate("""() => {
          function fight(mv, who, foe) {
            const a = __rogue.makeMon(who || '리자몽', { fixedLv: 50 });
            const b = __rogue.makeMon(foe || '이상해꽃', { fixedLv: 50 });
            const lines = [];
            useMove(a, b, mv, lines);
            return { lines, hp: b.hp, max: b.max, a, b };
          }
          const out = {};
          let hit = 0, crit = 0;
          for (let i = 0; i < 12; i++) {
            const r = fight('트릭플라워');
            if (r.lines.some(l => l.includes('피해'))) hit++;
            if (r.lines.some(l => l.includes('급소'))) crit++;
          }
          out.trick = { hit, crit };
          out.ruin = fight('카타스트로피');
          out.surging = fight('수류연타');
          out.gigaton = fight('거대해머');
          out.sketch = fight('스케치', '루브도', '리자몽');
          out.magic = fight('마법가루');
          out.forest = fight('숲의저주', '리자몽', '갸라도스');
          out.noRetreat = fight('배수의진', '대여르');
          out.nihil = fight('니힐레이저', '지가르데', '두드리짱');
          out.gmax = fight('거대해머');
          /* 분진: 분진을 뿌린 뒤 상대가 불꽃 기술을 쓰면 폭발 */
          const x = __rogue.makeMon('버터플', { fixedLv: 50 });
          const y = __rogue.makeMon('리자몽', { fixedLv: 50 });
          const l1 = []; useMove(x, y, '분진', l1);
          const l2 = []; useMove(y, x, '화염방사', l2);
          out.powder = { powder: l1, boom: l2, hp: y.hp };
          return out;
        }""")
        check(fx['trick']['hit'] == 12 and fx['trick']['crit'] == 12, '트릭플라워 12/12 필중·급소', fx['trick'])
        check(abs(fx['ruin']['hp'] - (fx['ruin']['max'] // 2)) <= 1, '카타스트로피 = 상대 HP 절반', (fx['ruin']['hp'], fx['ruin']['max']))
        check(len([l for l in fx['surging']['lines'] if '번째 명중' in l]) == 3, '수류연타 3회 명중', fx['surging']['lines'])
        check(any('피해' in l for l in fx['gigaton']['lines']), '거대해머 피해 발생', fx['gigaton']['lines'])
        check(any('베껴' in l for l in fx['sketch']['lines']), '스케치 — 상대 기술을 베낀다', fx['sketch']['lines'])
        check(any('에스퍼 타입' in l for l in fx['magic']['lines']), '마법가루 — 상대를 에스퍼 타입으로', fx['magic']['lines'])
        check(any('타입이 더해졌다' in l for l in fx['forest']['lines']), '숲의저주 — 풀 타입 추가', fx['forest']['lines'])
        check(any('모든 능력' in l for l in fx['noRetreat']['lines']), '배수의진 — 전 능력 상승', fx['noRetreat']['lines'])
        check(any('0.5' in l or '별로' in l for l in fx['nihil']['lines']), '니힐레이저 — 페어리 무효 관통(강철 반감)', fx['nihil']['lines'])
        check(any('폭발' in l for l in fx['powder']['boom']), '분진 — 불꽃 기술에 폭발', fx['powder']['boom'])

        # ------------------------------------------------------------ ⑤ 화면·접근성
        print('\n[5] 화면·접근성 — 전용기 기술 버튼·레이아웃·axe')
        pg.evaluate("""() => {
          __rogue.newRun(['나오하']);
          __rogue.S.run.wave = 30;
          __rogue.S.run.party[0] = __rogue.makeMon('마스카나', { fixedLv: 40 });
          const enc = __rogue.makeEncounter(30);
          __rogue.startBattle(enc);
          __rogue.go('battle');
        }""")
        pg.wait_for_timeout(300)
        labels = pg.eval_on_selector_all('#battle-actions button[data-act="move"]', 'e => e.map(x => x.getAttribute("aria-label"))')
        check(len(labels) >= 1 and any('트릭플라워' in (l or '') for l in labels), '기술 버튼 — 트릭플라워 aria-label', labels)
        for w, h in ((320, 640), (390, 844)):
            pg.set_viewport_size({'width': w, 'height': h})
            pg.wait_for_timeout(150)
            ov = pg.evaluate("() => ({ w: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })")
            check(ov['w'] <= ov['cw'] + 1, '%dpx 배틀 화면 가로 넘침 없음' % w, ov)
        axe = '/workspace/work_tmp/kart/axe.min.js'
        if os.path.isfile(axe):
            pg.add_script_tag(path=axe)
            v = pg.evaluate("async()=>{const r=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});return r.violations.map(x=>x.id+':'+x.nodes.length);}")
            check(v == [], '전용기 배틀 화면 axe WCAG 위반 0건', v)
        check(errs == [], '콘솔/페이지 오류 0건', errs[:5])

        b.close()

    print('\n결과: %d개 검사, 실패 %d개' % (checks[0], len(fails)))
    for f in fails:
        print('  ✗', f)
    return 1 if fails else 0


if __name__ == '__main__':
    raise SystemExit(main())
