/* =====================================================================
   포켓몬 로그라이크 「무한의 탑」 — 엔진 (전투·모험·저장)
   ===================================================================== */
'use strict';

const SAVE_KEY = 'pokerogue_text_save_v1';
const STAT_KEYS = ['atk', 'def', 'spa', 'spd', 'spe'];
const STAT_NAMES = { atk: '공격', def: '방어', spa: '특수공격', spd: '특수방어', spe: '스피드', acc: '명중률', eva: '회피율' };
const STATUS_NAMES = { 화상: '화상', 마비: '마비', 독: '독', 맹독: '맹독', 수면: '수면', 얼음: '얼음', 혼란: '혼란' };

const rand = (n) => Math.floor(Math.random() * n);
const pick = (arr) => arr[rand(arr.length)];
const chance = (pct) => Math.random() * 100 < pct;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ------------------------------------------------------------------ 상태 */
let S = null;      /* 저장 전체 */
let B = null;      /* 진행 중인 배틀 */
let pending = null; /* UI 보조 상태: 아이템 대상 선택 등 */
let lastCatch = null; /* 방금 잡은 포켓몬 — 파티가 가득 찼을 때의 선택 화면이 쓴다 */

function zeroStages() { return { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 }; }

/* 스타팅 1단계 27마리 — 새 게임에도, 기존 세이브에도 항상 해금되어 있다 */
function starterUnlockMap() {
  const o = {};
  for (const n of STARTER_BASES) o[n] = true;
  return o;
}
function ensureStarterUnlocks(meta) {
  for (const n of STARTER_BASES) {
    if (!meta.unlocked[n]) meta.unlocked[n] = true;
    if (!meta.dex[n]) meta.dex[n] = { seen: 0, caught: 0 };
  }
  return meta;
}

function defaultSave() {
  return {
    v: 1,
    run: null,
    meta: { unlocked: starterUnlockMap(), candy: {}, dex: {}, voucher: 0, classicCleared: false, bestWave: 0, eggs: 0, eggHistory: [] },
    pendingCatch: null,
    settings: { bgm: 25, sfx: 60, muted: false, autoRead: true, fontScale: 1 },
  };
}

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) { S = defaultSave(); return false; }
    const obj = JSON.parse(raw);
    S = Object.assign(defaultSave(), obj);
    S.meta = Object.assign(defaultSave().meta, obj.meta || {});
    S.meta.unlocked = Object.assign(starterUnlockMap(), (obj.meta && obj.meta.unlocked) || {});
    S.meta.candy = S.meta.candy || {};
    S.meta.dex = S.meta.dex || {};
    S.meta.eggHistory = Array.isArray(S.meta.eggHistory) ? S.meta.eggHistory.slice(-20) : [];
    ensureStarterUnlocks(S.meta);
    S.settings = Object.assign(defaultSave().settings, obj.settings || {});
    /* 예전 세이브의 '레벨 고정(fixedLv)' 파티원을 웨이브에 따라 오르는 방식으로 바꾼다 */
    if (migrateRunLevels(S.run)) saveNow();
    return true;
  } catch (e) {
    S = defaultSave();
    return false;
  }
}
function saveNow() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); return true; } catch (e) { return false; }
}

/* ------------------------------------------------------------------ 계산 */
function speciesOf(mon) {
  const sp = SPECIES[mon.name];
  if (mon.megaOn && sp.mega) return sp.mega;
  if (mon.bondOn && mon.name === '개굴닌자') {
    return { types: ['물', '악'], base: [72, 145, 67, 153, 71, 132], ab: '유대변화' };
  }
  return sp;
}
/* 포켓몬의 지금 레벨. 야생/보스(fixedLv)만 고정 레벨을 쓰고,
   내 파티원은 '잡은 웨이브의 레벨 + 이후 오른 웨이브 수 + 사탕·이상한사탕'으로 계속 오른다. */
function levelOf(mon) {
  if (mon.fixedLv) return clamp(mon.fixedLv, 1, 100);
  const candy = Math.min(10, (S.meta.candy[mon.name] || 0));
  return clamp(4 + S.run.wave + (mon.lvBonus || 0) + candy, 1, 100);
}
/* 사탕(영구 성장)이 주는 레벨 보너스 */
function candyBonus(name) { return Math.min(10, (S.meta && S.meta.candy && S.meta.candy[name]) || 0); }
/* 아무 보너스 없이 그 웨이브에서 가질 기본 레벨 */
function waveBaseLevel() { return 4 + (S && S.run ? S.run.wave : 1); }
/* 예전 저장(포획한 파티원의 fixedLv 고정) 마이그레이션 — 지금 레벨은 그대로 두고
   이후로는 웨이브를 따라 오르도록 lvBonus 로 옮긴다. */
function migrateRunLevels(run) {
  if (!run || !Array.isArray(run.party)) return 0;
  let n = 0;
  for (const p of run.party) {
    if (!p || !(p.fixedLv > 0)) continue;
    const fixed = clamp(p.fixedLv, 1, 100);
    p.fixedLv = 0;
    p.lvBonus = fixed - (waveBaseLevel() + candyBonus(p.name));
    p.caughtLv = p.caughtLv || fixed;
    p.lvSeen = Math.max(p.lvSeen || 0, fixed);
    n++;
  }
  return n;
}
function statsOf(mon) {
  const sp = speciesOf(mon);
  const L = levelOf(mon);
  const nat = NATURES[mon.nature] || null;
  const calc = (b, i) => {
    let v = Math.floor(((2 * b + 31) * L) / 100) + 5;
    if (nat) { if (nat[0] === STAT_KEYS[i]) v = Math.floor(v * 1.1); else if (nat[1] === STAT_KEYS[i]) v = Math.floor(v * 0.9); }
    return v;
  };
  return {
    hp: Math.floor(((2 * sp.base[0] + 31) * L) / 100) + L + 10,
    atk: calc(sp.base[1], 0), def: calc(sp.base[2], 1), spa: calc(sp.base[3], 2),
    spd: calc(sp.base[4], 3), spe: calc(sp.base[5], 4),
  };
}
function maxHpOf(mon) { return statsOf(mon).hp; }
function stageMul(n) { return n >= 0 ? (2 + n) / 2 : 2 / (2 - n); }
function accMul(n) { return n >= 0 ? (3 + n) / 3 : 3 / (3 - n); }

function typeEff(moveType, defTypes) {
  let m = 1;
  for (const t of defTypes) {
    const row = CHART[moveType];
    if (row && row[t] !== undefined) m *= row[t];
  }
  return m;
}
function effText(m) {
  if (m === 0) return '효과가 없다';
  if (m >= 2) return '효과가 굉장했다(×' + m + ')';
  if (m > 1) return '효과가 굉장했다(×' + m + ')';
  if (m < 1) return '효과가 별로였다(×' + m + ')';
  return '보통(×1)';
}

