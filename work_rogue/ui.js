/* =====================================================================
   포켓몬 로그라이크 「무한의 탑」 — 화면·소리(Web Audio 칩튠)·조작
   ===================================================================== */
'use strict';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const TYPE_TAG = (t) => '<span class="tag t-' + t + '">' + t + '</span>';

/* =====================================================================
   1. 소리 — Web Audio 칩튠 (외부 음원 파일 없음)
   ===================================================================== */
const Sound = {
  ctx: null, master: null, bgmBus: null, sfxBus: null, noiseBuf: null,
  ready: false, muted: false,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
    this.bgmBus = this.ctx.createGain(); this.bgmBus.connect(this.master);
    this.sfxBus = this.ctx.createGain(); this.sfxBus.connect(this.master);
    const len = this.ctx.sampleRate * 1.0;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.ready = true;
    this.applyVolumes();
    if (typeof Music !== 'undefined') Music.resume();
  },
  applyVolumes() {
    if (!this.ready) return;
    const st = S ? S.settings : { bgm: 25, sfx: 60, muted: false };
    const m = st.muted ? 0 : 1;
    this.master.gain.setTargetAtTime(m, this.ctx.currentTime, 0.05);
    this.bgmBus.gain.setTargetAtTime((st.bgm / 100) * 0.5 * m, this.ctx.currentTime, 0.05);
    this.sfxBus.gain.setTargetAtTime((st.sfx / 100) * 0.9 * m, this.ctx.currentTime, 0.05);
  },
  tone(freq, dur, type, vol, when, slideTo, bus) {
    if (!this.ready) return;
    const t = when || this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 4200;
    o.connect(f); f.connect(g); g.connect(bus || this.sfxBus);
    o.start(t); o.stop(t + dur + 0.03);
  },
  noise(dur, vol, when, hp, bus) {
    if (!this.ready) return;
    const t = when || this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass'; f.frequency.value = hp || 1200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(bus || this.sfxBus);
    src.start(t); src.stop(t + dur + 0.02);
  },
  kick(when, vol) {
    if (!this.ready) return;
    const t = when || this.ctx.currentTime;
    const o = this.ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.13);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol || 0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g); g.connect(this.bgmBus);
    o.start(t); o.stop(t + 0.18);
  },
  sfx(name) {
    if (!this.ready || !S || S.settings.muted) return;
    const t = this.ctx.currentTime;
    switch (name) {
      case 'select': this.tone(880, 0.06, 'square', 0.18, t); this.tone(1320, 0.06, 'square', 0.12, t + 0.05); break;
      case 'hit': this.noise(0.09, 0.22, t, 900); this.tone(180, 0.1, 'square', 0.16, t, 90); break;
      case 'super': this.noise(0.14, 0.3, t, 700); this.tone(320, 0.12, 'square', 0.2, t, 120); this.tone(640, 0.1, 'square', 0.14, t + 0.06); break;
      case 'crit': this.noise(0.16, 0.34, t, 600); this.tone(440, 0.16, 'sawtooth', 0.18, t, 110); break;
      case 'faint': this.tone(620, 0.5, 'square', 0.2, t, 110); break;
      case 'heal': this.tone(523, 0.1, 'sine', 0.22, t); this.tone(784, 0.14, 'sine', 0.18, t + 0.09); break;
      case 'levelup': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.14, 'square', 0.18, t + i * 0.09)); break;
      case 'catch': [659, 784, 988, 1319].forEach((f, i) => this.tone(f, 0.12, 'square', 0.2, t + i * 0.07)); this.noise(0.2, 0.18, t + 0.3, 3000); break;
      case 'coin': this.tone(1047, 0.07, 'square', 0.16, t); this.tone(1568, 0.1, 'square', 0.14, t + 0.06); break;
      case 'error': this.tone(140, 0.22, 'sawtooth', 0.18, t, 90); break;
      case 'win': [523, 523, 523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.16, 'square', 0.2, t + i * 0.12)); break;
      case 'evolve': {
        /* 진화 지글 — 띠리링~ 딴 딴 딴 딴 딴 딴! (약 2초) */
        const seq = [[0.00, 659], [0.09, 784], [0.18, 988], [0.27, 1319], [0.40, 1319],
          [0.50, 1175], [0.60, 1319], [0.70, 1568], [0.92, 1319], [1.04, 1480],
          [1.16, 1760], [1.34, 1760], [1.46, 1976]];
        seq.forEach(([t0, f], i) => {
          const d = i >= 10 ? 0.16 : 0.11;
          this.tone(f, d, 'square', 0.2, t + t0);
          this.tone(f / 2, d, 'triangle', 0.09, t + t0);
          if (i % 2 === 0) this.tone(f * 1.5, d * 0.8, 'square', 0.05, t + t0);
        });
        this.tone(1319, 0.5, 'square', 0.16, t + 1.62);
        this.tone(1760, 0.5, 'square', 0.1, t + 1.62);
        this.noise(0.45, 0.05, t + 1.62, 5000);
        break;
      }
      default: break;
    }
  },
};

/* --- 칩튠 BGM: 16분음표 스케줄러 -------------------------------------- */
const NOTE_MAP = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
function nm(s) {
  const m = /^([A-G]#?)(-?\d)$/.exec(s);
  if (!m) return 60;
  return NOTE_MAP[m[1]] + (parseInt(m[2], 10) + 1) * 12;
}
const CHORDS = {
  'F': ['F', [0, 4, 7]], 'Dm': ['D', [0, 3, 7]], 'Bb': ['A#', [0, 4, 7]], 'C': ['C', [0, 4, 7]],
  'Gm': ['G', [0, 3, 7]], 'Em': ['E', [0, 3, 7]], 'Am': ['A', [0, 3, 7]], 'B': ['B', [0, 4, 7]],
  'G': ['G', [0, 4, 7]], 'D': ['D', [0, 4, 7]], 'Cm': ['C', [0, 3, 7]], 'Ab': ['G#', [0, 4, 7]],
  'Bb7': ['A#', [0, 4, 7, 10]], 'Fm': ['F', [0, 3, 7]], 'Eb': ['D#', [0, 4, 7]], 'Ebmaj7': ['D#', [0, 4, 7, 11]],
};
const DRUM_ROW = { k: 'kick', s: 'snare', h: 'hat', o: 'open', t: 'tom' };

function melody(str, startBar) {
  /* "0:E5:2 2:G5:2 ..." — 마디 시작 기준 16분음표 스텝, 음, 길이 */
  return str.trim().split(/\s+/).filter(Boolean).map((tok) => {
    const [st, note, len] = tok.split(':');
    return [ (startBar || 0) * 16 + parseInt(st, 10), nm(note), parseInt(len || '2', 10) ];
  });
}

const TRACKS = {
  title: {
    bpm: 132, bars: 4, loop: true,
    prog: ['F', 'Dm', 'Bb', 'C'],
    bass: [0, 0, 7, 0, 12, 0, 7, 4],
    arp: [0, 1, 2, 1, 0, 2, 1, 2],
    arpOct: 1, arpType: 'triangle', arpVol: 0.055,
    leadType: 'square', leadVol: 0.14,
    drums: 'k.h.s.h.k.hko.h.',
    lead: [].concat(
      melody('0:F5:2 2:A5:2 4:G5:2 6:A5:2 8:C6:4 12:A5:2 14:G5:2', 0),
      melody('0:D5:2 2:F5:2 4:A5:2 6:G5:2 8:F5:3 12:E5:1 13:D5:2', 1),
      melody('0:D5:2 2:F5:2 4:A#5:2 6:A5:2 8:G5:4 12:F5:2 14:D5:2', 2),
      melody('0:E5:2 2:G5:2 4:C6:2 6:A#5:2 8:A5:2 10:G5:2 12:E5:4', 3),
    ),
  },
  battle: {
    bpm: 158, bars: 8, loop: true,
    prog: ['Em', 'C', 'G', 'D', 'Em', 'C', 'Am', 'B'],
    bass: [0, 0, 12, 0, 0, 12, 0, 12],
    arp: [0, 1, 2, 3, 2, 1, 2, 3],
    arpOct: 1, arpType: 'square', arpVol: 0.035,
    leadType: 'square', leadVol: 0.135,
    drums: 'k.hks.hkk.hks.hk',
    lead: [].concat(
      melody('0:E5:2 2:E5:2 4:G5:2 6:B5:2 8:A5:2 10:G5:2 12:E5:2 14:D5:2', 0),
      melody('0:C5:2 2:E5:2 4:G5:2 6:C6:2 8:B5:2 10:G5:2 12:E5:4', 1),
      melody('0:G5:2 2:B5:2 4:D6:2 6:G5:2 8:F#5:2 10:E5:2 12:D5:2 14:B4:2', 2),
      melody('0:D5:2 2:F#5:2 4:A5:2 6:D6:2 8:C6:2 10:A5:2 12:F#5:4', 3),
      melody('0:E6:4 4:D6:2 6:B5:2 8:G5:2 10:B5:2 12:E6:4', 4),
      melody('0:C6:2 2:B5:2 4:G5:2 6:E5:2 8:G5:2 10:A5:2 12:B5:4', 5),
      melody('0:A5:2 2:C6:2 4:E6:2 6:D6:2 8:C6:2 10:A5:2 12:E5:4', 6),
      melody('0:B4:2 2:D#5:2 4:F#5:2 6:B5:2 8:A5:2 10:F#5:2 12:D#5:2 14:B4:2', 7),
    ),
  },
  boss: {
    bpm: 172, bars: 8, loop: true,
    prog: ['Cm', 'Ab', 'Bb', 'G', 'Cm', 'Ab', 'Fm', 'G'],
    bass: [0, 12, 0, 12, 0, 12, 7, 12],
    arp: [0, 2, 1, 2, 0, 2, 1, 2],
    arpOct: 1, arpType: 'sawtooth', arpVol: 0.03,
    leadType: 'square', leadVol: 0.15,
    drums: 'k.hks.hkk.hks.ht',
    lead: [].concat(
      melody('0:C5:2 2:D#5:2 4:G5:2 6:C6:2 8:A#5:2 10:G5:2 12:D#5:2 14:C5:2', 0),
      melody('0:G#4:2 2:C5:2 4:D#5:2 6:G#5:2 8:G5:2 10:D#5:2 12:C5:4', 1),
      melody('0:A#4:2 2:D5:2 4:F5:2 6:A#5:2 8:G#5:2 10:F5:2 12:D5:4', 2),
      melody('0:G4:2 2:B4:2 4:D5:2 6:G5:2 8:F#5:2 10:D5:2 12:B4:4', 3),
      melody('0:C6:4 4:A#5:2 6:G5:2 8:D#5:2 10:G5:2 12:C6:4', 4),
      melody('0:G#5:2 2:G5:2 4:D#5:2 6:C5:2 8:D#5:2 10:G5:2 12:G#5:4', 5),
      melody('0:F5:2 2:G#5:2 4:C6:2 6:G#5:2 8:F5:2 10:C5:2 12:F5:4', 6),
      melody('0:G5:2 2:B4:2 4:D5:2 6:G5:2 8:B5:2 10:G5:2 12:D5:2 14:B4:2', 7),
    ),
  },
  victory: {
    bpm: 150, bars: 4, loop: false,
    prog: ['C', 'G', 'Am', 'C'],
    bass: [0, 0, 0, 0, 0, 0, 7, 12],
    arp: [0, 1, 2, 3, 2, 1, 2, 3],
    arpOct: 1, arpType: 'square', arpVol: 0.06,
    leadType: 'square', leadVol: 0.17,
    drums: 'k.hks.hkk.hks.hk',
    lead: [].concat(
      melody('0:C5:1 1:E5:1 2:G5:1 3:C6:1 4:E6:2 6:D6:2 8:C6:4', 0),
      melody('0:G5:2 2:B5:2 4:D6:2 6:G6:4 10:F#6:2 12:G6:4', 1),
      melody('0:A5:2 2:C6:2 4:E6:2 6:A6:4 8:G6:2 10:E6:2 12:C6:2', 2),
      melody('0:C6:8 8:E6:4 12:C6:4', 3),
    ),
  },
};

const Music = {
  name: null, step: 0, next: 0, timer: null, playing: false,
  set(name) {
    if (this.name === name) return;
    this.name = name;
    if (!Sound.ready) return;
    this.stop();
    if (!name) return;
    this.start(name);
  },
  start(name) {
    const tr = TRACKS[name];
    if (!tr || !Sound.ready) return;
    this.tr = tr; this.step = 0; this.next = Sound.ctx.currentTime + 0.08; this.playing = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), 25);
  },
  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null; this.playing = false;
  },
  resume() {
    if (Sound.ready && this.name && !this.playing) this.start(this.name);
  },
  playOnce(name) {
    if (!Sound.ready) { this.name = name; return; }
    this.stop();
    this.name = name;
    this.start(name);
  },
  tick() {
    if (!this.playing || !Sound.ctx) return;
    const ctx = Sound.ctx;
    const tr = this.tr;
    const stepDur = 60 / tr.bpm / 4;
    while (this.next < ctx.currentTime + 0.14) {
      this.playStep(this.step, this.next, stepDur);
      this.step++;
      if (this.step >= tr.bars * 16) {
        if (tr.loop) this.step = 0;
        else { this.stop(); return; }
      }
      this.next += stepDur;
    }
  },
  playStep(step, t, stepDur) {
    const tr = this.tr;
    const bar = Math.floor(step / 16), s = step % 16;
    const ch = CHORDS[tr.prog[bar % tr.prog.length]];
    const root = nm(ch[0] + '2');
    const tones = ch[1];
    /* 베이스 */
    if (s % 2 === 0) {
      const idx = (s / 2) % tr.bass.length;
      const off = tr.bass[idx];
      Sound.tone(root + off + 12, stepDur * 1.6, 'triangle', 0.2, t, null, Sound.bgmBus);
    }
    /* 아르페지오 */
    const ai = tr.arp[s % tr.arp.length];
    const tone = tones[ai % tones.length];
    const oct = 12 * (tr.arpOct + Math.floor(ai / tones.length));
    Sound.tone(root + tone + oct + 12, stepDur * 0.85, tr.arpType, tr.arpVol, t, null, Sound.bgmBus);
    /* 드럼 */
    const d = (tr.drums[s] || '.');
    if (d === 'k') Sound.kick(t, 0.42);
    else if (d === 's') Sound.noise(0.1, 0.14, t, 1400, Sound.bgmBus);
    else if (d === 'h') Sound.noise(0.035, 0.05, t, 7000, Sound.bgmBus);
    else if (d === 'o') Sound.noise(0.09, 0.06, t, 5200, Sound.bgmBus);
    else if (d === 't') Sound.tone(90, 0.1, 'sine', 0.16, t, 60, Sound.bgmBus);
    /* 멜로디 */
    for (const [st, note, len] of tr.lead) {
      if (st === step) {
        Sound.tone(note, len * stepDur * 0.95, tr.leadType, tr.leadVol, t, null, Sound.bgmBus);
        Sound.tone(note - 12, len * stepDur * 0.95, 'triangle', tr.leadVol * 0.35, t, null, Sound.bgmBus);
      }
    }
  },
};

