#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""전용기 데이터 생성기 — PokeAPI 벌크 CSV + 손수 검수한 예외/효과 표.

출력: work_rogue/signature_data.js
  · MOVES[...] 추가 (이미 있는 기술은 건너뛴다)
  · SIGNATURE_LEARN = { 종: [[레벨, 기술], ...] }
"""
import csv, json, os, collections

HERE = os.path.dirname(os.path.abspath(__file__))
B = os.path.join(HERE, 'csv')
M = os.path.join(HERE, 'csv_moves')
OUT = os.path.join(HERE, 'signature_data.js')


def rows(p):
    with open(p, encoding='utf-8') as f:
        yield from csv.DictReader(f)


# ---- PokeAPI 이름/스탯 ----
moves = {int(r['id']): r for r in rows(f'{M}/moves.csv')}
ko = {int(r['move_id']): r['name'] for r in rows(f'{M}/move_names.csv') if r['local_language_id'] == '3'}
en = {int(r['move_id']): r['name'] for r in rows(f'{M}/move_names.csv') if r['local_language_id'] == '9'}
en2id = {v.replace('’', "'"): k for k, v in en.items()}
TYPE_KO = {int(r['type_id']): r['name'] for r in rows(f'{B}/type_names.csv') if r['local_language_id'] == '3'}
DEX = json.load(open(os.path.join(HERE, 'sig_union.json'), encoding='utf-8'))

# POKEDEX 진화 레벨
import re
src = open(os.path.join(HERE, 'pokedex.js'), encoding='utf-8').read()
EVO_TO = {}      # 종 -> (다음 진화, 진화 레벨)
PREV_LV = {}     # 종 -> 그 종으로 진화하는 레벨
GEN = {}         # 종 -> 세대
for m in re.finditer(r"'([^']+)':\{no:(\d+),gen:(\d+),types:\[[^\]]*\],base:\[[^\]]*\],ab:'[^']*',cost:\d+,evo:(null|\{to:'([^']+)',lv:(\d+)\})", src):
    name, gen, to, lv = m.group(1), int(m.group(3)), m.group(5), m.group(6)
    GEN[name] = gen
    if to:
        EVO_TO[name] = (to, int(lv))
        PREV_LV.setdefault(to, int(lv))
assert len(GEN) > 1000, len(GEN)

# ---- 제외: 전용기가 아닌 기술 ----
EXCLUDE = {
    '은혜갚기', '화풀이', '비밀의힘', '정신차리기',
    '와이드포스', '아이언롤러', '메테오빔', '라이징볼트', '대지의파동', '아이스스피너',
}

# ---- 손수 추가 (PokeAPI 배타성 계산에서 빠진 진짜 전용기) ----
# (영문명, [(종, 레벨)], fx)
EXTRA = [
    ('Sacred Fire',      [('칠색조', 54)], {'status': '화상', 'chance': 50}),
    ('Behemoth Blade',   [('자시안', 50)], {'crit': 1}),
    ('Behemoth Bash',    [('자마젠타', 50)], {}),
    ('Ruination',        [('총지엔', 50), ('파오젠', 50), ('딩루', 50), ('위유이', 50)], {'halfFoeHp': 1}),
    ("Nature's Madness", [('카푸꼬꼬꼭', 50), ('카푸나비나', 50), ('카푸브루루', 50), ('카푸느지느', 50)], {'halfFoeHp': 1}),
    ('Take Heart',       [('피오네', 46), ('마나피', 46)], {'cure': 1, 'stat': {'who': 'self', 'stat': 'spa', 'stage': 1}, 'selfStats': [['spd', 1]]}),
    ('Heart Swap',       [('마나피', 76)], {'swapStages': 1}),
    ('Mystical Power',   [('유크시', 46), ('엠라이트', 46), ('아그놈', 46)], {'stat': {'who': 'self', 'stat': 'spa', 'stage': 1}}),
    ('Ice Hammer',       [('모단단게', 37)], {'selfStats': [['spe', -1]]}),
    ('Zing Zap',         [('토게데마루', 33)], {'flinch': 30}),
    ('Jaw Lock',         [('깨물부기', 35), ('갈가부기', 39)], {}),
    ('Pika Papow',       [('피카츄', 1)], {'flinch': 20}),
    ('Veevee Volley',    [('이브이', 1)], {}),
]

# ---- 시그니처 효과 (한국어 기술명 → engine fx) ----
FX = {
    # 변화
    '숟가락휘기': {'stat': {'who': 'foe', 'stat': 'acc', 'stage': -1}},
    '알낳기': {'heal': .5},
    '악마의키스': {'status': '수면', 'chance': 100},
    '스케치': {'sketch': 1},
    '방어지령': {'stat': {'who': 'self', 'stat': 'def', 'stage': 1}, 'selfStats': [['spd', 1]]},
    '회복지령': {'heal': .5},
    '초승달춤': {'heal': 1, 'cure': 1},
    '다크홀': {'status': '수면', 'chance': 100},
    '초승달의기도': {'heal': .5, 'cure': 1},
    '독실': {'stat': {'who': 'foe', 'stat': 'spe', 'stage': -1}, 'status': '독', 'chance': 100},
    '승리의춤': {'stat': {'who': 'self', 'stat': 'atk', 'stage': 1}, 'selfStats': [['def', 1], ['spe', 1]]},
    '핼러윈': {'addType': '고스트'},
    '숲의저주': {'addType': '풀'},
    '페어리록': {'stat': {'who': 'foe', 'stat': 'spe', 'stage': -1}},
    '킹실드': {'protect': 1},
    '분진': {'powder': 1},
    '지오컨트롤': {'stat': {'who': 'self', 'stat': 'spa', 'stage': 2}, 'selfStats': [['def', 2], ['spd', 2]]},
    '모래모으기': {'heal': .5},
    '토치카': {'protect': 1},
    '플라워힐': {'heal': .5},
    '정화': {'heal': .5, 'cure': 1},
    '지휘': {'stat': {'who': 'self', 'stat': 'spa', 'stage': 1}},
    '배수의진': {'allStats': 1},
    '타르샷': {'stat': {'who': 'foe', 'stat': 'spe', 'stage': -1}},
    '마법가루': {'setType': '에스퍼'},
    '다과회': {'heal': .25},
    '코트체인지': {'hazard': 1},
    '데코레이션': {'stat': {'who': 'self', 'stat': 'atk', 'stage': 2}, 'selfStats': [['spa', 2]]},
    '볼가득넣기': {'stat': {'who': 'self', 'stat': 'def', 'stage': 2}, 'heal': .25},
    '문어굳히기': {'stat': {'who': 'foe', 'stat': 'def', 'stage': -1}, 'foeStats': [['spd', -1]]},
    '소울비트': {'allStats': 1, 'hpCost': .33},
    '배껴그리기': {'doodle': 1},
    '제살깎기': {'hpCost': .5, 'stat': {'who': 'self', 'stat': 'atk', 'stage': 2}, 'selfStats': [['spa', 2], ['spe', 2]]},
    '하바네로엑기스': {'stat': {'who': 'foe', 'stat': 'atk', 'stage': 2}, 'foeStats': [['def', -2]]},
    '화염의수호': {'protect': 1},
    '스레드트랩': {'protect': 1, 'stat': {'who': 'foe', 'stat': 'spe', 'stage': -1}},
    '블로킹': {'protect': 1},
    '썰렁개그': {'field': '싸라기눈'},
    '농성': {'stat': {'who': 'self', 'stat': 'def', 'stage': 2}, 'selfStats': [['eva', 1]]},
    '정글힐': {'heal': .25, 'cure': 1},
    '정리정돈': {'stat': {'who': 'self', 'stat': 'atk', 'stage': 1}, 'selfStats': [['spe', 1]]},
    # 공격
    '뼈다귀치기': {'flinch': 10},
    '구슬던지기': {'multi': [2, 5]},
    '뼈다귀부메랑': {'multi': [2, 2]},
    '사이코브레이크': {'useDef': 1},
    '섀도본': {'stat': {'who': 'foe', 'stat': 'def', 'stage': -1, 'chance': 20}},
    '원더스팀': {'stat': {'who': 'foe', 'stat': 'spa', 'stage': -1, 'chance': 10}},
    '셸암즈': {'status': '독', 'chance': 20},
    '얼어붙는시선': {'status': '얼음', 'chance': 10},
    '타오르는분노': {'flinch': 20},
    '천둥차기': {'stat': {'who': 'foe', 'stat': 'def', 'stage': -1}},
    '클로로블라스트': {'hpCost': .5},
    '레이징불': {'stat': {'who': 'foe', 'stat': 'spe', 'stage': -1, 'chance': 100}},
    '분노의주먹': {},
    '러스터퍼지': {'stat': {'who': 'foe', 'stat': 'spd', 'stage': -1, 'chance': 50}},
    '미스트볼': {'stat': {'who': 'foe', 'stat': 'spa', 'stage': -1, 'chance': 50}},
    '사이코부스트': {'stat': {'who': 'self', 'stat': 'spa', 'stage': -2}},
    '수다': {'status': '혼란', 'chance': 100},
    '공격지령': {'crit': 1},
    '묵사발': {'crushGrip': 1},
    '아프로브레이크': {'recoil': 4},
    '기어소서': {'multi': [2, 2]},
    '화염탄': {'status': '화상', 'chance': 30},
    '옛노래': {'status': '수면', 'chance': 10},
    '신비의칼': {'useDef': 1},
    '얼어붙은세계': {'stat': {'who': 'foe', 'stat': 'spe', 'stage': -1}},
    '뇌격': {'status': '마비', 'chance': 20},
    '푸른불꽃': {'status': '화상', 'chance': 20},
    '프리즈볼트': {'recharge': 1, 'status': '얼음', 'chance': 30},
    '콜드플레어': {'recharge': 1, 'status': '화상', 'chance': 30},
    'V제너레이트': {'selfStats': [['def', -1], ['spd', -1], ['spe', -1]]},
    '플라잉프레스': {},
    '데스윙': {'drain': .75},
    '사우전드애로': {'ignoreImmunity': 1},
    '파멸의빛': {'recoil': 2},
    '이차원러시': {'stat': {'who': 'foe', 'stat': 'def', 'stage': -1}},
    '빙산바람': {'flinch': 30},
    '그림자꿰매기': {},
    'DD래리어트': {'ignoreStages': 1},
    '트로피컬킥': {'stat': {'who': 'foe', 'stat': 'spe', 'stage': -1}},
    '부리캐논': {'status': '화상', 'chance': 30},
    '스케일노이즈': {'selfStats': [['def', -1]]},
    '플뢰르캐논': {'stat': {'who': 'self', 'stat': 'spa', 'stage': -2}},
    '액셀록': {'pri': 1},
    '프리즘레이저': {'recharge': 1},
    '멀티어택': {},
    '깜짝헤드': {'hpCost': .5},
    '더블펀처': {'multi': [2, 2], 'flinch': 30},
    '3연화살': {'crit': 1, 'stat': {'who': 'foe', 'stat': 'def', 'stage': -1, 'chance': 50}, 'flinch': 30},
    '노려맞히기': {'crit': 1},
    '드래곤애로': {'multi': [2, 2]},
    '드럼어택': {'stat': {'who': 'foe', 'stat': 'spe', 'stage': -1}},
    '화염볼': {'status': '화상', 'chance': 10},
    '오라휠': {'stat': {'who': 'self', 'stat': 'spe', 'stage': 1}},
    '사과산': {'stat': {'who': 'foe', 'stat': 'spd', 'stage': -1}},
    'G의힘': {'stat': {'who': 'foe', 'stat': 'def', 'stage': -1}},
    '스타어설트': {'recharge': 1},
    '무한다이빔': {'recharge': 1},
    '암흑강타': {'alwaysCrit': 1},
    '수류연타': {'multi': [3, 3], 'alwaysCrit': 1},
    '페이탈클로': {'randomStatus': ['독', '마비', '수면'], 'chance': 30},
    '암석액스': {'hazard': 1},
    '봄의폭풍': {'stat': {'who': 'foe', 'stat': 'atk', 'stage': -1, 'chance': 30}},
    '휘적휘적포': {'drain': .5, 'status': '화상', 'chance': 20},
    '시럽봄': {'stat': {'who': 'foe', 'stat': 'spe', 'stage': -1}},
    '덩굴방망이': {'crit': 1},
    '일렉트로빔': {'stat': {'who': 'self', 'stat': 'spa', 'stage': 1}},
    '질풍신뢰': {'pri': 1},
    '파워풀에지': {'pierce': 1},
    '타키온커터': {'multi': [2, 2]},
    '악독사슬': {'status': '맹독', 'chance': 50},
    '니힐레이저': {'ignoreImmunity': 1, 'ignoreStages': 1},
    '파찌파찌액셀': {'pri': 1, 'alwaysCrit': 1},
    '참방참방서핑': {'status': '마비', 'chance': 30},
    '둥실둥실폴': {'flinch': 30},
    '생생버블': {'drain': .5},
    '찌릿찌릿일렉': {'status': '마비', 'chance': 100},
    '이글이글번': {'status': '화상', 'chance': 100},
    '쑥쑥봄버': {'drain': .5},
    '반짝반짝스톰': {'cure': 1},
    '마그마스톰': {'status': '화상', 'chance': 20},
    '시드플레어': {'stat': {'who': 'foe', 'stat': 'spd', 'stage': -2, 'chance': 40}},
    '트릭플라워': {'alwaysCrit': 1},
    '거대해머': {},
    '블러드문': {},
    '라이트닝드라이브': {},
    '엑셀브레이크': {},
    '아쿠아스텝': {'stat': {'who': 'self', 'stat': 'spe', 'stage': 1}},
    '플레어송': {'stat': {'who': 'self', 'stat': 'spa', 'stage': 1}},
    '골드러시': {'stat': {'who': 'self', 'stat': 'spa', 'stage': -1}},
    '아머캐논': {'selfStats': [['def', -1], ['spd', -1]]},
    '원념의칼': {'drain': .5},
    '전광쌍격': {},
    '소금절이': {},
    '트윈빔': {'stat': {'who': 'foe', 'stat': 'spa', 'stage': -1, 'chance': 100}},
    '배리어러시': {'stat': {'who': 'self', 'stat': 'def', 'stage': 1}},
    '독침천발': {'status': '독', 'chance': 50},
    '천추지한': {'stat': {'who': 'foe', 'stat': 'atk', 'stage': -1}},
    '비검천중파': {'crit': 1},
    '꽃가루경단': {},
    '앵커샷': {},
    '잠재댄스': {'revelation': 1},
    '섀도다이브': {'pierce': 1},
    '이차원홀': {'pierce': 1},
    '시간의포효': {},
    '공간절단': {'crit': 1},
    '메테오드라이브': {},
    '섀도레이': {},
    '코어퍼니셔': {},
    '포톤가이저': {},
    '플라스마피스트': {},
    '테크노버스터': {},
    '심판의뭉치': {},
    '고양이돈받기': {},
    '블리자드랜스': {},
    '아스트랄비트': {},
    '썬더프리즌': {},
    '드래곤에너지': {},
    '스팀버스트': {'status': '화상', 'chance': 30},
    '다이아스톰': {'stat': {'who': 'self', 'stat': 'def', 'stage': 2, 'chance': 50}},
}


def jsval(v):
    if isinstance(v, dict):
        return '{' + ', '.join(f"{k}: {jsval(x)}" for k, x in v.items()) + '}'
    if isinstance(v, list):
        return '[' + ', '.join(jsval(x) for x in v) + ']'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, str):
        return "'" + v.replace("'", "\\'") + "'"
    return str(v)


def cls_ko(c):
    return {'1': '변화', '2': '물리', '3': '특수'}[c]


# ---- 수집 ----
entries = {}      # ko -> dict(type,cat,pow,acc,pp,fx,en,owners,gen)
by_en = {d['en']: d for d in DEX}

for d in DEX:
    if d['ko'] in EXCLUDE:
        continue
    owners = []
    lvsrc = d['lv'] if d['lv'] else {d['root']: [1]}
    for sp, lvs in lvsrc.items():
        if sp not in GEN:
            continue
        pos = [l for l in lvs if l > 0]
        lv = min(pos) if pos else 0
        if sp in PREV_LV and (lv <= 1 or not pos):
            lv = PREV_LV[sp]
        if lv >= 90:
            lv = 1
        lv = max(1, min(55, lv))
        owners.append((sp, lv))
    entries[d['ko']] = dict(en=d['en'], type=d['type'], cat=d['cls'], pow=d['pow'],
                            acc=(None if str(d['acc']) in ('-', '', '0') else int(d['acc'])),
                            pp=d['pp'], fx=FX.get(d['ko'], {}), owners=owners, gen=d['gen'])

for eng, owners, fx in EXTRA:
    mid = en2id[eng]
    m = moves[mid]
    acc = m['accuracy'] or None
    cat = cls_ko(m['damage_class_id'])
    if ko[mid] == '성스러운불꽃':
        cat = '특수'   # 4세대부터 특수기 (PokeAPI 표기가 2세대 물리로 남아 있다)
    entries[ko[mid]] = dict(en=eng, type=TYPE_KO[int(m['type_id'])], cat=cat,
                            pow=m['power'] or 0, acc=(int(acc) if acc else None), pp=int(m['pp']),
                            fx=fx, owners=owners, gen=9)

# ---- 위력 손수 교정 (가변 위력 기술) ----
POW_FIX = {'묵사발': 1, '브이브이브레이크': 90, '자연의분노': 1, '피카피카썬더': 90,
           '카타스트로피': 1, '반격?': 1}
for k, v in POW_FIX.items():
    if k in entries:
        entries[k]['pow'] = v

# ---- 소유 종 손수 교정 (폼이 없는 게임 사정에 맞춘다) ----
OVERRIDE_OWNERS = {
    '파찌파찌액셀': [('피카츄', 1)],
    '참방참방서핑': [('피카츄', 1)],
    '둥실둥실폴': [('피카츄', 1)],
}
for k, ow in OVERRIDE_OWNERS.items():
    if k in entries:
        entries[k]['owners'] = ow

# ---- 검증: 모든 변화 기술은 fx가 있어야 한다 ----
bad = [k for k, v in entries.items() if v['cat'] == '변화' and not v['fx']]
if bad:
    raise SystemExit('fx 없는 변화 기술: ' + ', '.join(bad))

# ---- JS ----
lines = []
lines.append('/* =====================================================================')
lines.append('   전용기 전체 — 1~9세대 포켓몬 전용기(시그니처 무브)')
lines.append('   이름·타입·분류·위력·명중·PP는 PokeAPI 한국어 공식 데이터를 그대로 쓴다.')
lines.append('   · 대상: 어느 한 진화 계열(또는 같은 전설/환상 그룹)만 배우는 기술')
lines.append('     — Bulbapedia 「Signature move」 및 PokeAPI 습득 데이터로 전수 확인')
lines.append('   · 레벨: 그 종이 실제로 배우는 레벨. 진화 직후 배우는 기술은 진화 레벨로 맞춘다.')
lines.append('   · 효과(fx): engine.js가 처리하는 구조 + 이번에 추가한 최소 확장')
lines.append('   ===================================================================== */')
lines.append("const NEW_SIGNATURE_MOVES = {")
for k, v in sorted(entries.items(), key=lambda x: (int(x[1]['gen']) if str(x[1]['gen']).isdigit() else 99, x[0])):
    acc = 'null' if v['acc'] is None else v['acc']
    powv = v['pow'] if v['pow'] not in ('-', '', None) else 0
    body = f"{{ type: '{v['type']}', cat: '{v['cat']}', pow: {powv}, acc: {acc}, pp: {v['pp']}"
    if v['fx']:
        body += ', fx: ' + jsval(v['fx'])
    body += ' },'
    lines.append(f"  '{k}': {body}")
lines.append('};')
lines.append("for (const _n of Object.keys(NEW_SIGNATURE_MOVES)) if (!MOVES[_n]) MOVES[_n] = NEW_SIGNATURE_MOVES[_n];")
lines.append('')
lines.append('const SIGNATURE_LEARN = {')
learn = collections.defaultdict(list)
for k, v in entries.items():
    for sp, lv in v['owners']:
        learn[sp].append([lv, k])
for sp in sorted(learn):
    learn[sp].sort()
    lines.append(f"  '{sp}': [" + ', '.join(f"[{lv}, '{mv}']" for lv, mv in learn[sp]) + '],')
lines.append('};')
lines.append("""/* 전용기를 기술 배치에 넣는다 — 같은 기술이 이미 있으면 중복 추가하지 않는다 */
(function applySignatureMoves() {
  for (const sp of Object.keys(SIGNATURE_LEARN)) {
    const t = SPECIES[sp];
    if (!t || !t.learn) continue;
    for (const [lv, mv] of SIGNATURE_LEARN[sp]) {
      if (!MOVES[mv]) continue;
      if (!t.learn.some(([, m]) => m === mv)) t.learn.push([lv, mv]);
    }
    t.learn.sort((a, b) => a[0] - b[0]);
    t.sig = SIGNATURE_LEARN[sp].map(([, m]) => m);
  }
})();
""")

with open(OUT, 'w', encoding='utf-8') as f:
    f.write('\n'.join(lines) + '\n')

print('기술', len(entries), '종', len(learn), '학습 연결', sum(len(v) for v in learn.values()))
print('변화 기술', sum(1 for v in entries.values() if v['cat'] == '변화'), 'fx 있음',
      sum(1 for v in entries.values() if v['cat'] == '변화' and v['fx']))
print('출력', OUT, os.path.getsize(OUT), 'bytes')