/* ------------------------------------------------------------------ 생성 */
function randNature() { return pick(Object.keys(NATURES)); }

function availableMoves(name, level) {
  const sp = SPECIES[name];
  return sp.learn.filter(([lv]) => lv <= level).map(([, m]) => m);
}
function pickMoves(name, level) {
  let all = availableMoves(name, level).filter((m, i, a) => a.indexOf(m) === i);
  if (!all.length) all = [SPECIES[name] ? SPECIES[name].learn[0][1] : '몸통박치기'];
  let chosen = all.slice(-4);
  if (!chosen.some((m) => MOVES[m] && MOVES[m].cat !== '변화')) chosen[0] = '몸통박치기';
  return chosen.slice(0, 4);
}

function makeMon(name, opts) {
  opts = opts || {};
  const mon = {
    name, nature: opts.nature || randNature(),
    moves: opts.moves || pickMoves(name, opts.fixedLv || level0For(name)),
    pp: [], hp: 0, max: 0,
    lvBonus: opts.lvBonus || 0, fixedLv: opts.fixedLv || 0,
    shiny: !!opts.shiny, item: opts.item || null,
    status: null, sleepTurns: 0, confTurns: 0, toxicN: 0,
    stages: zeroStages(), megaOn: false, bondOn: false, protect: false, charging: false,
    lvSeen: 0,
    bond: !!opts.bond || name === '개굴닌자' && false,
  };
  mon.pp = mon.moves.map((m) => (MOVES[m] ? MOVES[m].pp : 10));
  mon.max = maxHpOf(mon);
  mon.hp = opts.hp != null ? opts.hp : mon.max;
  mon.lvSeen = levelOf(mon);
  return mon;
}

/* 레벨이 오르면 새 기술을 배운다 (4칸이 차 있으면 가장 약한 기술을 잊는다) */
function learnOnLevel(mon, fromLv, toLv) {
  const sp = SPECIES[mon.name];
  if (!sp || !sp.learn) return [];
  const gained = [];
  for (const [lv, mv] of sp.learn) {
    if (lv > fromLv && lv <= toLv && !mon.moves.includes(mv) && MOVES[mv]) gained.push(mv);
  }
  for (const mv of gained) {
    if (mon.moves.length < 4) {
      mon.moves.push(mv); mon.pp.push(MOVES[mv].pp);
    } else {
      let worst = 0, worstPow = Infinity;
      mon.moves.forEach((m, i) => {
        const mm = MOVES[m];
        const pw = mm && mm.cat !== '변화' ? mm.pow : 0;
        if (pw < worstPow) { worstPow = pw; worst = i; }
      });
      mon.moves[worst] = mv; mon.pp[worst] = MOVES[mv].pp;
    }
  }
  return gained;
}
function level0For() { return clamp(4 + (S && S.run ? S.run.wave : 1), 1, 100); }

function syncLevels() {
  const msgs = [];
  for (const mon of S.run.party) {
    const lvNow = levelOf(mon);
    if (lvNow > (mon.lvSeen || 0)) learnOnLevel(mon, mon.lvSeen || 0, lvNow);
    mon.lvSeen = lvNow;
    const nm = maxHpOf(mon);
    mon.hp = Math.min(nm, mon.hp + Math.max(0, nm - mon.max));
    if (mon.hp <= 0 && mon.status !== '기절') mon.hp = 1;
    mon.max = nm;
  }
  return msgs;
}

/* ------------------------------------------------------------------ 저장/모험 */
function newRun(starterNames) {
  const meta = S.meta;
  S.run = {
    wave: 1, coins: 500, party: [], active: 0, bag: { '상처약': 2, '몬스터볼': 5 },
    vouchers: meta.voucher || 0, amulet: false, cleared: false, endless: false,
    startedAt: Date.now(), lastReward: null, biome: '풀숲', totalCaught: 0, eggsOpened: 0,
  };
  for (const n of starterNames) {
    const mon = makeMon(n);
    mon.shiny = Math.random() < 1 / 128;
    S.run.party.push(mon);
    unlock(n);
  }
  S.run.active = 0;
  saveNow();
}
function unlock(name) {
  if (!S.meta.unlocked[name]) S.meta.unlocked[name] = true;
  if (!S.meta.dex[name]) S.meta.dex[name] = { seen: 0, caught: 0 };
}
/* 포켓로그 정통 — 진화형을 잡거나 알에서 부화하면 그 계열의 1단계가 해금된다 */
function unlockLine(name) {
  const base = baseStarterOf(name);
  if (base) unlock(base);
  return base;
}

function biomeFor(wave) {
  let b = BIOMES[0];
  for (const x of BIOMES) if (wave >= x.from) b = x;
  return b;
}
function bossFor(wave) {
  const fixed = BOSSES.find((b) => b.w === wave);
  if (fixed) return fixed;
  if (wave > 100) {
    const pool = ['레쿠쟈', '뮤츠', '디아루가', '기라티나', '그란돈', '가이오가', '루기아', '칠색조', '라티오스', '라티아스'];
    const n = Math.floor((wave - 110) / 10) + 1;
    return { w: wave, name: '무한의 수호자 ' + n, title: '끝없는 탑의 주인', team: [pick(pool), pick(pool), pick(pool)] };
  }
  return null;
}
function isBossWave(wave) { return wave % 10 === 0; }

const BIOME_TYPES = {
  '풀숲': ['풀', '벌레', '노말', '페어리'],
  '동굴': ['바위', '땅', '강철', '고스트', '독'],
  '바다': ['물', '얼음', '비행'],
  '화산': ['불꽃', '격투', '드래곤'],
  '유적': ['에스퍼', '고스트', '악', '페어리'],
  '우주': ['드래곤', '에스퍼', '강철', '비행'],
};
let POOL_CACHE = null;
function encounterPool(wave, biomeName) {
  if (!POOL_CACHE) {
    POOL_CACHE = {};
    for (const [b, ts] of Object.entries(BIOME_TYPES)) {
      POOL_CACHE[b] = Object.keys(SPECIES).filter((n) => SPECIES[n].types.some((t) => ts.includes(t)));
    }
  }
  const cap = Math.min(9, 2 + Math.floor(wave / 10));
  let list = (POOL_CACHE[biomeName] || []).filter((n) => {
    const s = SPECIES[n];
    if (s.leg && wave < 40) return false;
    if (s.cost > cap) return false;
    return true;
  });
  if (list.length < 12) list = Object.keys(SPECIES).filter((n) => !SPECIES[n].leg && SPECIES[n].cost <= cap);
  return list;
}
function weightedPick(list) {
  if (!list.length) return Object.keys(SPECIES)[0];
  const w = list.map((n) => 1 / Math.max(1, SPECIES[n].cost));
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < list.length; i++) { r -= w[i]; if (r <= 0) return list[i]; }
  return list[list.length - 1];
}