/* =====================================================================
   2. 화면 상태
   ===================================================================== */
let draft = [];
const MAX_COST = 10;
let starterFilter = { q: '', band: 'all', gen: 'all' };
let dexFilter = { q: '', gen: '1' };
let bagState = { item: null, target: null, tmSlot: null };
let toastTimer = null;

function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

function go(screen, focus) {
  S.screen = screen;
  render();
  soundForScreen(screen);
  const h = { title: 'h-title', starter: 'h-starter', map: 'h-map', battle: 'h-battle', catch: 'h-catch', reward: 'h-reward', shop: 'h-shop', bag: 'h-bag', egg: 'h-egg', dex: 'h-dex', evo: 'h-evo', end: 'h-end' }[screen];
  if (h && $(h)) { try { $(h).focus({ preventScroll: false }); } catch (e) { } }
  if (focus) { const f = $(focus); if (f) f.focus(); }
  window.scrollTo(0, 0);
}
function soundForScreen(screen) {
  if (screen === 'battle') Music.set(B && B.kind === 'boss' ? 'boss' : 'battle');
  else if (screen === 'reward') { Music.playOnce('victory'); Sound.sfx('coin'); }
  else Music.set('title');
}

function announce(text, el) {
  const a = el || $('announce');
  if (!a) return;
  a.textContent = text;
  if (S.settings.autoRead) { try { a.focus({ preventScroll: true }); } catch (e) { } }
}

/* =====================================================================
   3. 공통 렌더 조각
   ===================================================================== */
function typeTags(types) { return types.map(TYPE_TAG).join(''); }
function hpClass(mon) { const r = mon.hp / mon.max; return r > 0.5 ? '' : (r > 0.2 ? 'mid' : 'low'); }
function hpBar(mon) {
  const pct = Math.max(0, Math.min(100, Math.round((mon.hp / mon.max) * 100)));
  return '<div class="hpbar ' + hpClass(mon) + '" role="img" aria-label="체력 ' + pct + '퍼센트"><span style="width:' + pct + '%"></span></div>';
}
function monLine(mon) {
  const sp = speciesOf(mon);
  return '<span class="name">' + esc(monName(mon)) + '</span> <span class="tags">Lv.' + levelOf(mon) + ' · ' +
    sp.types.map(esc).join('/') + (mon.bondOn ? ' · 유대변화' : '') +
    (mon.primalOn ? ' · 원시회귀' : '') + (mon.ultraOn ? ' · 울트라버스트' : '') +
    (mon.fused ? ' · 합체' : '') + '</span>';
}
function costOf(name) {
  const sp = SPECIES[name];
  const unlocked = S.meta.unlocked[name] ? 1 : 0;
  const candy = Math.min(2, Math.floor((S.meta.candy[name] || 0) / 4));
  return Math.max(1, sp.cost - unlocked - candy);
}

/* =====================================================================
   4. HUD
   ===================================================================== */
function renderHud() {
  const h = $('hud');
  if (!S.run) { h.innerHTML = '<span>새 모험을 시작하거나 이어서 하세요.</span>'; return; }
  const alive = S.run.party.filter((p) => p.hp > 0).length;
  h.innerHTML = '<span>웨이브 <b>' + S.run.wave + '</b></span>' +
    '<span>코인 <b>' + S.run.coins + '</b></span>' +
    '<span>바우처 <b>' + S.run.vouchers + '</b></span>' +
    '<span>파티 <b>' + alive + '</b>/' + S.run.party.length + '</span>';
}

/* =====================================================================
   5. 타이틀
   ===================================================================== */
function renderTitle() {
  const acts = [];
  if (S.run) {
    acts.push('<button class="btn primary" data-act="continue-run" data-k="1">이어하기 — 웨이브 ' + S.run.wave + '부터</button>');
    acts.push('<button class="btn" data-act="new-run" data-k="2">새 모험 시작 (현재 모험은 사라집니다)</button>');
  } else {
    acts.push('<button class="btn primary" data-act="new-run" data-k="1">새 모험 시작</button>');
  }
  acts.push('<button class="btn" data-act="egg" data-k="3">알 뽑기 (바우처 ' + (S.run ? S.run.vouchers : 0) + '장)</button>');
  acts.push('<button class="btn" data-act="dex" data-k="4">도감 · 해금 보기</button>');
  $('title-actions').innerHTML = acts.join('');
  const si = $('title-save-info');
  if (S.run) {
    si.hidden = false;
    si.innerHTML = '저장된 모험: 웨이브 <b>' + S.run.wave + '</b> · 코인 ' + S.run.coins +
      ' · 파티 ' + S.run.party.map((p) => esc(monName(p)) + ' Lv.' + levelOf(p)).join(', ') +
      '<br>최고 기록: 웨이브 ' + (S.meta.bestWave || 0) + (S.meta.classicCleared ? ' · 클래식 100층 클리어!' : '');
  } else si.hidden = true;
  syncSettingsUI();
}

function syncSettingsUI() {
  const st = S.settings;
  $('set-bgm').value = st.bgm; $('set-bgm-val').textContent = st.bgm;
  $('set-sfx').value = st.sfx; $('set-sfx-val').textContent = st.sfx;
  $('vol-bgm').value = st.bgm;
  $('btn-autoread').textContent = '턴 결과 자동 읽기: ' + (st.autoRead ? '켜짐' : '꺼짐');
  $('btn-bgm').textContent = st.muted ? 'BGM 꺼짐' : 'BGM 켜짐';
  $('btn-bgm').setAttribute('aria-pressed', st.muted ? 'false' : 'true');
  $('btn-sfx').textContent = st.muted ? '효과음 꺼짐' : '효과음 켜짐';
  $('btn-sfx').setAttribute('aria-pressed', st.muted ? 'false' : 'true');
  $('btn-mute').textContent = st.muted ? '음소거 해제' : '전체 음소거';
  $('set-font').value = String(st.fontScale);
  document.documentElement.style.setProperty('--fs', st.fontScale);
}

/* =====================================================================
   6. 스타터 선택
   ===================================================================== */
function genOptions() {
  const arr = [['all', '전체 세대'], ['leg', '전설·환상']];
  for (let g = 1; g <= 9; g++) arr.push([String(g), g + '세대']);
  return arr;
}
function applyGen(names, gen) {
  if (gen === 'leg') return names.filter((n) => SPECIES[n].leg);
  if (gen !== 'all') return names.filter((n) => SPECIES[n].gen === +gen);
  return names;
}
function starterCandidates() {
  /* 스타터 화면에는 해금된(갖고 있는) 포켓몬만 보여 준다 — 미해금은 도감에서 확인 */
  let names = Object.keys(SPECIES).filter((n) => S.meta.unlocked[n]);
  names = applyGen(names, starterFilter.gen);
  if (starterFilter.q) names = names.filter((n) => n.includes(starterFilter.q) || SPECIES[n].no === parseInt(starterFilter.q, 10));
  if (starterFilter.band === 'low') names = names.filter((n) => costOf(n) <= 3);
  else if (starterFilter.band === 'mid') names = names.filter((n) => costOf(n) >= 4 && costOf(n) <= 6);
  else if (starterFilter.band === 'high') names = names.filter((n) => costOf(n) >= 7);
  return names.sort((a, b) => costOf(b) - costOf(a) || SPECIES[a].no - SPECIES[b].no);
}

