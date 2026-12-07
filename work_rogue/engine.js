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

function migrateGimmicks() {
  if (!S.run) return 0;
  let n = 0;
  if (!S.run.keys || typeof S.run.keys !== 'object') { S.run.keys = { dyna: false, tera: true, z: false }; n++; }
  else S.run.keys = Object.assign({ dyna: false, tera: true, z: false }, S.run.keys);
  for (const p of (S.run.party || [])) {
    if (!p.teraType) { p.teraType = (SPECIES[p.name] && SPECIES[p.name].types[0]) || '노말'; n++; }
    if (p.dynaOn) { p.dynaOn = false; p.dynaTurns = 0; if (p.baseMax) { p.max = p.baseMax; p.baseMax = 0; } p.hp = Math.min(p.hp, p.max); n++; }
  }
  return n;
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
    migrateGimmicks();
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
/* ------------------------------------------------------------------ 4대 기믹 */
function megaFormsOf(name) { const sp = SPECIES[name]; return (sp && sp.megas) || []; }
function megaFormFor(mon) {
  if (!mon.megaOn) return null;
  const forms = megaFormsOf(mon.name);
  if (!forms.length) return null;
  if (!mon.item) return forms.find((f) => !f.stone && (!f.needMove || mon.moves.includes(f.needMove))) || null;
  return forms.find((f) => f.stone && f.stone === mon.item) || null;
}
function canMegaEvolve(mon) {
  if (!mon || mon.megaOn || mon.dynaOn) return null;
  const forms = megaFormsOf(mon.name);
  if (!forms.length) return null;
  if (!mon.item) return forms.find((f) => !f.stone && (!f.needMove || mon.moves.includes(f.needMove))) || null;
  return forms.find((f) => f.stone && f.stone === mon.item) || null;
}
function defTypesOf(mon) {
  if (mon.teraOn && mon.teraType) return [mon.teraType];
  if (mon.typeOverride) return [mon.typeOverride];
  const ts = speciesOf(mon).types.slice();
  if (mon.addedTypes && mon.addedTypes.length) {
    for (const t of mon.addedTypes) if (!ts.includes(t)) ts.push(t);
  }
  return ts;
}
function moveTypeOf(att, move) {
  if (!move) return '노말';
  if (move.fx && move.fx.teraBlast && att && att.teraOn && att.teraType) return att.teraType;
  if (move.fx && move.fx.revelation && att) {
    const sp = speciesOf(att);
    if (sp && sp.types && sp.types[0]) return sp.types[0];
  }
  return move.type;
}

/* ------------------------------------------------------------------ 원시회귀·합체·울트라버스트 */
function primalFormFor(mon) {
  if (!mon || typeof PRIMAL_FORMS === 'undefined') return null;
  const f = PRIMAL_FORMS[mon.name];
  if (!f) return null;
  return mon.item === f.item ? f : null;
}
function primalFormOf(mon) {
  if (!mon || !mon.primalOn || typeof PRIMAL_FORMS === 'undefined') return null;
  return PRIMAL_FORMS[mon.name] || null;
}
function fusionFormOf(mon) {
  if (!mon || !mon.fused || typeof FUSION_FORMS === 'undefined') return null;
  return FUSION_FORMS[mon.name] || null;
}
function ultraFormOf(mon) {
  if (!mon || !mon.ultraOn || typeof ULTRA_NECROZMA === 'undefined') return null;
  return ULTRA_NECROZMA;
}
function displayNameOf(mon) {
  if (!mon) return '';
  const uf = ultraFormOf(mon); if (uf) return uf.name;
  const pf = primalFormOf(mon); if (pf) return pf.name;
  return mon.name;
}
/* 원시회귀 — 구슬을 지닌 가이오가·그란돈이 배틀에 나오면 저절로 변신한다(메가진화와 별개) */
function tryPrimal(mon, lines) {
  if (!mon || mon.hp <= 0) return false;
  if (mon.primalOn) return false;
  const f = primalFormFor(mon);
  if (!f) return false;
  mon.primalOn = true;
  const nm = maxHpOf(mon);
  mon.hp = Math.max(1, Math.min(nm, mon.hp + Math.max(0, nm - mon.max)));
  mon.max = nm;
  if (lines) {
    lines.push('◆ ' + (mon.shiny ? '이로치 ' : '') + f.name + josa(f.name, '은/는') + ' 원시회귀했다!');
    lines.push('타입 ' + f.types.join('/') + ' · 특성 ' + f.ab + ' — ' + f.ab + ' 효과가 필드를 덮었다. (' + hpLine(mon) + ')');
  }
  return true;
}
/* 지금 필드에 나와 있는 시작의바다·끝의대지 */
function fieldAbility() {
  if (!B || !S || !S.run) return null;
  const list = [];
  try { const f = foeCur(); if (f && f.hp > 0) list.push(f); } catch (e) { }
  try { const m = cur(); if (m && m.hp > 0) list.push(m); } catch (e) { }
  for (const x of list) {
    const ab = speciesOf(x).ab;
    if (ab === '시작의바다' || ab === '끝의대지') return ab;
  }
  return null;
}
/* 원시회귀 날씨가 그 타입 기술의 위력을 몇 배로 하는지 */
function fieldMoveMul(mt) {
  const fab = fieldAbility();
  if (fab === '시작의바다' && mt === '물') return 1.5;
  if (fab === '끝의대지' && mt === '불꽃') return 1.5;
  return 1;
}
function canUltraBurst(mon) {
  if (!mon) return null;
  const ff = fusionFormOf(mon);
  if (!ff || !ff.ultra || mon.ultraOn) return null;
  if (mon.item !== '울트라네크로즈마Z') return null;
  return ff.ultra;
}
/* 전용 Z크리스탈 — 합체·울트라 폼도 원래 종의 전용 Z를 쓸 수 있다 */
function zCrystalUserOk(zc, mon) {
  if (!zc) return false;
  if (!zc.exclusive) return true;
  if (zc.species === mon.name) return true;
  if (zc.species === '네크로즈마' && typeof FUSION_FORMS !== 'undefined') {
    const ff = FUSION_FORMS[mon.name];
    if (ff && ff.necrozma) return true;
  }
  return false;
}

function speciesOf(mon) {
  const uf = ultraFormOf(mon);
  if (uf) return uf;
  const pf = primalFormOf(mon);
  if (pf) return pf;
  const ff = fusionFormOf(mon);
  if (ff) return ff;
  const sp = SPECIES[mon.name];
  const mf = megaFormFor(mon);
  if (mf) return mf;
  if (mon.bondOn && mon.name === '개굴닌자') {
    return { types: ['물', '악'], base: [72, 145, 67, 153, 71, 132], ab: '유대변화' };
  }
  if (mon.abOverride) return Object.assign({}, sp, { ab: mon.abOverride });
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

function typeEff(moveType, defTypes, ignoreImm) {
  let m = 1;
  for (const t of defTypes) {
    const row = CHART[moveType];
    if (row && row[t] !== undefined) {
      if (row[t] === 0 && ignoreImm) continue;
      m *= row[t];
    }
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

/* 기술 배치 — 합체 폼은 SPECIES 가 아니라 FUSION_FORMS 에 학습 목록이 있다 */
function learnListOf(name) {
  const sp = SPECIES[name];
  if (sp && sp.learn) return sp.learn;
  if (typeof FUSION_FORMS !== 'undefined') {
    const ff = FUSION_FORMS[name];
    if (ff && ff.learn) return ff.learn;
  }
  return null;
}
function availableMoves(name, level) {
  const learn = learnListOf(name) || [];
  return learn.filter(([lv]) => lv <= level).map(([, m]) => m);
}
function pickMoves(name, level) {
  let all = availableMoves(name, level).filter((m, i, a) => a.indexOf(m) === i);
  if (!all.length) { const l = learnListOf(name); all = [l && l.length ? l[0][1] : '몸통박치기']; }
  let chosen = all.slice(-4);
  if (!chosen.some((m) => MOVES[m] && MOVES[m].cat !== '변화')) chosen[0] = '몸통박치기';
  chosen = chosen.slice(0, 4);
  /* 전용기는 가능하면 꼭 들고 나오게 한다 (레벨이 높은 것 하나) */
  if (typeof SIGNATURE_LEARN !== 'undefined' && SIGNATURE_LEARN[name]) {
    const avail = SIGNATURE_LEARN[name].filter(([lv]) => lv <= level).map(([, m]) => m).filter((m) => MOVES[m]);
    const want = avail[avail.length - 1];
    if (want && !chosen.includes(want)) {
      if (chosen.length < 4) chosen.push(want);
      else {
        let worst = 0, worstPow = Infinity;
        chosen.forEach((m, i) => {
          const mm = MOVES[m];
          const pw = mm && mm.cat !== '변화' ? mm.pow : 0;
          if (pw < worstPow) { worstPow = pw; worst = i; }
        });
        chosen[worst] = want;
      }
    }
  }
  return chosen;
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
    teraType: (SPECIES[name] && SPECIES[name].types[0]) || '노말', teraOn: false,
    dynaOn: false, dynaTurns: 0, baseMax: 0,
    gmax: !!opts.gmax || (typeof GMAX_SPECIES !== 'undefined' && GMAX_SPECIES.includes(name)),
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
  const learn = learnListOf(mon.name);
  if (!learn) return [];
  const gained = [];
  for (const [lv, mv] of learn) {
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
  /* 새 모험을 시작하면 진행 중이던 배틀은 끝난 것으로 본다 */
  B = null; pendingMove = null;
  const meta = S.meta;
  S.run = {
    wave: 1, coins: 500, party: [], active: 0, bag: { '상처약': 2, '몬스터볼': 5 },
    vouchers: meta.voucher || 0, amulet: false, cleared: false, endless: false,
    keys: { dyna: false, tera: true, z: false },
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
/* 포켓로그 정통 — 야생에서 잡거나 알에서 부화하면 그 계열의 1단계가 해금된다.
   스타팅 계열이 아닌 일반 포켓몬도 똑같이 그 계열의 가장 낮은 1단계(baseOf)를 해금한다. */
function unlockLine(name) {
  const base = baseOf(name);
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
    used: { mega: false, dyna: false, tera: false, z: false, ultra: false },
  };
  if (!S.run.keys) S.run.keys = { dyna: false, tera: false, z: false };
  for (const p of S.run.party) {
    p.stages = zeroStages(); p.protect = false; p.megaOn = false; p.charging = false;
    p.teraOn = false; p.dynaOn = false; p.dynaTurns = 0;
    p.primalOn = false; p.ultraOn = false;
    if (p.baseMax) { p.max = p.baseMax; p.baseMax = 0; }
    /* 배틀을 새로 시작하면 원시회귀·울트라버스트 전의 종족값으로 돌아간다 */
    const base = maxHpOf(p);
    p.max = base;
    if (p.hp > p.max) p.hp = p.max;
    if (p.hp <= 0) p.status = null;
  }
  const first = S.run.party.findIndex((p) => p.hp > 0);
  if (first >= 0) S.run.active = first;
  /* 배틀 등장 시 원시회귀 — 구슬을 지닌 가이오가·그란돈이 저절로 변신한다 */
  const preLines = [];
  for (const p of S.run.party) if (p.hp > 0) tryPrimal(p, preLines);
  for (const f of B.foeParty) tryPrimal(f, preLines);
  B.startLines = preLines;
  return preLines;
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
  if (pair === '으로/로') {
    const str = String(word);
    const last = str[str.length - 1];
    if (/[A-Za-z0-9]/.test(last)) return '로';
    const m = str.replace(/[^가-힣]+$/, '');
    if (!m.length) return '로';
    const c = m.charCodeAt(m.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return '로';
    const jong = (c - 0xAC00) % 28;
    if (jong === 0 || jong === 8) return '로';
    return '으로';
  }
  return hasBatchim(word) ? a : b;
}

function monName(mon) { return (mon.shiny ? '이로치 ' : '') + displayNameOf(mon) + (mon.bondOn ? '(유대변화)' : ''); }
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
  const ignoreSt = !!(move.fx && move.fx.ignoreStages);
  const atk = atkBase * (ignoreSt ? 1 : stageMul(att.stages[phys ? 'atk' : 'spa'])) * (att.status === '화상' && phys ? 0.5 : 1);
  const dfn = defBase * (ignoreSt ? 1 : stageMul(def.stages[phys ? 'def' : 'spd']));
  const L = levelOf(att);
  let dmg = Math.floor(Math.floor((Math.floor((2 * L) / 5) + 2) * move.pow * atk / Math.max(1, dfn)) / 50) + 2;
  const mt = moveTypeOf(att, move);
  const sp = speciesOf(att);
  const origStab = sp.types.includes(mt);
  const teraStab = !!(att.teraOn && att.teraType === mt);
  const stabMul = teraStab ? (origStab ? 2 : 1.5) : (origStab ? 1.5 : 1);
  if (stabMul !== 1) dmg = Math.floor(dmg * stabMul);
  const eff = typeEff(mt, defTypesOf(def), move.fx && move.fx.ignoreImmunity);
  dmg = Math.floor(dmg * eff);
  /* 원시회귀 특성의 날씨 — 필드 전체에 적용된다 */
  dmg = Math.floor(dmg * fieldMoveMul(mt));
  /* 특성 */
  const ab = sp.ab;
  if ((ab === '맹화' && mt === '불꽃') || (ab === '급류' && mt === '물') || (ab === '심록' && mt === '풀')) {
    if (att.hp <= att.max / 3) dmg = Math.floor(dmg * 1.5);
  }
  if (ab === '적응력' && sp.types.includes(mt)) dmg = Math.floor(dmg * 4 / 3);
  if (def && speciesOf(def).ab === '두꺼운지방') {
    if (mt === '불꽃' || mt === '얼음') dmg = Math.floor(dmg / 2);
  }
  if (sp.ab === '메가런처' && (mt === '물' || mt === '악')) dmg = Math.floor(dmg * 1.5);
  if (sp.ab === '단단한발톱' && (move.fx && move.fx.crit)) dmg = Math.floor(dmg * 4 / 3);
  const crit = (move.fx && move.fx.alwaysCrit) ? true : chance(move.fx && move.fx.crit ? 12.5 : 6.25);
  if (crit) dmg = Math.floor(dmg * 1.5);
  dmg = Math.floor(dmg * (0.85 + Math.random() * 0.15));
  return { dmg: Math.max(1, dmg), eff, crit };
}

function useMove(att, def, moveName, lines, override) {
  const base = MOVES[moveName];
  if (!base && !override) return;
  let move = Object.assign({}, base || {}, override || {});
  let label = (override && override.name) || moveName;
  let dynaFx = null;
  /* 다이맥스 중에는 기술이 다이맥스 기술(또는 거다이맥스 기술)로 바뀐다 */
  if (att.dynaOn && !override) {
    if (move.cat === '변화') {
      label = '다이월';
      move = { type: '노말', cat: '변화', pow: 0, acc: null, fx: { protect: 1 } };
    } else {
      const mt = moveTypeOf(att, move);
      const gAll = (att.gmax && typeof GMAX !== 'undefined' && GMAX[att.name]) ? [GMAX[att.name]].concat(GMAX[att.name].alt || []) : [];
      const g = gAll.find((x) => x.type === mt) || null;
      if (g) {
        dynaFx = g.fx || null;
        label = g.move;
        move = Object.assign({}, move, { type: mt, pow: g.pow || maxMovePower(move.pow), acc: null });
      } else {
        const mx = MAX_MOVES[mt] || MAX_MOVES['노말'];
        dynaFx = mx.fx || null;
        label = mx.name;
        move = Object.assign({}, move, { type: mt, pow: maxMovePower(move.pow), acc: null });
      }
    }
  }
  if (att.charging) { att.charging = false; }
  lines.push(monName(att) + '의 ' + label + '!');
  /* 원시회귀 특성의 날씨 — 불꽃/물 기술을 막아 버린다 */
  const fabBlock = fieldAbility();
  if (fabBlock === '시작의바다' && moveTypeOf(att, move) === '불꽃') {
    lines.push('■ 시작의바다의 폭우가 불꽃 기술을 꺼 버렸다!');
    return;
  }
  if (fabBlock === '끝의대지' && moveTypeOf(att, move) === '물') {
    lines.push('■ 끝의대지가 물 기술을 말려 버렸다!');
    return;
  }
  /* 명중 판정 */
  if (move.acc !== null) {
    const acc = move.acc * accMul(att.stages.acc) / accMul(def.stages.eva);
    if (!chance(acc)) {
      lines.push('하지만 공격이 빗나갔다!');
      return;
    }
  }
  if (def.protect && !move.pierce) { lines.push(monName(def) + josa(monName(def), '이/가') + ' 방어막으로 막았다!'); return; }
  if (def.protect && move.pierce) { lines.push(monName(def) + '의 방어막을 뚫고 공격했다!'); move = Object.assign({}, move, { pow: Math.max(1, Math.floor(move.pow / 4)) }); }
  let eff = move.cat === '변화' ? 1 : typeEff(moveTypeOf(att, move), defTypesOf(def), move.fx && move.fx.ignoreImmunity);
  if (move.cat !== '변화' && eff === 0) {
    if (move.fx && move.fx.ignoreImmunity) eff = 1;
    else { lines.push(monName(def) + '에게 효과가 없다!'); return; }
  }
  const fx = move.fx || {};
  /* 변화 기술 — 여러 효과가 함께 붙은 기술도 모두 처리한다 */
  if (move.cat === '변화') {
    let acted = false;
    if (fx.hpCost) {
      const cost = Math.max(1, Math.floor(att.max * fx.hpCost));
      att.hp = Math.max(1, att.hp - cost);
      lines.push('■ ' + monName(att) + josa(monName(att), '은/는') + ' 체력을 ' + cost + ' 깎아 힘을 끌어냈다! (' + hpLine(att) + ')');
      acted = true;
    }
    if (fx.allStats) {
      for (const k of STAT_KEYS) applyStage(att, k, fx.allStats);
      lines.push('■ ' + monName(att) + '의 모든 능력이 크게 올라갔다! ' + stageLine(att).trim());
      acted = true;
    }
    if (fx.fixedFoeHp && def.hp > 0) {
      const d = Math.max(1, Math.floor(def.hp * fx.fixedFoeHp));
      def.hp = Math.max(0, def.hp - d);
      lines.push(monName(def) + '에게 ' + d + ' 피해! (' + hpLine(def) + ')');
      acted = true;
    }
    if (fx.protect) { att.protect = true; lines.push(monName(att) + josa(monName(att), '이/가') + ' 방어 태세를 갖췄다!'); acted = true; }
    if (fx.heal) {
      const heal = Math.floor(att.max * fx.heal);
      att.hp = Math.min(att.max, att.hp + heal);
      lines.push(monName(att) + '의 체력이 ' + heal + ' 회복되었다! (' + hpLine(att) + ')');
      acted = true;
    }
    if (fx.cure && att.status) { att.status = null; att.toxicN = 0; lines.push(monName(att) + '의 상태이상이 치료되었다!'); acted = true; }
    if (fx.field) { lines.push('■ ' + fx.field + ' 효과가 필드에 깔렸다!'); acted = true; }
    if (fx.hazard) { lines.push('발밑에 스텔스록이 깔렸다! (이번 모험에서는 상대 진영에만 적용)'); acted = true; }
    if (fx.curse) {
      att.hp = Math.max(1, att.hp - Math.floor(att.max / 2));
      def.cursed = true;
      lines.push(monName(att) + josa(monName(att), '은/는') + ' 자신의 체력을 깎아 ' + monName(def) + '에게 저주를 걸었다!');
      acted = true;
    }
    if (fx.addType && def.hp > 0) {
      def.addedTypes = def.addedTypes || [];
      if (speciesOf(def).types.includes(fx.addType) || def.addedTypes.includes(fx.addType)) {
        lines.push(monName(def) + josa(monName(def), '은/는') + ' 이미 ' + fx.addType + ' 타입이다!');
      } else {
        def.addedTypes.push(fx.addType);
        lines.push(monName(def) + '에게 ' + fx.addType + ' 타입이 더해졌다!');
      }
      acted = true;
    }
    if (fx.setType && def.hp > 0) {
      def.typeOverride = fx.setType;
      lines.push(monName(def) + josa(monName(def), '은/는') + ' ' + fx.setType + ' 타입이 되었다!');
      acted = true;
    }
    if (fx.swapStages && def.hp > 0) {
      const a = att.stages, d = def.stages;
      for (const k of Object.keys(a)) { const t = a[k]; a[k] = d[k] || 0; d[k] = t; }
      lines.push(monName(att) + josa(monName(att), '은/는') + ' ' + monName(def) + '와 능력 변화를 맞바꿨다!');
      acted = true;
    }
    if (fx.sketch) {
      const pool = (def.moves || []).filter((m) => MOVES[m] && !att.moves.includes(m));
      if (pool.length) {
        const got = pick(pool);
        if (att.moves.length < 4) { att.moves.push(got); att.pp.push(MOVES[got].pp); }
        else {
          let worst = 0, wp = Infinity;
          att.moves.forEach((m, i) => { const mm = MOVES[m]; const pw = mm && mm.cat !== '변화' ? mm.pow : 0; if (pw < wp) { wp = pw; worst = i; } });
          att.moves[worst] = got; att.pp[worst] = MOVES[got].pp;
        }
        lines.push('■ ' + monName(att) + josa(monName(att), '은/는') + ' ' + got + josa(got, '을/를') + ' 베껴 그렸다!');
      } else lines.push('베낄 기술이 없었다!');
      acted = true;
    }
    if (fx.doodle) {
      att.abOverride = speciesOf(def).ab || '';
      lines.push('■ ' + monName(att) + josa(monName(att), '은/는') + ' ' + monName(def) + '의 특성 ' + att.abOverride + josa(att.abOverride, '을/를') + ' 베꼈다!');
      acted = true;
    }
    if (fx.powder) {
      def.powdered = true;
      lines.push(monName(def) + '에게 분진을 뿌렸다! 불꽃 기술을 쓰면 폭발한다.');
      acted = true;
    }
    if (fx.status && def.hp > 0) {
      if (def.status) lines.push(monName(def) + josa(monName(def), '은/는') + ' 이미 상태이상이다.');
      else tryStatus(def, fx.status, lines, monName(def));
      acted = true;
    }
    if (fx.stat) {
      const st = fx.stat;
      const target = st.who === 'self' ? att : def;
      const diff = applyStage(target, st.stat, st.stage);
      if (diff === 0) lines.push(monName(target) + '의 ' + STAT_NAMES[st.stat] + josa(STAT_NAMES[st.stat], '은/는') + ' 더 이상 변하지 않는다.');
      else lines.push(monName(target) + '의 ' + STAT_NAMES[st.stat] + josa(STAT_NAMES[st.stat], '이/가') + ' ' + (diff > 0 ? '올라갔다' : '떨어졌다') + '! ' + stageLine(target).trim());
      acted = true;
    }
    if (fx.selfStats) for (const [k, n2] of fx.selfStats) {
      const d2 = applyStage(att, k, n2);
      if (d2) lines.push(monName(att) + '의 ' + STAT_NAMES[k] + josa(STAT_NAMES[k], '이/가') + ' ' + (d2 > 0 ? '올라갔다' : '떨어졌다') + '!');
    }
    if (fx.foeStats) for (const [k, n2] of fx.foeStats) {
      const d3 = applyStage(def, k, n2);
      if (d3) lines.push(monName(def) + '의 ' + STAT_NAMES[k] + josa(STAT_NAMES[k], '이/가') + ' ' + (d3 > 0 ? '올라갔다' : '떨어졌다') + '!');
    }
    if (!acted) lines.push('그러나 아무 일도 일어나지 않았다.');
    if (att.dynaOn) applyGimmickFx(dynaFx, att, def, lines, move.type);
    return;
  }
  /* 분진 — 분진을 뿌린 포켓몬이 불꽃 기술을 쓰면 폭발한다 */
  if (att.powdered && moveTypeOf(att, move) === '불꽃') {
    att.powdered = false;
    const d = Math.max(1, Math.floor(att.max / 4));
    att.hp = Math.max(0, att.hp - d);
    lines.push('■ 분진이 폭발해 ' + monName(att) + '에게 ' + d + ' 피해! (' + hpLine(att) + ')');
    return;
  }
  /* 공격 */
  let power = move.pow;
  if (moveName === '자이로볼') power = Math.min(150, Math.floor(25 * statsOf(def).spe / Math.max(1, statsOf(att).spe)) + 1);
  if (fx.crushGrip) power = Math.max(1, Math.floor(1 + 120 * def.hp / Math.max(1, def.max)));
  if (fx.doubleStatus && def.status) power = Math.floor(power * 2);
  /* 상대 체력의 절반을 깎는 기술 (카타스트로피·자연의분노) */
  if (fx.halfFoeHp && def.hp > 0) {
    const d = Math.max(1, Math.floor(def.hp / 2));
    def.hp = Math.max(0, def.hp - d);
    lines.push(monName(def) + '에게 ' + d + ' 피해! — ' + hpLine(def));
    return;
  }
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
  if (fx.hpCost) {
    const cost = Math.max(1, Math.floor(att.max * fx.hpCost));
    att.hp = Math.max(1, att.hp - cost);
    lines.push(monName(att) + josa(monName(att), '은/는') + ' 체력을 ' + cost + ' 깎아 공격했다. (' + hpLine(att) + ')');
  }
  if (fx.foeStats && def.hp > 0) for (const [k, n2] of fx.foeStats) {
    const d3 = applyStage(def, k, n2);
    if (d3) lines.push(monName(def) + '의 ' + STAT_NAMES[k] + josa(STAT_NAMES[k], '이/가') + ' ' + (d3 > 0 ? '올라갔다' : '떨어졌다') + '!');
  }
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
  if (fx.randomStatus && def.hp > 0 && (!fx.chance || chance(fx.chance))) tryStatus(def, pick(fx.randomStatus), lines, monName(def));
  if (fx.flinch && def.hp > 0 && chance(fx.flinch)) def.flinched = true;
  if (dynaFx) applyGimmickFx(dynaFx, att, def, lines, move.type);
  /* 유대변화 각성 */
  if (def.hp <= 0 && att.name === '개굴닌자' && !att.bondOn && (att.bond || speciesOf(att).ab === '유대변화')) {
    att.bondOn = true;
    const nm = maxHpOf(att);
    att.hp = Math.min(nm, att.hp + (nm - att.max));
    att.max = nm;
    lines.push('■ ' + (att.shiny ? '이로치 ' : '') + att.name + josa(att.name, '이/가') + ' 유대변화로 각성했다! 「지우개굴닌자」의 힘이 깨어났다!');
  }
}

/* 다이맥스·거다이맥스 기술의 부가 효과 */
function applyGimmickFx(fx, att, def, lines, mtype) {
  if (!fx) return;
  if (fx.field) lines.push('■ ' + fx.field + ' 효과가 필드에 깔렸다!');
  if (fx.self) {
    const k = fx.self[0], n = fx.self[1];
    const d = applyStage(att, k, n);
    if (d) lines.push(monName(att) + '의 ' + STAT_NAMES[k] + josa(STAT_NAMES[k], '이/가') + ' ' + (d > 0 ? '올라갔다' : '떨어졌다') + '!');
  }
  if (fx.foe && def.hp > 0) {
    const k = fx.foe[0], n = fx.foe[1];
    const d = applyStage(def, k, n);
    if (d) lines.push(monName(def) + '의 ' + STAT_NAMES[k] + josa(STAT_NAMES[k], '이/가') + ' ' + (d > 0 ? '올라갔다' : '떨어졌다') + '!');
  }
  if (fx.status && def.hp > 0) tryStatus(def, fx.status, lines, monName(def));
  if (fx.randomStatus && def.hp > 0) tryStatus(def, pick(fx.randomStatus), lines, monName(def));
  if (fx.heal) {
    const h = Math.max(1, Math.floor(att.max / fx.heal));
    att.hp = Math.min(att.max, att.hp + h);
    lines.push(monName(att) + josa(monName(att), '은/는') + ' 체력을 ' + h + ' 회복했다. (' + hpLine(att) + ')');
  }
  if (fx.cure && att.status) { att.status = null; att.toxicN = 0; lines.push(monName(att) + '의 상태이상이 치료되었다!'); }
  if (fx.residual && def.hp > 0) {
    def.dynaResidual = { turns: 4, type: mtype };
    lines.push('■ ' + monName(def) + josa(monName(def), '은/는') + ' ' + (mtype || '') + ' 타입의 잔불에 휩싸였다!');
  }
}

function startDynamax(mon, lines) {
  mon.dynaOn = true; mon.dynaTurns = 3;
  mon.baseMax = mon.max;
  const nm = Math.floor(mon.max * 1.5);
  mon.hp = Math.min(nm, mon.hp + (nm - mon.max));
  mon.max = nm;
  const g = (mon.gmax && typeof GMAX !== 'undefined') ? GMAX[mon.name] : null;
  lines.push('◆ ' + monName(mon) + josa(monName(mon), '은/는') + ' 다이맥스했다! 체력이 1.5배가 되었다. (' + hpLine(mon) + ')' +
    (g ? ' 거다이맥스! 전용 기술 ' + g.move + josa(g.move, '을/를') + ' 쓸 수 있다.' : ''));
  lines.push('3턴 동안 공격 기술이 ' + (g ? '거다이' : '다이') + '맥스 기술로 바뀐다.');
}
function endDynamax(mon, lines) {
  mon.dynaOn = false; mon.dynaTurns = 0;
  if (mon.baseMax) { mon.max = mon.baseMax; mon.baseMax = 0; }
  mon.hp = Math.min(mon.hp, mon.max);
  lines.push('■ ' + monName(mon) + '의 다이맥스가 풀렸다. (' + hpLine(mon) + ')');
}

function chooseEnemyMove(att, def) {
  const usable = att.moves.map((m, i) => ({ m, i })).filter((x) => att.pp[x.i] > 0);
  if (!usable.length) return { name: '발버둥', idx: -1 };
  let best = null, bestScore = -1;
  const fab = fieldAbility();
  for (const x of usable) {
    const mv = MOVES[x.m];
    if (!mv) continue;
    let score = 0;
    if (mv.cat === '변화') {
      score = 8 + Math.random() * 10;
      if (mv.fx && mv.fx.heal && att.hp < att.max * 0.4) score = 60;
      if (mv.fx && mv.fx.status && !def.status) score = 45;
    } else {
      const eff = typeEff(mv.type, defTypesOf(def));
      score = mv.pow * eff * (mv.acc === null ? 1 : mv.acc / 100);
      if (mv.fx && mv.fx.pri) score += 15;
      if ((fab === '시작의바다' && mv.type === '불꽃') || (fab === '끝의대지' && mv.type === '물')) score = 0.5;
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
    if (mon.dynaResidual && mon.dynaResidual.turns > 0) {
      const t = mon.dynaResidual.type;
      if (!speciesOf(mon).types.includes(t)) {
        const d = Math.max(1, Math.floor(mon.max / 6));
        mon.hp = Math.max(0, mon.hp - d);
        lines.push(monName(mon) + josa(monName(mon), '은/는') + ' ' + t + ' 타입의 잔불로 ' + d + ' 피해. (' + hpLine(mon) + ')');
      }
      mon.dynaResidual.turns--;
      if (mon.dynaResidual.turns <= 0) mon.dynaResidual = null;
    }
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
    if (mon.dynaOn) {
      mon.dynaTurns--;
      if (mon.dynaTurns <= 0) endDynamax(mon, lines);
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
      tryPrimal(nf, lines);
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
    if (me.dynaOn) { me.dynaOn = false; me.dynaTurns = 0; if (me.baseMax) { me.max = me.baseMax; me.baseMax = 0; } me.hp = 0; }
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
  /* 턴 시작 시 원시회귀 — 배틀 중에 구슬을 지니게 해도 그 턴부터 변신한다 */
  tryPrimal(cur(), lines);
  tryPrimal(foeCur(), lines);

  if (action.type === 'mega') {
    const me = cur();
    if (me.megaOn) { lines.push('이미 메가진화했다.'); return { lines, outcome: 'continue' }; }
    if (me.dynaOn) { lines.push('다이맥스 중에는 메가진화할 수 없다.'); return { lines, outcome: 'continue' }; }
    const megaDef = canMegaEvolve(me);
    if (!megaDef) {
      const forms = megaFormsOf(me.name);
      if (forms.some((f) => !f.stone)) lines.push('화룡점정을 배운 레쿠쟈만 메가진화할 수 있다.');
      else lines.push('지금은 메가진화할 수 없다. (해당 메가스톤을 지니고 있어야 한다)');
      return { lines, outcome: 'continue' };
    }
    me.megaOn = true;
    const nm = maxHpOf(me);
    me.hp = Math.min(nm, me.hp + (nm - me.max)); me.max = nm;
    B.megaReady = true;
    if (B.used) B.used.mega = true;
    lines.push('◆ ' + megaDef.name + josa(megaDef.name, '으로/로') + ' 메가진화했다! (' + speciesOf(me).types.join('/') + ', ' + hpLine(me) + ')');
    if (megaDef.ab) lines.push('특성이 ' + megaDef.ab + josa(megaDef.ab, '으로/로') + ' 바뀌었다.');
    return { lines, outcome: 'continue' };
  }

  if (action.type === 'ultraburst') {
    const me = cur();
    const uf = canUltraBurst(me);
    if (!uf) {
      if (me.ultraOn) lines.push('이미 울트라네크로즈마다.');
      else lines.push('울트라네크로즈마Z를 지닌 황혼의 갈기·새벽의 날개 네크로즈마만 울트라버스트할 수 있다.');
      return { lines, outcome: 'continue' };
    }
    if (B.used && B.used.ultra) { lines.push('이번 배틀에서는 이미 울트라버스트를 했다.'); return { lines, outcome: 'continue' }; }
    const before = monName(me);
    me.ultraOn = true;
    if (B.used) B.used.ultra = true;
    const nm = maxHpOf(me);
    me.hp = Math.min(nm, me.hp + Math.max(0, nm - me.max)); me.max = nm;
    lines.push('◆ ' + before + josa(before, '이/가') + ' 울트라버스트했다!');
    lines.push(uf.name + josa(uf.name, '으로/로') + ' 변신했다! (' + uf.types.join('/') + ', 특성 ' + uf.ab + ', ' + hpLine(me) + ')');
    return { lines, outcome: 'continue' };
  }

  if (action.type === 'dynamax') {
    const me = cur();
    if (!S.run.keys || !S.run.keys.dyna) { lines.push('다이맥스밴드가 없다. 보상이나 상점에서 다이맥스밴드를 얻어 가방에서 써야 한다.'); return { lines, outcome: 'continue' }; }
    if (B.used && B.used.dyna) { lines.push('이번 배틀에서는 이미 다이맥스를 썼다.'); return { lines, outcome: 'continue' }; }
    if (me.dynaOn) { lines.push('이미 다이맥스 중이다. 남은 턴 ' + me.dynaTurns + '턴.'); return { lines, outcome: 'continue' }; }
    if (me.megaOn) { lines.push('메가진화한 포켓몬은 다이맥스할 수 없다.'); return { lines, outcome: 'continue' }; }
    startDynamax(me, lines);
    if (B.used) B.used.dyna = true;
    return { lines, outcome: 'continue' };
  }

  if (action.type === 'tera') {
    const me = cur();
    if (!S.run.keys || !S.run.keys.tera) { lines.push('테라오브가 없다. 보상이나 상점에서 테라오브를 얻어 가방에서 써야 한다.'); return { lines, outcome: 'continue' }; }
    if (B.used && B.used.tera) { lines.push('이번 배틀에서는 이미 테라스탈을 썼다.'); return { lines, outcome: 'continue' }; }
    if (me.teraOn) { lines.push('이미 테라스탈 중이다. 테라 타입은 ' + me.teraType + '이다.'); return { lines, outcome: 'continue' }; }
    me.teraOn = true;
    if (B.used) B.used.tera = true;
    const orig = speciesOf(me).types;
    lines.push('◆ ' + monName(me) + josa(monName(me), '은/는') + ' 테라스탈했다! 방어 타입이 ' + me.teraType + josa(me.teraType, '으로/로') + ' 바뀌었다.');
    if (orig.includes(me.teraType)) lines.push('원래 타입과 같은 테라 타입이라 ' + me.teraType + ' 기술의 자속 보정이 2배가 된다!');
    else lines.push(me.teraType + ' 기술도 자속 보정 1.5배를 받는다. 테라버스트는 ' + me.teraType + ' 타입이 된다.');
    return { lines, outcome: 'continue' };
  }

  if (action.type === 'zmove') {
    const me = cur(), foe = foeCur();
    if (!S.run.keys || !S.run.keys.z) { lines.push('Z링이 없다. 보상이나 상점에서 Z링을 얻어 가방에서 써야 한다.'); return { lines, outcome: 'continue' }; }
    if (B.used && B.used.z) { lines.push('이번 배틀에서는 이미 Z기술을 썼다.'); return { lines, outcome: 'continue' }; }
    const crystal = me.item && typeof Z_CRYSTALS !== 'undefined' ? Z_CRYSTALS[me.item] : null;
    if (!crystal) { lines.push('Z크리스탈을 지니고 있어야 Z기술을 쓸 수 있다.'); return { lines, outcome: 'continue' }; }
    let zdef = null;
    if (crystal.exclusive) {
      if (!zCrystalUserOk(crystal, me)) { lines.push(me.item + josa(me.item, '은/는') + ' ' + crystal.species + '만 쓸 수 있는 Z크리스탈이다.'); return { lines, outcome: 'continue' }; }
      zdef = { name: crystal.name, type: crystal.type, cat: crystal.cat, pow: crystal.pow || 1, acc: null, fx: Object.assign({ pierce: 1 }, crystal.fx || {}) };
    } else {
      const mi = action.index;
      const mvName = mi >= 0 ? me.moves[mi] : null;
      const mv = mvName ? MOVES[mvName] : null;
      if (!mv || mv.cat === '변화') { lines.push('Z기술로 강화할 수 있는 공격 기술을 골라야 한다.'); return { lines, outcome: 'continue' }; }
      if (me.pp[mi] <= 0) { lines.push('그 기술은 PP가 없다.'); return { lines, outcome: 'continue' }; }
      if (moveTypeOf(me, mv) !== crystal.type) { lines.push(me.item + josa(me.item, '은/는') + ' ' + crystal.type + ' 타입 기술에만 쓸 수 있다.'); return { lines, outcome: 'continue' }; }
      me.pp[mi]--;
      zdef = { name: Z_MOVES[crystal.type], type: crystal.type, cat: mv.cat, pow: zMovePower(mv.pow), acc: null, fx: { pierce: 1 } };
    }
    if (B.used) B.used.z = true;
    lines.push('★ ' + monName(me) + josa(monName(me), '은/는') + ' ' + me.item + '의 힘을 해방했다!');
    useMove(me, foe, '몸통박치기', lines, zdef);
    if (foe.hp > 0) doAttack('e', lines);
    endOfTurn(lines);
    return { lines, outcome: afterFaints(lines) };
  }

  if (action.type === 'switch') {
    const tgt = S.run.party[action.index];
    if (!tgt || tgt.hp <= 0) { lines.push('그 포켓몬은 싸울 수 없다.'); return { lines, outcome: 'continue' }; }
    if (action.index === S.run.active) { lines.push('이미 나와 있다.'); return { lines, outcome: 'continue' }; }
    if (cur().dynaOn) endDynamax(cur(), lines);
    S.run.active = action.index;
    tgt.stages = zeroStages();
    tryPrimal(tgt, lines);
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
  const base = baseOf(mon.name);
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
  mon.teraOn = false; mon.dynaOn = false; mon.dynaTurns = 0;
  if (mon.baseMax) { mon.max = mon.baseMax; mon.baseMax = 0; }
  if (!mon.teraType) mon.teraType = (SPECIES[mon.name] && SPECIES[mon.name].types[0]) || '노말';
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

/* ------------------------------------------------------------------ 합체·분리 */
/* 지금 바로 합체할 수 있는 짝 — 합체 도구를 가방에 가지고 있어야 한다 */
function fusionCandidates() {
  if (!S || !S.run || !Array.isArray(S.run.party)) return [];
  const out = [];
  for (const f of FUSIONS) {
    if (!(S.run.bag && S.run.bag[f.item] > 0)) continue;
    S.run.party.forEach((p, i) => {
      if (!p || p.fused || p.name !== f.base) return;
      const j = S.run.party.findIndex((q, k) => k !== i && q && !q.fused && q.name === f.partner);
      if (j < 0) return;
      out.push({ baseIdx: i, partnerIdx: j, item: f.item, name: f.name, def: f });
    });
  }
  return out;
}
function fuseParty(aIdx, bIdx) {
  const lines = [];
  if (B && !B.over) return { ok: false, lines: ['배틀 중에는 합체할 수 없다. 모험 화면에서 하자.'] };
  const a = S.run.party[aIdx], b = S.run.party[bIdx];
  if (!a || !b) return { ok: false, lines: ['합체할 두 포켓몬을 찾지 못했다.'] };
  const f = FUSIONS.find((x) => !a.fused && !b.fused && S.run.bag[x.item] > 0 &&
    ((x.base === a.name && x.partner === b.name) || (x.base === b.name && x.partner === a.name)));
  if (!f) return { ok: false, lines: ['이 두 마리는 지금 합체할 수 없다. 합체 도구와 정해진 짝이 필요하다.'] };
  const baseMon = a.name === f.base ? a : b;
  const partIdx = a.name === f.base ? bIdx : aIdx;
  const partMon = S.run.party[partIdx];
  const oldName = baseMon.name;
  baseMon.fused = {
    base: f.base, partner: f.partner, item: f.item, form: f.name, move: f.move,
    partnerLvBonus: partMon.lvBonus || 0, partnerCaughtLv: partMon.caughtLv || 0,
  };
  baseMon.name = f.name;
  baseMon.primalOn = false; baseMon.ultraOn = false; baseMon.megaOn = false;
  baseMon.teraOn = false; baseMon.dynaOn = false; baseMon.dynaTurns = 0;
  /* 합체 전용기 — 네 칸이 차 있으면 가장 약한 기술과 바꿔 넣는다 */
  if (MOVES[f.move] && !baseMon.moves.includes(f.move)) {
    if (baseMon.moves.length < 4) { baseMon.moves.push(f.move); baseMon.pp.push(MOVES[f.move].pp); }
    else {
      let worst = 0, wp = Infinity;
      baseMon.moves.forEach((m, i) => { const mm = MOVES[m]; const pw = mm && mm.cat !== '변화' ? mm.pow : 0; if (pw < wp) { wp = pw; worst = i; } });
      baseMon.moves[worst] = f.move; baseMon.pp[worst] = MOVES[f.move].pp;
    }
  }
  S.run.bag[f.item]--;
  if (S.run.bag[f.item] <= 0) delete S.run.bag[f.item];
  S.run.party.splice(partIdx, 1);
  S.run.active = Math.max(0, S.run.party.indexOf(baseMon));
  const nm = maxHpOf(baseMon);
  baseMon.hp = Math.max(1, Math.min(nm, baseMon.hp + Math.max(0, nm - baseMon.max)));
  baseMon.max = nm;
  saveNow();
  lines.push('◆ ' + oldName + josa(oldName, '과/와') + ' ' + f.partner + josa(f.partner, '이/가') + ' ' + f.name + josa(f.name, '으로/로') + ' 합체했다!');
  lines.push('타입 ' + f.types.join('/') + ' · 특성 ' + f.ab + ' · 전용기 ' + f.move + ' — ' + hpLine(baseMon) + '. 파티 화면에서 언제든 분리할 수 있다.');
  return { ok: true, lines, mon: baseMon, form: f.name };
}
function unfuseParty(idx) {
  if (B && !B.over) return { ok: false, lines: ['배틀 중에는 분리할 수 없다.'] };
  const mon = S.run.party[idx];
  if (!mon || !mon.fused) return { ok: false, lines: ['분리할 수 있는 합체 포켓몬이 아니다.'] };
  if (S.run.party.length >= 6) return { ok: false, lines: ['파티가 6마리로 가득 차서 분리할 수 없다. 한 마리를 정리한 뒤 분리하자.'] };
  const info = mon.fused;
  const formName = mon.name;
  const fi = FUSIONS.find((f) => f.name === formName);
  mon.name = info.base;
  delete mon.fused;
  mon.primalOn = false; mon.ultraOn = false; mon.megaOn = false;
  mon.teraOn = false; mon.dynaOn = false; mon.dynaTurns = 0;
  if (mon.baseMax) { mon.max = mon.baseMax; mon.baseMax = 0; }
  /* 합체 전용기는 기본형으로 돌아가면 잊는다 */
  if (fi) {
    const k = mon.moves.indexOf(fi.move);
    if (k >= 0) { mon.moves.splice(k, 1); mon.pp.splice(k, 1); }
  }
  if (!mon.moves.length) {
    mon.moves = pickMoves(mon.name, levelOf(mon));
    mon.pp = mon.moves.map((m) => (MOVES[m] ? MOVES[m].pp : 10));
  }
  const part = makeMon(info.partner, { lvBonus: info.partnerLvBonus || 0 });
  part.caughtLv = info.partnerCaughtLv || levelOf(part);
  part.lvSeen = levelOf(part);
  part.max = maxHpOf(part); part.hp = part.max;
  grantItem(info.item);
  S.run.party.splice(idx + 1, 0, part);
  if (S.run.active > idx) S.run.active++;
  const nm = maxHpOf(mon);
  mon.max = nm;
  mon.hp = Math.max(1, Math.min(nm, mon.hp));
  saveNow();
  return {
    ok: true,
    lines: ['◆ ' + formName + josa(formName, '이/가') + ' ' + info.base + josa(info.base, '과/와') + ' ' + info.partner + josa(info.partner, '으로/로') + ' 분리되었다. ' +
      info.item + josa(info.item, '은/는') + ' 가방으로 돌아왔다. (파티 ' + S.run.party.length + '/6)'],
  };
}
/* 보상·상점 우선 등장 — 해당 포켓몬이 파티에 있을 때 */
function fusionItemCandidates() {
  if (!S || !S.run) return [];
  const out = [];
  for (const f of FUSIONS) {
    if (!S.run.party.some((p) => p && (p.name === f.base || p.name === f.partner))) continue;
    if (S.run.bag[f.item] > 0) continue;
    if (!out.includes(f.item)) out.push(f.item);
  }
  return out;
}
function primalItemCandidates() {
  if (!S || !S.run || typeof PRIMAL_FORMS === 'undefined') return [];
  const out = [];
  for (const sp of Object.keys(PRIMAL_FORMS)) {
    const f = PRIMAL_FORMS[sp];
    const mon = S.run.party.find((p) => p && p.name === sp);
    if (!mon) continue;
    if (mon.item === f.item) continue;
    if (S.run.bag[f.item] > 0) continue;
    out.push(f.item);
  }
  return out;
}
function ultraZCandidate() {
  if (!S || !S.run) return null;
  const has = S.run.party.some((p) => p && FUSION_FORMS[p.name] && FUSION_FORMS[p.name].necrozma);
  if (!has) return null;
  if (S.run.bag['울트라네크로즈마Z'] > 0) return null;
  if (S.run.party.some((p) => p && p.item === '울트라네크로즈마Z')) return null;
  return '울트라네크로즈마Z';
}

/* ------------------------------------------------------------------ 보상·상점·알 */
const REWARD_POOL = [
  ['상처약', 14], ['좋은상처약', 10], ['풀회복약', 5], ['기력의조각', 5],
  ['몬스터볼', 12], ['슈퍼볼', 9], ['하이퍼볼', 6], ['이상한사탕', 8],
  ['부적금화', 4], ['경험치공유', 4], ['기술머신', 7], ['유대변화의증표', 2],
  ['메가스톤상자', 5], ['Z크리스탈상자', 4], ['다이버섯', 4],
];
/* 지금 파티가 바로 쓸 수 있는 메가스톤 — 보상·상점에서 우선 나온다 */
function partyMegaStoneCandidate() {
  if (!S.run || !S.run.party) return null;
  const cands = [];
  for (const p of S.run.party) {
    for (const f of megaFormsOf(p.name)) if (f.stone) cands.push(f.stone);
  }
  return cands.length ? pick(cands) : null;
}
function partyZCrystalCandidate() {
  if (!S.run || !S.run.party) return null;
  const cands = [];
  for (const p of S.run.party) {
    const sp = SPECIES[p.name];
    if (!sp) continue;
    for (const t of sp.types) cands.push(t + 'Z');
  }
  return cands.length ? pick(cands) : null;
}
function keyRewardCandidate() {
  if (!S.run || !S.run.keys) return null;
  if (!S.run.keys.dyna) return '다이맥스밴드';
  if (!S.run.keys.z) return 'Z링';
  return null;
}
function rollRewards() {
  const out = [];
  const key = keyRewardCandidate();
  if (key) out.push(key);
  if (out.length < 3) {
    const st = partyMegaStoneCandidate();
    if (st && chance(out.length === 0 ? 50 : 30) && !out.includes(st)) out.push(st);
  }
  if (out.length < 3) {
    const z = partyZCrystalCandidate();
    if (z && chance(30) && !out.includes(z)) out.push(z);
  }
  /* 합체 도구·원시 구슬·울트라네크로즈마Z — 해당 포켓몬이 파티에 있으면 우선 나온다 */
  const specials = [];
  for (const it of fusionItemCandidates()) specials.push(it);
  for (const it of primalItemCandidates()) specials.push(it);
  const uz = ultraZCandidate(); if (uz) specials.push(uz);
  for (const s of specials) {
    if (out.length >= 3) break;
    if (!out.includes(s) && chance(70)) out.push(s);
  }
  const pool = REWARD_POOL.filter(([n]) => !out.includes(n));
  while (out.length < 3 && pool.length) {
    const total = pool.reduce((a, b) => a + b[1], 0);
    let r = Math.random() * total;
    let idx = 0;
    for (; idx < pool.length; idx++) { r -= pool[idx][1]; if (r <= 0) break; }
    const [name] = pool.splice(Math.min(idx, pool.length - 1), 1)[0];
    if (!out.includes(name)) out.push(name);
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
  if (key === '다이맥스밴드') {
    S.run.keys = S.run.keys || {}; S.run.keys.dyna = true;
    lines.push('다이맥스밴드를 썼다! 이번 모험 동안 배틀에서 다이맥스·거다이맥스를 쓸 수 있다.');
    return lines;
  }
  if (key === '테라오브') {
    S.run.keys = S.run.keys || {}; S.run.keys.tera = true;
    lines.push('테라오브를 썼다! 이번 모험 동안 배틀에서 테라스탈을 쓸 수 있다.');
    return lines;
  }
  if (key === 'Z링') {
    S.run.keys = S.run.keys || {}; S.run.keys.z = true;
    lines.push('Z링을 썼다! 이제 Z크리스탈을 지닌 포켓몬이 배틀에서 Z기술을 쓸 수 있다.');
    return lines;
  }
  if (key === '메가스톤상자') {
    const st = partyMegaStoneCandidate();
    if (!st) { lines.push('지금 파티에는 메가진화할 수 있는 포켓몬이 없다.'); return lines; }
    grantItem(st);
    lines.push('메가스톤상자에서 ' + st + josa(st, '이/가') + ' 나왔다! 가방에서 파티원에게 지니게 하자.');
    return lines;
  }
  if (key === 'Z크리스탈상자') {
    const z = partyZCrystalCandidate();
    if (!z) { lines.push('지금 파티에 맞는 Z크리스탈이 없다.'); return lines; }
    grantItem(z);
    lines.push('Z크리스탈상자에서 ' + z + josa(z, '이/가') + ' 나왔다! 가방에서 파티원에게 지니게 하자.');
    return lines;
  }
  if (key === '테라피스상자') {
    const t = pick(TERA_TYPES);
    grantItem(t + '테라피스');
    lines.push('테라피스상자에서 ' + t + '테라피스' + josa(t + '테라피스', '이/가') + ' 나왔다!');
    return lines;
  }
  /* 합체 도구 — 파티의 정해진 두 마리를 하나로 만든다 */
  if (ITEMS[key] && ITEMS[key].kind === 'fusion') {
    const cands = fusionCandidates().filter((c) => c.item === key);
    if (!cands.length) {
      lines.push('지금 파티에는 ' + key + josa(key, '으로/로') + ' 합체할 두 마리가 없다. (' + key + '가 가방에 있어야 한다)');
      return lines;
    }
    const c = cands[0];
    const r = fuseParty(c.baseIdx, c.partnerIdx);
    return r.lines.concat(lines);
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
    if (MEGA_STONES[it.stone] !== mon.name) {
      lines.push(MEGA_STONES[it.stone] + '만 쓸 수 있는 메가스톤이다.'); return lines;
    }
    mon.item = it.stone;
    lines.push(monName(mon) + josa(monName(mon), '이/가') + ' ' + it.stone + josa(it.stone, '을/를') + ' 지녔다. 배틀에서 메가진화할 수 있다!');
    return lines;
  }
  if (it.kind === 'orb') {
    const pf = typeof PRIMAL_FORMS !== 'undefined' ? PRIMAL_FORMS[it.species] : null;
    if (!pf || mon.name !== it.species) {
      lines.push(it.species + '에게만 쓸 수 있는 구슬이다.'); return lines;
    }
    mon.item = key;
    lines.push(monName(mon) + josa(monName(mon), '이/가') + ' ' + key + josa(key, '을/를') + ' 지녔다. 배틀에 나오면 저절로 원시회귀해 ' + pf.name + '가 된다!');
    return lines;
  }
  if (it.kind === 'zcrystal') {
    const z = Z_CRYSTALS[it.crystal];
    if (z && !zCrystalUserOk(z, mon)) {
      lines.push(it.crystal + josa(it.crystal, '은/는') + ' ' + z.species + '만 쓸 수 있는 Z크리스탈이다.'); return lines;
    }
    mon.item = it.crystal;
    lines.push(monName(mon) + josa(monName(mon), '이/가') + ' ' + it.crystal + josa(it.crystal, '을/를') + ' 지녔다. 배틀에서 Z기술을 쓸 수 있다!');
    return lines;
  }
  if (it.kind === 'terashard') {
    mon.teraType = it.type;
    lines.push(monName(mon) + '의 테라 타입이 ' + it.type + josa(it.type, '으로/로') + ' 바뀌었다. 배틀에서 테라스탈하면 ' + it.type + ' 타입이 된다!');
    return lines;
  }
  if (it.kind === 'gmax') {
    if (!GMAX[mon.name]) { lines.push(mon.name + josa(mon.name, '은/는') + ' 거다이맥스할 수 없는 포켓몬이다.'); return lines; }
    if (mon.gmax) { lines.push(monName(mon) + josa(monName(mon), '은/는') + ' 이미 거다이맥스 인자를 가지고 있다.'); return lines; }
    mon.gmax = true;
    lines.push(monName(mon) + '에게 거다이맥스 인자가 깃들었다! 다이맥스하면 ' + GMAX[mon.name].move + josa(GMAX[mon.name].move, '을/를') + ' 쓸 수 있다.');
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
  const base = baseOf(name);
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