function makeEncounter(wave) {
  const boss = isBossWave(wave) ? bossFor(wave) : null;
  const biome = biomeFor(wave);
  const pool = boss ? boss.team : encounterPool(wave, biome.name);
  const level = boss ? wave + 1 : wave + 2;
  const foes = [];
  const n = boss ? (wave < 30 ? 2 : pool.length) : 1;
  for (let i = 0; i < n; i++) {
    const name = boss ? pool[i % pool.length] : weightedPick(pool);
    const mon = makeMon(name, { fixedLv: level, shiny: Math.random() < 1 / 512 });
    /* 초반 야생은 약한 기술만 쓴다 */
    if (!boss && wave < 8) {
      const weak = mon.moves.filter((m) => MOVES[m] && MOVES[m].cat !== '변화' && MOVES[m].pow <= 60);
      if (weak.length) mon.moves[0] = weak[weak.length - 1];
      mon.pp = mon.moves.map((m) => MOVES[m].pp);
    }
    /* 보스는 체력이 조금 더 단단하다 */
    
    foes.push(mon);
    if (!S.meta.dex[name]) S.meta.dex[name] = { seen: 0, caught: 0 };
    S.meta.dex[name].seen = (S.meta.dex[name].seen || 0) + 1;
  }
  return { boss, biome, foes };
}

function startBattle(enc) {
  B = {
    kind: enc.boss ? 'boss' : 'wild',
    bossName: enc.boss ? enc.boss.name : null,
    bossTitle: enc.boss ? enc.boss.title : null,
    biome: enc.biome.name,
    foeParty: enc.foes, foeIdx: 0,
    turn: 0, over: false, needSwitch: false, outcome: null,
    history: [], megaReady: false, canRun: !enc.boss, runTries: 0,
  };
  for (const p of S.run.party) {
    p.stages = zeroStages(); p.protect = false; p.megaOn = false; p.charging = false;
    if (p.hp <= 0) p.status = null;
  }
  const first = S.run.party.findIndex((p) => p.hp > 0);
  if (first >= 0) S.run.active = first;
}
function cur() { return S.run.party[S.run.active]; }
function foeCur() { return B.foeParty[B.foeIdx]; }
function aliveParty() { return S.run.party.filter((p) => p.hp > 0); }
function foeLabel(mon) {
  if (!B) return mon.name;
  return B.kind === 'wild' ? '야생 ' + mon.name : B.bossName + '의 ' + mon.name;
}

/* ------------------------------------------------------------------ 전투 */
function hasBatchim(word) {
  const str = String(word);
  const last = str[str.length - 1];
  if (/[A-Za-z0-9]/.test(last)) return false;
  const m = str.replace(/[^가-힣]+$/, '');
  if (!m.length) return false;
  const c = m.charCodeAt(m.length - 1);
  if (c < 0xAC00 || c > 0xD7A3) return false;
  return (c - 0xAC00) % 28 !== 0;
}
function josa(word, pair) {
  const [a, b] = pair.split('/');
  if (pair === '으로/로') return hasBatchim(word) ? '으로' : '로';
  return hasBatchim(word) ? a : b;
}

function monName(mon) { return (mon.shiny ? '이로치 ' : '') + mon.name + (mon.bondOn ? '(유대변화)' : ''); }
function statusLine(mon) {
  if (!mon.status) return '';
  if (mon.status === '수면') return ' [수면 ' + mon.sleepTurns + '턴]';
  if (mon.status === '혼란') return ' [혼란 ' + mon.confTurns + '턴]';
  return ' [' + mon.status + ']';
}
function stageLine(mon) {
  const parts = [];
  for (const k of STAT_KEYS) {
    const v = mon.stages[k];
    if (v) parts.push(STAT_NAMES[k] + (v > 0 ? '+' : '') + v);
  }
  return parts.length ? ' (' + parts.join(', ') + ')' : '';
}
function hpLine(mon) { return 'HP ' + Math.max(0, mon.hp) + '/' + mon.max; }

function applyStage(mon, stat, n) {
  const before = mon.stages[stat];
  mon.stages[stat] = clamp(before + n, -6, 6);
  return mon.stages[stat] - before;
}
function tryStatus(target, status, lines, who) {
  const sp = speciesOf(target);
  if (target.hp <= 0) return false;
  if (target.status) return false;
  if (status === '화상' && sp.types.includes('불꽃')) return false;
  if (status === '마비' && sp.types.includes('전기')) return false;
  if ((status === '독' || status === '맹독') && (sp.types.includes('독') || sp.types.includes('강철'))) return false;
  if (status === '얼음' && sp.types.includes('얼음')) return false;
  if (status === '혼란') { target.confTurns = 2 + rand(3); }
  if (status === '수면') { target.sleepTurns = 1 + rand(3); }
  if (status === '맹독') target.toxicN = 1;
  target.status = status;
  lines.push(who + josa(who, '은/는') + ' ' + status + ' 상태가 되었다!');
  return true;
}

function damageOf(att, def, move) {
  const A = statsOf(att), D = statsOf(def);
  const phys = move.cat === '물리';
  const atkBase = move.fx && move.fx.foulPlay ? D.atk : (phys ? A.atk : A.spa);
  const defBase = move.fx && move.fx.useDef ? D.def : (phys ? D.def : D.spd);
  const atk = atkBase * stageMul(att.stages[phys ? 'atk' : 'spa']) * (att.status === '화상' && phys ? 0.5 : 1);
  const dfn = defBase * stageMul(def.stages[phys ? 'def' : 'spd']);
  const L = levelOf(att);
  let dmg = Math.floor(Math.floor((Math.floor((2 * L) / 5) + 2) * move.pow * atk / Math.max(1, dfn)) / 50) + 2;
  const sp = speciesOf(att);
  if (sp.types.includes(move.type)) dmg = Math.floor(dmg * 1.5);
  const eff = typeEff(move.type, speciesOf(def).types);
  dmg = Math.floor(dmg * eff);
  /* 특성 */
  const ab = sp.ab;
  if ((ab === '맹화' && move.type === '불꽃') || (ab === '급류' && move.type === '물') || (ab === '심록' && move.type === '풀')) {
    if (att.hp <= att.max / 3) dmg = Math.floor(dmg * 1.5);
  }
  if (ab === '적응력' && sp.types.includes(move.type)) dmg = Math.floor(dmg * 4 / 3);
  if (def && speciesOf(def).ab === '두꺼운지방') {
    if (move.type === '불꽃' || move.type === '얼음') dmg = Math.floor(dmg / 2);
  }
  if (sp.ab === '메가런처' && (move.type === '물' || move.type === '악')) dmg = Math.floor(dmg * 1.5);
  if (sp.ab === '단단한발톱' && (move.fx && move.fx.crit)) dmg = Math.floor(dmg * 4 / 3);
  const crit = chance(move.fx && move.fx.crit ? 12.5 : 6.25);
  if (crit) dmg = Math.floor(dmg * 1.5);
  dmg = Math.floor(dmg * (0.85 + Math.random() * 0.15));
  return { dmg: Math.max(1, dmg), eff, crit };
}