function renderStarter() {
  const used = draft.reduce((a, n) => a + costOf(n), 0);
  $('cost-line').textContent = '코스트 ' + used + ' / ' + MAX_COST + ' · 선택 ' + draft.length + '/3';
  const sel = draft.length
    ? '<h3>고른 포켓몬</h3><ul class="party">' + draft.map((n, i) =>
      '<li>' + esc(n) + ' (Lv.5 · ' + speciesOf({ name: n, megaOn: false }).types.join('/') + ' · 코스트 ' + costOf(n) +
      ') <button class="btn" style="min-height:40px;display:inline-block;width:auto;margin:0;padding:4px 12px" data-act="uns pick" data-name="' + esc(n) + '">빼기</button></li>').join('') + '</ul>'
    : '<p class="small">아직 고른 포켓몬이 없습니다.</p>';
  $('starter-selected').innerHTML = sel;

  const names = starterCandidates();
  let html = '<div class="panel tight"><p><label for="st-q">이름·도감번호로 찾기</label> ' +
    '<input id="st-q" type="search" value="' + esc(starterFilter.q) + '" data-act="st-q" style="width:100%;min-height:48px;background:#0d1219;border:2px solid #38445a;border-radius:10px;padding:8px"></p>' +
    '<p><label for="st-gen">세대</label> <select id="st-gen" data-act="st-gen" style="width:100%;min-height:48px;background:#1d2430;border:2px solid #38445a;border-radius:10px;padding:8px">' +
    genOptions().map(([v, l]) => '<option value="' + v + '"' + (starterFilter.gen === v ? ' selected' : '') + '>' + l + '</option>').join('') +
    '</select></p>' +
    '<p><label for="st-band">코스트 범위</label> <select id="st-band" data-act="st-band" style="width:100%;min-height:48px;background:#1d2430;border:2px solid #38445a;border-radius:10px;padding:8px">' +
    ['all:전체 (해금한 포켓몬)', 'low:코스트 1~3', 'mid:코스트 4~6', 'high:코스트 7~10'].map((x) => {
      const [v, l] = x.split(':');
      return '<option value="' + v + '"' + (starterFilter.band === v ? ' selected' : '') + '>' + l + '</option>';
    }).join('') + '</select></p>' +
    '<p class="small" aria-live="polite">조건에 맞는 포켓몬 ' + names.length + '마리 · 해금 ' +
    Object.keys(S.meta.unlocked).length + '종 / 전국도감 ' + Object.keys(SPECIES).length + '종. 해금되지 않은 포켓몬은 도감에서 확인할 수 있습니다.</p></div>';

  html += '<div id="starter-grid">';
  if (!names.length) {
    html += '<p class="small">조건에 맞는 해금 포켓몬이 없습니다. 세대·코스트 필터를 넓히거나 도감에서 미해금 포켓몬을 확인하세요.</p>';
  }
  let lastCost = null;
  for (const n of names) {
    const sp = SPECIES[n];
    const c = costOf(n);
    if (c !== lastCost) { html += '<h3>코스트 ' + c + '</h3>'; lastCost = c; }
    const candy = S.meta.candy[n] || 0;
    const tags = [typeTags(sp.types), '<span class="tag">' + sp.ab + '</span>'];
    if (S.meta.unlocked[n]) tags.push('<span class="tag shiny">해금</span>');
    if (candy) tags.push('<span class="tag">사탕 ' + candy + '</span>');
    if (sp.mega || sp.mega2) tags.push('<span class="tag">메가진화</span>');
    const disabled = used + c > MAX_COST || draft.length >= 3 || draft.includes(n);
    html += '<button class="btn' + (draft.includes(n) ? ' primary' : '') + '" data-act="pick-starter" data-name="' + esc(n) + '"' +
      (disabled ? ' disabled' : '') + ' aria-label="' + esc(n + ', ' + sp.gen + '세대, ' + sp.types.join('/') + ', 코스트 ' + c + ', 특성 ' + sp.ab +
        ', 해금됨' + (candy ? ', 사탕 ' + candy : '')) + '">' +
      esc(n) + ' <span class="meta">No.' + sp.no + ' · ' + sp.gen + '세대 · ' + sp.types.join('/') + ' · 코스트 ' + c + ' · 특성 ' + sp.ab + '</span>' +
      '<span class="hint" style="color:#b9c3d4">' + tags.join(' ') + '</span></button>';
  }
  html += '</div>';
  $('starter-list').innerHTML = html;

  $('starter-actions').innerHTML =
    '<button class="btn primary" data-act="start-run" data-k="1"' + (draft.length ? '' : ' disabled') +
    '>모험 시작 (코스트 ' + used + ')</button>' +
    '<button class="btn" data-act="clear-starters" data-k="2">선택 초기화</button>' +
    '<button class="btn" data-act="back" data-k="3">타이틀로</button>';
}

/* =====================================================================
   7. 모험(맵)
   ===================================================================== */
function renderMap() {
  const run = S.run;
  const biome = biomeFor(run.wave);
  const endless = run.wave > 100;
  const boss = isBossWave(run.wave) ? bossFor(run.wave) : null;
  const party = run.party.map((p, i) => {
    const sp = speciesOf(p);
    const pf = (typeof PRIMAL_FORMS !== 'undefined') ? PRIMAL_FORMS[p.name] : null;
    return '<li ' + (i === run.active ? 'style="border-left:4px solid #ffd34d;padding-left:8px"' : '') + '>' +
      monLine(p) + ' — ' + hpLine(p) + statusLine(p) + stageLine(p) +
      (p.item ? ' · 지닌 도구: ' + esc(p.item) : '') +
      ' · 테라 ' + esc(p.teraType || (speciesOf(p).types[0] || '노말')) +
      (p.gmax ? ' · 거다이맥스 가능' : '') +
      (pf && p.item === pf.item ? ' · <b>원시회귀 준비(' + esc(pf.name) + ')</b>' : '') +
      (p.fused ? ' · <b>합체 ' + esc(p.fused.base) + ' + ' + esc(p.fused.partner) + '</b>' : '') +
      '<br><span class="small">기술: ' + p.moves.map((m, k) => esc(m) + ' (' + p.pp[k] + ')' + (MOVES[m] ? '[' + MOVES[m].type + ']' : '')).join(', ') + '</span>' +
      (p.fused ? '<br><button class="btn" data-act="unfuse" data-idx="' + i + '" aria-label="' +
        esc(monName(p) + '를 ' + p.fused.base + '와 ' + p.fused.partner + '로 분리한다. ' + p.fused.item + '가 가방으로 돌아온다') + '">분리 — ' +
        esc(p.fused.base + ' + ' + p.fused.partner) + '</button>' : '') +
      '</li>';
  }).join('');
  const fc = (typeof fusionCandidates === 'function') ? fusionCandidates() : [];
  const fusionBox = fc.length
    ? '<h3>합체</h3><p class="small">같은 짝과 합체 도구가 있으면 두 마리를 하나로 합칩니다. 합체하면 파티가 한 칸 줄고, 파티 화면에서 언제든 분리할 수 있습니다.</p><div class="row">' +
      fc.map((c) => '<button class="btn primary" data-act="do-fuse" data-a="' + c.baseIdx + '" data-b="' + c.partnerIdx + '" aria-label="' +
        esc(S.run.party[c.baseIdx].name + '와 ' + S.run.party[c.partnerIdx].name + '를 ' + c.name + josa(c.name, '으로/로') + ' 합체한다. ' + c.item + josa(c.item, '을/를') + ' 쓴다') + '">' +
        esc(c.name) + ' — ' + esc(S.run.party[c.baseIdx].name + ' + ' + S.run.party[c.partnerIdx].name) + '</button>').join('') +
      '</div>'
    : '';

  $('map-body').innerHTML =
    '<div class="panel">' +
    '<p>' + (endless ? '<b style="color:#ffd34d">무한 모드</b> · ' : '') + '웨이브 <b>' + run.wave + '</b> · 바이옴 <b>' + biome.name + '</b>' + (boss ? ' · <b style="color:#ff9d9d">보스: ' + esc(boss.name) + ' (' + esc(boss.title) + ')</b>' : '') + '</p>' +
    '<p class="small">다음 웨이브에서는 ' + (boss ? esc(boss.name) + '의 포켓몬 ' + boss.team.length + '마리와 연전' : '야생 포켓몬과 배틀') + '입니다. 레벨 ' + (boss ? run.wave + 3 : run.wave + 2) + '.</p>' +
    (boss ? '<p class="small" style="color:#8fe0a8">보스전을 앞두고 포켓몬센터에서 전원 회복하고 시작합니다.</p>' : '') +
    '<p>' + (run.amulet ? '부적금화 효과 적용 중 · ' : '') + '코인 <b>' + run.coins + '</b> · 바우처 <b>' + run.vouchers + '</b></p>' +
    '<p class="small">기믹: 다이맥스밴드 ' + (run.keys && run.keys.dyna ? '있음' : '없음') + ' · 테라오브 ' +
    (run.keys && run.keys.tera ? '있음' : '없음') + ' · Z링 ' + (run.keys && run.keys.z ? '있음' : '없음') +
    ' — 가방에서 쓰면 이번 모험 동안 켜집니다.</p>' +
    '<h3>내 파티</h3><ul class="party">' + party + '</ul>' + fusionBox +
    '</div>' +
    '<div class="panel tight"><p class="small">코인은 배틀 승리와 사탕으로 모입니다. 상점에서 회복약과 볼을 살 수 있습니다.</p></div>';

  $('map-body').innerHTML +=
    '<button class="btn primary" data-act="fight" data-k="1">' + (boss ? '보스에게 도전' : '다음 웨이브로') + ' — 웨이브 ' + run.wave + '</button>' +
    '<button class="btn" data-act="bag" data-k="2">가방 열기</button>' +
    '<button class="btn" data-act="shop" data-k="3">상점 (코인 ' + run.coins + ')</button>' +
    '<button class="btn" data-act="egg" data-k="4">알 뽑기 (바우처 ' + run.vouchers + ')</button>' +
    '<button class="btn" data-act="dex" data-k="5">도감 보기</button>' +
    '<button class="btn" data-act="title" data-k="6">모험 잠시 멈추기 (자동 저장됨)</button>';
}

/* =====================================================================
   8. 배틀
   ===================================================================== */
function moveDesc(m, foe) {
  const mv = MOVES[m];
  if (!mv) return m;
  return m + ' — ' + mv.type + ' · ' + mv.cat + ' · 위력 ' + (mv.pow || '—') + ' · 명중 ' + (mv.acc === null ? '필중' : mv.acc);
}
function moveHint(m, foe) {
  const mv = MOVES[m];
  if (!mv) return '';
  if (mv.cat === '변화') {
    const fx = mv.fx || {};
    if (fx.status) return '상대를 ' + fx.status + ' 상태로';
    if (fx.stat) return (fx.stat.who === 'self' ? '내 ' : '상대 ') + STAT_NAMES[fx.stat.stat] + ' ' + (fx.stat.stage > 0 ? '+' : '') + fx.stat.stage;
    if (fx.heal) return '체력 회복';
    if (fx.protect) return '이번 턴 방어';
    return '변화 기술';
  }
  const eff = typeEff(mv.type, speciesOf(foe).types);
  return effText(eff);
}

