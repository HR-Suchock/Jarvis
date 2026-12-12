/* Phone as a game controller. Two ways to reach the PC:
   - Wi-Fi: a direct socket on the home network; the PC turns buttons into keyboard keys, mouse buttons, wheel and mouse movement.
   - Bluetooth: Android's HID profile; Windows sees the phone as a real gamepad.
   v2: settings, tutorial, button remap, real haptics, gyro aim, touch look, three layouts. */
(function () {
  'use strict';
  var api = null, root = null, mode = '', preset = 'action', open = false, stEl, hudEl, pickEl, playEl, sheetEl, lookTimer = 0, pingTimer = 0, gyroOn = false, lastTs = 0;
  var BITS = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, SELECT: 8, START: 9, L3: 10 };
  var MAPS = {
    action: { LU: 'w', LD: 's', LL: 'a', LR: 'd', A: 'space', B: 'ctrl', X: 'r', Y: 'e', LB: 'q', RB: 'f', LT: '@r', RT: '@l', L3: 'shift', SELECT: 'tab', START: 'esc', UP: '1', RIGHT: '2', DOWN: '3', LEFT: '4' },
    arcade: { LU: 'up', LD: 'down', LL: 'left', LR: 'right', A: 'space', B: 'ctrl', X: 'z', Y: 'x', LB: 'a', RB: 's', LT: 'down', RT: 'up', L3: 'shift', SELECT: 'tab', START: 'enter', UP: 'up', RIGHT: 'right', DOWN: 'down', LEFT: 'left' },
    racing: { LU: 'w', LD: 's', LL: 'a', LR: 'd', A: 'space', B: 'c', X: 'shift', Y: 'enter', LB: 'q', RB: 'e', LT: 's', RT: 'w', L3: 'shift', SELECT: 'tab', START: 'esc', UP: 'up', RIGHT: 'right', DOWN: 'down', LEFT: 'left' }
  };
  var PNAME = { action: 'Action and shooters', arcade: 'Arcade and platformers', racing: 'Racing' };
  var USE = {
    action: { A: 'Jump', B: 'Crouch', X: 'Reload', Y: 'Use or pick up', LB: 'Lean or ability', RB: 'Melee or ability', LT: 'Aim (hold)', RT: 'Fire', L3: 'Sprint', SELECT: 'Scoreboard or map', START: 'Pause menu', UP: 'Weapon 1', RIGHT: 'Weapon 2', DOWN: 'Weapon 3', LEFT: 'Weapon 4' },
    arcade: { A: 'Jump', B: 'Action', X: 'Attack', Y: 'Special', LB: 'Item left', RB: 'Item right', LT: 'Down', RT: 'Up', L3: 'Run', SELECT: 'Map', START: 'Start or pause', UP: 'Up', RIGHT: 'Right', DOWN: 'Down', LEFT: 'Left' },
    racing: { A: 'Handbrake', B: 'Camera', X: 'Boost', Y: 'Reset or confirm', LB: 'Gear down', RB: 'Gear up', LT: 'Brake (hold)', RT: 'Gas (hold)', L3: 'Boost', SELECT: 'Map', START: 'Pause menu', UP: 'Look ahead', RIGHT: 'Look right', DOWN: 'Look back', LEFT: 'Look left' }
  };
  var CNAME = { LU: 'Left stick up', LD: 'Left stick down', LL: 'Left stick left', LR: 'Left stick right', A: 'A', B: 'B', X: 'X', Y: 'Y', LB: 'LB', RB: 'RB', LT: 'LT', RT: 'RT', L3: 'RUN', SELECT: 'SELECT', START: 'START', UP: 'D-pad up', DOWN: 'D-pad down', LEFT: 'D-pad left', RIGHT: 'D-pad right' };
  var ORDER = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'L3', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'SELECT', 'START', 'LU', 'LD', 'LL', 'LR'];
  var KEYNAME = { '': 'Nothing', '@l': 'Mouse left', '@r': 'Mouse right', '@m': 'Mouse middle', '@wu': 'Wheel up', '@wd': 'Wheel down', space: 'Space', enter: 'Enter', esc: 'Esc', tab: 'Tab', shift: 'Shift', ctrl: 'Ctrl', backspace: 'Backspace', up: 'Arrow up', down: 'Arrow down', left: 'Arrow left', right: 'Arrow right' };
  var KEYLIST = ['', '@l', '@r', '@m', '@wu', '@wd', 'space', 'enter', 'esc', 'tab', 'shift', 'ctrl', 'backspace', 'up', 'down', 'left', 'right'].concat('abcdefghijklmnopqrstuvwxyz0123456789'.split(''));
  var DEF = { haptic: true, power: 3, theme: 'jarvis', edge: true, sens: 3, dead: 12, invY: false, touchLook: false, gyro: 'off', gsens: 3, ginvX: false, ginvY: false, flip: false, size: 100, hints: true, preset: 'action', map: {} };
  var cfg = null;
  var pings = [], t0 = 0, sideEl = null, tick = 0;
  var THEMES = {
    jarvis: { name: 'JARVIS', A: 'A', B: 'B', X: 'X', Y: 'Y', LB: 'LB', RB: 'RB', LT: 'LT', RT: 'RT', SELECT: 'SELECT', START: 'START', L3: 'RUN' },
    ps: { name: 'PLAYSTATION', A: '✕', B: '○', X: '□', Y: '△', LB: 'L1', RB: 'R1', LT: 'L2', RT: 'R2', SELECT: 'SHARE', START: 'OPTIONS', L3: 'L3' },
    xbox: { name: 'XBOX', A: 'A', B: 'B', X: 'X', Y: 'Y', LB: 'LB', RB: 'RB', LT: 'LT', RT: 'RT', SELECT: 'VIEW', START: 'MENU', L3: 'LS' }
  };
  var held = {}, sticks = { L: { x: 0, y: 0 }, R: { x: 0, y: 0 } }, sent = {}, touches = {}, lastReport = '', acc = { x: 0, y: 0 }, edgeArm = { L: true, R: true }, sector = '';

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function say(text, kind) { if (stEl) { stEl.textContent = text; stEl.className = 'gp-st' + (kind ? ' ' + kind : ''); } }
  function loadCfg() {
    var o = {}; try { o = JSON.parse(api.store.get('gpcfg') || '{}') || {}; } catch (e) { o = {}; }
    cfg = {}; Object.keys(DEF).forEach(function (k) { cfg[k] = (o[k] === undefined || typeof o[k] !== typeof DEF[k]) ? (k === 'map' ? {} : DEF[k]) : o[k]; });
    if (!MAPS[cfg.preset]) cfg.preset = 'action'; preset = cfg.preset;
  }
  function saveCfg() { try { api.store.set('gpcfg', JSON.stringify(cfg)); } catch (e) { /* ignore */ } }
  function keyOf(c) { var m = cfg.map[preset]; if (m && typeof m[c] === 'string') return m[c]; return MAPS[preset][c] || ''; }
  function keyLabel(k) { if (KEYNAME[k] !== undefined) return KEYNAME[k]; return String(k).toUpperCase(); }
  function short(k) { var m = { '@l': 'M1', '@r': 'M2', '@m': 'M3', '@wu': 'WHL+', '@wd': 'WHL-', space: 'SPC', enter: 'ENT', backspace: 'BKSP', up: '↑', down: '↓', left: '←', right: '→' }; return m[k] || String(k).toUpperCase(); }

  /* ---- haptics: short, different for every kind of event, switchable and three strengths ---- */
  var FEEL = { press: [16, 190], release: [8, 110], trigger: [34, 255], edge: [26, 235], tick: [7, 130], connect: [70, 255], bad: [160, 255] };
  var FX = { trigger: 1, edge: 0, connect: 3, bad: 1 };            // device-tuned effects used on top of the buzz at the strongest settings
  function buzz(kind, force) {
    if (!cfg || (!cfg.haptic && !force)) return;
    var f = FEEL[kind] || FEEL.press, p = Math.max(1, Math.min(4, cfg.power)), k = [0.4, 0.7, 1, 1][p - 1], d = [0.8, 1, 1.3, 1.9][p - 1];
    try {
      if (api.B.padBuzz) api.B.padBuzz(Math.round(f[0] * d), Math.max(1, Math.min(255, Math.round(f[1] * k)))); else if (kind !== 'release' && kind !== 'tick') api.haptic();
      if (p >= 3 && FX[kind] !== undefined && api.B.padFx) api.B.padFx(p === 4 && FX[kind] === 0 ? 1 : FX[kind]);
    } catch (e) { /* ignore */ }
  }

  /* ---- turning the current state of every control into what the PC needs ---- */
  function shape(x, y) {                               // radial dead zone, then the rest of the range stretched back to 0..1
    var d = cfg.dead / 100, len = Math.sqrt(x * x + y * y);
    if (len <= d) return { x: 0, y: 0, m: 0 };
    var m = Math.min(1, (len - d) / (1 - d)); return { x: x / len * m, y: y / len * m, m: m };
  }
  function wanted() {
    var w = {}, s = shape(sticks.L.x, sticks.L.y), sec = '';
    Object.keys(held).forEach(function (k) { if (held[k]) { var v = keyOf(k); if (v) w[v] = 1; } });
    if (s.m > 0) {                                     // 8 directions, each side of the circle is about 45 degrees wide
      var ax = Math.abs(s.x) / s.m, ay = Math.abs(s.y) / s.m;
      if (s.y < 0 && ay > 0.38) sec += 'U'; if (s.y > 0 && ay > 0.38) sec += 'D'; if (s.x < 0 && ax > 0.38) sec += 'L'; if (s.x > 0 && ax > 0.38) sec += 'R';
      ['U', 'D', 'L', 'R'].forEach(function (c) { if (sec.indexOf(c) >= 0) { var v = keyOf('L' + c); if (v) w[v] = 1; } });
    }
    if (sec !== sector) { if (sec) buzz('tick'); sector = sec; }
    return w;
  }
  function wifiLine(key, down) {
    if (key === '@wu' || key === '@wd') { if (down) api.B.padSend('w ' + (key === '@wu' ? 1 : -1)); return; }
    api.B.padSend(key.charAt(0) === '@' ? (down ? 'bd ' : 'bu ') + key.slice(1) : (down ? 'd ' : 'u ') + key);
  }
  function hat() {
    var u = held.UP, d = held.DOWN, l = held.LEFT, r = held.RIGHT;
    if (u) return r ? 1 : l ? 7 : 0; if (d) return r ? 3 : l ? 5 : 4; if (r) return 2; if (l) return 6; return 8;
  }
  function update() {
    if (!open || !mode) return;
    if (mode === 'wifi') {
      var w = wanted();
      Object.keys(sent).forEach(function (k) { if (!w[k]) { wifiLine(k, false); delete sent[k]; } });
      Object.keys(w).forEach(function (k) { if (!sent[k]) { wifiLine(k, true); sent[k] = 1; } });
      return;
    }
    var b = 0; Object.keys(BITS).forEach(function (k) { if (held[k]) b |= 1 << BITS[k]; });
    var L = shape(sticks.L.x, sticks.L.y), R = shape(sticks.R.x, sticks.R.y), ry = cfg.invY ? -R.y : R.y;
    var ax = function (v) { return Math.max(-127, Math.min(127, Math.round(v * 127))); };
    var r = [b, hat(), ax(L.x), ax(L.y), ax(R.x), ax(ry)], key = r.join(',');
    if (key !== lastReport) { lastReport = key; api.B.btPadReport(r[0], r[1], r[2], r[3], r[4], r[5]); }
  }
  /* Wi-Fi: every source of looking (right stick, touch drag, gyro) adds into one accumulator that is sent about 125 times a second.
     Whole pixels go out, the fraction stays behind, so slow movement is exact and nothing is lost. */
  function look() {
    var R = shape(sticks.R.x, sticks.R.y);
    if (R.m > 0) { var top = 8 + cfg.sens * 5, g = Math.pow(R.m, 1.6) * top; acc.x += R.x / R.m * g; acc.y += (cfg.invY ? -1 : 1) * R.y / R.m * g; }
    var dx = Math.trunc(acc.x), dy = Math.trunc(acc.y);
    if (dx || dy) { acc.x -= dx; acc.y -= dy; dx = Math.max(-200, Math.min(200, dx)); dy = Math.max(-200, Math.min(200, dy)); api.B.padSend('m ' + dx + ' ' + dy); }
  }
  function onMotion(e) {
    var now = performance.now(), dt = lastTs ? Math.min(0.05, (now - lastTs) / 1000) : 0; lastTs = now;
    if (!open || mode !== 'wifi' || cfg.gyro === 'off' || !dt || !e.rotationRate) return;
    if (cfg.gyro === 'aim' && !held.LT) return;
    var ang = (screen.orientation && typeof screen.orientation.angle === 'number') ? screen.orientation.angle : (typeof window.orientation === 'number' ? window.orientation : 90);
    ang = ((ang % 360) + 360) % 360; var sgn = ang === 270 ? -1 : 1, rr = e.rotationRate, k = (2 + cfg.gsens * 2.5) * dt;
    var yaw = -sgn * (rr.beta || 0), pitch = sgn * (rr.gamma || 0);
    if (Math.abs(yaw) < 0.6) yaw = 0; if (Math.abs(pitch) < 0.6) pitch = 0;
    acc.x += (cfg.ginvX ? -1 : 1) * yaw * k; acc.y += (cfg.ginvY ? -1 : 1) * pitch * k;
  }
  function gyroSet() {
    var want = open && mode === 'wifi' && cfg.gyro !== 'off';
    if (want && !gyroOn) { window.addEventListener('devicemotion', onMotion); gyroOn = true; lastTs = 0; }
    if (!want && gyroOn) { window.removeEventListener('devicemotion', onMotion); gyroOn = false; }
  }
  function releaseAll() {
    held = {}; touches = {}; sticks.L = { x: 0, y: 0 }; sticks.R = { x: 0, y: 0 }; acc.x = acc.y = 0; sector = ''; edgeArm = { L: true, R: true };
    update();
    if (playEl) { Array.prototype.forEach.call(playEl.querySelectorAll('.down'), function (n) { n.classList.remove('down'); }); Array.prototype.forEach.call(playEl.querySelectorAll('.gp-stick i'), function (n) { n.style.transform = ''; }); }
  }

  /* ---- the controls ---- */
  function place(e, css, fixed) {
    Object.keys(css).forEach(function (k) {
      var p = k; if (cfg.flip && !fixed) p = k === 'left' ? 'right' : k === 'right' ? 'left' : k;
      e.style[p] = css[k];
    });
    playEl.appendChild(e); return e;
  }
  function hintOf(id) { return (mode === 'wifi' && cfg.hints) ? short(keyOf(id)) : ''; }
  function button(id, label, css, cls, fixed) {
    var b = el('div', 'gp-b ' + (cls || ''), label); b.setAttribute('data-k', id);
    var h = hintOf(id); if (h) b.setAttribute('data-h', h);
    return place(b, css, fixed);
  }
  function stick(id, css) { var s = el('div', 'gp-stick'); s.setAttribute('data-s', id); s.appendChild(el('i')); s.appendChild(el('em', '', id === 'L' ? 'MOVE' : 'LOOK')); return place(s, css); }
  function build() {
    playEl.textContent = ''; var T = THEMES[cfg.theme] || THEMES.jarvis; root.className = 'gpad open th-' + (THEMES[cfg.theme] ? cfg.theme : 'jarvis') + (mode ? ' playing' : ''); playEl.style.setProperty('--u', (cfg.size / 100) + 'vmin');
    var v = function (n) { return 'calc(' + n + ' * var(--u))'; };
    button('LT', T.LT, { left: '3%', top: v(2), width: v(22), height: v(13) }, 'sh');
    button('LB', T.LB, { left: 'calc(3% + ' + v(24) + ')', top: v(2), width: v(22), height: v(13) }, 'sh');
    button('RT', T.RT, { right: '3%', top: v(2), width: v(22), height: v(13) }, 'sh');
    button('RB', T.RB, { right: 'calc(3% + ' + v(24) + ')', top: v(2), width: v(22), height: v(13) }, 'sh');
    stick('L', { left: '4%', top: v(19), width: v(40), height: v(40) });
    var dl = 'calc(4% + ' + v(44) + ')';
    button('UP', '▲', { left: 'calc(' + dl + ' + ' + v(11) + ')', bottom: v(24), width: v(11), height: v(11) }, 'dp');
    button('LEFT', '◀', { left: dl, bottom: v(13), width: v(11), height: v(11) }, 'dp');
    button('RIGHT', '▶', { left: 'calc(' + dl + ' + ' + v(22) + ')', bottom: v(13), width: v(11), height: v(11) }, 'dp');
    button('DOWN', '▼', { left: 'calc(' + dl + ' + ' + v(11) + ')', bottom: v(2), width: v(11), height: v(11) }, 'dp');
    button('Y', T.Y, { right: 'calc(3% + ' + v(15) + ')', top: v(18), width: v(15), height: v(15) }, 'rd cy');
    button('X', T.X, { right: 'calc(3% + ' + v(30) + ')', top: v(31), width: v(15), height: v(15) }, 'rd cx');
    button('B', T.B, { right: '3%', top: v(31), width: v(15), height: v(15) }, 'rd cb');
    button('A', T.A, { right: 'calc(3% + ' + v(15) + ')', top: v(44), width: v(15), height: v(15) }, 'rd ca');
    stick('R', { right: 'calc(3% + ' + v(48) + ')', bottom: v(2), width: v(30), height: v(30) });
    button('L3', T.L3, { left: '4%', bottom: v(3), width: v(18), height: v(11) }, 'pill');
    button('SELECT', T.SELECT, { left: 'calc(50% - ' + v(19) + ')', top: v(3), width: v(17), height: v(10) }, 'pill', true);
    button('START', T.START, { left: 'calc(50% + ' + v(2) + ')', top: v(3), width: v(17), height: v(10) }, 'pill', true);
    hudEl = el('div', 'gp-hud', mode === 'wifi' ? 'Wi-Fi' : 'Bluetooth'); playEl.appendChild(hudEl);
    var tab = el('div', 'gp-tab', '☰  PANEL'); tab.setAttribute('data-panel', '1'); tab.addEventListener('click', side); playEl.appendChild(tab);
    hudEl.setAttribute('data-panel', '1');
  }
  function moveStick(t, x, y) {
    var r = t.el.getBoundingClientRect(), rad = r.width / 2;
    var dx = (x - r.left - rad) / (rad * 0.75), dy = (y - r.top - rad) / (rad * 0.75), len = Math.sqrt(dx * dx + dy * dy);
    if (len > 1) { dx /= len; dy /= len; len = 1; }
    sticks[t.stick] = { x: dx, y: dy };
    t.el.firstChild.style.transform = 'translate(' + (dx * rad * 0.55) + 'px,' + (dy * rad * 0.55) + 'px)';
    if (cfg.edge) { if (len > 0.97 && edgeArm[t.stick]) { edgeArm[t.stick] = false; buzz('edge'); } else if (len < 0.8) edgeArm[t.stick] = true; }
  }
  function onStart(e) {
    e.preventDefault();
    Array.prototype.forEach.call(e.changedTouches, function (c) {
      var n = c.target.closest ? c.target.closest('[data-k],[data-s],[data-panel]') : null;
      if (n && n.hasAttribute('data-panel')) { touches[c.identifier] = { panel: true, el: n }; n.classList.add('down'); buzz('press'); return; }
      if (!n) { if (cfg.touchLook && mode === 'wifi') touches[c.identifier] = { look: true, x: c.clientX, y: c.clientY }; return; }
      if (n.hasAttribute('data-s')) { var t = { el: n, stick: n.getAttribute('data-s') }; touches[c.identifier] = t; moveStick(t, c.clientX, c.clientY); }
      else { var k = n.getAttribute('data-k'); touches[c.identifier] = { el: n, key: k }; held[k] = true; n.classList.add('down'); buzz(k === 'LT' || k === 'RT' ? 'trigger' : 'press'); }
    });
    update();
  }
  function onMove(e) {
    e.preventDefault();
    Array.prototype.forEach.call(e.changedTouches, function (c) {
      var t = touches[c.identifier]; if (!t) return;
      if (t.stick) moveStick(t, c.clientX, c.clientY);
      else if (t.look) { var k = 0.5 + cfg.sens * 0.3; acc.x += (c.clientX - t.x) * k; acc.y += (c.clientY - t.y) * k * (cfg.invY ? -1 : 1); t.x = c.clientX; t.y = c.clientY; }
    });
    update();
  }
  function onEnd(e) {
    e.preventDefault();
    Array.prototype.forEach.call(e.changedTouches, function (c) {
      var t = touches[c.identifier]; if (!t) return; delete touches[c.identifier];
      if (t.panel) { t.el.classList.remove('down'); side(); return; }
      if (t.stick) { sticks[t.stick] = { x: 0, y: 0 }; t.el.firstChild.style.transform = ''; edgeArm[t.stick] = true; }
      else if (t.key) { held[t.key] = false; t.el.classList.remove('down'); buzz('release'); }
    });
    update();
  }

  /* ---- sheets: settings and tutorial ---- */
  function sheetOpen(title, fill) {
    releaseAll(); sheetEl.textContent = ''; sheetEl.style.display = '';
    var h = el('div', 'gs-head'), t = el('b', '', title), x = el('button', '', 'DONE'); x.addEventListener('click', function () { sheetClose(); });
    h.appendChild(t); h.appendChild(x); sheetEl.appendChild(h);
    var body = el('div', 'gs-body'); sheetEl.appendChild(body); fill(body); sheetEl.scrollTop = 0;
  }
  function sheetClose() {
    sheetEl.style.display = 'none'; sheetEl.textContent = '';
    if (playEl.style.display !== 'none' && mode) { build(); }
    gyroSet();
  }
  function group(body, name) { body.appendChild(el('h4', '', name)); }
  function row(body, name, sub, ctl) { var r = el('div', 'gs-row'), l = el('div', 'gs-l'); l.appendChild(el('span', '', name)); if (sub) l.appendChild(el('small', '', sub)); r.appendChild(l); r.appendChild(ctl); body.appendChild(r); return r; }
  function toggle(key, after) {
    var b = el('button', 'gs-tg' + (cfg[key] ? ' on' : ''), cfg[key] ? 'ON' : 'OFF');
    b.addEventListener('click', function () { cfg[key] = !cfg[key]; b.className = 'gs-tg' + (cfg[key] ? ' on' : ''); b.textContent = cfg[key] ? 'ON' : 'OFF'; saveCfg(); if (after) after(); buzz('press'); });
    return b;
  }
  function seg(key, opts, after) {
    var w = el('div', 'gs-seg');
    opts.forEach(function (o) {
      var b = el('button', cfg[key] === o[0] ? 'on' : '', o[1]);
      b.addEventListener('click', function () { cfg[key] = o[0]; saveCfg(); Array.prototype.forEach.call(w.children, function (c) { c.className = ''; }); b.className = 'on'; if (after) after(); buzz('press'); });
      w.appendChild(b);
    });
    return w;
  }
  function settings() {
    sheetOpen('CONTROLLER SETTINGS', function (b) {
      group(b, 'THEME');
      row(b, 'Controller style', 'Jarvis, PlayStation or Xbox button names, colours and look', seg('theme', [['jarvis', 'JARVIS'], ['ps', 'PS'], ['xbox', 'XBOX']]));
      group(b, 'FEEL');
      row(b, 'Haptic feedback', 'A firm buzz on every button, like a real controller. MAX adds the phone\u2019s own heavy click', toggle('haptic'));
      row(b, 'Haptic strength', '', seg('power', [[1, 'LOW'], [2, 'MEDIUM'], [3, 'HIGH'], [4, 'MAX']]));
      row(b, 'Stick edge click', 'A click when a stick reaches its limit', toggle('edge'));
      var test = el('button', 'gs-btn', 'TEST'); test.addEventListener('click', function () { buzz('trigger', true); setTimeout(function () { buzz('press', true); }, 110); setTimeout(function () { buzz('edge', true); }, 260); }); row(b, 'Feel it now', '', test);
      group(b, 'AIMING AND LOOKING');
      row(b, 'Look speed', 'Right stick, touch look and how fast the view turns', seg('sens', [[1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']]));
      row(b, 'Stick dead zone', 'Raise it if the view drifts on its own', seg('dead', [[5, 'SMALL'], [12, 'NORMAL'], [20, 'LARGE']]));
      row(b, 'Invert up and down', '', toggle('invY'));
      row(b, 'Touch look', 'Drag an empty part of the screen to turn the view (Wi-Fi)', toggle('touchLook'));
      row(b, 'Gyro aim', 'Tilt the phone to aim, for fine corrections (Wi-Fi)', seg('gyro', [['off', 'OFF'], ['aim', 'WHILE LT'], ['always', 'ALWAYS']], gyroSet));
      row(b, 'Gyro speed', '', seg('gsens', [[1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']]));
      row(b, 'Gyro: flip left and right', 'Use these two if the view turns the wrong way', toggle('ginvX'));
      row(b, 'Gyro: flip up and down', '', toggle('ginvY'));
      group(b, 'LAYOUT');
      row(b, 'Left-handed layout', 'Swaps the two sides', toggle('flip'));
      row(b, 'Button size', '', seg('size', [[85, 'SMALL'], [100, 'NORMAL'], [115, 'LARGE']]));
      row(b, 'Key names on buttons', 'Small label showing which key each button presses (Wi-Fi)', toggle('hints'));
      group(b, 'BUTTONS');
      var mp = el('button', 'gs-btn', 'EDIT'); mp.addEventListener('click', mapEditor); row(b, 'Change what each button does', 'Pick any key, mouse button or wheel for every control (Wi-Fi)', mp);
      var tu = el('button', 'gs-btn', 'OPEN'); tu.addEventListener('click', tutorial); row(b, 'How to play', 'Which button does what', tu);
    });
  }
  function mapEditor() {
    sheetOpen('BUTTON MAP', function (b) {
      var pw = el('div', 'gs-seg');
      Object.keys(MAPS).forEach(function (p) { var x = el('button', p === preset ? 'on' : '', PNAME[p]); x.addEventListener('click', function () { preset = cfg.preset = p; saveCfg(); mapEditor(); }); pw.appendChild(x); });
      b.appendChild(pw);
      b.appendChild(el('p', 'gs-note', 'Applies to Wi-Fi mode. In Bluetooth mode the PC sees a normal gamepad and the game decides. The right stick is always mouse look.'));
      ORDER.forEach(function (c) {
        var s = el('select', 'gs-sel'), cur = keyOf(c);
        KEYLIST.forEach(function (k) { var o = el('option', '', keyLabel(k)); o.value = k; if (k === cur) o.selected = true; s.appendChild(o); });
        s.addEventListener('change', function () { cfg.map[preset] = cfg.map[preset] || {}; cfg.map[preset][c] = s.value; saveCfg(); });
        row(b, CNAME[c], USE[preset][c] ? 'Usually: ' + USE[preset][c] : '', s);
      });
      var rs = el('button', 'gs-btn', 'RESET'); rs.addEventListener('click', function () { delete cfg.map[preset]; saveCfg(); mapEditor(); }); row(b, 'Back to the default map', PNAME[preset], rs);
    });
  }
  function tutorial() {
    sheetOpen('HOW TO PLAY', function (b) {
      var t = function (h, p) { b.appendChild(el('h4', '', h)); b.appendChild(el('p', 'gs-note', p)); };
      t('1  CONNECT', 'Wi-Fi: Jarvis must be running on the PC (it can sit in the tray) and both devices on the same network. Bluetooth: no PC program needed, Windows sees a real gamepad (Android 9 or newer).');
      t('2  START THE GAME FIRST', 'Open the game on the PC and click into it so it has focus. Windowed or borderless windows work best. If a game ignores the buttons, start Jarvis on the PC with Run as administrator.');
      t('3  AIMING', 'Right stick turns the view. You can also turn on Touch look (drag the empty screen) and Gyro aim (tilt the phone) in Settings. If the gyro turns the wrong way, flip it there.');
      t('4  THE BUTTONS (' + PNAME[preset] + ')', 'Wi-Fi mode, with your current map:');
      var tb = el('div', 'gs-tbl');
      [['LEFT STICK', 'Move: ' + ['LU', 'LL', 'LD', 'LR'].map(function (c) { return short(keyOf(c)); }).join(' ')], ['RIGHT STICK', 'Look (mouse)']].concat(ORDER.slice(0, 15).map(function (c) { return [CNAME[c], short(keyOf(c)) + ' · ' + (USE[preset][c] || '')]; })).forEach(function (r) {
        var a = el('div', 'gs-tr'); a.appendChild(el('b', '', r[0])); a.appendChild(el('span', '', r[1])); tb.appendChild(a);
      });
      b.appendChild(tb);
      t('5  TIPS', 'The number at the top shows the delay; under 40 ms feels instant. Use 5 GHz Wi-Fi, switch off VPN and battery saver, and keep the phone screen on. Turn on Haptic feedback for a real controller feel; the TEST button in Settings shows each strength.');
      var sb = el('button', 'gs-btn wide', 'OPEN SETTINGS'); sb.addEventListener('click', settings); b.appendChild(sb);
    });
  }

  /* ---- side panel: delay graph, quick switches, PC volume and screenshot ---- */
  function sideDraw() {
    if (!sideEl || sideEl.style.display === 'none') return; var cv = sideEl.querySelector('canvas'); if (!cv) return;
    var c = cv.getContext('2d'), w = cv.width, h = cv.height; c.clearRect(0, 0, w, h);
    if (!pings.length) return; var mx = Math.max(60, Math.max.apply(null, pings));
    c.strokeStyle = getComputedStyle(root).getPropertyValue('--gp-ac') || '#19e3ff'; c.lineWidth = 2; c.beginPath();
    pings.forEach(function (p, i) { var x = i * (w / 39), y = h - 3 - (p / mx) * (h - 8); if (i) c.lineTo(x, y); else c.moveTo(x, y); }); c.stroke();
    var last = pings[pings.length - 1], el2 = sideEl.querySelector('.gp-ms'); if (el2) el2.textContent = last + ' ms';
    var tm = sideEl.querySelector('.gp-time'); if (tm) { var sec = Math.floor((Date.now() - t0) / 1000); tm.textContent = 'SESSION ' + Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2); }
  }
  function sideClose() { if (sideEl) { sideEl.style.display = 'none'; sideEl.textContent = ''; } clearInterval(tick); tick = 0; }
  function side() {
    if (!sideEl) { sideEl = el('div', 'gp-side'); root.appendChild(sideEl); }
    if (sideEl.style.display !== 'none' && sideEl.textContent) { sideClose(); return; }
    releaseAll(); sideEl.textContent = ''; sideEl.style.display = '';
    var h = el('div', 'gs-head'), x = el('button', '', 'CLOSE'); h.appendChild(el('b', '', 'GAME PANEL')); h.appendChild(x); x.addEventListener('click', sideClose); sideEl.appendChild(h);
    var b = el('div', 'gs-body'); sideEl.appendChild(b);
    if (mode === 'wifi') { b.appendChild(el('div', 'gp-ms', '-- ms')); var cv = el('canvas'); cv.width = 240; cv.height = 46; b.appendChild(cv); }
    else b.appendChild(el('div', 'gp-ms', 'BLUETOOTH'));
    b.appendChild(el('div', 'gp-time', 'SESSION 0:00'));
    var chips = el('div', 'gp-chips'); b.appendChild(chips);
    var chip = function (label, get, fn) { var c = el('button', 'gp-chip' + (get() ? ' on' : ''), label); c.addEventListener('click', function () { fn(); c.className = 'gp-chip' + (get() ? ' on' : ''); saveCfg(); buzz('press'); }); chips.appendChild(c); };
    chip('HAPTICS', function () { return cfg.haptic; }, function () { cfg.haptic = !cfg.haptic; });
    chip('TOUCH LOOK', function () { return cfg.touchLook; }, function () { cfg.touchLook = !cfg.touchLook; });
    chip('GYRO AIM', function () { return cfg.gyro !== 'off'; }, function () { cfg.gyro = cfg.gyro === 'off' ? 'aim' : 'off'; gyroSet(); });
    chip('KEY NAMES', function () { return cfg.hints; }, function () { cfg.hints = !cfg.hints; build(); });
    b.appendChild(el('h4', '', 'STYLE'));
    b.appendChild(seg('theme', [['jarvis', 'JARVIS'], ['ps', 'PS'], ['xbox', 'XBOX']], function () { build(); }));
    if (mode === 'wifi') {
      b.appendChild(el('h4', '', 'LAYOUT'));
      var ps = el('div', 'gs-seg'); Object.keys(MAPS).forEach(function (p) { var q = el('button', p === preset ? 'on' : '', p === 'action' ? 'ACTION' : p === 'arcade' ? 'ARCADE' : 'RACING'); q.addEventListener('click', function () { preset = cfg.preset = p; saveCfg(); Array.prototype.forEach.call(ps.children, function (c) { c.className = ''; }); q.className = 'on'; build(); }); ps.appendChild(q); }); b.appendChild(ps);
      b.appendChild(el('h4', '', 'PC'));
      var pc = el('div', 'gp-chips'); b.appendChild(pc);
      [['VOL -', 'volume', 'down'], ['MUTE', 'volume', 'mute'], ['VOL +', 'volume', 'up'], ['SCREENSHOT', 'screenshot', '']].forEach(function (a) { var c = el('button', 'gp-chip', a[0]); c.addEventListener('click', function () { buzz('press'); api.linkSend(a[1], a[2], '', function (r) { if (r && r.msg) api.toast(r.msg, 1800); }); }); pc.appendChild(c); });
    }
    b.appendChild(el('h4', '', 'MORE'));
    var more = el('div', 'gp-chips'); b.appendChild(more);
    [['SETTINGS', settings], ['HOW TO PLAY', tutorial], ['MODES', home], ['EXIT', close]].forEach(function (a) { var c = el('button', 'gp-chip', a[0]); c.addEventListener('click', function () { sideClose(); a[1](); }); more.appendChild(c); });
    sideDraw(); tick = setInterval(sideDraw, 1000);
  }

  /* ---- choosing and connecting ---- */
  function choice(title, sub, fn) { var b = el('button', '', title); if (sub) b.appendChild(el('small', '', sub)); b.addEventListener('click', function () { buzz('press'); fn(); }); pickEl.appendChild(b); return b; }
  function text(t) { pickEl.appendChild(el('p', '', t)); }
  function page() { if (root) root.classList.remove('playing'); sideClose(); stopTimers(); releaseAll(); sent = {}; lastReport = ''; pickEl.textContent = ''; pickEl.style.display = ''; playEl.style.display = 'none'; sheetEl.style.display = 'none'; gyroSet(); }
  function home() {
    if (mode) disconnect();
    page(); say('Choose how to connect');
    choice('Wi-Fi', 'Keyboard and mouse on the PC. Choose a game style next. Needs Jarvis running on the PC', wifiModes);
    choice('Bluetooth · Real gamepad', 'Windows sees a controller. Android 9 or newer. No PC program needed', bluetooth);
    var r = el('div', 'gp-row'); pickEl.appendChild(r);
    var s = el('button', '', 'SETTINGS'); s.addEventListener('click', settings); var h = el('button', '', 'HOW TO PLAY'); h.addEventListener('click', tutorial); r.appendChild(s); r.appendChild(h);
    text('Wi-Fi on 5 GHz has the least delay. Turn off VPN and battery saver while playing.');
  }
  function wifiModes() {
    page(); say('Wi-Fi · choose a mode');
    text('Pick the style that fits the game. You can change it any time from the panel.');
    var sub = { action: 'W A S D, mouse look, aim and fire', arcade: 'Arrow keys, for platformers and arcade games', racing: 'Gas, brake and steering' }, btns = {};
    ['action', 'arcade', 'racing'].forEach(function (p) {
      btns[p] = choice(PNAME[p], sub[p], function () { preset = cfg.preset = p; saveCfg(); Object.keys(btns).forEach(function (k) { btns[k].classList.toggle('on', k === p); }); });
      btns[p].classList.toggle('on', p === preset);
    });
    var go = choice('CONNECT', 'Through your Jarvis device link. Jarvis must be running on the PC', function () { wifi(preset); }); go.classList.add('go');
    var dh = el('p', '', 'No internet, on a hotspot? On the PC open Jarvis, Settings, Device Link, Direct game controller, and type what it shows:'); pickEl.appendChild(dh);
    var d = {}; try { d = JSON.parse(api.store.get('gpdirect') || '{}'); } catch (e) { d = {}; }
    var ad = el('input', 'gp-in'); ad.placeholder = 'PC address, like 192.168.43.2'; ad.value = d.a || ''; ad.inputMode = 'decimal'; ad.maxLength = 15; ad.autocomplete = 'off';
    var cd = el('input', 'gp-in'); cd.placeholder = 'Code (8 digits)'; cd.value = d.c || ''; cd.inputMode = 'numeric'; cd.maxLength = 8; cd.autocomplete = 'off';
    pickEl.appendChild(ad); pickEl.appendChild(cd);
    choice('CONNECT DIRECT', 'Over the hotspot, no internet needed', function () {
      var a = ad.value.trim(), c = cd.value.trim();
      if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(a) || !/^\d{8}$/.test(c)) { say('Check the address and the 8-digit code', 'bad'); buzz('bad'); return; }
      api.store.set('gpdirect', JSON.stringify({ a: a, c: c })); cfg.preset = preset; saveCfg();
      mode = 'wifi'; say('Connecting directly…'); api.B.padWifi('PAD ' + a + ' 47821 ' + c);
    });
    var r = el('div', 'gp-row'); pickEl.appendChild(r);
    var bk = el('button', '', 'BACK'); bk.addEventListener('click', home); r.appendChild(bk);
  }
  function wifi(p) {
    preset = cfg.preset = p; saveCfg();
    if (!api.linkReady()) { say('Set up the device link first (Settings, Device Link)', 'bad'); buzz('bad'); return; }
    say('Asking your PC…');
    api.linkSend('padopen', '', '', function (r) {
      if (!open) return;
      if (!r.ok || !/^PAD /.test(r.msg)) { say(r.ok ? 'Update Jarvis on the PC first' : r.msg, 'bad'); api.toast(r.msg, 5000); buzz('bad'); return; }
      mode = 'wifi'; say('Connecting over Wi-Fi…'); api.B.padWifi(r.msg);
    });
  }
  function bluetooth() {
    page(); mode = 'bt'; say('Starting Bluetooth…');
    var r = ''; try { r = api.B.btPadStart(); } catch (e) { r = 'Bluetooth is not available.'; }
    if (r !== 'ok') { say(r, 'bad'); text(r); mode = ''; choice('Back', '', home); return; }
    btList();
  }
  function btList() {
    pickEl.textContent = '';
    text('First time: tap MAKE VISIBLE, then on the PC open Bluetooth settings, Add device, and pick this phone. After that, tap your PC below.');
    choice('MAKE VISIBLE', 'So the PC can find this phone for pairing', function () { api.B.btPadVisible(); });
    var hosts = []; try { hosts = JSON.parse(api.B.btPadHosts()); } catch (e) { hosts = []; }
    hosts.slice(0, 5).forEach(function (h) { choice(h.n || h.a, 'Connect', function () { say('Connecting to ' + (h.n || h.a) + '…'); api.B.btPadConnect(h.a); }); });
    choice('Refresh the list', '', btList);
  }
  function play() {
    pickEl.style.display = 'none'; playEl.style.display = ''; t0 = Date.now(); pings = []; build(); stopTimers(); acc.x = acc.y = 0;
    if (mode === 'wifi') {
      lookTimer = setInterval(look, 8);
      pingTimer = setInterval(function () { api.B.padSend('p ' + Date.now()); }, 1000);
    }
    gyroSet();
  }
  function stopTimers() { clearInterval(lookTimer); clearInterval(pingTimer); lookTimer = pingTimer = 0; }
  function status(d) {
    if (!open || d.mode !== mode) return;
    if (d.state === 'connected') { say(d.msg || 'Connected', 'ok'); if (playEl.style.display === 'none') { play(); buzz('connect'); setTimeout(function () { buzz('press'); }, 120); } }
    else if (d.state === 'rtt') { pings.push(d.rtt); if (pings.length > 40) pings.shift(); sideDraw(); say('Wi-Fi · delay ' + d.rtt + ' ms', d.rtt < 40 ? 'ok' : 'bad'); if (hudEl) { hudEl.textContent = d.rtt + ' ms'; hudEl.className = 'gp-hud' + (d.rtt < 40 ? ' ok' : d.rtt < 90 ? '' : ' bad'); } }
    else if (d.state === 'ready') { say(d.msg || 'Ready to connect'); if (mode === 'bt') { if (playEl.style.display !== 'none') page(); btList(); } }
    else { say(d.msg || 'Disconnected', 'bad'); buzz('bad'); if (playEl.style.display !== 'none') { page(); mode = ''; text(d.msg || 'Disconnected'); choice('Back', '', home); } }
  }
  function disconnect() { releaseAll(); stopTimers(); try { if (mode === 'wifi') api.B.padClose(); else if (mode === 'bt') api.B.btPadStop(); } catch (e) { /* ignore */ } mode = ''; sent = {}; gyroSet(); }
  function openUi(a) {
    api = a;
    if (!api.B || !api.B.padWifi) { api.toast('The controller needs the latest Jarvis phone app', 3500); return; }
    loadCfg();
    if (!root) {
      root = el('div', 'gpad');
      var bar = el('div', 'gp-bar'), back = el('button', '', 'MODES'), hp = el('button', '', '?'), cg = el('button', '', 'SETTINGS'), x = el('button', '', 'EXIT');
      stEl = el('div', 'gp-st'); back.addEventListener('click', home); x.addEventListener('click', close); hp.addEventListener('click', tutorial); cg.addEventListener('click', settings);
      hp.setAttribute('aria-label', 'How to play');
      bar.appendChild(back); bar.appendChild(stEl); bar.appendChild(hp); bar.appendChild(cg); bar.appendChild(x);
      pickEl = el('div', 'gp-pick'); playEl = el('div', 'gp-play'); sheetEl = el('div', 'gp-sheet'); sheetEl.style.display = 'none';
      playEl.addEventListener('touchstart', onStart, { passive: false }); playEl.addEventListener('touchmove', onMove, { passive: false });
      playEl.addEventListener('touchend', onEnd, { passive: false }); playEl.addEventListener('touchcancel', onEnd, { passive: false });
      root.appendChild(bar); root.appendChild(pickEl); root.appendChild(playEl); root.appendChild(sheetEl); document.body.appendChild(root);
      document.addEventListener('visibilitychange', function () { if (document.hidden && open) releaseAll(); });
    }
    open = true; root.classList.add('open'); try { api.B.padLandscape(true); } catch (e) { /* ignore */ } home();
  }
  function close() {
    if (!open) return;
    disconnect(); open = false; root.classList.remove('open'); try { api.B.padLandscape(false); } catch (e) { /* ignore */ } gyroSet();
  }
  function back() {                                   // hardware back: close the panel or a settings sheet first, then leave the controller
    if (!open) return false;
    if (sideEl && sideEl.style.display !== 'none' && sideEl.textContent) { sideClose(); return true; }
    if (sheetEl && sheetEl.style.display !== 'none') { sheetClose(); return true; }
    close(); return true;
  }
  window.JarvisConsole = { open: openUi, close: close, back: back, status: status, isOpen: function () { return open; } };
})();
// CRB-MARK 06d64193dcad