function useMove(att, def, moveName, lines) {
  const move = MOVES[moveName];
  if (!move) return;
  if (att.charging) { att.charging = false; }
  lines.push(monName(att) + '의 ' + moveName + '!');
  /* 명중 판정 */
  if (move.acc !== null) {
    const acc = move.acc * accMul(att.stages.acc) / accMul(def.stages.eva);
    if (!chance(acc)) {
      lines.push('하지만 공격이 빗나갔다!');
      return;
    }
  }
  if (def.protect) { lines.push(monName(def) + josa(monName(def), '이/가') + ' 방어막으로 막았다!'); return; }
  const eff = move.cat === '변화' ? 1 : typeEff(move.type, speciesOf(def).types);
  if (move.cat !== '변화' && eff === 0) {
    lines.push(monName(def) + '에게 효과가 없다!');
    return;
  }
  const fx = move.fx || {};
  /* 변화 기술 */
  if (move.cat === '변화') {
    if (fx.protect) { att.protect = true; lines.push(monName(att) + josa(monName(att), '이/가') + ' 방어 태세를 갖췄다!'); return; }
    if (fx.heal) {
      const heal = Math.floor(att.max * fx.heal);
      att.hp = Math.min(att.max, att.hp + heal);
      lines.push(monName(att) + '의 체력이 ' + heal + ' 회복되었다! (' + hpLine(att) + ')');
      return;
    }
    if (fx.hazard) { lines.push('발밑에 스텔스록이 깔렸다! (이번 모험에서는 상대 진영에만 적용)'); return; }
    if (fx.curse) {
      att.hp = Math.max(1, att.hp - Math.floor(att.max / 2));
      def.cursed = true;
      lines.push(monName(att) + josa(monName(att), '은/는') + ' 자신의 체력을 깎아 ' + monName(def) + '에게 저주를 걸었다!');
      return;
    }
    if (fx.status) {
      if (def.status) { lines.push(monName(def) + josa(monName(def), '은/는') + ' 이미 상태이상이다.'); return; }
      tryStatus(def, fx.status, lines, monName(def));
      return;
    }
    if (fx.stat) {
      const st = fx.stat;
      const target = st.who === 'self' ? att : def;
      const diff = applyStage(target, st.stat, st.stage);
      if (diff === 0) lines.push(monName(target) + '의 ' + STAT_NAMES[st.stat] + josa(STAT_NAMES[st.stat], '은/는') + ' 더 이상 변하지 않는다.');
      else lines.push(monName(target) + '의 ' + STAT_NAMES[st.stat] + josa(STAT_NAMES[st.stat], '이/가') + ' ' + (diff > 0 ? '올라갔다' : '떨어졌다') + '! ' + stageLine(target).trim());
      if (fx.selfStats) for (const [k, n2] of fx.selfStats) {
        const d2 = applyStage(att, k, n2);
        if (d2) lines.push(monName(att) + '의 ' + STAT_NAMES[k] + josa(STAT_NAMES[k], '이/가') + ' ' + (d2 > 0 ? '올라갔다' : '떨어졌다') + '!');
      }
      return;
    }
    lines.push('그러나 아무 일도 일어나지 않았다.');
    return;
  }
  /* 공격 */
  let power = move.pow;
  if (moveName === '자이로볼') power = Math.min(150, Math.floor(25 * statsOf(def).spe / Math.max(1, statsOf(att).spe)) + 1);
  if (fx.doubleStatus && def.status) power = Math.floor(power * 2);
  const useMove2 = Object.assign({}, move, { pow: power });
  let hits = 1;
  if (fx.multi) hits = fx.multi[0] + rand(fx.multi[1] - fx.multi[0] + 1);
  let total = 0;
  let last = null;
  for (let i = 0; i < hits; i++) {
    if (def.hp <= 0) break;
    const r = damageOf(att, def, useMove2);
    last = r;
    def.hp = Math.max(0, def.hp - r.dmg);
    total += r.dmg;
    if (hits > 1) lines.push('  ' + (i + 1) + '번째 명중! ' + r.dmg + ' 피해.');
  }
  if (!last) return;
  lines.push(monName(def) + '에게 ' + total + ' 피해!' + (last.crit ? ' 급소에 맞았다!' : '') + ' ' + effText(last.eff) + ' — ' + hpLine(def));
  /* 부가 효과 */
  if (fx.drain) {
    const heal = Math.max(1, Math.floor(total * fx.drain));
    att.hp = Math.min(att.max, att.hp + heal);
    lines.push(monName(att) + josa(monName(att), '은/는') + ' 체력을 ' + heal + ' 흡수했다. (' + hpLine(att) + ')');
  }
  if (fx.recoil) {
    const rec = Math.max(1, Math.floor(total / fx.recoil));
    att.hp = Math.max(0, att.hp - rec);
    lines.push(monName(att) + josa(monName(att), '은/는') + ' 반동으로 ' + rec + ' 피해를 입었다. (' + hpLine(att) + ')');
  }
  if (fx.recharge) { att.charging = true; lines.push(monName(att) + josa(monName(att), '은/는') + ' 다음 턴에 움직일 수 없다.'); }
  if (fx.stat && fx.stat.who === 'self') {
    const st = fx.stat;
    if (!st.chance || chance(st.chance)) {
      const d = applyStage(att, st.stat, st.stage);
      if (d) lines.push(monName(att) + '의 ' + STAT_NAMES[st.stat] + josa(STAT_NAMES[st.stat], '이/가') + ' ' + (d > 0 ? '올라갔다' : '떨어졌다') + '!');
    }
  }
  if (fx.selfStats) for (const [k, n2] of fx.selfStats) {
    const d2 = applyStage(att, k, n2);
    if (d2) lines.push(monName(att) + '의 ' + STAT_NAMES[k] + josa(STAT_NAMES[k], '이/가') + ' ' + (d2 > 0 ? '올라갔다' : '떨어졌다') + '!');
  }
  if (fx.stat && fx.stat.who === 'foe' && def.hp > 0) {
    const st = fx.stat;
    if (!st.chance || chance(st.chance)) {
      const d = applyStage(def, st.stat, st.stage);
      if (d) lines.push(monName(def) + '의 ' + STAT_NAMES[st.stat] + josa(STAT_NAMES[st.stat], '이/가') + ' ' + (d > 0 ? '올라갔다' : '떨어졌다') + '!');
    }
  }
  if (fx.status && def.hp > 0 && (!fx.chance || chance(fx.chance))) tryStatus(def, fx.status, lines, monName(def));
  if (fx.flinch && def.hp > 0 && chance(fx.flinch)) def.flinched = true;
  /* 유대변화 각성 */
  if (def.hp <= 0 && att.name === '개굴닌자' && !att.bondOn && (att.bond || speciesOf(att).ab === '유대변화')) {
    att.bondOn = true;
    const nm = maxHpOf(att);
    att.hp = Math.min(nm, att.hp + (nm - att.max));
    att.max = nm;
    lines.push('■ ' + (att.shiny ? '이로치 ' : '') + att.name + josa(att.name, '이/가') + ' 유대변화로 각성했다! 「지우개굴닌자」의 힘이 깨어났다!');
  }
}