function renderBattle() {
  if (!B) { go('map'); return; }
  const foe = foeCur(), me = cur();
  const bossTag = B.kind === 'boss' ? ' · <b style="color:#ff9d9d">' + esc(B.bossTitle || '보스') + '</b>' : '';
  $('h-battle').textContent = '웨이브 ' + S.run.wave + ' — ' + B.biome + (B.kind === 'boss' ? ' · ' + B.bossName + '전' : '');
  $('foe-box').innerHTML =
    '<div class="side foe">' + monLine(foe) + bossTag +
    '<div>' + hpBar(foe) + '<span class="mono">' + hpLine(foe) + '</span></div>' +
    '<div class="tags">' + statusLine(foe).trim() + ' ' + stageLine(foe).trim() + '</div>' +
    (B.foeParty.length > 1 ? '<div class="small">남은 상대: ' + (B.foeParty.length - B.foeIdx) + '마리</div>' : '') +
    '</div>';
  $('me-box').innerHTML =
    '<div class="side me">' + monLine(me) + (me.item ? ' <span class="tag">' + esc(me.item) + '</span>' : '') +
    (me.teraOn ? ' <span class="tag">테라 ' + esc(me.teraType) + '</span>' : '') +
    (me.primalOn ? ' <span class="tag">원시회귀</span>' : '') +
    (me.ultraOn ? ' <span class="tag">울트라버스트</span>' : '') +
    (me.dynaOn ? ' <span class="tag">다이맥스 ' + me.dynaTurns + '턴</span>' : '') +
    '<div>' + hpBar(me) + '<span class="mono">' + hpLine(me) + '</span></div>' +
    '<div class="tags">' + statusLine(me).trim() + ' ' + stageLine(me).trim() + '</div></div>';

  const noPP = me.moves.every((m, i) => me.pp[i] <= 0);
  const moves = noPP
    ? '<button class="btn" data-act="move" data-idx="-1" data-k="1" aria-label="발버둥. 모든 기술의 PP가 떨어졌다. 노말 물리 위력 50, 반동 피해">발버둥 <span class="meta">노말 · 물리 · 위력 50 · 반동</span><span class="hint">모든 기술의 PP가 떨어졌다</span></button>'
    : me.moves.map((m, i) => {
    const mv = MOVES[m];
    const label = (i + 1) + '. ' + moveDesc(m, foe) + ' · PP ' + me.pp[i] + '/' + (mv ? mv.pp : 0);
    const hint = moveHint(m, foe);
    const eff = mv && mv.cat !== '변화' ? typeEff(mv.type, speciesOf(foe).types) : 1;
    const cls = eff >= 2 ? '' : (eff === 0 || eff < 1 ? ' miss' : '');
    const disabled = me.pp[i] <= 0;
    return '<button class="btn" data-act="move" data-idx="' + i + '" data-k="' + (i + 1) + '"' + (disabled ? ' disabled' : '') +
      ' aria-label="' + esc(label + '. ' + hint) + '">' + esc(label) +
      '<span class="hint' + cls + '">' + esc(hint) + '</span></button>';
  }).join('');

  const canMega = canMegaEvolve(me);
  const keys = S.run.keys || {};
  const used = B.used || {};
  const canDyna = keys.dyna && !used.dyna && !me.dynaOn && !me.megaOn;
  const canTera = keys.tera && !used.tera && !me.teraOn;
  const zc = me.item && typeof Z_CRYSTALS !== 'undefined' ? Z_CRYSTALS[me.item] : null;
  const zBase = zc && !zc.exclusive
    ? me.moves.map((m, i) => ({ m, i })).filter((x) => MOVES[x.m] && MOVES[x.m].cat !== '변화' && me.pp[x.i] > 0 && x.m !== '테라버스트' && MOVES[x.m].type === zc.type)
    : [];
  const canZ = keys.z && zc && !used.z && (zc.exclusive ? zCrystalUserOk(zc, me) : zBase.length > 0);
  const canUltra = canUltraBurst(me);

  const balls = Object.keys(S.run.bag).filter((k) => ITEMS[k] && ITEMS[k].kind === 'ball' && S.run.bag[k] > 0);
  let actions = '<div class="row" style="margin-bottom:4px">' + moves + '</div>';
  actions += '<div class="panel tight" style="margin-top:6px">';
  if (B.kind !== 'boss' && balls.length) {
    actions += '<h3>포획</h3><div class="row">' + balls.map((b, i) =>
      '<button class="btn" data-act="ball" data-item="' + esc(b) + '" aria-label="' +
      esc(b + ' 던지기, ' + S.run.bag[b] + '개 남음') + '">' + esc(b) + ' 던지기 <span class="meta">' + S.run.bag[b] + '개 · ' +
      esc(ITEMS[b].desc) + '</span></button>').join('') + '</div>';
  }
  actions += '<div class="row">';
  actions += '<button class="btn" data-act="open-switch" data-k="5" aria-label="포켓몬 교체">포켓몬 교체 <span class="meta">다른 파티원과 바꿉니다</span></button>';
  actions += '<button class="btn" data-act="bag-battle" aria-label="전투 중 가방 열기">가방 <span class="meta">회복약을 쓰고 다시 싸웁니다</span></button>';
  if (canMega) actions += '<button class="btn primary" data-act="mega" data-k="6" aria-label="' + esc(canMega.name + josa(canMega.name, '으로/로') + ' 메가진화. 특성 ' + (canMega.ab || '') + ', 타입 ' + canMega.types.join('/')) + '">메가진화 — ' + esc(canMega.name) + '</button>';
  if (canDyna) actions += '<button class="btn primary" data-act="dynamax" data-k="7" aria-label="다이맥스. 3턴 동안 체력 1.5배, 기술이 다이맥스 기술로 바뀝니다' + (me.gmax && GMAX[me.name] ? ', 거다이맥스 전용 기술 ' + GMAX[me.name].move : '') + '">다이맥스' + (me.gmax && GMAX[me.name] ? ' — ' + GMAX[me.name].move : '') + '</button>';
  if (canTera) actions += '<button class="btn primary" data-act="tera" data-k="8" aria-label="테라스탈. 방어 타입이 ' + esc(me.teraType + josa(me.teraType, '으로/로')) + ' 바뀌고 ' + esc(me.teraType) + ' 기술 자속 보정이 올라갑니다">테라스탈 — ' + esc(me.teraType) + ' 타입</button>';
  if (canZ) actions += '<button class="btn primary" data-act="z-open" data-k="9" aria-label="Z기술 사용. ' + esc(zc.exclusive ? zc.name : Z_MOVES[zc.type]) + '. 배틀에 한 번만 쓸 수 있습니다">Z기술 — ' + esc(zc.exclusive ? zc.name : Z_MOVES[zc.type]) + '</button>';
  if (canUltra) actions += '<button class="btn primary" data-act="ultraburst" aria-label="' + esc('울트라버스트. ' + monName(me) + josa(monName(me), '이/가') + ' 울트라네크로즈마로 변신합니다. 타입 ' + canUltra.types.join('/') + ', 특성 ' + canUltra.ab) + '">울트라버스트 — 울트라네크로즈마</button>';
  if (B.canRun) actions += '<button class="btn" data-act="run" aria-label="도망치기">도망치기 <span class="meta">50% 확률, 실패하면 공격받습니다</span></button>';
  actions += '</div></div>';
  actions += '<button class="btn" data-act="repeat" aria-label="지난 턴 다시 듣기">지난 턴 다시 듣기 (R)</button>';
  $('battle-actions').innerHTML = actions;

  const sw = $('switch-box');
  if (B.needSwitch || B.switchOpen) {
    sw.hidden = false;
    sw.innerHTML = '<div class="panel"><h3>' + (B.needSwitch ? '다음 포켓몬을 고르세요' : '교체할 포켓몬을 고르세요') + '</h3>' +
      S.run.party.map((p, i) => '<button class="btn" data-act="switch" data-idx="' + i + '"' + (p.hp <= 0 ? ' disabled' : '') +
        ' aria-label="' + esc(monName(p) + ', Lv.' + levelOf(p) + ', ' + hpLine(p) + (p.hp <= 0 ? ', 기절' : '')) + '">' +
        esc(monName(p)) + ' <span class="meta">Lv.' + levelOf(p) + ' · ' + speciesOf(p).types.join('/') + ' · ' + hpLine(p) +
        (p.hp <= 0 ? ' · 기절' : '') + '</span></button>').join('') +
      (B.needSwitch ? '' : '<button class="btn" data-act="close-switch">교체 취소</button>') + '</div>';
  } else { sw.hidden = true; sw.innerHTML = ''; }

  const zb = $('z-box');
  if (zb) {
    if (B.zOpen && zc) {
      zb.hidden = false;
      let list = '';
      if (zc.exclusive) {
        list = '<button class="btn primary" data-act="zmove" data-idx="-1" aria-label="' + esc(zc.name + ', ' + zc.type + ' 타입, 위력 ' + zc.pow) + '">' + esc(zc.name) +
          ' <span class="meta">' + esc(zc.type + ' 타입 · 특수한 Z기술') + '</span></button>';
      } else {
        list = zBase.map((x) => {
          const mv = MOVES[x.m];
          const zp = zMovePower(mv.pow);
          return '<button class="btn primary" data-act="zmove" data-idx="' + x.i + '" aria-label="' + esc(mv.type + ' Z기술 ' + Z_MOVES[mv.type] + ', ' + mv.cat + ', 위력 ' + zp + '. 기반 기술 ' + x.m) + '">' +
            esc(Z_MOVES[mv.type] + ' — ' + x.m) + ' <span class="meta">' + esc(mv.cat + ' · 위력 ' + mv.pow + ' → Z기술 위력 ' + zp) + '</span></button>';
        }).join('');
      }
      zb.innerHTML = '<div class="panel"><h3>' + esc(me.item) + ' — Z기술로 쓸 기술을 고르세요</h3>' + list +
        '<button class="btn" data-act="z-close" aria-label="Z기술 취소">Z기술 취소</button></div>';
    } else { zb.hidden = true; zb.innerHTML = ''; }
  }

  const hist = (B.history || []).slice(-30).reverse();
  $('battle-log-box').innerHTML = '<details><summary>전투 기록 (' + (B.history || []).length + '줄)</summary><ol id="log">' +
    hist.map((l) => '<li>' + esc(l) + '</li>').join('') + '</ol></details>';

  renderHud();
}

function handleLines(lines) {
  if (!B) return;
  B.history = (B.history || []).concat(lines);
  const text = lines.join('\n');
  const el = $('announce');
  if (el) { el.textContent = text; if (S.settings.autoRead) { try { el.focus({ preventScroll: true }); } catch (e) { } } }
  if (text.includes('효과가 굉장했다')) Sound.sfx('super');
  else if (text.includes('급소에 맞았다')) Sound.sfx('crit');
  else if (text.includes('피해')) Sound.sfx('hit');
  if (text.includes('잡았다')) Sound.sfx('catch');
  else if (text.includes('쓰러졌다')) Sound.sfx('faint');
  if (text.includes('각성') || text.includes('메가진화')) Sound.sfx('levelup');
  if (text.includes('회복')) Sound.sfx('heal');
}

function doAct(action) {
  Sound.init();
  if (B && action.type !== 'zmove') B.zOpen = false;
  const r = act(action);
  if (r.lines && r.lines.length) handleLines(r.lines);
  saveNow();
  if (!r.lines || !r.lines.length) return;

  if (r.outcome === 'victory') { onVictory(); return; }
  if (r.outcome === 'caught') { onCaught(); return; }
  if (r.outcome === 'defeat') { onDefeat(); return; }
  if (r.outcome === 'fled') { B = null; go('map'); toast('도망쳤습니다. 보상은 없습니다.'); return; }
  renderBattle();
  if (B && B.needSwitch) { const f = $('switch-box').querySelector('button:not([disabled])'); if (f) f.focus(); }
}

