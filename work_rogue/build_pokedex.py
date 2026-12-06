#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""PokeAPI 벌크 CSV → work_rogue/pokedex.js

- 포켓몬 1~1025 (9세대) 전체를 한 번에 수집한다(단건 API 루프 없음).
- 한국어 공식 이름(local_language_id=3), 타입, 종족값, 특성, 세대, 진화 정보.
- 결과는 게임이 바로 쓰는 JS 객체 리터럴.
"""
import csv
import os

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'csv')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pokedex.js')

TYPE_KO = {}
with open(f'{BASE}/type_names.csv', encoding='utf-8') as f:
    for r in csv.DictReader(f):
        if r['local_language_id'] == '3':
            TYPE_KO[int(r['type_id'])] = r['name']

# pokemon.csv
pk = {}
with open(f'{BASE}/pokemon.csv', encoding='utf-8') as f:
    for r in csv.DictReader(f):
        pk[int(r['id'])] = {'species': int(r['species_id']), 'default': r['is_default'] == '1'}

# species.csv
sp = {}
with open(f'{BASE}/pokemon_species.csv', encoding='utf-8') as f:
    for r in csv.DictReader(f):
        sp[int(r['id'])] = {
            'gen': int(r['generation_id']),
            'from': int(r['evolves_from_species_id']) if r['evolves_from_species_id'] else 0,
            'legend': r['is_legendary'] == '1',
            'myth': r['is_mythical'] == '1',
            'ident': r['identifier'],
        }

# korean names
names = {}
with open(f'{BASE}/pokemon_species_names.csv', encoding='utf-8') as f:
    for r in csv.DictReader(f):
        if r['local_language_id'] == '3':
            names[int(r['pokemon_species_id'])] = r['name']

# stats
stats = {}
with open(f'{BASE}/pokemon_stats.csv', encoding='utf-8') as f:
    for r in csv.DictReader(f):
        pid = int(r['pokemon_id'])
        stats.setdefault(pid, {})[int(r['stat_id'])] = int(r['base_stat'])

# types
types = {}
with open(f'{BASE}/pokemon_types.csv', encoding='utf-8') as f:
    for r in csv.DictReader(f):
        pid = int(r['pokemon_id'])
        types.setdefault(pid, []).append((int(r['slot']), TYPE_KO[int(r['type_id'])]))

# abilities (non-hidden, slot 1 우선)
ab = {}
with open(f'{BASE}/ability_names.csv', encoding='utf-8') as f:
    ab_names = {int(r['ability_id']): r['name'] for r in csv.DictReader(f) if r['local_language_id'] == '3'}
with open(f'{BASE}/pokemon_abilities.csv', encoding='utf-8') as f:
    for r in csv.DictReader(f):
        pid = int(r['pokemon_id'])
        if r['is_hidden'] == '0':
            ab.setdefault(pid, ab_names.get(int(r['ability_id']), ''))

# species → default pokemon id
default_pid = {}
for pid, p in pk.items():
    if p['default'] and p['species'] not in default_pid:
        default_pid[p['species']] = pid

# 진화 단계 깊이
def depth(sid):
    d = 0
    cur = sid
    seen = set()
    while sp.get(cur, {}).get('from') and cur not in seen:
        seen.add(cur)
        cur = sp[cur]['from']
        d += 1
    return d

# 진화 대상: 이 종을 진화 전으로 하는 종
evolves_to = {}
for sid, s in sp.items():
    if s['from']:
        evolves_to.setdefault(s['from'], []).append(sid)

rows = []
missing_ko = []
for sid in range(1, 1026):
    if sid not in sp:
        continue
    pid = default_pid.get(sid)
    if not pid or pid not in stats:
        continue
    name = names.get(sid)
    if not name:
        missing_ko.append(sid)
        name = sp[sid]['ident']
    st = [stats[pid].get(i, 0) for i in (1, 2, 3, 4, 5, 6)]
    tps = [t for _, t in sorted(types.get(pid, []))]
    ability = ab.get(pid, '')
    bst = sum(st)
    legend = sp[sid]['legend'] or sp[sid]['myth']
    if legend:
        cost = 8 if bst < 660 else 9
    else:
        cost = max(1, min(7, 1 + (bst - 300) // 70))
    evo = None
    nxt = sorted(evolves_to.get(sid, []))
    if nxt:
        target = names.get(nxt[0], sp[nxt[0]]['ident'])
        lv = 16 + 20 * max(0, depth(sid))
        evo = (target, min(lv, 60))
    rows.append({
        'no': sid, 'name': name, 'gen': sp[sid]['gen'], 'types': tps, 'base': st,
        'ab': ability, 'cost': cost, 'evo': evo, 'leg': legend,
    })

lines = ["/* 자동 생성 — PokeAPI 벌크 데이터 (pokemon 1~1025, 한국어 공식 명칭) */",
         "'use strict';", "const POKEDEX = {"]
for r in rows:
    evo = ("{to:'%s',lv:%d}" % (r['evo'][0], r['evo'][1])) if r['evo'] else 'null'
    lines.append("'%s':{no:%d,gen:%d,types:%s,base:[%s],ab:'%s',cost:%d,evo:%s%s}," % (
        r['name'], r['no'], r['gen'],
        "[" + ",".join("'%s'" % t for t in r['types']) + "]",
        ",".join(str(x) for x in r['base']),
        r['ab'].replace("'", "\\'"), r['cost'], evo, ",leg:1" if r['leg'] else ''))
lines.append("};")
open(OUT, 'w', encoding='utf-8').write("\n".join(lines) + "\n")
print('종 수:', len(rows), '파일:', OUT, os.path.getsize(OUT), 'bytes')
print('한국어 이름 누락:', len(missing_ko), missing_ko[:10])
print('전설/환상:', sum(1 for r in rows if r['leg']))
print('세대 분포:', {g: sum(1 for r in rows if r['gen'] == g) for g in range(1, 10)})
print('샘플:', rows[0], rows[150], rows[1024] if len(rows) > 1024 else '')