function chooseEnemyMove(att, def) {
  const usable = att.moves.map((m, i) => ({ m, i })).filter((x) => att.pp[x.i] > 0);
  if (!usable.length) return { name: '발버둥', idx: -1 };
  let best = null, bestScore = -1;
  for (const x of usable) {
    const mv = MOVES[x.m];
    if (!mv) continue;
    let score = 0;
    if (mv.cat === '변화') {
      score = 8 + Math.random() * 10;
      if (mv.fx && mv.fx.heal && att.hp < att.max * 0.4) score = 60;
      if (mv.fx && mv.fx.status && !def.status) score = 45;
    } else {
      const eff = typeEff(mv.type, speciesOf(def).types);
      score = mv.pow * eff * (mv.acc === null ? 1 : mv.acc / 100);
      if (mv.fx && mv.fx.pri) score += 15;
    }
    score *= 0.8 + Math.random() * 0.4;
    if (score > bestScore) { bestScore = score; best = x; }
  }
  if (!best) return { name: '발버둥', idx: -1 };
  return { name: best.m, idx: best.i };
}

function speedOf(mon) {
  let s = statsOf(mon).spe * stageMul(mon.stages.spe);
  if (mon.status === '마비') s /= 2;
  return s;
}
function speedTiebreak(a, b) { return speedOf(a) === speedOf(b) ? Math.random() < 0.5 : speedOf(a) > speedOf(b); }

function canAct(mon, lines) {
  if (mon.status === '수면') {
    mon.sleepTurns--;
    if (mon.sleepTurns <= 0) { mon.status = null; lines.push(monName(mon) + josa(monName(mon), '은/는') + ' 잠에서 깨어났다!'); return true; }
    lines.push(monName(mon) + josa(monName(mon), '은/는') + ' 자고 있다.');
    return false;
  }
  if (mon.status === '얼음') {
    if (chance(25)) { mon.status = null; lines.push(monName(mon) + '의 얼음이 녹았다!'); return true; }
    lines.push(monName(mon) + josa(monName(mon), '은/는') + ' 얼어붙어 움직일 수 없다.');
    return false;
  }
  if (mon.status === '혼란') {
    mon.confTurns--;
    if (mon.confTurns <= 0) { mon.status = null; lines.push(monName(mon) + '의 혼란이 풀렸다.'); }
    else if (chance(33)) {
      const dmg = Math.max(1, Math.floor(attSelfDmg(mon)));
      mon.hp = Math.max(0, mon.hp - dmg);
      lines.push(monName(mon) + josa(monName(mon), '은/는') + ' 혼란에 빠져 자신을 공격했다! ' + dmg + ' 피해.');
      return false;
    }
  }
  if (mon.status === '마비' && chance(25)) { lines.push(monName(mon) + josa(monName(mon), '은/는') + ' 몸이 저려 움직일 수 없다!'); return false; }
  if (mon.flinched) { mon.flinched = false; lines.push(monName(mon) + josa(monName(mon), '은/는') + ' 풀이 죽어 움직이지 못했다!'); return false; }
  if (mon.charging) { mon.charging = false; lines.push(monName(mon) + josa(monName(mon), '은/는') + ' 힘을 모으느라 움직일 수 없다.'); return false; }
  return true;
}
function attSelfDmg(mon) {
  const A = statsOf(mon);
  return Math.floor(Math.floor((Math.floor((2 * levelOf(mon)) / 5) + 2) * 40 * A.atk / Math.max(1, A.def)) / 50) + 2;
}

function doAttack(side, lines) {
  const att = side === 'p' ? cur() : foeCur();
  const def = side === 'p' ? foeCur() : cur();
  if (att.hp <= 0 || def.hp <= 0) return;
  if (!canAct(att, lines)) return;
  const ch = side === 'p' ? pendingMove : chooseEnemyMove(att, def);
  if (!ch) return;
  if (ch.idx >= 0) {
    if (att.pp[ch.idx] <= 0) { lines.push(monName(att) + josa(monName(att), '은/는') + ' 그 기술을 더 쓸 수 없다!'); return; }
    att.pp[ch.idx]--;
  }
  useMove(att, def, ch.name, lines);
}

function endOfTurn(lines) {
  for (const mon of [cur(), foeCur()]) {
    if (!mon || mon.hp <= 0) continue;
    if (mon.status === '화상') {
      const d = Math.max(1, Math.floor(mon.max / 16));
      mon.hp = Math.max(0, mon.hp - d);
      lines.push(monName(mon) + josa(monName(mon), '은/는') + ' 화상으로 ' + d + ' 피해. (' + hpLine(mon) + ')');
    } else if (mon.status === '독') {
      const d = Math.max(1, Math.floor(mon.max / 8));
      mon.hp = Math.max(0, mon.hp - d);
      lines.push(monName(mon) + josa(monName(mon), '은/는') + ' 독으로 ' + d + ' 피해. (' + hpLine(mon) + ')');
    } else if (mon.status === '맹독') {
      const d = Math.max(1, Math.floor(mon.max * mon.toxicN / 16));
      mon.toxicN = Math.min(15, mon.toxicN + 1);
      mon.hp = Math.max(0, mon.hp - d);
      lines.push(monName(mon) + josa(monName(mon), '은/는') + ' 맹독으로 ' + d + ' 피해. (' + hpLine(mon) + ')');
    }
    if (mon.cursed) {
      const d = Math.max(1, Math.floor(mon.max / 4));
      mon.hp = Math.max(0, mon.hp - d);
      lines.push(monName(mon) + josa(monName(mon), '은/는') + ' 저주로 ' + d + ' 피해.');
    }
  }
}