function onVictory() {
  const wave = S.run.wave;
  /* 배틀이 끝나면 다이맥스·원시회귀·울트라버스트 상태를 원래대로 돌린다 */
  for (const p of S.run.party) {
    if (p.dynaOn) { p.dynaOn = false; p.dynaTurns = 0; if (p.baseMax) { p.max = p.baseMax; p.baseMax = 0; } p.hp = Math.min(p.hp, p.max); }
    if (p.primalOn || p.ultraOn) {
      p.primalOn = false; p.ultraOn = false;
      const nm = maxHpOf(p);
      p.max = nm; p.hp = Math.max(0, Math.min(p.hp, nm));
    }
  }
  /* 승리 후 잠깐 쉬며 체력을 25% 회복한다 */
  for (const p of S.run.party) if (p.hp > 0) p.hp = Math.min(p.max, p.hp + Math.ceil(p.max * 0.25));
  const boss = B.kind === 'boss';
  const gain = Math.floor((90 + wave * 30) * (S.run.amulet ? 1.5 : 1));
  S.run.coins += gain;
  S.run.pendingRewards = rollRewards();
  if (boss) { S.run.vouchers++; S.meta.voucher = S.run.vouchers; }
  Sound.sfx('win');
  B = null;
  saveNow();
  go('reward');
  $('reward-line').textContent = '웨이브 ' + wave + ' 클리어! 코인 ' + gain + '을 받았습니다.' +
    (boss ? ' 보스 격파! 바우처 1장을 받았습니다.' : '') + ' 셋 중 하나를 고르세요.';
  if (S.settings.autoRead) { try { $('reward-line').focus({ preventScroll: true }); } catch (e) { } }
}
function onCaught() {
  const c = lastCatch;
  B = null;
  /* 파티가 가득 차지 않았다면(자동으로 들어간 경우) 바로 보상으로 간다 */
  if (c && !c.auto) {
    S.pendingCatch = { mon: c.mon, base: c.base, wasUnlocked: c.wasUnlocked };
    go('catch');
    saveNow();
    return;
  }
  finishCatch(c ? catchJoinedText(c.mon) + newUnlockText(c) : '');
}
/* 새 계열이 해금됐을 때 보상 화면에서도 한 번 더 알려 준다(자동으로 파티에 들어간 경우에도 놓치지 않게) */
function newUnlockText(c) {
  if (!c || !c.base || c.wasUnlocked) return '';
  return ' ■ ' + c.base + ' 계열이 새로 해금되었습니다. 다음 모험에서 ' + c.base + '부터 키울 수 있습니다.';
}
/* 잡은 포켓몬의 정보를 한 줄로 — 화면 낭독기로도 한 번에 읽힌다 */
function catchInfoText(mon) {
  const sp = speciesOf(mon);
  return monName(mon) + ' Lv.' + levelOf(mon) + ', 타입 ' + sp.types.join('/') + ', 특성 ' + sp.ab +
    ', 기술 ' + mon.moves.join('·') + ', 체력 ' + hpLine(mon) + (mon.shiny ? ', 색이 다른 포켓몬(이로치)' : '');
}
function catchJoinedText(mon) {
  return catchInfoText(mon) + ' — 파티에 들어왔습니다 (파티 ' + S.run.party.length + '/6).';
}
/* 포획 뒤 공통 — 코인·보상을 주고 보상 화면으로 */
function finishCatch(note) {
  const wave = S.run.wave;
  const gain = Math.floor((60 + wave * 15) * (S.run.amulet ? 1.5 : 1));
  S.run.coins += gain;
  S.run.pendingRewards = rollRewards();
  B = null; lastCatch = null; S.pendingCatch = null;
  saveNow();
  go('reward');
  $('reward-line').textContent = '포획 성공! 코인 ' + gain + '을 받았습니다. ' + (note ? note + ' ' : '') + '셋 중 하나를 고르세요.';
  if (S.settings.autoRead) { try { $('reward-line').focus({ preventScroll: true }); } catch (e) { } }
}

/* =====================================================================
   8c. 포획한 포켓몬 — 파티가 가득 찼을 때만 고르는 화면
   ===================================================================== */
function renderCatch() {
  const c = lastCatch;
  if (!c || !c.mon) { go(S.run ? 'map' : 'title'); return; }
  const mon = c.mon;
  const sp = speciesOf(mon);
  const dex = (S.meta.dex[mon.name] || { caught: 0 });
  const unlockLine2 = c.base
    ? (c.wasUnlocked ? esc(c.base) + ' 계열은 이미 해금되어 있습니다(사탕 1개 추가).'
                     : '■ ' + esc(c.base) + ' 계열이 새로 해금되었습니다. 다음 모험에서 ' + esc(c.base) + '부터 키울 수 있습니다.')
    : '해금 정보를 찾지 못했습니다. 사탕 1개는 그대로 받았습니다.';
  $('catch-body').innerHTML =
    '<div class="panel">' +
    '<h3>' + esc(monName(mon)) + josa(monName(mon), '을/를') + ' 잡았습니다</h3>' +
    '<ul class="party">' +
    '<li>이름: <b>' + esc(monName(mon)) + '</b>' + (mon.shiny ? ' — 색이 다른 포켓몬(이로치)입니다' : ' — 평범한 색입니다') + '</li>' +
    '<li>레벨: Lv.' + levelOf(mon) + ' (앞으로 웨이브를 올라가면 같이 오릅니다)</li>' +
    '<li>타입: ' + sp.types.map(esc).join('/') + ' · 특성: ' + esc(sp.ab) + '</li>' +
    '<li>체력: ' + esc(hpLine(mon)) + '</li>' +
    '<li>기술: ' + mon.moves.map((m, i) => esc(m) + ' (PP ' + mon.pp[i] + '/' + ((MOVES[m] && MOVES[m].pp) || 0) + ')').join(', ') + '</li>' +
    '<li>도감: ' + esc(mon.name) + ' 잡은 횟수 ' + (dex.caught || 0) + '회 · 사탕 ' + candyBonus(mon.name) + '개</li>' +
    '<li>' + unlockLine2 + '</li>' +
    '</ul></div>' +
    '<div class="panel tight"><p class="small">파티가 6마리로 가득 찼습니다. 파티에 넣지 않아도 도감·사탕·해금은 그대로 남습니다.</p></div>';
  $('catch-actions').innerHTML =
    '<button class="btn primary" data-act="catch-swap" data-k="1" aria-label="파티 포켓몬과 교체하기">파티 포켓몬과 교체하기</button>' +
    '<button class="btn" data-act="catch-skip" data-k="2" aria-label="넣지 않기, 도감과 해금만 하기">넣지 않기 (도감·해금만)</button>';
  const msg = catchInfoText(mon) + ' 파티가 가득 차서, 누구와 교체할지 고르거나 넣지 않을 수 있습니다.';
  $('catch-msg').textContent = msg;
  if (S.settings.autoRead) { try { $('catch-msg').focus({ preventScroll: true }); } catch (e) { } }
}

function renderCatchSwap() {
  const c = lastCatch;
  if (!c || !c.mon) { go(S.run ? 'map' : 'title'); return; }
  $('catch-msg').textContent = '누구를 ' + c.mon.name + josa(c.mon.name, '과/와') + ' 교체할까요? 고른 포켓몬은 파티에서 빠집니다.';
  $('catch-actions').innerHTML = '<div class="panel tight"><h3>교체할 파티 포켓몬을 고르세요</h3>' +
    '<ul class="party">' + S.run.party.map((p, i) =>
      '<li><button class="btn" data-act="catch-replace" data-idx="' + i + '" data-k="' + (i + 1) + '" aria-label="' +
      esc(monName(p) + ', Lv.' + levelOf(p) + ', ' + hpLine(p) + (p.hp <= 0 ? ', 기절' : '') + ', 이 포켓몬과 교체') + '">' +
      esc(monName(p)) + ' <span class="meta">Lv.' + levelOf(p) + ' · ' + speciesOf(p).types.join('/') + ' · ' + esc(hpLine(p)) +
      (p.hp <= 0 ? ' · 기절' : '') + '</span></button></li>').join('') + '</ul>' +
    '<button class="btn" data-act="catch-swap-cancel" data-k="9">교체 취소</button></div>';
  const f = $('catch-actions').querySelector('button:not([disabled])');
  if (f) f.focus();
}
function onDefeat() {
  S.meta.bestWave = Math.max(S.meta.bestWave || 0, S.run.wave);
  S.run.defeatedAt = S.run.wave;
  B = null; saveNow();
  go('end');
}

/* =====================================================================
   8b. 진화 연출
   ===================================================================== */
let evoQueue = [], evoCurrent = null, evoTimer = null, evoRevealed = false;

function startEvo() {
  evoCurrent = evoQueue[0];
  if (!evoCurrent) { go('map'); return; }
  evoRevealed = false;
  go('evo');
  Music.set(null);
  const msg = '무엇이 일어날 것 같다...! ' + evoCurrent.from + '의 몸이 빛나기 시작했다!';
  $('evo-msg').textContent = msg;
  try { $('evo-msg').focus({ preventScroll: true }); } catch (e) { }
  $('evo-actions').innerHTML = '<button class="btn" data-act="evo-skip" aria-label="진화 연출 건너뛰기">건너뛰기</button>';
  Sound.sfx('evolve');
  if (evoTimer) clearTimeout(evoTimer);
  evoTimer = setTimeout(revealEvo, 2100);
}
function revealEvo() {
  if (evoTimer) { clearTimeout(evoTimer); evoTimer = null; }
  if (!evoCurrent || evoRevealed) return;
  evoRevealed = true;
  applyEvolution(evoCurrent.i, evoCurrent.to);
  saveNow();
  const from = evoCurrent.from, to = evoCurrent.to;
  const msg = '축하합니다! ' + from + josa(from, '은/는') + ' ' + to + josa(to, '으로/로') + ' 진화했다!';
  $('evo-msg').textContent = msg;
  try { $('evo-msg').focus({ preventScroll: true }); } catch (e) { }
  Sound.sfx('levelup');
  $('evo-actions').innerHTML = '<button class="btn primary" data-act="evo-next" aria-label="진화 확인하고 계속">계속</button>';
}
function nextEvo() {
  evoQueue.shift();
  if (!evoQueue.length) { evoCurrent = null; go('map'); return; }
  startEvo();
}

/* =====================================================================
   9. 보상·상점
   ===================================================================== */
function renderReward() {
  const list = S.run && S.run.pendingRewards ? S.run.pendingRewards : [];
  $('reward-list').innerHTML = list.map((name, i) => {
    const it = ITEMS[name] || {};
    return '<button class="btn' + (i === 0 ? ' primary' : '') + '" data-act="take-reward" data-name="' + esc(name) + '" data-k="' + (i + 1) +
      '" aria-label="' + esc(itemLabel(name) + '. ' + (it.desc || '')) + '">' + esc(itemLabel(name)) +
      '<span class="meta">' + esc(it.desc || '보관함에 넣습니다.') + '</span></button>';
  }).join('');
  $('reward-actions').innerHTML =
    '<button class="btn" data-act="skip-reward" data-k="4">보상 건너뛰기 (코인 +200)</button>' +
    '<button class="btn" data-act="bag" data-k="5">가방 보기</button>';
}

