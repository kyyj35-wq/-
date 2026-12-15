/*!
 * ============================================================================
 * SPIRIT UNIVERSE — JOYCON / GAMEPAD ENGINE (v1.0.0-JOYCON)
 * 닌텐도 스위치 조이콘(단일 L·R, 양손 페어, 프로콘)과 일반 게임패드로
 * 스피릿 유니버스의 모든 화면을 조작할 수 있게 하는 공용 스크립트.
 *
 * · navigator.getGamepads() 폴링 + gamepadconnected/disconnected
 * · 보이는 버튼·탭·카드·선택지를 실제 DOM 포커스로 옮겨
 *   보이스오버(iOS) / 센스리더(PC)가 현재 항목을 읽어 주게 한다
 * · A(확인) = 포커스된 요소 클릭, B(취소) = 열린 창 닫기·뒤로,
 *   L/R(SL/SR) = 상단·하단 탭 이동, +/− = 조이콘 설정
 * · 모달이 열려 있으면 모달 안에서만 순환(포커스 트랩)
 * · 화면 흐름상 주행 조작이 필요하면 window.JOYCON_DRIVE() 가 true 일 때
 *   조향·가속·드리프트를 게임이 쓰는 키 입력으로 흘려보낸다
 *
 * 이 파일은 게임 본체와 분리되어 있어, 오류가 나도 게임은 그대로 동작한다.
 * 모든 조작은 "조이콘 조작 켜기"가 켜져 있을 때만 동작한다(기본 켜짐).
 * ============================================================================
 */