function afterFaints(lines) {
  const foe = foeCur();
  const me = cur();
  if (foe.hp <= 0) {
    lines.push('■ ' + foeLabel(foe) + josa(foeLabel(foe), '이/가') + ' 쓰러졌다!');
    S.meta.dex[foe.name] = S.meta.dex[foe.name] || { seen: 0, caught: 0 };
    S.meta.dex[foe.name].seen = (S.meta.dex[foe.name].seen || 0) + 1;
    if (B.foeIdx < B.foeParty.length - 1) {
      B.foeIdx++;
      const nf = foeCur();
      lines.push(B.bossName + josa(B.bossName, '은/는') + ' ' + monName(nf) + josa(monName(nf), '을/를') + ' 내보냈다! (' + hpLine(nf) + ', ' + speciesOf(nf).types.join('/') + ')');
      nf.stages = zeroStages();
      if (me.hp <= 0) return checkPlayerFaint(lines);
      return 'continue';
    }
    B.over = true; B.outcome = 'victory';
    lines.push('★ 웨이브 ' + S.run.wave + ' 클리어!');
    return 'victory';
  }
  return checkPlayerFaint(lines);
}

function checkPlayerFaint(lines) {
  const me = cur();
  if (me.hp <= 0) {
    lines.push('■ ' + monName(me) + josa(monName(me), '이/가') + ' 쓰러졌다!');
    me.status = null;
    if (aliveParty().length === 0) {
      B.over = true; B.outcome = 'defeat';
      lines.push('파티가 전멸했다... 모험이 끝났다.');
      return 'defeat';
    }
    B.needSwitch = true;
    lines.push('다음 포켓몬을 선택하세요.');
    return 'needSwitch';
  }
  return 'continue';
}

let pendingMove = null;

function act(action) {
  if (!B || B.over) return { lines: [], outcome: 'blocked' };
  if (B.needSwitch && action.type !== 'switch') return { lines: [], outcome: 'blocked' };
  const lines = [];
  B.turn++;
  cur().protect = false; foeCur().protect = false;
  B.megaReady = false;

  if (action.type === 'mega') {
    const me = cur();
    const stone = me.item;
    const sp = SPECIES[me.name];
    const megaDef = sp && (sp.mega && sp.mega.stone === stone ? sp.mega : (sp.mega2 && sp.mega2.stone === stone ? sp.mega2 : null));
    if (!megaDef) { lines.push('지금은 메가진화할 수 없다. (해당 메가스톤을 지니고 있어야 한다)'); return { lines, outcome: 'continue' }; }
    if (me.megaOn) { lines.push('이미 메가진화했다.'); return { lines, outcome: 'continue' }; }
    me.megaOn = true;
    const nm = maxHpOf(me);
    me.hp = Math.min(nm, me.hp + (nm - me.max)); me.max = nm;
    B.megaReady = true;
    lines.push('◆ ' + megaDef.name + josa(megaDef.name, '으로/로') + ' 메가진화했다! (' + speciesOf(me).types.join('/') + ', ' + hpLine(me) + ')');
    return { lines, outcome: 'continue' };
  }

  if (action.type === 'switch') {
    const tgt = S.run.party[action.index];
    if (!tgt || tgt.hp <= 0) { lines.push('그 포켓몬은 싸울 수 없다.'); return { lines, outcome: 'continue' }; }
    if (action.index === S.run.active) { lines.push('이미 나와 있다.'); return { lines, outcome: 'continue' }; }
    S.run.active = action.index;
    tgt.stages = zeroStages();
    B.needSwitch = false; B.switchOpen = false;
    lines.push('가라! ' + monName(tgt) + '! (' + hpLine(tgt) + ')');
    if (speciesOf(tgt).ab === '위협') {
      const d = applyStage(foeCur(), 'atk', -1);
      if (d) lines.push('위협! ' + foeLabel(foeCur()) + '의 공격이 떨어졌다!');
    }
    doAttack('e', lines);
    endOfTurn(lines);
    const r = afterFaints(lines);
    return { lines, outcome: r };
  }

  if (action.type === 'ball') {
    const ball = action.item;
    if (B.kind === 'boss') { lines.push('보스에게는 볼을 던질 수 없다!'); return { lines, outcome: 'continue' }; }
    if (!S.run.bag[ball] || S.run.bag[ball] <= 0) { lines.push(ball + josa(ball, '이/가') + ' 없다.'); return { lines, outcome: 'continue' }; }
    S.run.bag[ball]--;
    if (S.run.bag[ball] <= 0) delete S.run.bag[ball];
    const foe = foeCur();
    const info = ITEMS[ball] || { rate: 1 };
    let p;
    if (ball === '마스터볼') p = 1;
    else {
      const ratio = foe.hp / foe.max;
      const cost = SPECIES[foe.name].cost || 3;
      p = (info.rate || 1) * (1 - 0.8 * ratio) * (1.05 - cost * 0.05);
      if (foe.status) p *= 1.4;
      p = clamp(p, 0.03, 0.95);
    }
    lines.push(ball + josa(ball, '을/를') + ' 던졌다! (포획 확률 ' + Math.round(p * 100) + '%)');
    if (Math.random() < p) {
      lines.push('■ ' + monName(foe) + josa(monName(foe), '을/를') + ' 잡았다!');
      /* 도감·사탕·해금은 파티에 넣을지와 상관없이 지금 남긴다 */
      const rec = recordCatch(foe);
      if (rec.base && !rec.wasUnlocked) lines.push('■ ' + rec.base + ' 계열이 해금되었다! 다음 모험에서 ' + rec.base + '부터 키워 진화시킬 수 있다.');
      /* 여섯 마리 전에는 묻지 않고 바로 파티에 넣는다. 가득 찼을 때만 화면에서 교체할지 고른다. */
      const auto = S.run.party.length < 6;
      if (auto) {
        addToParty(foe);
        lines.push('■ ' + monName(foe) + josa(monName(foe), '이/가') + ' 파티에 들어왔다. (Lv.' + levelOf(foe) + ', 파티 ' + S.run.party.length + '/6)');
      } else {
        lines.push('■ 파티가 6마리로 가득 찼다. 이어서 파티에 넣을지 고른다.');
      }
      lastCatch = { mon: foe, base: rec.base, wasUnlocked: rec.wasUnlocked, auto: auto };
      B.over = true; B.outcome = 'caught';
      return { lines, outcome: 'caught' };
    }
    lines.push('아! 아깝다! ' + monName(foe) + josa(monName(foe), '이/가') + ' 볼에서 빠져나왔다!');
    doAttack('e', lines);
    endOfTurn(lines);
    return { lines, outcome: afterFaints(lines) };
  }

  if (action.type === 'run') {
    if (!B.canRun) { lines.push('보스에게서는 도망칠 수 없다!'); return { lines, outcome: 'continue' }; }
    B.runTries++;
    if (chance(50)) {
      B.over = true; B.outcome = 'fled';
      lines.push('무사히 도망쳤다. (보상 없이 다음 웨이브로)');
      return { lines, outcome: 'fled' };
    }
    lines.push('도망치지 못했다!');
    doAttack('e', lines);
    endOfTurn(lines);
    return { lines, outcome: afterFaints(lines) };
  }

  /* 기술 사용 */
  const me = cur(), foe = foeCur();
  const mi = action.index;
  const mvName = mi < 0 ? '발버둥' : me.moves[mi];
  if (!mvName) return { lines: ['잘못된 선택입니다.'], outcome: 'continue' };
  if (mi >= 0) {
    if (me.pp[mi] <= 0) { lines.push('그 기술은 PP가 없다.'); return { lines, outcome: 'continue' }; }
    me.pp[mi]--;
  }

  if (!canAct(me, lines)) {
    doAttack('e', lines);
    endOfTurn(lines);
    return { lines, outcome: afterFaints(lines) };
  }

  const em = chooseEnemyMove(foe, me);
  const mv = MOVES[mvName];
  const ePri = em.idx >= 0 ? (MOVES[em.name].fx && MOVES[em.name].fx.pri) || 0 : 0;
  const mPri = (mv.fx && mv.fx.pri) || 0;
  let meFirst;
  if (mPri !== ePri) meFirst = mPri > ePri;
  else meFirst = speedTiebreak(me, foe);

  const doMe = () => { if (me.hp > 0 && foe.hp > 0) useMove(me, foe, mvName, lines); };
  const doFoe = () => {
    if (foe.hp <= 0 || me.hp <= 0) return;
    if (!canAct(foe, lines)) return;
    if (em.idx >= 0) { if (foe.pp[em.idx] <= 0) return; foe.pp[em.idx]--; }
    useMove(foe, me, em.name, lines);
  };

  if (meFirst) { doMe(); doFoe(); } else { doFoe(); doMe(); }
  endOfTurn(lines);
  return { lines, outcome: afterFaints(lines) };
}