const SHOP_STOCK = ['상처약', '좋은상처약', '풀회복약', '기력의조각', '몬스터볼', '슈퍼볼', '하이퍼볼', '이상한사탕', '경험치공유', '부적금화', '기술머신', '유대변화의증표',
  '다이맥스밴드', '테라오브', 'Z링', '다이버섯', '메가스톤상자', 'Z크리스탈상자', '테라피스상자',
  '유대의고삐', '유전자쐐기', '네크로플러스솔', '네크로플러스루나', '쪽빛구슬', '주홍구슬'];
function renderShop() {
  $('shop-coins').textContent = '코인 ' + S.run.coins;
  const ps = partyMegaStoneCandidate();
  const pz = partyZCrystalCandidate();
  let extra = '';
  if (ps) extra += '<button class="btn" data-act="buy-stone"' + (S.run.coins >= 3000 ? '' : ' disabled') +
    ' aria-label="' + esc('파티 메가스톤 사기, 3000 코인. 지금 파티가 쓸 수 있는 ' + ps) + '">파티 메가스톤 — ' + esc(ps) +
    ' <span class="meta">3000 코인 · 지금 파티가 바로 쓸 수 있다</span></button>';
  if (pz) extra += '<button class="btn" data-act="buy-zcrystal"' + (S.run.coins >= 2400 ? '' : ' disabled') +
    ' aria-label="' + esc('파티 Z크리스탈 사기, 2400 코인. 지금 파티 타입에 맞는 ' + pz) + '">파티 Z크리스탈 — ' + esc(pz) +
    ' <span class="meta">2400 코인 · 지금 파티 타입</span></button>';
  /* 합체 도구·원시 구슬·울트라네크로즈마Z — 해당 포켓몬이 파티에 있으면 맨 위에 먼저 보여 준다 */
  const specials = (typeof fusionItemCandidates === 'function' ? fusionItemCandidates() : [])
    .concat(typeof primalItemCandidates === 'function' ? primalItemCandidates() : []);
  const uz = typeof ultraZCandidate === 'function' ? ultraZCandidate() : null;
  if (uz) specials.push(uz);
  for (const name of specials) {
    const it = ITEMS[name]; if (!it) continue;
    const can = S.run.coins >= it.price;
    extra += '<button class="btn primary" data-act="buy" data-name="' + esc(name) + '"' + (can ? '' : ' disabled') +
      ' aria-label="' + esc(name + ' 사기, ' + it.price + ' 코인. 파티에 맞는 포켓몬이 있어 우선 보여 줍니다. ' + it.desc) + '">' + esc(name) +
      ' <span class="meta">' + it.price + ' 코인 · 파티에 맞는 포켓몬 있음</span><span class="meta">' + esc(it.desc) + '</span></button>';
  }
  $('shop-list').innerHTML = '<div class="panel tight">' + extra + SHOP_STOCK.map((name, i) => {
    const it = ITEMS[name];
    const owned = name === '기술머신' ? '' : (S.run.bag[name] ? ' · 보유 ' + S.run.bag[name] : '');
    const can = S.run.coins >= it.price;
    return '<button class="btn" data-act="buy" data-name="' + esc(name) + '" data-k="' + (i + 1) + '"' + (can ? '' : ' disabled') +
      ' aria-label="' + esc(name + ' 사기, ' + it.price + ' 코인. ' + it.desc + owned) + '">' + esc(name) +
      ' <span class="meta">' + it.price + ' 코인' + esc(owned) + '</span><span class="meta">' + esc(it.desc) + '</span></button>';
  }).join('') + '</div>';
  $('shop-actions').innerHTML =
    '<button class="btn" data-act="back" data-k="9">나가기</button>';
}

/* =====================================================================
   10. 가방
   ===================================================================== */
function renderBag() {
  const bag = S.run.bag;
  const keys = Object.keys(bag).filter((k) => bag[k] > 0);
  if (!keys.length) { $('bag-list').innerHTML = '<p>가방이 비어 있습니다.</p>'; }
  else {
    $('bag-list').innerHTML = '<div class="panel tight">' + keys.map((k, i) => {
      const it = ITEMS[k] || (k.startsWith('기술머신:') ? { desc: '기술을 가르친다.' } : {});
      const usable = !it.kind || ['heal', 'revive', 'candy', 'megastone', 'bond', 'tm', 'key', 'terashard', 'gmax', 'stonebox', 'zcrystalbox', 'terashardbox', 'zcrystal', 'orb', 'fusion'].includes(it.kind) || k === '부적금화' || k === '경험치공유';
      return '<button class="btn" data-act="pick-item" data-name="' + esc(k) + '" data-k="' + (i + 1) + '"' + (usable ? '' : ' disabled') +
        ' aria-label="' + esc(itemLabel(k) + ', ' + bag[k] + '개. ' + (it.desc || '')) + '">' + esc(itemLabel(k)) +
        ' <span class="meta">' + bag[k] + '개 · ' + esc(it.desc || '') + '</span></button>';
    }).join('') + '</div>';
  }
  $('bag-targets').innerHTML = '';
  $('bag-actions').innerHTML = bagState.fromBattle
    ? '<button class="btn primary" data-act="bag-to-battle" data-k="9">전투로 돌아가기</button>'
    : '<button class="btn" data-act="back" data-k="9">나가기</button>';
}

function showTargets(key) {
  const it = ITEMS[key] || {};
  /* 합체 도구 — 짝이 되는 파티원을 골라 합체한다 */
  if (it.kind === 'fusion') {
    const cands = (typeof fusionCandidates === 'function' ? fusionCandidates() : []).filter((c) => c.item === key);
    if (!cands.length) {
      $('bag-targets').innerHTML = '<div class="panel"><h3>' + esc(key) + ' — 합체할 짝이 없습니다</h3>' +
        '<p class="small">가방에 이 도구가 있고, 파티에 정해진 두 마리가 함께 있어야 합체할 수 있습니다.</p>' +
        '<button class="btn" data-act="cancel-item">취소</button></div>';
      const ff = $('bag-targets').querySelector('button'); if (ff) ff.focus();
      return;
    }
    $('bag-targets').innerHTML = '<div class="panel"><h3>' + esc(key) + ' — 합체할 짝 선택</h3>' +
      cands.map((c) => '<button class="btn primary" data-act="do-fuse" data-a="' + c.baseIdx + '" data-b="' + c.partnerIdx + '" aria-label="' +
        esc(S.run.party[c.baseIdx].name + '와 ' + S.run.party[c.partnerIdx].name + '를 ' + c.name + josa(c.name, '으로/로') + ' 합체한다') + '">' +
        esc(c.name) + ' — ' + esc(S.run.party[c.baseIdx].name + ' + ' + S.run.party[c.partnerIdx].name) + '</button>').join('') +
      '<button class="btn" data-act="cancel-item">취소</button></div>';
    const f = $('bag-targets').querySelector('button');
    if (f) f.focus();
    return;
  }
  const need = it.kind === 'heal' || it.kind === 'revive' || it.kind === 'candy' || it.kind === 'megastone' || it.kind === 'bond' || it.kind === 'terashard' || it.kind === 'gmax' || it.kind === 'zcrystal' || it.kind === 'orb' || key.startsWith('기술머신:');
  if (!need) {
    const lines = useBagItem(key);
    afterItemUse(key, lines);
    return;
  }
  $('bag-targets').innerHTML = '<div class="panel"><h3>' + esc(itemLabel(key)) + ' — 대상 선택</h3>' +
    S.run.party.map((p, i) => '<button class="btn" data-act="use-item" data-name="' + esc(key) + '" data-idx="' + i + '" aria-label="' +
      esc(monName(p) + ', Lv.' + levelOf(p) + ', ' + hpLine(p) + (p.hp <= 0 ? ', 기절' : '')) + '">' +
      esc(monName(p)) + ' <span class="meta">Lv.' + levelOf(p) + ' · ' + speciesOf(p).types.join('/') + ' · ' + hpLine(p) +
      statusLine(p) + (p.item ? ' · ' + p.item : '') + '</span></button>').join('') +
    '<button class="btn" data-act="cancel-item">취소</button></div>';
  const f = $('bag-targets').querySelector('button');
  if (f) f.focus();
}

function afterItemUse(key, lines) {
  const msg = lines.join(' ');
  $('bag-msg').textContent = msg;
  if (S.settings.autoRead) { try { $('bag-msg').focus({ preventScroll: true }); } catch (e) { } }
  if (/회복|되살|레벨이|지녔다|깃들|바꿨다|1.5배|테라|다이맥스|Z기술|나왔다/.test(msg)) Sound.sfx('heal');
  const bag = S.run.bag;
  if (bag[key] !== undefined) {
    /* 기술머신은 슬롯을 고른 뒤에만 소모한다 */
    if (!key.startsWith('기술머신:')) { bag[key]--; if (bag[key] <= 0) delete bag[key]; }
  }
  if (key === '부적금화' || key === '경험치공유') { bag[key]--; if (bag[key] <= 0) delete bag[key]; }
  saveNow();
  if (bagState.fromBattle) {
    bagState.fromBattle = false;
    go('battle');
    const el = $('announce');
    if (el) { el.textContent = msg + '\n기술을 고르세요.'; if (S.settings.autoRead) { try { el.focus({ preventScroll: true }); } catch (e) { } } }
    return;
  }
  renderBag();
  const msg2 = $('bag-msg');
  msg2.textContent = msg;
}

/* =====================================================================
   11. 알·도감
   ===================================================================== */