(function () {
  'use strict';

  var W = window;
  var D = document;
  if (W.JoyCon && W.JoyCon.__installed) { return; }

  var VERSION = '1.0.0-JOYCON';
  var STORE = 'spirit-joycon-settings-v1';
  var DEFAULT_SETTINGS = { on: true, ab: 'auto', sound: true };

  var hasApi = typeof navigator.getGamepads === 'function';

  /* ------------------------------------------------------------------ 설정 */
  function loadSettings() {
    var s = { on: DEFAULT_SETTINGS.on, ab: DEFAULT_SETTINGS.ab, sound: DEFAULT_SETTINGS.sound };
    try {
      var raw = W.localStorage && W.localStorage.getItem(STORE);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          if (typeof o.on === 'boolean') s.on = o.on;
          if (o.ab === 'auto' || o.ab === 'nintendo' || o.ab === 'xbox') s.ab = o.ab;
          if (typeof o.sound === 'boolean') s.sound = o.sound;
        }
      }
    } catch (e) {}
    return s;
  }
  function saveSettings() {
    try { W.localStorage && W.localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) {}
  }

  var S = loadSettings();

  /* ------------------------------------------------------------------ 상태 */
  var connectedPads = [];      // [{index, id, kind}]
  var panel = null, panelOpen = false, panelReturnFocus = null;
  var fab = null, toastEl = null, toastTimer = 0, liveEl = null;
  var rafId = 0;
  var navHold = { dir: null, next: 0 };
  var prevActions = {};
  var driveHeld = {};          // key -> bool (게임에 보낸 상태)
  var lastFocused = null;
  var diagUntil = 0;
  var announcedFirstPad = false;
  var audioCtx = null;
  var lastFrame = { pads: [], dirs: {}, btn: {}, ax: 0, ay: 0, drive: false };
  var seenOnce = false;

  /* -------------------------------------------------------------- 스타일 */
  var STYLE_ID = 'joycon-style';
  function injectStyle() {
    if (D.getElementById(STYLE_ID)) { return; }
    var css = [
      '[data-joycon-focus="1"]{outline:4px solid #ffd166 !important;outline-offset:3px !important;',
      'border-radius:12px;box-shadow:0 0 0 7px rgba(255,209,102,.26) !important;}',
      '#joycon-fab{position:fixed;z-index:2147482000;left:8px;bottom:calc(env(safe-area-inset-bottom,0px) + 96px);',
      'width:40px;height:40px;border-radius:999px;border:1px solid #8b7be0;background:rgba(26,22,48,.78);',
      'color:#ffd166;font-size:19px;line-height:1;display:none;align-items:center;justify-content:center;',
      'padding:0;cursor:pointer;opacity:.72;-webkit-tap-highlight-color:transparent;}',
      '#joycon-fab[data-on="1"]{display:flex;}',
      '#joycon-toast{position:fixed;z-index:2147482100;left:12px;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 92px);',
      'max-width:520px;margin:0 auto;box-sizing:border-box;background:rgba(24,20,44,.96);color:#f5f2ff;',
      'border:1px solid #8b7be0;border-radius:14px;padding:10px 12px;font-size:15px;line-height:1.5;',
      'font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif;',
      'box-shadow:0 8px 26px rgba(0,0,0,.45);display:none;text-align:center;}',
      '#joycon-toast b{color:#ffd166;}',
      '#joycon-panel{position:fixed;z-index:2147482200;left:12px;right:12px;',
      'bottom:calc(env(safe-area-inset-bottom,0px) + 12px);max-width:560px;margin:0 auto;box-sizing:border-box;',
      'max-height:78vh;overflow:auto;-webkit-overflow-scrolling:touch;background:#171331;color:#f5f2ff;',
      'border:1px solid #8b7be0;border-radius:18px;padding:16px 16px 18px;display:none;',
      'box-shadow:0 14px 40px rgba(0,0,0,.6);',
      'font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif;',
      'font-size:16px;line-height:1.6;text-align:left;}',
      '#joycon-panel h2{font-size:19px;margin:0 0 8px;color:#ffd166;}',
      '#joycon-panel p{margin:0 0 10px;color:#d8d2ee;}',
      '#joycon-panel button{display:block;width:100%;box-sizing:border-box;text-align:left;margin:6px 0;',
      'min-height:50px;padding:12px 14px;border-radius:12px;border:1px solid #6a5cb0;background:#241d3d;',
      'color:#f5f2ff;font-size:16px;font-weight:700;font-family:inherit;cursor:pointer;}',
      '#joycon-panel button:active{transform:scale(.99);}',
      '#joycon-panel button[aria-checked="true"]{border-color:#ffd166;color:#ffd166;}',
      '#joycon-panel .joycon-help{border-top:1px solid #3b3363;margin:6px 0 10px;padding-top:8px;}',
      '#joycon-panel .joycon-help ul{margin:0;padding-left:18px;}',
      '#joycon-panel .joycon-help li{margin:4px 0;color:#e6e2f8;}',
      '#joycon-panel .joycon-dim{color:#a9a2c8;font-size:14px;}',
      '#joycon-live{position:absolute !important;width:1px;height:1px;margin:-1px;padding:0;',
      'overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0;}'
    ].join('');
    var st = D.createElement('style');
    st.id = STYLE_ID;
    st.textContent = css;
    (D.head || D.documentElement).appendChild(st);
  }

  /* ------------------------------------------------------- 스크린리더 안내 */
  function ensureLive() {
    if (liveEl && liveEl.parentNode) { return liveEl; }
    liveEl = D.createElement('div');
    liveEl.id = 'joycon-live';
    liveEl.setAttribute('role', 'status');
    liveEl.setAttribute('aria-live', 'polite');
    liveEl.setAttribute('aria-atomic', 'true');
    (D.body || D.documentElement).appendChild(liveEl);
    return liveEl;
  }
  var liveNudge = 0;
  function announce(text) {
    if (!text) { return; }
    var el = ensureLive();
    liveNudge = (liveNudge + 1) % 4;
    // 같은 문장을 다시 읽히기 위해 보이지 않는 문자를 번갈아 붙인다.
    el.textContent = text + (liveNudge ? '\u200B'.repeat(liveNudge) : '');
  }

  function toast(msg, ms, actionLabel, actionFn) {
    if (!D.body) { return; }
    if (!toastEl) {
      toastEl = D.createElement('div');
      toastEl.id = 'joycon-toast';
      toastEl.setAttribute('aria-hidden', 'true');
      (D.body).appendChild(toastEl);
    }
    toastEl.innerHTML = '';
    var span = D.createElement('span');
    span.innerHTML = msg;
    toastEl.appendChild(span);
    if (actionLabel && actionFn) {
      var b = D.createElement('button');
      b.type = 'button';
      b.textContent = actionLabel;
      b.style.cssText = 'display:block;width:100%;margin:8px 0 0;min-height:44px;border-radius:10px;' +
        'border:1px solid #ffd166;background:#2c2554;color:#ffd166;font:inherit;font-weight:700;cursor:pointer;';
      b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); hideToast(); actionFn(); });
      toastEl.appendChild(b);
    }
    toastEl.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, ms || 3800);
  }
  function hideToast() {
    clearTimeout(toastTimer);
    if (toastEl) { toastEl.style.display = 'none'; }
  }

  /* ------------------------------------------------------------------ 소리 */
  function beep(pattern) {
    if (!S.sound) { return; }
    try {
      var AC = W.AudioContext || W.webkitAudioContext;
      if (!AC) { return; }
      if (!audioCtx) { audioCtx = new AC(); }
      if (audioCtx.state === 'suspended' && audioCtx.resume) { audioCtx.resume(); }
      var t0 = audioCtx.currentTime;
      var notes = pattern || [{ f: 784, d: 0.08 }, { f: 1175, d: 0.1 }];
      var i;
      for (i = 0; i < notes.length; i++) {
        var o = audioCtx.createOscillator();
        var g = audioCtx.createGain();
        var s0 = t0 + (notes[i].at || i * 0.1);
        o.type = 'sine';
        o.frequency.setValueAtTime(notes[i].f, s0);
        g.gain.setValueAtTime(0.0001, s0);
        g.gain.exponentialRampToValueAtTime(0.07, s0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, s0 + notes[i].d);
        o.connect(g); g.connect(audioCtx.destination);
        o.start(s0); o.stop(s0 + notes[i].d + 0.02);
      }
    } catch (e) {}
  }

  /* ------------------------------------------------------------- 패드 판별 */
  function padKind(pad) {
    var id = String((pad && pad.id) || '').toLowerCase();
    var isJC = /joy-?con/.test(id);
    if (isJC) {
      // Joy-Con L+R (한 덩어리) → 일반 패드처럼
      if (/l\s*\+\s*r/.test(id)) { return 'full'; }
      if (/\(\s*l\s*\)/.test(id) || /\bl\b\s*$|-2006-|product:\s*2006/.test(id)) { return 'joyL'; }
      if (/\(\s*r\s*\)/.test(id) || /-2007-|product:\s*2007/.test(id)) { return 'joyR'; }
      return 'iOS'; // 이름만 조이콘, 좌우 불명 → 양쪽 버튼을 모두 인정하는 안전 매핑
    }
    if (/pro controller|switch/.test(id)) { return 'full'; }
    var axes = pad && pad.axes ? pad.axes.length : 0;
    var btns = pad && pad.buttons ? pad.buttons.length : 0;
    if (axes && axes < 3 && btns <= 17) { return 'iOS'; }
    return 'full';
  }

  function isNintendo(pad) {
    return /joy-?con|pro controller|nintendo|switch|\b057e\b|-2006-|-2007-|-2009-|200e/.test(String((pad && pad.id) || '').toLowerCase());
  }

  // 확인(A)/취소(B) 버튼 인덱스 — 설정값(자동/닌텐도식/엑스박스식)과 패드 종류로 결정
  function confirmPair(pad, kind) {
    var nintendo = S.ab === 'nintendo' || (S.ab === 'auto' && isNintendo(pad));
    if (kind === 'joyL' || kind === 'iOS') {
      // 가로로 쥔 단일 조이콘은 A/B 가 없다 → SL·SR·L·ZL 로 확인/취소
      return { confirm: [5, 7], cancel: [4, 6] };
    }
    return nintendo ? { confirm: [1], cancel: [0] } : { confirm: [0], cancel: [1] };
  }

  function btnDown(pad, i) {
    var b = pad && pad.buttons ? pad.buttons[i] : null;
    if (!b) { return false; }
    return typeof b === 'object' ? (b.pressed === true || b.value > 0.5) : b === true;
  }
  function axisVal(pad, i) {
    var a = pad && pad.axes ? pad.axes[i] : undefined;
    return typeof a === 'number' && isFinite(a) ? a : 0;
  }

  /* --------------------------------------------------------------- 스냅숏 */
  function snapshot() {
    var list = [];
    if (hasApi) {
      var gp = null;
      try { gp = navigator.getGamepads(); } catch (e) { gp = null; }
      if (gp) {
        for (var i = 0; i < gp.length; i++) {
          var p = gp[i];
          if (p && p.connected !== false && (p.buttons || p.axes)) { list.push(p); }
        }
      }
    }
    var st = {
      list: list, any: list.length > 0, names: [],
      dirs: { up: false, down: false, left: false, right: false },
      btn: { confirm: false, cancel: false, tabPrev: false, tabNext: false, plus: false, minus: false, zl: false, zr: false, l: false, r: false, sl: false, sr: false, stick: false },
      ax: 0, ay: 0, raw: {}
    };

    var bestX = 0, bestY = 0;
    for (var k = 0; k < list.length; k++) {
      var pad = list[k];
      var kind = padKind(pad);
      st.names.push(prettyName(pad));
      var pair = confirmPair(pad, kind);

      var i2;
      for (i2 = 0; i2 < pair.confirm.length; i2++) { if (btnDown(pad, pair.confirm[i2])) { st.btn.confirm = true; } }
      for (i2 = 0; i2 < pair.cancel.length; i2++) { if (btnDown(pad, pair.cancel[i2])) { st.btn.cancel = true; } }

      // 십자키(12~15)
      if (btnDown(pad, 12)) { st.dirs.up = true; }
      if (btnDown(pad, 13)) { st.dirs.down = true; }
      if (btnDown(pad, 14)) { st.dirs.left = true; }
      if (btnDown(pad, 15)) { st.dirs.right = true; }

      if (kind === 'joyL' || kind === 'iOS') {
        // 가로로 쥔 단일 조이콘: 방향 버튼이 0~3(아래·오른쪽·왼쪽·위)에 온다
        if (btnDown(pad, 3)) { st.dirs.up = true; }
        if (btnDown(pad, 0)) { st.dirs.down = true; }
        if (btnDown(pad, 2)) { st.dirs.left = true; }
        if (btnDown(pad, 1)) { st.dirs.right = true; }
      }

      if (btnDown(pad, 4)) { st.btn.l = st.btn.sl = true; }
      if (btnDown(pad, 5)) { st.btn.r = st.btn.sr = true; }
      if (btnDown(pad, 6)) { st.btn.zl = true; }
      if (btnDown(pad, 7)) { st.btn.zr = true; }
      if (btnDown(pad, 8)) { st.btn.minus = true; }
      if (btnDown(pad, 9)) { st.btn.plus = true; }
      if (btnDown(pad, 10) || btnDown(pad, 11)) { st.btn.stick = true; }

      // 조이콘 L 하나: SL(4)·SR(5)는 확인/취소라 탭 이동에서 뺀다
      if (kind !== 'joyL' && kind !== 'iOS') {
        if (btnDown(pad, 4)) { st.btn.tabPrev = true; }
        if (btnDown(pad, 5)) { st.btn.tabNext = true; }
      }

      // 스틱
      var x = 0, y = 0;
      var cand = [[axisVal(pad, 0), axisVal(pad, 1)], [axisVal(pad, 2), axisVal(pad, 3)]];
      for (var c = 0; c < cand.length; c++) {
        if (Math.abs(cand[c][0]) > Math.abs(x)) { x = cand[c][0]; }
        if (Math.abs(cand[c][1]) > Math.abs(y)) { y = cand[c][1]; }
      }
      if (Math.abs(x) > Math.abs(bestX)) { bestX = x; }
      if (Math.abs(y) > Math.abs(bestY)) { bestY = y; }

      st.raw[pad.index] = { id: pad.id, kind: kind, x: x, y: y };
    }

    st.ax = bestX; st.ay = bestY;
    var DEAD = 0.55;
    if (Math.abs(bestX) > DEAD) {
      if (Math.abs(bestX) >= Math.abs(bestY)) {
        st.dirs[bestX < 0 ? 'left' : 'right'] = true;
      }
    }
    if (Math.abs(bestY) > DEAD) {
      if (Math.abs(bestY) > Math.abs(bestX)) {
        st.dirs[bestY < 0 ? 'up' : 'down'] = true;
      }
    }
    return st;
  }

  function prettyName(pad) {
    var id = String((pad && pad.id) || '게임패드');
    id = id.replace(/\s*\(vendor:[^)]*\)/i, '')
           .replace(/\s*\(standard gamepad[^)]*\)/i, '')
           .replace(/\s*\(.*product:\s*[^)]*\)/i, '')
           .replace(/\s*\([^)]*vendor[^)]*\)/i, '')
           .replace(/\s{2,}/g, ' ')
           .trim();
    if (!id) { id = '게임패드'; }
    return id;
  }

  /* --------------------------------------------------------- 조작 가능 요소 */
  var CAND_SEL = [
    'button', '[role="button"]', '[role="tab"]', '[role="menuitem"]', '[role="option"]',
    '[role="switch"]', '[role="checkbox"]', '[role="radio"]', '[role="link"]',
    'a[href]', 'input', 'select', 'textarea', 'summary',
    '[tabindex]:not([tabindex="-1"])', '[onclick]', '[data-touch]', 'label[for]'
  ].join(',');

  function isOurUi(el) {
    return !!(el && el.closest && el.closest('#joycon-panel, #joycon-fab, #joycon-toast, #joycon-live'));
  }

  function visible(el) {
    if (!el || el.nodeType !== 1) { return false; }
    if (el.disabled === true) { return false; }
    if (el.getAttribute && el.getAttribute('aria-disabled') === 'true') { return false; }
    if (el.closest && el.closest('[aria-hidden="true"],[inert]')) { return false; }
    var r;
    try { r = el.getBoundingClientRect(); } catch (e) { return false; }
    if (!r || r.width < 6 || r.height < 6) { return false; }
    var cs;
    try { cs = getComputedStyle(el); } catch (e) { cs = null; }
    if (cs) {
      if (cs.display === 'none' || cs.visibility === 'hidden') { return false; }
      if (parseFloat(cs.opacity) === 0) { return false; }
    }
    if (el.tagName === 'INPUT' && String(el.type || '').toLowerCase() === 'hidden') { return false; }
    return true;
  }

  function modalEl() {
    var tried = ['[aria-modal="true"]', '[role="dialog"]', '[role="alertdialog"]'];
    var list = [];
    var i, j;
    for (i = 0; i < tried.length; i++) {
      var got;
      try { got = D.querySelectorAll(tried[i]); } catch (e) { got = []; }
      for (j = 0; j < got.length; j++) {
        if (isOurUi(got[j])) { continue; }
        if (visible(got[j])) { list.push(got[j]); }
      }
    }
    if (!list.length) {
      var cls = D.querySelectorAll('.modal, .modal-wrap, .modal-bg, .modalbox, .sheet, .overlay, .popup, [class*="modal"]');
      for (j = 0; j < cls.length; j++) {
        var el = cls[j];
        if (isOurUi(el) || !visible(el)) { continue; }
        // 자체적으로 조작 가능한 요소가 있는 것만 창으로 본다
        if (el.querySelector(CAND_SEL)) { list.push(el); }
      }
    }
    if (!list.length) { return null; }
    // 가장 안쪽(다른 후보를 품지 않는) 마지막 창
    var innermost = null;
    for (i = 0; i < list.length; i++) {
      var contained = false;
      for (j = 0; j < list.length; j++) {
        if (i !== j && list[j].contains(list[i])) { contained = true; break; }
      }
      if (!contained) { innermost = list[i]; }
    }
    return innermost || list[list.length - 1];
  }

  function candidateRoot() {
    if (panelOpen && panel) { return panel; }
    var m = modalEl();
    if (m) { return m; }
    return D.body || D.documentElement;
  }

  function candidates() {
    var root = candidateRoot();
    var raw = [];
    var i;
    try { raw = root.querySelectorAll(CAND_SEL); } catch (e) { raw = []; }
    var list = [];
    for (i = 0; i < raw.length; i++) {
      var el = raw[i];
      if (isOurUi(el) && root !== panel) { continue; }
      if (el.tagName === 'LABEL') { continue; }
      if (!visible(el)) { continue; }
      list.push(el);
    }
    // 같은 중심을 가진 겹침 요소는 안쪽(작은) 것만 남긴다
    var out = [], outRect = [];
    for (i = 0; i < list.length; i++) {
      var ra = list[i].getBoundingClientRect();
      var ca = { x: ra.left + ra.width / 2, y: ra.top + ra.height / 2 };
      var areaA = ra.width * ra.height;
      var drop = false;
      for (var j = 0; j < out.length; j++) {
        var rb = outRect[j];
        if (Math.abs(ca.x - (rb.left + rb.width / 2)) < 6 && Math.abs(ca.y - (rb.top + rb.height / 2)) < 6) {
          if (areaA >= rb.width * rb.height) { drop = true; }
          else { out.splice(j, 1); outRect.splice(j, 1); j--; }
          if (drop) { break; }
        }
      }
      if (!drop) { out.push(list[i]); outRect.push(ra); }
    }
    return out;
  }

  function indexOf(list, el) {
    for (var i = 0; i < list.length; i++) { if (list[i] === el) { return i; } }
    return -1;
  }

  function firstCandidate(list) {
    // 화면 맨 위쪽(가장 가까운 곳) 요소부터
    var best = null, bestY = Infinity, bestX = Infinity;
    for (var i = 0; i < list.length; i++) {
      var r = list[i].getBoundingClientRect();
      var top = r.top + r.height / 2, left = r.left + r.width / 2;
      if (top < bestY - 8 || (Math.abs(top - bestY) <= 8 && left < bestX)) {
        if (top >= -20) { best = list[i]; bestY = top; bestX = left; }
      }
    }
    return best || list[0] || null;
  }

  function currentCandidate(list) {
    var ae = D.activeElement;
    if (ae && indexOf(list, ae) >= 0) { return ae; }
    // 포커스가 없으면 화면 중앙에 가장 가까운 요소
    var cx = (W.innerWidth || 360) / 2, cy = (W.innerHeight || 640) / 2;
    var best = null, bestD = Infinity;
    for (var i = 0; i < list.length; i++) {
      var r = list[i].getBoundingClientRect();
      var ex = r.left + r.width / 2, ey = r.top + r.height / 2;
      var d = Math.abs(ex - cx) + Math.abs(ey - cy);
      if (d < bestD) { bestD = d; best = list[i]; }
    }
    return best;
  }

  /* ------------------------------------------------------------ 포커스 이동 */
  function reduceMotion() {
    try { return W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }

  function markFocus(el) {
    if (lastFocused && lastFocused !== el && lastFocused.removeAttribute) {
      lastFocused.removeAttribute('data-joycon-focus');
    }
    if (el && el.setAttribute) { el.setAttribute('data-joycon-focus', '1'); }
    lastFocused = el;
  }

  function ensureVisible(el) {
    try {
      var r = el.getBoundingClientRect();
      var vh = W.innerHeight || 640, vw = W.innerWidth || 360;
      var pad = 12;
      if (r.top < pad || r.left < pad || r.right > vw - pad || r.bottom > vh - pad) {
        var opt = { block: 'center', inline: 'nearest' };
        if (!reduceMotion()) { opt.behavior = 'smooth'; }
        try { el.scrollIntoView(opt); } catch (e) { el.scrollIntoView(); }
      }
    } catch (e) {}
  }

  function focusEl(el, silent) {
    if (!el) { return false; }
    try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) { return false; } }
    markFocus(el);
    ensureVisible(el);
    if (!silent) { beep([{ f: 620, d: 0.035 }]); }
    return true;
  }

  function moveFocus(dir) {
    var list = candidates();
    if (!list.length) { return; }
    var ae = D.activeElement;
    if (!ae || indexOf(list, ae) < 0) {
      // 아직 아무 항목도 선택되지 않았으면(제목·본문에 포커스) 첫 항목으로 들어간다
      focusEl(firstCandidate(list));
      return;
    }
    var cur = ae;
    var cr = cur.getBoundingClientRect();
    var cx = cr.left + cr.width / 2, cy = cr.top + cr.height / 2;
    var best = null, bestScore = Infinity;
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el === cur) { continue; }
      var r = el.getBoundingClientRect();
      var ex = r.left + r.width / 2, ey = r.top + r.height / 2;
      var dx = ex - cx, dy = ey - cy;
      var primary = 0, perp = 0;
      if (dir === 'down') { primary = dy; perp = Math.abs(dx); }
      else if (dir === 'up') { primary = -dy; perp = Math.abs(dx); }
      else if (dir === 'right') { primary = dx; perp = Math.abs(dy); }
      else { primary = -dx; perp = Math.abs(dy); }
      if (primary < 6) { continue; }
      var score = primary + perp * 1.9;
      if (score < bestScore) { bestScore = score; best = el; }
    }
    if (best) { focusEl(best); }
  }

  function activate(el) {
    if (!el) { return; }
    var isField = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
    try {
      if (isField) { el.focus(); }
      else { el.click(); }
    } catch (e) {
      try { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); } catch (e2) {}
    }
    // 화면이 바뀌어 포커스가 사라졌으면 새 화면 첫 항목으로 옮긴다
    setTimeout(function () {
      try {
        var ae = D.activeElement;
        var gone = !el.isConnected || !visible(el);
        if (gone || !ae || ae === D.body || ae === D.documentElement) {
          var list = candidates();
          if (list.length) { focusEl(firstCandidate(list), true); }
        }
      } catch (e) {}
    }, 90);
  }

  function confirmAction() {
    var list = candidates();
    if (!list.length) {
      announce('누를 수 있는 항목이 없습니다.');
      return;
    }
    var ae = D.activeElement;
    if (!ae || indexOf(list, ae) < 0) {
      // 아직 아무것도 선택되지 않았으면 첫 항목으로 이동만 한다(다음 A 에 눌림)
      var first = firstCandidate(list);
      if (first) { focusEl(first); }
      return;
    }
    activate(ae);
  }

  function closeButtonIn(root) {
    var sels = [
      '[data-close]', '.modal-close', '.close', '.btn-close', '[aria-label*="닫기"]',
      '[aria-label*="취소"]', '[aria-label*="close" i]', '[aria-label*="Close"]'
    ];
    for (var i = 0; i < sels.length; i++) {
      var list;
      try { list = root.querySelectorAll(sels[i]); } catch (e) { list = []; }
      for (var j = list.length - 1; j >= 0; j--) {
        if (visible(list[j])) { return list[j]; }
      }
    }
    // 글자로 닫기/취소 버튼 찾기
    var btn;
    try { btn = root.querySelectorAll('button, [role="button"]'); } catch (e) { btn = []; }
    for (var k = btn.length - 1; k >= 0; k--) {
      if (!visible(btn[k])) { continue; }
      var t = (btn[k].getAttribute('aria-label') || btn[k].textContent || '').replace(/\s+/g, ' ').trim();
      if (/^(닫기|취소|창 닫기|나가기|돌아가기|확인$)|닫기\b|^\s*✕|^\s*×/.test(t) && !/구매|결제|삭제/.test(t)) {
        return btn[k];
      }
    }
    return null;
  }

  function dispatchEscape() {
    try {
      var ev = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true });
      (D.activeElement && D.activeElement !== D.body ? D.activeElement : D).dispatchEvent(ev);
      W.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', code: 'Escape', bubbles: true }));
    } catch (e) {}
  }

  // 화면에 있는 '뒤로' 조작 (게임마다 Escape 대신 자기 뒤로 버튼을 쓰는 경우가 있다)
  function backControl() {
    var sels = ['[data-act="back"]', '[data-back]', '[data-nav="back"]'];
    var i, j;
    for (i = 0; i < sels.length; i++) {
      var got;
      try { got = D.querySelectorAll(sels[i]); } catch (e) { got = []; }
      for (j = got.length - 1; j >= 0; j--) {
        if (visible(got[j])) { return got[j]; }
      }
    }
    var btns;
    try { btns = D.querySelectorAll('button, [role="button"], a[href]'); } catch (e) { btns = []; }
    for (j = btns.length - 1; j >= 0; j--) {
      if (!visible(btns[j])) { continue; }
      var t = (btns[j].getAttribute('aria-label') || btns[j].textContent || '').replace(/\s+/g, ' ').trim();
      if (t.length <= 24 && /뒤로/.test(t)) { return btns[j]; }
    }
    return null;
  }

  function cancelAction() {
    if (panelOpen) { closePanel(); return; }
    var m = modalEl();
    if (m) {
      var cb = closeButtonIn(m);
      if (cb) { activate(cb); return; }
      dispatchEscape();
      setTimeout(function () {
        if (modalEl()) {
          // 배경(오버레이) 클릭으로 닫히는 게임을 위해 한 번 더
          try { m.dispatchEvent(new MouseEvent('click', { bubbles: true })); } catch (e) {}
        }
      }, 120);
      return;
    }
    var back = backControl();
    if (back) { activate(back); return; }
    dispatchEscape();
  }

  /* --------------------------------------------------------------- 탭 이동 */
  function tabItems() {
    var tabs;
    try { tabs = D.querySelectorAll('[role="tab"]'); } catch (e) { tabs = []; }
    var list = [];
    var i;
    for (i = 0; i < tabs.length; i++) {
      if (!isOurUi(tabs[i]) && visible(tabs[i])) { list.push(tabs[i]); }
    }
    if (list.length >= 2) { return list; }

    // role=tab 이 없는 게임: 화면 맨 아래·위의 메뉴 묶음
    var conts;
    try {
      conts = D.querySelectorAll('nav, [role="navigation"], .navbar, #navbar, .tabbar, #tabbar, .bottomnav, .bottom-nav, .tabs, [role="tablist"]');
    } catch (e) { conts = []; }
    var best = null, bestCount = 1;
    for (i = 0; i < conts.length; i++) {
      var c = conts[i];
      if (isOurUi(c) || !visible(c)) { continue; }
      if (c.closest && c.closest('[aria-hidden="true"]')) { continue; }
      var kids;
      try { kids = c.querySelectorAll('button, [role="button"], a[href], [data-nav]'); } catch (e) { kids = []; }
      var vis = [];
      for (var j = 0; j < kids.length; j++) {
        if (visible(kids[j]) && !isOurUi(kids[j])) { vis.push(kids[j]); }
      }
      if (vis.length > bestCount) { bestCount = vis.length; best = vis; }
    }
    return best || [];
  }

  function switchTab(delta) {
    var list = tabItems();
    if (list.length < 2) {
      announce('이 화면에는 탭이 없습니다.');
      return;
    }
    var idx = -1;
    for (var i = 0; i < list.length; i++) {
      if (list[i].getAttribute('aria-selected') === 'true' || list[i].getAttribute('aria-current') === 'true' ||
          list[i].getAttribute('aria-current') === 'page' || /(^|\s)(active|on|selected)(\s|$)/.test(list[i].className || '')) {
        idx = i; break;
      }
    }
    if (idx < 0) {
      var cur = D.activeElement;
      for (var k = 0; k < list.length; k++) {
        if (list[k] === cur || list[k].contains(cur)) { idx = k; break; }
      }
    }
    if (idx < 0) { idx = 0; }
    var next = (idx + delta + list.length) % list.length;
    var label = (list[next].getAttribute('aria-label') || list[next].textContent || '').replace(/\s+/g, ' ').trim();
    try { list[next].click(); } catch (e) {}
    announce((label || '탭') + ' 탭으로 이동했습니다.');
    beep([{ f: 740, d: 0.05 }]);
  }

  /* --------------------------------------------------------------- 주행 모드 */
  function driveActive() {
    try {
      if (typeof W.JOYCON_DRIVE === 'function') { return !!W.JOYCON_DRIVE(); }
      if (typeof driveHook === 'function') { return !!driveHook(); }
    } catch (e) {}
    return false;
  }
  var driveHook = null;

  function sendKey(key, down, code) {
    try {
      var ev = new KeyboardEvent(down ? 'keydown' : 'keyup', {
        key: key, code: code || key, bubbles: true, cancelable: true, repeat: false
      });
      W.dispatchEvent(ev);
    } catch (e) {}
  }

  function driveFrame(st) {
    var want = {
      ArrowUp: st.dirs.up || st.btn.confirm,
      ArrowDown: st.dirs.down,
      ArrowLeft: st.dirs.left || st.ax < -0.34,
      ArrowRight: st.dirs.right || st.ax > 0.34,
      Shift: st.btn.zr || st.btn.r
    };
    var keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Shift'];
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var on = !!want[k], was = !!driveHeld[k];
      if (on !== was) {
        driveHeld[k] = on;
        sendKey(k, on, k === 'Shift' ? 'ShiftLeft' : k);
      }
    }
    // 한 번 누르는 키: B=아이템, ZL=부스트, +=일시정지
    if (st.btn.cancel && !prevActions.driveCancel) {
      sendKey('i', true, 'KeyI'); setTimeout(function () { sendKey('i', false, 'KeyI'); }, 60);
    }
    if (st.btn.zl && !prevActions.driveZl) {
      sendKey('x', true, 'KeyX'); setTimeout(function () { sendKey('x', false, 'KeyX'); }, 60);
    }
    if (st.btn.plus && !prevActions.plus) {
      sendKey('Escape', true, 'Escape'); setTimeout(function () { sendKey('Escape', false, 'Escape'); }, 60);
    }
    prevActions.driveCancel = st.btn.cancel;
    prevActions.driveZl = st.btn.zl;
  }

  function releaseDrive() {
    var keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Shift'];
    for (var i = 0; i < keys.length; i++) {
      if (driveHeld[keys[i]]) {
        driveHeld[keys[i]] = false;
        sendKey(keys[i], false, keys[i] === 'Shift' ? 'ShiftLeft' : keys[i]);
      }
    }
  }

  /* ------------------------------------------------------------------ 설정창 */
  function buildPanel() {
    if (panel) { return panel; }
    panel = D.createElement('div');
    panel.id = 'joycon-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'joycon-panel-title');
    panel.innerHTML = [
      '<h2 id="joycon-panel-title" tabindex="-1">조이콘·게임패드 조작</h2>',
      '<p id="joycon-pad-status" class="joycon-dim">연결된 컨트롤러 없음</p>',
      '<button type="button" id="joycon-toggle" role="switch" aria-checked="true">조이콘 조작 켜기</button>',
      '<button type="button" id="joycon-help-btn" aria-expanded="false" aria-controls="joycon-help">조작 안내 보기</button>',
      '<div class="joycon-help" id="joycon-help" hidden></div>',
      '<button type="button" id="joycon-ab">확인 버튼 방식: 자동</button>',
      '<button type="button" id="joycon-diag">버튼 확인 (어떤 버튼이 눌리는지 듣기)</button>',
      '<button type="button" id="joycon-close">닫기</button>'
    ].join('');
    (D.body || D.documentElement).appendChild(panel);

    panel.querySelector('#joycon-toggle').addEventListener('click', function () {
      S.on = !S.on;
      saveSettings();
      syncPanel();
      if (!S.on) { releaseDrive(); }
      announce(S.on ? '조이콘 조작을 켰습니다.' : '조이콘 조작을 껐습니다.');
      beep();
    });
    panel.querySelector('#joycon-help-btn').addEventListener('click', function () {
      var box = panel.querySelector('#joycon-help');
      var open = box.hasAttribute('hidden');
      if (open) { box.removeAttribute('hidden'); } else { box.setAttribute('hidden', ''); }
      this.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        var txt = panel.querySelector('#joycon-help').textContent.replace(/\s+/g, ' ').trim();
        announce('조작 안내. ' + txt);
      }
    });
    panel.querySelector('#joycon-ab').addEventListener('click', function () {
      S.ab = S.ab === 'auto' ? 'nintendo' : (S.ab === 'nintendo' ? 'xbox' : 'auto');
      saveSettings();
      syncPanel();
      announce('확인 버튼 방식: ' + abLabel() + '.');
      beep();
    });
    panel.querySelector('#joycon-diag').addEventListener('click', function () {
      diagUntil = Date.now() + 12000;
      announce('버튼 확인을 시작합니다. 12초 동안 아무 버튼이나 눌러 보세요. 버튼 번호와 스틱 값을 읽어 드립니다.');
      toast('🎮 버튼 확인 중 — 12초 동안 버튼을 눌러 보세요', 12000);
    });
    panel.querySelector('#joycon-close').addEventListener('click', function () { closePanel(); });
    // ESC 로도 닫기
    panel.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePanel(); }
    });
    return panel;
  }

  function abLabel() {
    if (S.ab === 'nintendo') { return '닌텐도식 (A=오른쪽 버튼 확인)'; }
    if (S.ab === 'xbox') { return '엑스박스식 (아래 버튼 확인)'; }
    return '자동 (닌텐도는 A=오른쪽, 그 외는 아래 버튼)';
  }

  function helpHtml() {
    var lines = [
      '<li><b>이동</b>: 십자키 또는 왼쪽 스틱 — 위·아래·좌·우</li>',
      '<li><b>확인</b>: ' + (S.ab === 'xbox' ? '아래 버튼(A)' : 'A 버튼') + ' — 지금 선택된 항목 누르기</li>',
      '<li><b>취소</b>: B 버튼 — 열린 창을 닫거나 뒤로</li>',
      '<li><b>탭 이동</b>: L · R (조이콘은 SL · SR) — 위·아래 메뉴 탭 넘기기</li>',
      '<li><b>설정 열기·닫기</b>: + 또는 −</li>',
      '<li><b>조이콘 L 하나만 쓸 때</b>: SR·ZL = 확인, SL·L = 취소, 방향 버튼·스틱 = 이동, − = 설정</li>',
      '<li><b>조이콘 R 하나만 쓸 때</b>: A = 확인, B = 취소, 스틱 = 이동, SL·SR = 탭, + = 설정</li>',
      '<li><b>프로콘·일반 패드</b>: A(또는 아래 버튼) = 확인, B = 취소, L · R = 탭, + = 설정</li>'
    ];
    if (/kart/i.test(location.pathname)) {
      lines.push('<li><b>스피릿 카트 주행</b>: 스틱·십자키 = 조향, A = 가속, ZR = 드리프트, B = 아이템, ZL = 부스트, + = 일시정지</li>');
    }
    if (/champions|duel|royale|wordmon|rpg/i.test(location.pathname)) {
      lines.push('<li><b>전투</b>: 기술·카드 버튼으로 이동한 뒤 A 로 사용. 열린 창은 B 로 닫고, 창 안에서만 이동합니다.</li>');
    }
    lines.push('<li>연결은 아이폰·아이패드의 <b>설정 &gt; 블루투스</b>에서 조이콘을 등록한 뒤 Safari 에서 이 화면을 열면 됩니다. 한 번 누르면 인식됩니다.</li>');
    return '<ul>' + lines.join('') + '</ul>';
  }

  function syncPanel() {
    if (!panel) { return; }
    var st = lastFrame;
    var status = panel.querySelector('#joycon-pad-status');
    if (st && st.names && st.names.length) {
      status.textContent = '연결됨: ' + st.names.join(', ');
    } else {
      status.textContent = hasApi ? '연결된 컨트롤러 없음 — 조이콘을 블루투스로 연결한 뒤 아무 버튼이나 누르세요.' : '이 브라우저는 게임패드를 지원하지 않습니다. Safari(아이폰·아이패드)나 Chrome(PC)에서 열어 주세요.';
    }
    var tg = panel.querySelector('#joycon-toggle');
    tg.setAttribute('aria-checked', S.on ? 'true' : 'false');
    tg.textContent = S.on ? '조이콘 조작: 켜짐' : '조이콘 조작: 꺼짐';
    panel.querySelector('#joycon-ab').textContent = '확인 버튼 방식: ' + abLabel();
    panel.querySelector('#joycon-help').innerHTML = helpHtml();
    var hb = panel.querySelector('#joycon-help-btn');
    hb.setAttribute('aria-expanded', panel.querySelector('#joycon-help').hasAttribute('hidden') ? 'false' : 'true');
  }

  function openPanel() {
    buildPanel();
    syncPanel();
    if (!panelOpen) {
      panelReturnFocus = (D.activeElement && D.activeElement !== D.body) ? D.activeElement : lastFocused;
      panelOpen = true;
      panel.style.display = 'block';
      // 이전 선택 표시 정리
      if (lastFocused && lastFocused.removeAttribute) { lastFocused.removeAttribute('data-joycon-focus'); }
      lastFocused = null;
      var title = panel.querySelector('#joycon-panel-title');
      try { title.focus({ preventScroll: true }); } catch (e) {}
      announce('조이콘 설정 열림. ' + (lastFrame.names && lastFrame.names.length ? '연결됨: ' + lastFrame.names.join(', ') : '연결된 컨트롤러 없음'));
      beep([{ f: 660, d: 0.06 }, { f: 990, d: 0.08, at: 0.09 }]);
    } else {
      closePanel();
    }
  }

  function closePanel() {
    if (!panelOpen) { return; }
    panelOpen = false;
    panel.style.display = 'none';
    announce('조이콘 설정 닫힘');
    var back = panelReturnFocus;
    panelReturnFocus = null;
    if (back && back.isConnected && visible(back)) { focusEl(back); }
    else { lastFocused = null; }
  }

  /* ------------------------------------------------------------------ FAB */
  function showFab(on) {
    if (!fab) {
      fab = D.createElement('button');
      fab.id = 'joycon-fab';
      fab.type = 'button';
      fab.setAttribute('aria-label', '조이콘 조작 설정 열기');
      fab.setAttribute('title', '조이콘 조작 설정');
      fab.textContent = '🎮';
      fab.addEventListener('click', function (e) { e.preventDefault(); openPanel(); });
      (D.body || D.documentElement).appendChild(fab);
    }
    fab.setAttribute('data-on', on ? '1' : '0');
  }

  var fabOn = null;
  function setFab(on) {
    if (fabOn === on) { return; }
    fabOn = on;
    showFab(on);
  }

  /* ------------------------------------------------------------------ 연결 */
  function quickHelp() {
    if (/kart/i.test(location.pathname)) {
      return '스틱 조향, A 가속, ZR 드리프트, B 아이템, ZL 부스트, + 일시정지. 메뉴에서는 십자키 이동, A 확인, B 취소.';
    }
    return '십자키나 스틱으로 이동, A 확인, B 취소, L·R 탭 이동, + 또는 − 설정.';
  }

  function onConnect(pad) {
    var kind = padKind(pad);
    var idx = -1;
    for (var i = 0; i < connectedPads.length; i++) { if (connectedPads[i].index === pad.index) { idx = i; } }
    var info = { index: pad.index, id: pad.id, kind: kind };
    if (idx >= 0) { connectedPads[idx] = info; } else { connectedPads.push(info); }
    setFab(true);
    var name = prettyName(pad);
    var first = !announcedFirstPad;
    announcedFirstPad = true;
    beep();
    toast('🎮 <b>' + escapeHtml(name) + '</b> 연결됨<br>' + escapeHtml(quickHelp()),
      first ? 9000 : 4200, '조작 안내 보기', function () { openPanel(); });
    announce(name + ' 연결됨. ' + quickHelp() + (first ? ' 조작 안내는 마이너스 버튼이나 화면 오른쪽 위 조이콘 버튼으로 열 수 있습니다.' : ''));
    if (panelOpen) { syncPanel(); }
  }

  function onDisconnect(pad) {
    connectedPads = connectedPads.filter(function (p) { return p.index !== (pad && pad.index); });
    releaseDrive();
    if (!connectedPads.length) { setFab(false); }
    var name = pad ? prettyName(pad) : '게임패드';
    releaseAllActions();
    toast('🎮 ' + escapeHtml(name) + ' 연결 끊김', 2600);
    announce(name + ' 연결이 끊겼습니다.');
    if (panelOpen) { syncPanel(); }
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function releaseAllActions() {
    for (var k in prevActions) { if (Object.prototype.hasOwnProperty.call(prevActions, k)) { prevActions[k] = false; } }
    navHold.dir = null;
  }

  /* ------------------------------------------------------------ 진단 모드 */
  var diagPrev = {};
  function diagFrame(st) {
    if (!diagUntil || Date.now() > diagUntil) { diagUntil = 0; return; }
    var list = st.list;
    for (var i = 0; i < list.length; i++) {
      var pad = list[i];
      var n = pad.buttons ? pad.buttons.length : 0;
      for (var b = 0; b < n; b++) {
        var key = pad.index + ':' + b;
        var down = btnDown(pad, b);
        if (down && !diagPrev[key]) {
          var kind = padKind(pad);
          var pair = confirmPair(pad, kind);
          var isConfirm = pair.confirm.indexOf(b) >= 0;
          var isCancel = pair.cancel.indexOf(b) >= 0;
          announce('버튼 ' + b + ' 눌림' + (isConfirm ? ', 확인 버튼' : (isCancel ? ', 취소 버튼' : '')));
          diagPrev[key] = true;
        } else if (!down) {
          diagPrev[key] = false;
        }
      }
      if (pad.axes) {
        for (var a = 0; a < Math.min(pad.axes.length, 4); a++) {
          var key2 = pad.index + ':a' + a;
          var v = axisVal(pad, a);
          var big = Math.abs(v) > 0.8;
          if (big && !diagPrev[key2]) { announce('축 ' + a + ' ' + (v > 0 ? '오른쪽·아래' : '왼쪽·위') + '으로 기울임'); }
          diagPrev[key2] = big;
        }
      }
    }
  }

  /* ------------------------------------------------------------------ 루프 */
  function frame() {
    rafId = W.requestAnimationFrame(frame);
    if (!S.on) { return; }
    if (D.hidden) { return; }
    var st;
    try { st = snapshot(); } catch (e) { return; }
    lastFrame = st;

    // 이벤트가 오지 않는 브라우저(사파리)에서도 연결을 잡아낸다
    if (st.any && !connectedPads.length) {
      onConnect(st.list[0]);
    } else if (!st.any && connectedPads.length) {
      onDisconnect(null);
    }

    if (diagUntil) { diagFrame(st); }
    if (!st.any) { if (!panelOpen) { releaseDrive(); } return; }

    var now = (W.performance && performance.now) ? performance.now() : Date.now();

    if (driveActive()) {
      setFab(false);
      driveFrame(st);
      prevActions.confirm = st.btn.confirm; prevActions.cancel = st.btn.cancel;
      prevActions.tabNext = st.btn.tabNext; prevActions.tabPrev = st.btn.tabPrev;
      prevActions.minus = st.btn.minus;
      navHold.dir = null;
      return;
    }
    releaseDrive();
    setFab(st.any);

    // 방향 이동(누르고 있으면 반복)
    var dir = st.dirs.up ? 'up' : (st.dirs.down ? 'down' : (st.dirs.left ? 'left' : (st.dirs.right ? 'right' : null)));
    if (dir) {
      if (dir !== navHold.dir) {
        navHold.dir = dir;
        navHold.next = now + 420;
        moveFocus(dir);
      } else if (now >= navHold.next) {
        moveFocus(dir);
        navHold.next = now + 165;
      }
    } else {
      navHold.dir = null;
    }

    if (st.btn.confirm && !prevActions.confirm) { confirmAction(); }
    if (st.btn.cancel && !prevActions.cancel) { cancelAction(); }
    if (st.btn.tabNext && !prevActions.tabNext) { switchTab(1); }
    if (st.btn.tabPrev && !prevActions.tabPrev) { switchTab(-1); }
    if ((st.btn.plus && !prevActions.plus) || (st.btn.minus && !prevActions.minus)) { openPanel(); }

    prevActions.confirm = st.btn.confirm;
    prevActions.cancel = st.btn.cancel;
    prevActions.tabNext = st.btn.tabNext;
    prevActions.tabPrev = st.btn.tabPrev;
    prevActions.plus = st.btn.plus;
    prevActions.minus = st.btn.minus;
  }

  /* ------------------------------------------------------------------ 시작 */
  function boot() {
    injectStyle();
    ensureLive();
    if (!hasApi) {
      // API 가 없어도 설정창은 열 수 있게 (안내 문구 표시)
      W.JoyCon = api;
      return;
    }
    W.addEventListener('gamepadconnected', function (e) { try { onConnect(e.gamepad); } catch (err) {} });
    W.addEventListener('gamepaddisconnected', function (e) { try { onDisconnect(e.gamepad); } catch (err) {} });
    // 첫 사용자 입력에서 오디오 잠금 해제
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
      W.addEventListener(ev, function once() {
        try { if (audioCtx && audioCtx.state === 'suspended') { audioCtx.resume(); } } catch (e) {}
      }, { once: true, passive: true });
    });
    try { frame(); } catch (e) {}
  }

  /* -------------------------------------------------------------- 공개 API */
  var api = {
    __installed: true,
    version: VERSION,
    available: hasApi,
    get settings() { return { on: S.on, ab: S.ab, sound: S.sound }; },
    isEnabled: function () { return !!S.on; },
    setEnabled: function (v) { S.on = !!v; saveSettings(); if (!S.on) { releaseDrive(); } if (panelOpen) { syncPanel(); } },
    openPanel: openPanel,
    closePanel: closePanel,
    announce: announce,
    setDriveHook: function (fn) { driveHook = fn; },
    pads: function () { return connectedPads.slice(); },
    snapshot: function () { try { return snapshot(); } catch (e) { return null; } },
    lastFrame: function () { return lastFrame; },
    focusInfo: function () {
      var ae = D.activeElement;
      if (!ae || ae === D.body) { return null; }
      return {
        tag: ae.tagName,
        id: ae.id || '',
        label: (ae.getAttribute('aria-label') || ae.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80),
        marked: ae.getAttribute('data-joycon-focus') === '1'
      };
    },
    candidates: function () { try { return candidates().length; } catch (e) { return -1; } },
    modalOpen: function () { try { return !!modalEl(); } catch (e) { return false; } }
  };
  W.JoyCon = api;

  if (D.readyState === 'loading') {
    D.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