/* 포획한 순간의 기록 — 도감·사탕·해금·누적 포획 수. 파티에 넣지 않아도 남는다. */
function recordCatch(mon) {
  const base = baseStarterOf(mon.name);
  const wasUnlocked = base ? !!S.meta.unlocked[base] : true;
  if (mon._recorded) return { base: base || null, wasUnlocked };
  mon._recorded = true;
  S.meta.dex[mon.name] = S.meta.dex[mon.name] || { seen: 0, caught: 0 };
  S.meta.dex[mon.name].caught = (S.meta.dex[mon.name].caught || 0) + 1;
  addCandy(mon.name, 1);
  S.run.totalCaught = (S.run.totalCaught || 0) + 1;
  unlockLine(mon.name);
  return { base: base || null, wasUnlocked };
}

/* 파티에 넣기 — 잡은 순간의 레벨을 기준점으로 잡아 lvBonus 로 옮긴다.
   그래서 잡은 웨이브에서는 잡을 때 레벨 그대로이고, 다음 웨이브부터 같이 오르며
   이상한사탕·경험치공유·사탕에도 그대로 반응한다(fixedLv 처럼 얼어붙지 않는다). */
function addToParty(mon, replaceIdx) {
  const rec = recordCatch(mon);
  const caughtLv = mon.fixedLv ? clamp(mon.fixedLv, 1, 100) : levelOf(mon);
  mon.fixedLv = 0;
  mon.caughtLv = caughtLv;
  mon.lvBonus = caughtLv - (waveBaseLevel() + candyBonus(mon.name));
  mon.stages = zeroStages(); mon.status = null; mon.megaOn = false; mon.bondOn = false;
  mon.lvSeen = caughtLv;
  const i = (replaceIdx == null || replaceIdx === '') ? -1 : Math.floor(Number(replaceIdx));
  if (i >= 0 && i < S.run.party.length) {
    const old = S.run.party[i];
    S.run.party[i] = mon;
    return { added: true, replaced: old ? monName(old) : null, index: i, rec };
  }
  if (S.run.party.length < 6) {
    S.run.party.push(mon);
    return { added: true, replaced: null, index: S.run.party.length - 1, rec };
  }
  return { added: false, replaced: null, index: -1, rec };
}
function addCandy(name, n) { S.meta.candy[name] = Math.min(10, (S.meta.candy[name] || 0) + n); }

/* ------------------------------------------------------------------ 보상·상점·알 */
const REWARD_POOL = [
  ['상처약', 14], ['좋은상처약', 10], ['풀회복약', 5], ['기력의조각', 5],
  ['몬스터볼', 12], ['슈퍼볼', 9], ['하이퍼볼', 6], ['이상한사탕', 8],
  ['부적금화', 4], ['경험치공유', 4], ['기술머신', 7], ['유대변화의증표', 2],
  ['리자몽나이트X', 1], ['루카리오나이트', 1], ['가디안나이트', 1], ['한카리아스나이트', 1],
  ['갸라도스나이트', 1], ['보만다나이트', 1], ['메타그로스나이트', 1], ['마기라스나이트', 1],
  ['이상해꽃나이트', 1], ['거북왕나이트', 1], ['리자몽나이트Y', 1],
];
function rollRewards() {
  const out = [];
  const pool = REWARD_POOL.slice();
  while (out.length < 3 && pool.length) {
    const total = pool.reduce((a, b) => a + b[1], 0);
    let r = Math.random() * total;
    let idx = 0;
    for (; idx < pool.length; idx++) { r -= pool[idx][1]; if (r <= 0) break; }
    const [name] = pool.splice(Math.min(idx, pool.length - 1), 1)[0];
    out.push(name);
  }
  return out;
}
function grantItem(name, n) {
  n = n || 1;
  if (name === '바우처') { S.run.vouchers += n; return; }
  if (name === '기술머신') {
    const mv = pick(TMS);
    S.run.bag['기술머신:' + mv] = (S.run.bag['기술머신:' + mv] || 0) + n;
    return;
  }
  S.run.bag[name] = (S.run.bag[name] || 0) + n;
}
function itemLabel(key) { return key.startsWith('기술머신:') ? '기술머신 — ' + key.split(':')[1] : key; }

/* 레벨에 도달한 진화 대기열 — 연출 화면에서 하나씩 적용한다 */
function evolutionQueue() {
  const q = [];
  S.run.party.forEach((mon, i) => {
    const sp = SPECIES[mon.name];
    if (!sp || !sp.evo || !SPECIES[sp.evo.to]) return;
    if (levelOf(mon) < sp.evo.lv) return;
    q.push({ i, from: mon.name, to: sp.evo.to });
  });
  return q;
}
function applyEvolution(i, to) {
  const mon = S.run.party[i];
  if (!mon) return;
  mon.name = to;
  learnOnLevel(mon, 0, levelOf(mon));
  mon.pp = mon.moves.map((m) => (MOVES[m] ? MOVES[m].pp : 10));
  const nm = maxHpOf(mon);
  mon.hp = Math.min(nm, mon.hp + Math.max(0, nm - mon.max));
  mon.max = nm;
}