function fmtClock(at) {
  try {
    const d = new Date(at);
    const p = (n) => (n < 10 ? '0' + n : '' + n);
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + p(d.getHours()) + ':' + p(d.getMinutes());
  } catch (e) { return ''; }
}
function eggResultText(h) {
  const tag = h.base
    ? (h.dup ? h.base + ' 계열 이미 해금 → 사탕 2개' : h.base + ' 계열 해금')
    : '사탕 2개';
  return h.name + ' — ' + tag + ' · 웨이브 ' + (h.wave || 1) + ' · ' + fmtClock(h.at);
}
function renderEggHistory() {
  const el = $('egg-history');
  if (!el) return;
  const hist = (Array.isArray(S.meta.eggHistory) ? S.meta.eggHistory : []).slice().reverse();
  if (!hist.length) {
    el.innerHTML = '<p class="small">아직 부화한 알이 없습니다.</p>';
    return;
  }
  el.innerHTML = '<div class="panel tight"><h3>부화 기록 — 최근 ' + hist.length + '개</h3><ol>' +
    hist.map((h) => '<li>' + esc(eggResultText(h)) + '</li>').join('') + '</ol></div>';
}
/* keepMsg 가 참이면 방금 나온 부화 결과 문구를 그대로 둔다(예전에는 덮어써서 결과가 사라졌다) */
function renderEgg(keepMsg) {
  const v = S.run ? S.run.vouchers : 0;
  $('egg-info').textContent = '바우처 ' + v + '장 · 지금까지 부화 ' + (S.meta.eggs || 0) + '개';
  $('egg-actions').innerHTML =
    '<button class="btn primary" data-act="open-egg" data-k="1"' + (v > 0 ? '' : ' disabled') + '>알 뽑기 — 바로 부화 (바우처 1장)</button>' +
    '<button class="btn" data-act="back" data-k="2">뒤로</button>';
  renderEggHistory();
  if (keepMsg) return;
  $('egg-msg').textContent = v ? '' : '바우처가 없습니다. 10웨이브마다 오는 보스를 이기면 1장씩 받습니다.';
}
function renderDex() {
  let all = Object.keys(SPECIES);
  all = applyGen(all, dexFilter.gen);
  all = all.sort((a, b) => SPECIES[a].no - SPECIES[b].no)
    .filter((n) => !dexFilter.q || n.includes(dexFilter.q));
  const caught = Object.keys(S.meta.dex).filter((n) => (S.meta.dex[n].caught || 0) > 0).length;
  $('dex-info').textContent = '전체 ' + Object.keys(SPECIES).length + '종 · 잡은 종 ' + caught + ' · 해금 ' +
    Object.keys(S.meta.unlocked).length + '종 · 최고 웨이브 ' + (S.meta.bestWave || 0) + (S.meta.classicCleared ? ' · 클래식 클리어' : '');
  $('dex-list').innerHTML = '<div class="panel tight"><p><label for="dex-q">이름으로 찾기</label> ' +
    '<input id="dex-q" type="search" value="' + esc(dexFilter.q) + '" data-act="dex-q" style="width:100%;min-height:48px;background:#0d1219;border:2px solid #38445a;border-radius:10px;padding:8px"></p>' +
    '<p><label for="dex-gen">세대</label> <select id="dex-gen" data-act="dex-gen" style="width:100%;min-height:48px;background:#1d2430;border:2px solid #38445a;border-radius:10px;padding:8px">' +
    genOptions().map(([v, l]) => '<option value="' + v + '"' + (dexFilter.gen === v ? ' selected' : '') + '>' + l + '</option>').join('') +
    '</select></p><p class="small">' + all.length + '종 표시</p></div>' +
    '<ul class="party">' + all.map((n) => {
      const d = S.meta.dex[n] || { seen: 0, caught: 0 };
      const sp = SPECIES[n];
      const state = d.caught ? '잡음' : (d.seen ? '봄' : '모름');
      return '<li>No.' + sp.no + ' ' + esc(n) + ' ' + typeTags(sp.types) + ' — ' + state +
        (S.meta.unlocked[n] ? ' · 해금' : '') + ' · 코스트 ' + costOf(n) +
        (S.meta.candy[n] ? ' · 사탕 ' + S.meta.candy[n] : '') + '</li>';
    }).join('') + '</ul>';
  $('dex-actions').innerHTML = '<button class="btn" data-act="back" data-k="9">뒤로</button>';
}

/* =====================================================================
   12. 결과
   ===================================================================== */
function renderEnd() {
  const run = S.run || {};
  $('end-body').innerHTML = '<div class="panel">' +
    '<p>웨이브 <b>' + (run.defeatedAt || run.wave || 1) + '</b>에서 모험이 끝났습니다.</p>' +
    '<p>최고 기록: 웨이브 ' + (S.meta.bestWave || 0) + '</p>' +
    '<h3>파티</h3><ul class="party">' + (run.party || []).map((p) =>
      '<li>' + monLine(p) + ' — ' + hpLine(p) + '</li>').join('') + '</ul>' +
    '<p class="small">해금한 포켓몬과 사탕은 그대로 남습니다. 다음 모험에서 더 싼 코스트로 고를 수 있습니다.</p></div>' +
    '<button class="btn primary" data-act="new-run" data-k="1">새 모험 시작</button>' +
    '<button class="btn" data-act="title" data-k="2">타이틀로</button>';
}

/* =====================================================================
   13. 렌더 분기
   ===================================================================== */
function render() {
  const screens = ['title', 'starter', 'map', 'battle', 'catch', 'reward', 'shop', 'bag', 'egg', 'dex', 'evo', 'end'];
  const cur = S.screen || 'title';
  for (const s of screens) {
    const el = $('scr-' + s);
    if (el) el.hidden = (s !== cur);
  }
  renderHud();
  if (cur === 'title') renderTitle();
  else if (cur === 'starter') renderStarter();
  else if (cur === 'map') renderMap();
  else if (cur === 'battle') renderBattle();
  else if (cur === 'catch') renderCatch();
  else if (cur === 'reward') renderReward();
  else if (cur === 'shop') renderShop();
  else if (cur === 'bag') renderBag();
  else if (cur === 'egg') renderEgg();
  else if (cur === 'dex') renderDex();
  else if (cur === 'evo') { /* 진화 화면은 startEvo/revealEvo 가 채운다 */ }
  else if (cur === 'end') renderEnd();
}

/* =====================================================================
   14. 이벤트
   ===================================================================== */
function startNewRun() {
  draft = [];
  evoQueue = []; evoCurrent = null;
  starterFilter = { q: '', band: 'all', gen: 'all' };
  if (evoTimer) { clearTimeout(evoTimer); evoTimer = null; }
  go('starter');
}
function beginRun() {
  if (!draft.length) { toast('포켓몬을 한 마리 이상 고르세요.'); Sound.sfx('error'); return; }
  if (draft.some((n) => !S.meta.unlocked[n])) { toast('해금되지 않은 포켓몬은 스타터로 고를 수 없습니다.'); Sound.sfx('error'); return; }
  newRun(draft.slice());
  S.screen = 'map';
  saveNow();
  go('map');
  toast('모험을 시작합니다!');
}

function takeReward(name) {
  grantItem(name);
  S.run.pendingRewards = null;
  if (nextWaveAfterReward()) return;
}
function nextWaveAfterReward() {
  const evos = nextWave();
  saveNow();
  if (evos && evos.length) { evoQueue = evos; startEvo(); return true; }
  go('map');
  return true;
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.getAttribute('data-act');
  Sound.init();
  if (b.tagName === 'BUTTON' && b.disabled) return;
  switch (act) {
    case 'new-run': startNewRun(); break;
    case 'continue-run': if (S.run) { go('map'); } break;
    case 'title': go('title'); break;
    case 'back': {
      const m = { starter: 'title', shop: 'map', bag: 'map', egg: S.run ? 'map' : 'title', dex: S.run ? 'map' : 'title' };
      go(m[S.screen] || 'title'); break;
    }
    case 'pick-starter': {
      const n = b.getAttribute('data-name');
      if (draft.includes(n)) break;
      if (!S.meta.unlocked[n]) { toast('해금되지 않은 포켓몬입니다. 야생에서 잡거나 알에서 부화하면 그 계열의 1단계가 해금됩니다.'); Sound.sfx('error'); break; }
      const used = draft.reduce((a, x) => a + costOf(x), 0);
      if (draft.length >= 3 || used + costOf(n) > MAX_COST) { toast('코스트가 부족합니다.'); Sound.sfx('error'); break; }
      draft.push(n); Sound.sfx('select'); renderStarter(); break;
    }
    case 'uns pick': {
      const n = b.getAttribute('data-name');
      draft = draft.filter((x) => x !== n); Sound.sfx('select'); renderStarter(); break;
    }
    case 'clear-starters': draft = []; renderStarter(); break;
    case 'start-run': beginRun(); break;
    case 'fight': {
      /* 보스전을 앞두고는 포켓몬센터에서 쉰다 — 전원 회복 */
      const bossHeal = isBossWave(S.run.wave);
      if (bossHeal) {
        for (const p of S.run.party) {
          p.hp = p.max; p.status = null; p.toxicN = 0; p.stages = zeroStages();
          p.pp = p.moves.map((m) => (MOVES[m] ? MOVES[m].pp : 10));
        }
        Sound.sfx('heal');
      }
      const enc = makeEncounter(S.run.wave);
      const preLines = startBattle(enc) || [];
      go('battle');
      if (preLines.length) B.history = (B.history || []).concat(preLines);
      const intro = (preLines.length ? preLines.join(' ') + ' ' : '') + (bossHeal ? '포켓몬센터에서 전원 회복했다! ' : '') + (enc.boss ? '보스 ' + enc.boss.name + '(' + enc.boss.title + ')' + josa(enc.boss.name, '이/가') + ' 승부를 걸어왔다! ' : '야생 ' + enc.foes[0].name + josa(enc.foes[0].name, '이/가') + ' 나타났다! ') +
        foeLabel(foeCur()) + ' Lv.' + levelOf(foeCur()) + ', ' + speciesOf(foeCur()).types.join('/') + ', ' + hpLine(foeCur()) + '. 기술을 고르세요.';
      $('announce').textContent = intro;
      if (S.settings.autoRead) { try { $('announce').focus({ preventScroll: true }); } catch (err) { } }
      break;
    }
    case 'move': doAct({ type: 'move', index: +b.getAttribute('data-idx') }); break;
    case 'mega': doAct({ type: 'mega' }); break;
    case 'ultraburst': doAct({ type: 'ultraburst' }); break;
    case 'dynamax': doAct({ type: 'dynamax' }); break;
    case 'tera': doAct({ type: 'tera' }); break;
    case 'z-open': B.zOpen = true; renderBattle(); { const f = $('z-box') && $('z-box').querySelector('button'); if (f) f.focus(); } break;
    case 'z-close': B.zOpen = false; renderBattle(); break;
    case 'zmove': B.zOpen = false; doAct({ type: 'zmove', index: +b.getAttribute('data-idx') }); break;
    case 'ball': doAct({ type: 'ball', item: b.getAttribute('data-item') }); break;
    case 'run': doAct({ type: 'run' }); break;
    case 'open-switch': {
      B.switchOpen = true; renderBattle();
      const f = $('switch-box').querySelector('button:not([disabled])'); if (f) f.focus();
      break;
    }
    case 'close-switch': B.switchOpen = false; renderBattle(); break;
    case 'switch': doAct({ type: 'switch', index: +b.getAttribute('data-idx') }); break;
    case 'repeat': {
      const t = $('announce').textContent;
      if (t) { $('announce').textContent = ''; setTimeout(() => { $('announce').textContent = t; try { $('announce').focus(); } catch (err) { } }, 30); }
      else announce('아직 지난 턴 기록이 없습니다.');
      break;
    }
    case 'take-reward': takeReward(b.getAttribute('data-name')); break;
    case 'skip-reward': S.run.coins += 200; S.run.pendingRewards = null; nextWaveAfterReward(); break;
    case 'shop': go('shop'); break;
    case 'buy': {
      const n = b.getAttribute('data-name');
      const it = ITEMS[n];
      if (!it || S.run.coins < it.price) { toast('코인이 부족합니다.'); Sound.sfx('error'); break; }
      S.run.coins -= it.price;
      grantItem(n);
      Sound.sfx('coin'); saveNow(); renderShop();
      toast(n + josa(n, '을/를') + ' 샀습니다.');
      break;
    }
    case 'buy-stone': {
      const st = partyMegaStoneCandidate();
      if (!st) { toast('지금 파티에 맞는 메가스톤이 없습니다.'); Sound.sfx('error'); break; }
      if (S.run.coins < 3000) { toast('코인이 부족합니다.'); Sound.sfx('error'); break; }
      S.run.coins -= 3000; grantItem(st); Sound.sfx('coin'); saveNow(); renderShop();
      toast(st + josa(st, '을/를') + ' 샀습니다. 가방에서 지니게 하세요.');
      break;
    }
    case 'buy-zcrystal': {
      const z = partyZCrystalCandidate();
      if (!z) { toast('지금 파티에 맞는 Z크리스탈이 없습니다.'); Sound.sfx('error'); break; }
      if (S.run.coins < 2400) { toast('코인이 부족합니다.'); Sound.sfx('error'); break; }
      S.run.coins -= 2400; grantItem(z); Sound.sfx('coin'); saveNow(); renderShop();
      toast(z + josa(z, '을/를') + ' 샀습니다. 가방에서 지니게 하세요.');
      break;
    }
    case 'bag': bagState.fromBattle = false; go('bag'); break;
    case 'do-fuse': {
      const r = fuseParty(+b.getAttribute('data-a'), +b.getAttribute('data-b'));
      Sound.sfx(r.ok ? 'levelup' : 'error');
      bagState.fromBattle = false;
      go('map');
      toast(r.lines.join(' '));
      break;
    }
    case 'unfuse': {
      const r = unfuseParty(+b.getAttribute('data-idx'));
      Sound.sfx(r.ok ? 'levelup' : 'error');
      renderMap();
      toast(r.lines.join(' '));
      break;
    }
    case 'bag-battle': bagState.fromBattle = true; go('bag'); break;
    case 'pick-item': showTargets(b.getAttribute('data-name')); break;
    case 'use-item': {
      const key = b.getAttribute('data-name');
      const idx = +b.getAttribute('data-idx');
      if (key.startsWith('기술머신:')) {
        bagState = { item: key, target: idx };
        const mon = S.run.party[idx];
        $('bag-targets').innerHTML = '<div class="panel"><h3>' + esc(monName(mon)) + ' — 바꿀 기술 칸 선택</h3>' +
          mon.moves.map((m, i) => '<button class="btn" data-act="use-tm-slot" data-idx="' + i + '" aria-label="' +
            esc((i + 1) + '번째 기술 ' + m + '을 ' + key.split(':')[1] + '으로 교체') + '">' + (i + 1) + '. ' + esc(m) +
            ' <span class="meta">' + esc(moveDesc(m, mon)) + '</span></button>').join('') +
          '<button class="btn" data-act="cancel-item">취소</button></div>';
        const f = $('bag-targets').querySelector('button'); if (f) f.focus();
        break;
      }
      const lines = useBagItem(key, idx);
      afterItemUse(key, lines);
      break;
    }
    case 'use-tm-slot': {
      const slot = +b.getAttribute('data-idx');
      const key = bagState.item, idx = bagState.target;
      const lines = useTM(key, idx, slot);
      const bag = S.run.bag;
      if (bag[key]) { bag[key]--; if (bag[key] <= 0) delete bag[key]; }
      saveNow();
      $('bag-targets').innerHTML = '';
      $('bag-msg').textContent = lines.join(' ');
      Sound.sfx('levelup');
      renderBag();
      $('bag-msg').textContent = lines.join(' ');
      break;
    }
    case 'cancel-item': $('bag-targets').innerHTML = ''; renderBag(); break;
    case 'bag-to-battle': bagState.fromBattle = false; go('battle'); break;
    case 'egg': go('egg'); break;
    case 'catch-keep': {
      if (!lastCatch) break;
      const c = lastCatch;
      const j = addToParty(c.mon);
      if (!j.added) { toast('파티가 가득 차서 넣지 못했습니다. 교체를 골라 주세요.'); Sound.sfx('error'); break; }
      lastCatch = null; S.pendingCatch = null;
      Sound.sfx('catch');
      finishCatch(catchJoinedText(c.mon) + newUnlockText(c));
      break;
    }
    case 'catch-replace': {
      if (!lastCatch) break;
      const idx = +b.getAttribute('data-idx');
      const oldName = S.run.party[idx] ? monName(S.run.party[idx]) : null;
      const c = lastCatch;
      const j = addToParty(c.mon, idx);
      if (!j.added) { toast('그 자리와는 교체할 수 없습니다.'); Sound.sfx('error'); break; }
      lastCatch = null; S.pendingCatch = null;
      Sound.sfx('catch');
      finishCatch(catchInfoText(c.mon) + ' — ' + (oldName ? oldName + josa(oldName, '을/를') + ' 대신' : '') + ' 파티에 들어왔습니다 (파티 ' + S.run.party.length + '/6).' + newUnlockText(c));
      break;
    }
    case 'catch-skip': {
      const c = lastCatch;
      if (!c) break;
      lastCatch = null; S.pendingCatch = null;
      finishCatch(catchInfoText(c.mon) + ' — 파티에는 넣지 않고 도감·사탕만 남겼습니다.' + newUnlockText(c));
      break;
    }
    case 'catch-swap': renderCatchSwap(); break;
    case 'catch-swap-cancel': renderCatch(); break;
    case 'open-egg': {
      const r = openEgg();
      if (!r.ok) { $('egg-msg').textContent = r.msg; Sound.sfx('error'); break; }
      Sound.sfx('catch');
      const sp = SPECIES[r.name];
      const msg = '알에서 ' + r.name + josa(r.name, '이/가') + ' 태어났다! ' +
        sp.types.join('/') + ' · 코스트 ' + costOf(r.name) +
        (r.base
          ? (r.dup ? ' · ' + r.base + ' 계열은 이미 해금되어 있어 사탕 2개를 받았습니다.'
                   : ' · 이제 ' + r.base + '부터 스타터로 고를 수 있습니다.')
          : ' · 사탕 2개를 받았습니다.') +
        ' 남은 바우처 ' + S.run.vouchers + '장.';
      /* 화면(바우처·기록)을 먼저 갱신하고, 부화 결과 문구는 덮어쓰지 않고 그대로 둔다 */
      renderEgg(true);
      $('egg-msg').textContent = msg;
      if (S.settings.autoRead) { try { $('egg-msg').focus({ preventScroll: true }); } catch (err) { } }
      break;
    }
    case 'dex': go('dex'); break;
    case 'evo-skip': revealEvo(); break;
    case 'evo-next': nextEvo(); break;
    case 'toggle-bgm': S.settings.muted = !S.settings.muted; Sound.applyVolumes(); saveNow(); syncSettingsUI(); break;
    case 'toggle-sfx': S.settings.muted = !S.settings.muted; Sound.applyVolumes(); saveNow(); syncSettingsUI(); break;
    case 'mute-all': S.settings.muted = !S.settings.muted; Sound.applyVolumes(); saveNow(); syncSettingsUI(); break;
    case 'toggle-autoread': S.settings.autoRead = !S.settings.autoRead; saveNow(); syncSettingsUI(); break;
    case 'export-save': $('save-json').value = JSON.stringify(S, null, 1); toast('저장 데이터를 아래 칸에 표시했습니다.'); break;
    case 'import-save': {
      try {
        const obj = JSON.parse($('save-json').value);
        if (!obj || typeof obj !== 'object') throw new Error('형식');
        S = Object.assign(defaultSave(), obj);
        S.meta = Object.assign(defaultSave().meta, obj.meta || {});
        S.settings = Object.assign(defaultSave().settings, obj.settings || {});
        saveNow(); syncSettingsUI(); render();
        toast('저장 데이터를 불러왔습니다.');
      } catch (err) { toast('불러오기 실패 — JSON 형식을 확인하세요.'); Sound.sfx('error'); }
      break;
    }
    case 'wipe-save': {
      if (!confirm('모든 저장(모험·해금·사탕)을 지웁니다. 계속할까요?')) break;
      localStorage.removeItem(SAVE_KEY); S = defaultSave(); saveNow(); go('title');
      toast('저장 데이터를 지웠습니다.'); break;
    }
    default: break;
  }
});

document.addEventListener('input', (e) => {
  const el = e.target;
  const act = el.getAttribute('data-act');
  if (!act) return;
  if (act === 'vol-bgm' || act === 'set-bgm') {
    S.settings.bgm = +el.value; $('set-bgm').value = el.value; $('vol-bgm').value = el.value;
    $('set-bgm-val').textContent = el.value; Sound.applyVolumes(); saveNow();
  } else if (act === 'set-sfx') {
    S.settings.sfx = +el.value; $('set-sfx-val').textContent = el.value; Sound.applyVolumes(); saveNow();
  } else if (act === 'set-font') {
    S.settings.fontScale = +el.value; syncSettingsUI(); saveNow();
  } else if (act === 'st-q') {
    starterFilter.q = el.value; renderStarter();
    const q = $('st-q'); if (q) { q.focus(); const v = q.value; q.value = ''; q.value = v; }
  } else if (act === 'st-band') {
    starterFilter.band = el.value; renderStarter();
  } else if (act === 'st-gen') {
    starterFilter.gen = el.value; renderStarter();
  } else if (act === 'dex-gen') {
    dexFilter.gen = el.value; renderDex();
  } else if (act === 'dex-q') {
    dexFilter.q = el.value; renderDex();
    const q = $('dex-q'); if (q) { q.focus(); const v = q.value; q.value = ''; q.value = v; }
  }
});

document.addEventListener('keydown', (e) => {
  const tag = (e.target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
  Sound.init();
  if (e.key === 'Backspace') {
    const back = document.querySelector('.screen:not([hidden]) [data-act="back"]');
    if (back) { e.preventDefault(); back.click(); return; }
    return;
  }
  if (e.key === 'r' || e.key === 'R') {
    const r = document.querySelector('.screen:not([hidden]) [data-act="repeat"]');
    if (r) { e.preventDefault(); r.click(); return; }
  }
  if (/^[1-9]$/.test(e.key)) {
    const screen = document.querySelector('.screen:not([hidden])');
    if (!screen) return;
    const el = screen.querySelector('[data-k="' + e.key + '"]');
    if (el && !el.disabled) { e.preventDefault(); el.click(); }
  }
});

/* 첫 터치·키 입력에서 오디오 잠금 해제 (버튼을 누르지 않아도 소리가 준비된다) */
['pointerdown', 'keydown', 'touchstart'].forEach((ev) => {
  document.addEventListener(ev, () => Sound.init(), { once: true, passive: true });
});

/* =====================================================================
   15. 시작
   ===================================================================== */
function boot() {
  loadSave();
  if (S.pendingCatch && S.pendingCatch.mon) lastCatch = S.pendingCatch;
  if (!S.screen) S.screen = 'title';
  if (['battle', 'reward', 'shop', 'bag', 'egg', 'evo'].includes(S.screen)) S.screen = S.run ? 'map' : 'title';
  if (S.screen === 'catch' && !lastCatch) S.screen = S.run ? 'map' : 'title';
  if (!S.run && ['map', 'dex', 'catch'].includes(S.screen)) S.screen = 'title';
  render();
  syncSettingsUI();
  Sound.applyVolumes();
}
boot();

window.__rogue = {
  get S() { return S; }, get B() { return B; }, get pending() { return pending; }, get lastCatch() { return lastCatch; },
  act, doAct, render, go, makeMon, makeEncounter, startBattle, newRun, nextWave, syncLevels, evolutionQueue, applyEvolution,
  debugWin, openEgg, rollRewards, grantItem, levelOf, statsOf, speciesOf, costOf, draft: () => draft,
  setDraft: (d) => { draft = d; }, saveNow, loadSave, useBagItem, MAX_COST,
  addToParty, recordCatch, migrateRunLevels, candyBonus, waveBaseLevel, ensureStarterUnlocks, baseOf, baseStarterOf, isStarterBase, STARTER_BASES,
  starterCandidates, starterFilter: () => starterFilter, beginRun, finishCatch, renderCatch, renderEgg, renderEggHistory, catchInfoText,
  defTypesOf, canMegaEvolve, megaFormFor, megaFormsOf, startDynamax, endDynamax, damageOf,
  primalFormFor, tryPrimal, fieldAbility, fusionCandidates, fuseParty, unfuseParty, canUltraBurst,
  zCrystalUserOk, fusionItemCandidates, primalItemCandidates, ultraZCandidate, displayNameOf, fieldMoveMul,
};