function nextWave() {
  S.run.wave++;
  if (S.run.wave > 100 && !S.meta.classicCleared) S.meta.classicCleared = true;
  syncLevels();
  /* 웨이브를 넘기면 기술 PP가 모두 회복된다 */
  for (const p of S.run.party) p.pp = p.moves.map((m) => (MOVES[m] ? MOVES[m].pp : 10));
  const evos = evolutionQueue();
  S.meta.bestWave = Math.max(S.meta.bestWave || 0, S.run.wave);
  S.meta.voucher = S.run.vouchers;
  saveNow();
  return evos;
}

/* ------------------------------------------------------------------ 아이템 사용 */
function useBagItem(key, targetIdx) {
  const lines = [];
  if (key === '부적금화') { S.run.amulet = true; lines.push('부적금화를 썼다! 이번 모험 동안 코인 획득이 1.5배가 된다.'); return lines; }
  if (key === '경험치공유') {
    for (const p of S.run.party) { p.lvBonus = (p.lvBonus || 0) + 1; }
    syncLevels();
    lines.push('경험치공유를 썼다! 파티 전원의 레벨이 1 올랐다.');
    return lines;
  }
  const mon = S.run.party[targetIdx];
  if (!mon) { lines.push('대상이 없다.'); return lines; }
  if (key === '이상한사탕') { mon.lvBonus = (mon.lvBonus || 0) + 1; syncLevels(); lines.push(monName(mon) + '의 레벨이 1 올랐다! (Lv.' + levelOf(mon) + ')'); return lines; }
  const it = ITEMS[key];
  if (!it) { lines.push('쓸 수 없는 도구다.'); return lines; }
  if (it.kind === 'heal') {
    if (mon.hp <= 0) { lines.push(monName(mon) + josa(monName(mon), '은/는') + ' 기절해 있어 회복할 수 없다.'); return lines; }
    const before = mon.hp;
    mon.hp = Math.min(mon.max, mon.hp + it.hp);
    if (it.cure) { mon.status = null; mon.toxicN = 0; }
    lines.push(monName(mon) + '의 체력이 ' + (mon.hp - before) + ' 회복됐다. (' + hpLine(mon) + ')');
    return lines;
  }
  if (it.kind === 'revive') {
    if (mon.hp > 0) { lines.push('기절하지 않았다.'); return lines; }
    mon.hp = Math.floor(mon.max / 2);
    lines.push(monName(mon) + josa(monName(mon), '을/를') + ' 되살렸다! (' + hpLine(mon) + ')');
    return lines;
  }
  if (it.kind === 'megastone') {
    if (it.stone === '리자몽나이트X' || it.stone === '리자몽나이트Y') {
      if (mon.name !== '리자몽') { lines.push('리자몽만 쓸 수 있는 메가스톤이다.'); return lines; }
    } else if (MEGA_STONES[it.stone] !== mon.name) {
      lines.push(MEGA_STONES[it.stone] + '만 쓸 수 있는 메가스톤이다.'); return lines;
    }
    mon.item = it.stone;
    lines.push(monName(mon) + josa(monName(mon), '이/가') + ' ' + it.stone + josa(it.stone, '을/를') + ' 지녔다. 배틀에서 메가진화할 수 있다!');
    return lines;
  }
  if (it.kind === 'bond') {
    if (mon.name !== '개굴마르' && mon.name !== '개굴닌자') { lines.push('개굴마르 계열에게만 쓸 수 있다.'); return lines; }
    mon.bond = true;
    if (mon.name === '개굴마르' && levelOf(mon) >= 16) {
      mon.name = '개굴닌자';
      const nm = maxHpOf(mon);
      mon.hp = Math.min(nm, mon.hp + (nm - mon.max)); mon.max = nm;
      mon.moves = pickMoves('개굴닌자', levelOf(mon));
      mon.pp = mon.moves.map((m) => MOVES[m].pp);
      lines.push('개굴마르가 개굴닌자로 진화하고 유대변화의 증표가 빛났다!');
    } else {
      lines.push(monName(mon) + '에게 유대변화의 증표가 깃들었다. 상대를 쓰러뜨리면 각성한다!');
    }
    return lines;
  }
  lines.push('지금은 쓸 수 없다.');
  return lines;
}

function useTM(key, targetIdx, slot) {
  const mv = key.split(':')[1];
  const mon = S.run.party[targetIdx];
  if (!mon) return ['대상이 없다.'];
  if (mon.moves.includes(mv)) return [monName(mon) + josa(monName(mon), '은/는') + ' 이미 ' + mv + josa(mv, '을/를') + ' 배우고 있다.'];
  mon.moves[slot] = mv;
  mon.pp[slot] = MOVES[mv].pp;
  return [monName(mon) + josa(monName(mon), '이/가') + ' ' + (slot + 1) + '번째 기술을 ' + mv + josa(mv, '으로/로') + ' 바꿨다!'];
}

/* ------------------------------------------------------------------ 알 */
function openEgg() {
  if (S.run.vouchers <= 0) return { ok: false, msg: '바우처가 없다. 보스를 이기면 바우처를 받는다.' };
  S.run.vouchers--;
  S.meta.voucher = S.run.vouchers;
  S.meta.eggs = (S.meta.eggs || 0) + 1;
  const all = Object.keys(SPECIES);
  const total = all.reduce((a, n) => a + Math.max(1, 11 - SPECIES[n].cost), 0);
  let r = Math.random() * total;
  let name = all[0];
  for (const n of all) { r -= Math.max(1, 11 - SPECIES[n].cost); if (r <= 0) { name = n; break; } }
  const base = baseStarterOf(name);
  const dup = base ? !!S.meta.unlocked[base] : true;
  if (base) unlock(base);
  if (dup) addCandy(name, 2);
  /* 부화 기록 — 언제나 다시 펼쳐 볼 수 있게 최근 20개를 남긴다 */
  const rec = { name, base: base || null, dup, wave: S.run ? S.run.wave : 0, at: Date.now() };
  S.meta.eggHistory = (Array.isArray(S.meta.eggHistory) ? S.meta.eggHistory : []).concat(rec).slice(-20);
  saveNow();
  return { ok: true, name, dup, base: base || null, wave: rec.wave, at: rec.at };
}

/* ------------------------------------------------------------------ 디버그 */
function debugWin() {
  if (!B) return;
  B.foeParty.forEach((f) => { f.hp = 0; });
  B.foeIdx = B.foeParty.length - 1;
  B.over = true; B.outcome = 'victory';
}
