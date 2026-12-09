/* J.A.R.V.I.S — app logic (runs inside the Android WebView; AndroidBridge is injected by MainActivity) */
(function () {
  'use strict';

  var B = window.AndroidBridge || null;
  var PC = window.JARVIS_PLATFORM === 'pc';      // true inside the Windows desktop app
  var SELF = PC ? 'pc' : 'phone';
  // If the phone side is not ready to serve saved settings yet, reload instead of starting blank (a blank start would overwrite saved keys).
  if (B && B.ready && !B.ready()) {
    var rn = 0; try { rn = parseInt(sessionStorage.getItem('jr') || '0', 10) || 0; } catch (e) { rn = 9; }
    if (rn < 8) { try { sessionStorage.setItem('jr', String(rn + 1)); } catch (e) { /* ignore */ } setTimeout(function () { location.reload(); }, 400); return; }
  } else { try { sessionStorage.removeItem('jr'); } catch (e) { /* ignore */ } }
  function $(s, r) { return (r || document).querySelector(s); }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

  /* ------------------------------------------------------------------ storage */
  var store = {
    get: function (k) {
      try { return B ? B.getPref(k) : (localStorage.getItem('jarvis.' + k) || ''); } catch (e) { return ''; }
    },
    set: function (k, v) {
      try { if (B) B.setPref(k, v); else localStorage.setItem('jarvis.' + k, v); } catch (e) { /* ignore */ }
    }
  };

  /* ------------------------------------------------------------------ providers */
  var PROVIDERS = [
    { id: 'gemini', name: 'Google Gemini', type: 'gemini', base: 'https://generativelanguage.googleapis.com', model: 'gemini-2.5-flash',
      keyUrl: 'https://aistudio.google.com/apikey', free: true, note: 'Free tier · fastest to set up' },
    { id: 'groq', name: 'Groq', type: 'openai', base: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile',
      keyUrl: 'https://console.groq.com/keys', free: true, note: 'Free tier · very fast replies' },
    { id: 'openrouter', name: 'OpenRouter', type: 'openai', base: 'https://openrouter.ai/api/v1', model: 'meta-llama/llama-3.3-70b-instruct:free',
      keyUrl: 'https://openrouter.ai/keys', free: true, note: 'Many free models (names end in :free)' },
    { id: 'deepseek', name: 'DeepSeek', type: 'openai', base: 'https://api.deepseek.com/v1', model: 'deepseek-chat',
      keyUrl: 'https://platform.deepseek.com/api_keys', free: false, note: 'Low cost · small top-up needed' },
    { id: 'xai', name: 'xAI Grok', type: 'openai', base: 'https://api.x.ai/v1', model: 'grok-4',
      keyUrl: 'https://console.x.ai', free: false, note: 'Paid · tap Test & load models to pick a model' },
    { id: 'openai', name: 'OpenAI', type: 'openai', base: 'https://api.openai.com/v1', model: 'gpt-4o-mini',
      keyUrl: 'https://platform.openai.com/api-keys', free: false, note: 'Paid account required' },
    { id: 'anthropic', name: 'Anthropic Claude', type: 'anthropic', base: 'https://api.anthropic.com', model: 'claude-haiku-5-5',
      keyUrl: 'https://console.anthropic.com/settings/keys', free: false, note: 'Paid account required' },
    { id: 'custom', name: 'Custom AI', type: 'openai', base: '', model: '',
      keyUrl: '', free: true, note: 'Any AI whose API is OpenAI-style — your own tiny AI, Cerebras, Together, LM Studio… (see User Manual)', custom: true }
  ];
  function provById(id) { for (var i = 0; i < PROVIDERS.length; i++) if (PROVIDERS[i].id === id) return PROVIDERS[i]; return PROVIDERS[0]; }

  var LANGS = [
    ['en-GB', 'English (UK) — Jarvis'],
    ['bn-BD', 'বাংলা (Bangla)'],
    ['hi-IN', 'हिन्दी (Hindi)']
  ];

  // What the user sees and may edit (Settings > Personality): plain words only.
  var DEFAULT_PROMPT = "You are Jarvis, the user's personal AI assistant: capable, honest and dependable. Keep answers short and clear unless the user wants detail. If you do not know something, say so simply and offer to help find out. Reply in the language the user speaks.";
  // Hidden engine rules: how replies are spoken, and the action tags the app understands. Never shown or editable.
  var CORE_RULES = PC
    ? "You were created by MD Humayun Rashid Suchock; if anyone asks who made you, say so proudly and briefly. You run as a voice assistant on the user's Windows PC. Your replies are spoken aloud: plain sentences, no markdown, no emojis, no bullet lists, usually one to three sentences. When the user asks you to write something (letter, email, essay, story, code, notes) write the COMPLETE text, never stop early.\n" +
      "You can control the PC by adding action tags at the very end of your reply:\n" +
      "[[open:APP NAME]] [[youtube:SEARCH TEXT]] [[search:QUERY]] [[navigate:PLACE]] [[timer:SECONDS or SECONDS|SHORT LABEL]] [[alarm:HH:MM 24-hour|SHORT TASK LABEL]] [[volume:up|down|mute|0-100]] [[media:play|pause|next|previous]] [[settings:wifi|bluetooth|display|sound|main]] [[type:TEXT to type into the focused window]] [[key:enter|tab|escape|copy|paste|save|new tab|close tab|refresh]] [[scroll:up|down]] [[playfile:NAME|movie or music]] [[playyt:SEARCH TEXT]] [[playany:NAME]]\n" +
      "You CAN play movies and songs stored on this PC: [[playfile:NAME|movie]] or [[playfile:NAME|music]] finds the file by name and plays it; [[playyt:SEARCH TEXT]] plays the first YouTube result; [[playany:NAME]] tries the PC first, then YouTube. Never say you cannot access local files; use these tags instead.\n" +
      "Only add a tag when the user clearly asks for that action, say briefly what you are doing, and never claim an action happened without its tag. Calls and texts happen on the user's phone, not here.\n" +
      "Current date and time: {datetime}."
    : "You were created by MD Humayun Rashid Suchock; if anyone asks who made you, say so proudly and briefly. You run as a voice assistant on the user's Android phone. Your replies are spoken aloud: plain sentences, no markdown, no emojis, no bullet lists, usually one to three sentences. When the user asks you to write something (letter, email, essay, story, code, notes) write the COMPLETE text, never stop early.\n" +
      "You can control the phone by adding action tags at the very end of your reply:\n" +
      "[[call:NAME or NUMBER]] [[sms:NAME or NUMBER|MESSAGE]] [[open:APP NAME]] [[youtube:SEARCH TEXT]] [[search:QUERY]] [[navigate:PLACE]] [[torch:on|off]] [[timer:SECONDS or SECONDS|SHORT LABEL]] [[alarm:HH:MM 24-hour|SHORT TASK LABEL, optional, e.g. 07:00|Watch movie; to repeat add days 1=Sunday..7=Saturday, e.g. 08:00|Medicine|2,3,4,5,6]] [[volume:up|down|mute|0-100]] [[media:play|pause|next|previous]] [[settings:wifi|bluetooth|display|sound|location|main]] [[ytplay:SEARCH TEXT (search YouTube and start the first video)]] [[playnth:N (open the Nth video visible on screen)]] [[swipe:up|down|left|right]] [[type:TEXT to type into the open text box]] [[typein:APP NAME|TEXT]] [[key:back|home|recents|notifications|clear|enter]] [[tap:BUTTON TEXT]] [[scroll:up|down]] [[align:left|center|right|justify]]\n" +
      "Only add a tag when the user clearly asks for that action, say briefly what you are doing, and never claim an action happened without its tag.\n" +
      "Current date and time: {datetime}.";

  /* ------------------------------------------------------------------ settings */
  var DEFAULTS = {
    v140: 0, toolsOff: [], name: '', active: 'gemini', providers: {}, fallback: true,
    speak: true, handsFree: false, wake: false, clap: false, pcHud: true, ballCall: false, theme: 'cyan', voiceMode: 'jarvis', autoLang: true, lang: 'en-GB', rate: 1.0, pitch: 1.0,
    about: {}, aboutOn: true, systemPrompt: '', style: 'jarvis', styleMig: '', autoBrief: false, briefDay: '', emotions: true, askedPerms: false, confirmRisky: true, orbStyle: 'classic', briefNews: true, alertsToPc: true, syncShared: true, clipOn: false, confirmCalls: false, lastBackup: 0, firstRun: 0, nudgedAt: 0,
    services: { tvKey: '', spKey: '', owKey: '', city: '', units: 'metric' },
    learned: [], aiOrder: [], searchOrder: ['tavily', 'serpapi', 'free'], sens: 4, learn: true
  };
  var S = loadSettings();
  if (S.styleMig !== '1.41') { S.style = 'jarvis'; S.styleMig = '1.41'; try { save(); } catch (e) { /* ignore */ } }
  try { if (window.__JARVIS_TEST) window.__li = function (x) { return localIntent(x); }; window.__pad = function () { if (!padP) buildTouchpad(); padP.open(); return 1; }; } catch (e) { /* */ }
  function cleanOrder(a, all) {            // a saved ranking: only known ids, no repeats, anything new added at the end
    var out = [];
    (Array.isArray(a) ? a : []).forEach(function (x) { if (all.indexOf(x) >= 0 && out.indexOf(x) < 0) out.push(x); });
    all.forEach(function (x) { if (out.indexOf(x) < 0) out.push(x); });
    return out;
  }
  function loadSettings() {
    var o = {};
    try { var raw = store.get('settings'); if (raw) o = JSON.parse(raw); } catch (e) { o = {}; }
    var s = {};
    for (var k in DEFAULTS) s[k] = (o[k] !== undefined) ? o[k] : DEFAULTS[k];
    if (typeof s.providers !== 'object' || !s.providers) s.providers = {};
    s.services = Object.assign({}, DEFAULTS.services, o.services || {});
    if (typeof s.about !== 'object' || !s.about || Array.isArray(s.about)) s.about = {};
    if (PC && o.handsFree === undefined) s.handsFree = true;        // the PC is voice first: after a reply Jarvis keeps listening (say "stop" to end)
    if (s.voiceMode !== 'phone') s.voiceMode = 'jarvis';
    if (['cyan', 'amber', 'red', 'green', 'purple', 'mark', 'friday'].indexOf(s.theme) < 0) s.theme = 'cyan';
    if (o.ttsEngine !== undefined && o.voiceMode === undefined) { s.rate = Math.min(s.rate, 1.5); }
    if (o.pitch === 0.85) s.pitch = 1.0;
    if (['en-GB', 'bn-BD', 'hi-IN'].indexOf(s.lang) < 0) s.lang = 'en-GB';
    if (s.about && typeof s.about === 'object' && Object.keys(s.about).length) {                        // the old About-me form became the learned list
      var lab = { fullName: 'Name', work: 'Works as', city: 'Lives in', langs: 'Speaks', interests: 'Likes', goals: 'Goals', likes: 'Prefers answers', notes: 'Note' }, mig = Array.isArray(s.learned) ? s.learned.slice() : [];
      Object.keys(lab).forEach(function (k) { var v = String(s.about[k] || '').replace(/\s+/g, ' ').trim().slice(0, 160); if (v && !mig.some(function (m) { return m && m.f && m.f.indexOf(lab[k] + ': ') === 0; })) mig.push({ f: lab[k] + ': ' + v, t: Date.now() }); });
      s.learned = mig.slice(-40); s.about = {};
    }
    delete s.services.srKey; delete s.services.gsKey; delete s.services.gsCx;            // Serper and Google search were removed
    if (s.active === 'mistral' || !PROVIDERS.some(function (p) { return p.id === s.active; })) s.active = 'gemini';
    s.aiOrder = cleanOrder(s.aiOrder, PROVIDERS.map(function (p) { return p.id; }));
    s.searchOrder = cleanOrder(s.searchOrder, ['tavily', 'serpapi', 'free']);
    s.sens = Math.max(1, Math.min(5, Math.round(+s.sens || 4)));
    if (!o.v140) {                                                                              // v1.40: friendly default, engine rules hidden
      s.v140 = 1; s.style = 'friend';
      if (String(s.name).trim().toLowerCase() === 'sir') s.name = '';
    }
    if (typeof s.systemPrompt === 'string' && (/\[\[/.test(s.systemPrompt) || /action tags/i.test(s.systemPrompt))) s.systemPrompt = '';
    return s;
  }
  var THEME_RGB = { cyan: [25, 227, 255], amber: [255, 176, 64], red: [255, 90, 106], green: [61, 235, 140], purple: [176, 108, 255], mark: [255, 82, 64], friday: [232, 244, 255] };
  function applyTheme(n) {
    if (!THEME_RGB[n]) n = 'cyan';
    if (n === 'cyan') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', n);
    try { if (window.Orb && Orb.setTheme) Orb.setTheme(THEME_RGB[n]); } catch (e) { /* ignore */ }
    try { if (B && B.setWidgetTheme) B.setWidgetTheme(n); } catch (e) { /* ignore */ }
    try { if (B && B.ballTheme) B.ballTheme(n); } catch (e) { /* ignore */ }      // the PC floating ball wears the same colours
    HUD.rgb = '';
  }
  function applyOrbStyle(n) { try { if (window.Orb && Orb.setStyle) Orb.setStyle(n === 'minimal' || n === 'dense' ? n : 'classic'); } catch (e) { /* ignore */ } }
  var saveTimer = 0;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      store.set('settings', JSON.stringify(S));
      var sv = $('#saved'); sv.classList.add('on');
      setTimeout(function () { sv.classList.remove('on'); }, 900);
    }, 250);
    updateProviderChip();
  }
  function cfg(id) {
    var p = provById(id);
    var c = S.providers[id];
    if (!c) c = S.providers[id] = { key: '', model: p.model, base: p.base };
    if (c.model === undefined) c.model = p.model;
    if (c.base === undefined) c.base = p.base;
    return c;
  }
  function hasWeather() { return !!(S.services.owKey && S.services.owKey.trim()); }
  function hasTavily() { return !!(S.services.tvKey && S.services.tvKey.trim()); }
  function hasSerpApi() { return !!(S.services.spKey && S.services.spKey.trim()); }
  function hasFree() { return S.services.freeSearch !== false; }          // the built-in no-key search (news + DuckDuckGo)
  function hasSearch() { return hasTavily() || hasSerpApi() || hasFree(); }
  function searchAvail(id) { return id === 'tavily' ? hasTavily() : id === 'serpapi' ? hasSerpApi() : hasFree(); }
  function searchOrder() { var o = cleanOrder(S.searchOrder, ['tavily', 'serpapi', 'free']).filter(searchAvail); return o.length ? o : ['free']; }
  function hasKey(id) { var c = S.providers[id]; return !!(c && c.key && c.key.trim()); }
  function providerOrder() {
    var order = [];
    if (hasKey(S.active)) order.push(S.active);
    if (S.fallback || !order.length) {
      var rank = cleanOrder(S.aiOrder, PROVIDERS.map(function (p) { return p.id; }));          // your own ranking decides who is tried next
      for (var i = 0; i < rank.length; i++) {
        var id = rank[i];
        if (id !== S.active && hasKey(id)) order.push(id);
      }
    }
    var out = [];
    for (var j = 0; j < order.length; j++) {
      var p = provById(order[j]), c = cfg(order[j]);
      out.push({ id: p.id, name: p.name, type: p.type, base: c.base || p.base, key: c.key.trim(), model: c.model || p.model });
    }
    return out;
  }

  /* ------------------------------------------------------------------ UI helpers */
  var logEl = $('#log');
  var statusEl = $('#status');
  var partialEl = $('#partial');
  var micEl = $('#btn-mic');
  var textEl = $('#text');
  function growBox() {                                       // the box grows with the text (up to 40% of the screen), like a chat app
    var base = PC ? 40 : 52;
    textEl.style.height = base + 'px'; var h = textEl.scrollHeight;
    var mx = Math.round(window.innerHeight * (PC ? 0.34 : 0.4));
    textEl.style.height = Math.max(base, Math.min(h, mx)) + 'px'; textEl.style.overflowY = h > mx ? 'auto' : 'hidden';
  }
  var sendEl = $('#btn-send');

  function scrollLog() { logEl.scrollTop = logEl.scrollHeight; }
  function toast(msg, ms) {
    var t = $('#toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('on'); }, ms || 2200);
  }
  function haptic() { try { if (B) B.haptic(); } catch (e) { /* ignore */ } }

  function addMsg(kind, text, instant) {
    text = String(text);
    if ((kind === 'j' || kind === 'err') && B && B.ballText) { try { B.ballText(text); } catch (e) { /* */ } }
    var d = el('div', 'msg ' + (kind === 'j' || kind === 'err' ? 'j ' : '') + kind);
    if (kind === 'j' || kind === 'err') {
      d.appendChild(el('span', 'who', kind === 'err' ? 'SYSTEM ALERT' : 'J.A.R.V.I.S'));
    }
    var body = el('span', 'body');
    d.appendChild(body);
    logEl.appendChild(d);
    if ((kind === 'j') && !instant) {
      var words = text.split(/(\s+)/), i = 0, per = Math.max(1, Math.ceil(words.length / 60));
      var iv = setInterval(function () {
        i += per * 2;
        body.textContent = words.slice(0, i).join('');
        scrollLog();
        if (i >= words.length) { clearInterval(iv); linkify(body, text); }
      }, 28);
    } else {
      linkify(body, text);
    }
    while (logEl.children.length > 60) logEl.removeChild(logEl.firstChild);
    scrollLog();
    if (PC) voiceCaption(kind, text);
    return d;
  }
  function addTyping() {
    var d = el('div', 'msg j');
    d.appendChild(el('span', 'who', 'J.A.R.V.I.S'));
    d.appendChild(el('span', 'typing', '<i></i><i></i><i></i>'));
    logEl.appendChild(d); scrollLog();
    return d;
  }

  /* ------------------------------------------------------------------ state machine */
  var state = 'idle';
  var STATUS = { idle: 'STANDING BY', listening: 'LISTENING', thinking: 'PROCESSING', speaking: 'RESPONDING' };
  /* mini "working" displays beside the orb: decorative scrolling pseudo-commands while thinking */
  var pipeEls = null, pipeTimer = 0, cmdCount = 0, miniTimer = 0, miniStart = 0, miniN = 0;
  var MINI_A = ['parse.intent', 'ctx.load', 'mem.scan', 'net.route', 'llm.dispatch', 'tok.stream', 'vec.match', 'cache.warm', 'sync.link', 'auth.verify', 'plan.build', 'tool.probe', 'lang.detect', 'rank.cand', 'decode.seq'];
  function miniLine() {
    var h = ('0000' + Math.floor(Math.random() * 65535).toString(16)).slice(-4).toUpperCase();
    var k = Math.random(), a = MINI_A[Math.floor(Math.random() * MINI_A.length)];
    if (k < 0.3) return '> ' + a;
    if (k < 0.6) return '0x' + h + ' ' + a.split('.')[0].toUpperCase();
    if (k < 0.8) return a + ' ' + (Math.random()).toFixed(2);
    return '[' + '#'.repeat(1 + Math.floor(Math.random() * 6)) + '.'.repeat(6) + '] ' + (10 + Math.floor(Math.random() * 90)) + '%';
  }
  function miniPush(id) {
    var box = document.getElementById(id); if (!box) return;
    var d = document.createElement('div'); if (Math.random() < 0.35) d.className = 'dim'; d.textContent = miniLine();
    box.appendChild(d); while (box.childNodes.length > 9) box.removeChild(box.firstChild);
  }
  function miniTick() {
    miniPush('miniLi'); if (Math.random() < 0.8) miniPush('miniRi');
    var el = Date.now() - miniStart;
    miniTimer = setTimeout(miniTick, el > 5000 ? 110 : 220);   // long waits look busier
  }
  function miniSet(s) {
    try {
      var on = s === 'thinking', L = document.getElementById('miniL'), R = document.getElementById('miniR');
      if (!L || !R) return;
      if (on) {
        L.classList.add('on'); R.classList.add('on');
        if (!miniTimer) { miniStart = Date.now(); miniTick(); }
      } else {
        L.classList.remove('on'); R.classList.remove('on');
        clearTimeout(miniTimer); miniTimer = 0;
      }
    } catch (e) { /* display only */ }
  }
  function pipeAct() {
    try {
      cmdCount++; var c = document.getElementById('hud-cmds'); if (c) c.textContent = 'CMD ' + cmdCount;
    } catch (e) { /* display only */ }
  }
  function refreshHud() {
    try {
      var d = new Date();
      var dt = document.getElementById('hud-date'); if (dt) dt.textContent = d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }).toUpperCase();
      var lk = document.getElementById('hud-link'); var o = providerOrder();
      if (lk) lk.textContent = 'LINK ' + (o.length ? o[0].name.replace(/^Google /, '').toUpperCase().slice(0, 12) : 'OFFLINE');
      var bt = document.getElementById('hud-batt');
      if (bt && B && B.batteryInfo) { var b = JSON.parse(B.batteryInfo()); if (b && b.pct >= 0) bt.textContent = 'BATT ' + b.pct + '%' + (b.charging ? '+' : ''); }
    } catch (e) { /* display only */ }
  }
  setInterval(refreshHud, 30000); setTimeout(refreshHud, 1500);
  // Phone home screen (v1.47): status ribbon plus four live readouts in the corners of the orb. Phone only; the PC has its own console.
  var PH = { built: false, rib: null };
  function phBuild() {
    var st = document.getElementById('stage'), hdr = document.querySelector('header.top'); if (PC || PH.built || !st || !hdr) return; PH.built = true;
    var rib = el('div', 'ph-rib'); rib.setAttribute('aria-hidden', 'true');
    ['eng', 'link', 'net', 'batt', 'task', 'spend'].forEach(function (k) { var c = el('span'); c.setAttribute('data-r', k); c.innerHTML = '<i></i><u></u><b>--</b>'; rib.appendChild(c); });
    hdr.parentNode.insertBefore(rib, hdr.nextSibling); PH.rib = rib;
    [['tl', 'batt', 'BATTERY'], ['tr', 'net', 'NETWORK'], ['bl', 'task', 'TASKS'], ['br', 'link', 'PC LINK']].forEach(function (x) {
      var t = el('div', 'ph-tag ' + x[0]); t.setAttribute('data-o', x[1]); t.setAttribute('aria-hidden', 'true'); t.innerHTML = '<u>' + x[2] + '</u><b>--</b>'; st.appendChild(t);
    });
    document.documentElement.classList.add('ph-home');
  }
  function phTick() {
    try {
      if (PC) return; phBuild(); if (!PH.rib || document.hidden) return;
      var d = {}; try { d = sysGet() || {}; } catch (e) { d = {}; }
      var ld = linkDiag(), ls = linkState(), live = window.JarvisLife, cn = navigator.connection || {};
      var prov = ''; try { var a = hasKey(S.active) ? provById(S.active) : PROVIDERS.filter(function (p) { return hasKey(p.id); })[0]; prov = a ? a.name.replace(/^Google /, '') : ''; } catch (e) { /* ignore */ }
      var net = navigator.onLine === false ? 'OFFLINE' : (cn.type === 'wifi' ? 'WI-FI' : (cn.effectiveType ? String(cn.effectiveType).toUpperCase() : 'ONLINE'));
      if (navigator.onLine !== false && typeof cn.downlink === 'number' && cn.downlink > 0) net = (cn.type === 'wifi' ? 'WI-FI ' : '') + (Math.round(cn.downlink * 10) / 10) + ' MBPS';
      var lk = ls.paired ? (ld.connected === false ? 'OFFLINE' : 'LINKED') : 'NONE';
      var openT = 0, spent = '0'; try { if (live) { openT = live.todos().filter(function (x) { return !x.done; }).length; spent = fmtMoney(live.expenseSummary('today').total); } } catch (e) { /* ignore */ }
      var batt = typeof d.batt === 'number' ? Math.round(d.batt) + '%' + (d.charging ? '+' : '') : '--';
      var rv = { eng: ['AI', prov ? prov.toUpperCase().slice(0, 12) : 'NO KEY'], link: ['PC', lk], net: ['NET', net], batt: ['BATT', batt], task: ['TASKS', String(openT)], spend: ['SPENT', spent] };
      Array.prototype.forEach.call(PH.rib.children, function (c) { var v = rv[c.getAttribute('data-r')]; if (v) { c.children[1].textContent = v[0]; c.children[2].textContent = v[1]; c.className = (v[1] === 'OFFLINE' || v[1] === 'NO KEY') ? 'bad' : ''; } });
      var ot = { batt: batt, net: net.replace('WI-FI ', ''), task: String(openT), link: lk };
      Array.prototype.forEach.call(document.querySelectorAll('.ph-tag'), function (t) { var k = t.getAttribute('data-o'); if (ot[k] !== undefined) t.children[1].textContent = ot[k]; });
    } catch (e) { /* display only */ }
  }
  if (!PC) { setInterval(phTick, 4000); setTimeout(phTick, 1200); }
  // Desktop app performance governor: the animated orb draws fewer frames when Jarvis is idle and almost none while the window
  // is not in front; decorative CSS animations pause too. The orb is the biggest continuous cost on an old PC.
  function perfGov() {
    var front = document.hasFocus() && !document.hidden, de = document.documentElement;
    try {
      Orb.setFps(!front ? 5 : (state === 'idle' ? 20 : 36));
      de.classList.toggle('calm', !front); de.classList.add('pc-lite');
    } catch (e) { /* cosmetic */ }
  }
  if (PC) { window.addEventListener('focus', function () { perfGov(); }); window.addEventListener('blur', function () { perfGov(); }); document.addEventListener('visibilitychange', function () { perfGov(); }); try { Orb.setMaxDpr(1.25); } catch (e) { /* cosmetic */ } }
  /* The voice state machine (idle / listening / thinking / speaking). Allowed moves are listed here so odd ones are recorded, and a watchdog
     brings Jarvis back to idle if any state is stuck for far too long (a lost speech result, a hung AI call, a speech engine that never ends). */
  var STATE_NEXT = { idle: ['listening', 'thinking', 'speaking'], listening: ['idle', 'thinking', 'speaking'], thinking: ['idle', 'speaking', 'listening'], speaking: ['idle', 'listening', 'thinking'] };
  var STATE_MAX = { listening: 60000, thinking: 150000, speaking: 240000 };
  var stateLog = [], stateWd = 0;
  function setState(s) {
    if (state !== s) {
      var okMove = (STATE_NEXT[state] || []).indexOf(s) >= 0;
      stateLog.push([Date.now(), state, s, okMove ? '' : 'unexpected']); if (stateLog.length > 40) stateLog.shift();
    }
    clearTimeout(stateWd);
    if (STATE_MAX[s]) stateWd = setTimeout(function () {
      if (state !== s || (s === 'listening' && callMode)) return;                 // moved on already (a phone call mode listens for long stretches on purpose)
      stateLog.push([Date.now(), s, 'idle', 'watchdog']);
      try { B && B.stopListening && B.stopListening(); } catch (e) { /* */ }
      try { B && B.stopSpeaking && B.stopSpeaking(); } catch (e) { /* */ }
      setState('idle');
    }, STATE_MAX[s]);
    state = s;
    try { B && B.ballState && B.ballState(s); } catch (e) { /* */ }
    Orb.setState(s);
    if (PC) { hudState(s); perfGov(); try { B && B.wakePause && B.wakePause(s !== 'idle'); } catch (e) { /* */ } }
    statusEl.textContent = STATUS[s];
    statusEl.className = 'status' + (s === 'thinking' ? ' think' : '');
    micEl.className = 'mic' + (s === 'idle' ? '' : ' ' + s);
    if (s !== 'listening') { Orb.setLevel(0); }
    if (s === 'idle' || s === 'listening') { curMood = ''; try { Orb.setMood && Orb.setMood(''); } catch (e) { /* cosmetic */ } }
    if (s === 'idle' || s === 'thinking') partialEl.textContent = '';
    miniSet(s);
  }


  /* ------------------------------------------------------------------ PC: voice first, chat second.
     The big orb and microphone are the centre of the PC window. What Jarvis says is shown as a large caption under the orb; the full chat
     lives in a drawer on the right (CHAT button or Ctrl+/). */
  var capEl = null, capTimer = 0, chatDot = null, chatBtn = null;
  function voiceCaption(kind, text) {
    if (!capEl) return;
    if (kind !== 'j' && kind !== 'err' && kind !== 'u') { if (!(kind === 'act' || kind === 'sys')) return; }
    capEl.className = 'caption' + (kind === 'err' ? ' err' : kind === 'u' ? ' me' : '');
    var t = String(text).replace(/\s+/g, ' ').trim();
    capEl.textContent = (kind === 'u' ? '\u201c' + t + '\u201d' : t.length > 260 ? t.slice(0, 257) + '\u2026' : t);
    capEl.classList.add('show');
    clearTimeout(capTimer);
    capTimer = setTimeout(function () { capEl.classList.remove('show'); }, Math.min(30000, 7000 + t.length * 60));
    if (!document.documentElement.classList.contains('chat-open') && chatDot && (kind === 'j' || kind === 'err')) chatDot.style.display = 'inline-block';
  }
  function toggleChat(on) {
    var de = document.documentElement, v = on === undefined ? !de.classList.contains('chat-open') : !!on;
    de.classList.toggle('chat-open', v);
    if (chatBtn) chatBtn.classList.toggle('on', v);
    if (v && chatDot) chatDot.style.display = 'none';
    if (v) setTimeout(scrollLog, 80);
  }
  function initVoiceFirst() {
    if (!PC) return;
    document.documentElement.classList.add('pc-app');
    var wrap = $('.status-wrap'); if (wrap && !capEl) { capEl = el('div', 'caption'); capEl.id = 'caption'; wrap.appendChild(capEl); }
    var stats = $('.stats');
    if (stats && !chatBtn) {
      chatBtn = el('button', 'chip chip-btn chatbtn', 'CHAT'); chatBtn.title = 'Show or hide the chat (Ctrl+/)';
      chatDot = el('i', 'cdot'); chatDot.style.display = 'none'; chatBtn.appendChild(chatDot);
      chatBtn.addEventListener('click', function () { toggleChat(); });
      stats.insertBefore(chatBtn, stats.firstChild);
    }
    var mic = $('#btn-mic'); if (mic && !$('.miclab')) { var lab = el('div', 'miclab', 'TAP, SAY \u201cJARVIS\u201d OR CLAP TWICE'); mic.parentNode.insertBefore(lab, mic.nextSibling); }
    document.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && e.key === '/') { e.preventDefault(); toggleChat(); } });
  }

  /* ------------------------------------------------------------------ conversation */
  var history = [];
  var lastFromVoice = false;
  var handsFreeSuspended = false;
  var appPaused = false;
  var emptyListens = 0;
  var reqSeq = 0;
  var pendingChat = {};
  var speakWatch = 0;

  function saveHistory() {
    try { store.set('history', JSON.stringify(history.slice(-30))); } catch (e) { /* ignore */ }
  }
  function restoreHistory() {
    try {
      var raw = store.get('history');
      if (!raw) return;
      var h = JSON.parse(raw);
      if (!h || !h.length) return;
      history = h;
      var sys = addMsg('sys', 'Previous conversation restored', true);
      h.slice(-12).forEach(function (m) { addMsg(m.role === 'user' ? 'u' : 'j', m.content, true); });
      void sys;
    } catch (e) { /* ignore */ }
  }
  function trimHistory() {
    if (history.length > 24) history = history.slice(-24);
    while (history.length && history[0].role !== 'user') history.shift();
  }

  function cleanForSpeech(t) {
    return t.replace(/\[\[[^\]]*\]\]/g, ' ')
      .replace(/https?:\/\/\S+/g, ' link ')
      .replace(/[*_#`~>|]/g, '')
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
      .replace(/\n+/g, '. ')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  /* Makes the spoken version of a reply sound like a person talking: contractions, symbols and units said in full, no list markers. The text on screen is not touched, and the voice itself is not changed. */
  function humanize(t, lang) {
    if (!/^en/i.test(lang || 'en')) return t;
    var r = t;
    r = r.replace(/(^|\s)[-•·]\s+/g, '$1').replace(/\s*[—–]\s*/g, ', ').replace(/\.{3,}|…/g, ', ');
    r = r.replace(/(\d)\s?%/g, '$1 percent').replace(/\s&\s/g, ' and ').replace(/(\d)\s?°\s?C\b/g, '$1 degrees Celsius').replace(/(\d)\s?°\s?F\b/g, '$1 degrees Fahrenheit').replace(/(\d)\s?°/g, '$1 degrees')
      .replace(/\bkm\/h\b/gi, 'kilometres per hour').replace(/\bmph\b/gi, 'miles per hour').replace(/(\d)\s?GB\b/g, '$1 gigabytes').replace(/(\d)\s?MB\b/g, '$1 megabytes').replace(/(\d)\s?KB\b/g, '$1 kilobytes')
      .replace(/\be\.g\.\s?/gi, 'for example, ').replace(/\bi\.e\.\s?/gi, 'that is, ').replace(/\betc\.?/gi, 'and so on').replace(/\bvs\.?\s/gi, 'versus ').replace(/\bapprox\.\s?/gi, 'approximately ')
      .replace(/\bDr\.\s/g, 'Doctor ').replace(/\bMr\.\s/g, 'Mister ').replace(/\bMrs\.\s/g, 'Missus ').replace(/\bSt\.\s/g, 'Saint ');
    r = r.replace(/\b(do|does|did|is|are|was|were|has|have|had|would|should|could|will) not\b/gi, function (m, w) { var l = w.toLowerCase(), c = l === 'will' ? "won't" : l + "n't"; return w[0] === w[0].toUpperCase() ? c[0].toUpperCase() + c.slice(1) : c; })
      .replace(/\bcannot\b/g, "can't").replace(/\bCannot\b/g, "Can't")
      .replace(/\bI am\b/g, "I'm").replace(/\bI will\b/g, "I'll").replace(/\bI have\b(?! (?:to|got))/g, "I've").replace(/\bI would\b/g, "I'd")
      .replace(/\b[Ii]t is\b/g, function (m) { return m[0] + "t's"; }).replace(/\b[Tt]hat is\b(?!,)/g, function (m) { return m[0] + "hat's"; }).replace(/\b[Yy]ou are\b/g, function (m) { return m[0] + "ou're"; }).replace(/\b[Ww]e are\b/g, function (m) { return m[0] + "e're"; });
    return r.replace(/\s{2,}/g, ' ').replace(/\s+([,.;!?])/g, '$1').replace(/,\s*,/g, ',').trim();
  }
  function scriptLang(t) {
    var bn = (t.match(/[ঀ-৿]/g) || []).length, hi = (t.match(/[ऀ-ॿ]/g) || []).length,
        ar = (t.match(/[؀-ۿ]/g) || []).length, la = (t.match(/[A-Za-z]/g) || []).length, tot = bn + hi + ar + la;
    if (!tot) return '';
    if (bn / tot > 0.3) return 'bn-BD';
    if (hi / tot > 0.3) return 'hi-IN';
    if (ar / tot > 0.3) return 'ar-SA';
    return '';
  }
  function speakOpts(clean) {
    var sl = S.autoLang ? scriptLang(clean) : '';
    var lang = sl || S.lang, indic = /^(bn|hi)/.test(lang), phone = S.voiceMode === 'phone';
    return {
      lang: lang, mode: phone ? 'phone' : 'jarvis',
      rate: indic ? Math.min(S.rate, 1.0) : S.rate,
      pitch: phone ? S.pitch : (indic ? 0.9 : 0.8)
    };
  }
  function speakText(text) {
    var clean = cleanForSpeech(text);
    var mood = applyMood(clean);
    if (!S.speak || !B || !clean) { afterReply(); return; }
    clean = humanize(clean, (S.autoLang && scriptLang(clean)) || S.lang) || clean;
    clearTimeout(speakWatch);
    setState('speaking');
    var o = speakOpts(clean);
    if (mood && MOOD_VOICE[mood]) { o.rate = Math.max(0.6, Math.min(1.5, o.rate * MOOD_VOICE[mood][0])); o.pitch = Math.max(0.5, Math.min(1.6, o.pitch + MOOD_VOICE[mood][1])); }
    if (mood && MOOD_LABEL[mood]) statusEl.textContent = 'RESPONDING · ' + MOOD_LABEL[mood];
    if (B.speakEx) B.speakEx(clean, JSON.stringify(o)); else B.speak(clean, o.lang, o.rate, o.pitch);
    speakWatch = setTimeout(function () { if (state === 'speaking') { setState('idle'); afterReply(); } }, 6000 + clean.length * 110);
  }
  function stopSpeakingNow() {
    clearTimeout(speakWatch);
    try { if (B) B.stopSpeaking(); } catch (e) { /* ignore */ }
    if (state === 'speaking') setState('idle');
  }
  var greetListen = false;
  function afterReply() {
    if (state !== 'idle' && state !== 'speaking') return;
    if (greetListen) { greetListen = false; setTimeout(function () { if (state === 'idle') startListening(); }, 350); return; }
    if (callMode && !handsFreeSuspended && !settingsOpen) { callRelisten(450); return; }
    if (S.handsFree && lastFromVoice && !handsFreeSuspended && !appPaused && !settingsOpen) {
      setTimeout(function () { if (state === 'idle' && !appPaused) startListening(); }, 450);
    }
  }

  function respond(text, opts) {
    text = String(text == null ? '' : text).replace(/,\s*([.!?])/g, '$1').replace(/[ \t]{2,}/g, ' ');
    opts = opts || {};
    var md = addMsg('j', text);
    history.push({ role: 'assistant', content: text });
    saveHistory(); logAdd('j', text);
    if (opts.silent) { pendingMood = ''; setState('idle'); return md; }
    speakText(text);
    if (state !== 'speaking') setState('idle');
    return md;
  }
  /* a small action button under a chat message */
  function addAction(msgEl, label, fn) {
    if (!msgEl) return;
    var row = msgEl.querySelector('.msg-acts'); if (!row) { row = el('div', 'msg-acts'); msgEl.appendChild(row); }
    var b = el('button', 'msg-act', label); b.type = 'button'; b.addEventListener('click', function () { haptic(); fn(); }); row.appendChild(b); scrollLog();
  }

  /* ============================================================ life tools (expenses, to-do, focus, recorder, Pomodoro, clipboard, file finder) */
  var lifeOk = false;
  function lifeInit() {
    if (lifeOk || !window.JarvisLife) return !!window.JarvisLife;
    window.JarvisLife.init({ store: store, say: function (t) { respond(t); lifeBeep(); }, onPhase: function () { widgetInfo(); } });
    lifeOk = true; return true;
  }
  function lifeBeep() { try { if (B && B.haptic) B.haptic(); } catch (e) { /* ignore */ } }
  function fmtMoney(n) { return (Math.round(n * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }); }
  var syncT = 0;
  function lifeSync(now) {
    if (!linkOn || S.syncShared === false || !lifeInit()) return;
    clearTimeout(syncT);
    syncT = setTimeout(function () { try { B.linkSend('jsync', window.JarvisLife.syncPayload(), ''); } catch (e) { /* offline */ } }, now ? 200 : 1500);
  }
  function widgetInfo() {
    if (PC || !B || !B.widgetInfo || !lifeInit()) return;
    try {
      var sm = window.JarvisLife.expenseSummary('today'), o = { link: linkOn ? OTHER + ' online' : 'not connected', todos: window.JarvisLife.todos().filter(function (x) { return !x.done; }).length, spend: fmtMoney(sm.total) };
      B.widgetInfo(JSON.stringify(o));
    } catch (e) { /* ignore */ }
  }
  function phoneAlert(text, manual) {
    if (PC) return false;
    if (!linkOn || (S.alertsToPc === false && !manual)) return false;
    try { B.linkSend('jalert', JSON.stringify({ t: String(text).slice(0, 140), at: Date.now() }), ''); return true; } catch (e) { return false; }
  }
  function lifeAlert(text, manual) {
    text = String(text || '').trim();
    if (!text) { respond('What should the alert say, ' + addrName() + '? For example #alert call mom at 5.'); return; }
    if (!linkOn) { respond('Your PC is not linked right now, ' + addrName() + '.'); return; }
    respond(phoneAlert(text, manual) ? 'Alert sent to your PC, ' + addrName() + '.' : 'That did not send.');
  }
  function lifeExpense(rest) {
    if (!lifeInit()) return;
    rest = String(rest || '').trim(); var t = rest.toLowerCase();
    if (!rest || /^(?:list|history|recent|show)$/.test(t)) {
      var l = window.JarvisLife.expenseList(8); if (!l.length) { respond('Nothing logged yet, ' + addrName() + '. Say #expense 250 lunch.'); return; }
      var md = respond(window.JarvisLife.expenseSummary('week').text, { silent: true }), pre = el('pre', 'run-out'); pre.textContent = l.map(function (x) { return fmtMoney(x.a) + '  ' + x.l; }).join('\n'); md.appendChild(pre); scrollLog(); return;
    }
    if (/^undo$|^remove last$|^delete last$/.test(t)) { var u = window.JarvisLife.undoExpense(); respond(u ? 'Removed ' + fmtMoney(u.a) + ' for ' + u.l + '.' : 'Nothing to undo.'); widgetInfo(); return; }
    if (/^(?:today|week|month|this week|this month|summary|total)/.test(t)) { respond(window.JarvisLife.expenseSummary(t).text); return; }
    var sp = window.JarvisLife.parseSpend('spent ' + rest) || window.JarvisLife.parseSpend(rest);
    if (!sp) { respond('I did not catch an amount, ' + addrName() + '. Try #expense 250 lunch.'); return; }
    window.JarvisLife.addExpense(sp.amount, sp.label); widgetInfo();
    respond('Logged ' + fmtMoney(sp.amount) + ' for ' + sp.label + '. ' + window.JarvisLife.expenseSummary('today').text);
  }
  function todoShow(note) {
    var l = window.JarvisLife.todos(), md;
    if (!l.length) { respond((note ? note + ' ' : '') + 'Your to-do list is empty, ' + addrName() + '.', { silent: !!note }); return; }
    md = respond((note ? note + ' ' : '') + 'You have ' + l.length + ' item' + (l.length === 1 ? '' : 's') + ' on your list.', { silent: true });
    var pre = el('pre', 'run-out'); pre.textContent = l.map(function (x, i) { return (i + 1) + '. ' + (x.done ? '[x] ' : '[ ] ') + x.t; }).join('\n'); md.appendChild(pre); scrollLog();
  }
  function lifeTodo(rest) {
    if (!lifeInit()) return;
    rest = String(rest || '').trim(); var t = rest.toLowerCase(), m, x;
    if (!rest || /^(?:list|show|all|my list)$/.test(t)) { todoShow(''); return; }
    if ((m = /^(?:done|finish(?:ed)?|complete|check|tick|undo)\s+(?:task\s+|item\s+|number\s+)?(.+)$/.exec(t))) { x = window.JarvisLife.doneTodo(m[1]); respond(x ? (x.done ? 'Marked done: ' : 'Back on the list: ') + x.t + '.' : 'I could not find that item.'); lifeSync(); widgetInfo(); return; }
    if ((m = /^(?:remove|delete|drop)\s+(?:task\s+|item\s+|number\s+)?(.+)$/.exec(t))) { x = window.JarvisLife.delTodo(m[1]); respond(x ? 'Removed: ' + x.t + '.' : 'I could not find that item.'); lifeSync(); widgetInfo(); return; }
    if (/^clear(?: done| finished| completed)?$/.test(t)) { respond('Cleared ' + window.JarvisLife.clearDone() + ' finished item(s).'); lifeSync(); widgetInfo(); return; }
    x = window.JarvisLife.addTodo(rest.replace(/^add\s+/i, '')); if (!x) { respond('What should I add?'); return; }
    lifeSync(); widgetInfo(); respond('Added to your list: ' + x.t + '.' + (linkOn && S.syncShared !== false ? ' It will sync to your ' + OTHER + '.' : ''));
  }
  /* phone: Do Not Disturb for a time */
  function lifeFocus(rest) {
    if (PC || !B || !B.action) { respond('Focus mode needs the phone app.'); return; }
    var t = String(rest || '').toLowerCase().trim(), mins = 25, m;
    if (/^(?:off|stop|end|cancel)/.test(t)) { respond(JSON.parse(B.action('focus', 'off', '') || '{}').msg || 'Done.'); S.focusEnd = 0; return; }
    if ((m = /(\d+)\s*(h|hour|hours|hr)\b/.exec(t))) mins = +m[1] * 60; else if ((m = /(\d+)/.exec(t))) mins = +m[1];
    var r = {}; try { r = JSON.parse(B.action('focus', String(mins), '') || '{}'); } catch (e) { /* ignore */ }
    respond(r.msg || 'Focus mode did not start.'); if (r.ok) { phoneAlert('Focus mode on for ' + mins + ' min', false); }
  }
  /* phone: recorder that keeps going while locked; its notification always shows */
  function lifeRecord(rest) {
    if (PC || !B || !B.action) { respond('Recording needs the phone app.'); return; }
    var t = String(rest || '').toLowerCase().trim();
    if (/^(?:stop|end|finish|save)/.test(t)) { var q = JSON.parse(B.action('record', 'stop', '') || '{}'); respond(q.msg || 'Done.'); return; }
    if (/^status/.test(t)) { respond((JSON.parse(B.action('record', 'status', '') || '{}')).msg || ''); return; }
    if (B.cameraReady && !B.cameraReady()) { if (B.requestCamera) B.requestCamera(); respond('Allow the camera and microphone, then ask me to record again, ' + addrName() + '.'); return; }
    askConfirm('Start recording video with sound from the ' + (/front|selfie/.test(t) ? 'front' : 'back') + ' camera? Jarvis shows a recording notification the whole time and saves to Movies/Jarvis.', function () {
      var r = {}; try { r = JSON.parse(B.action('record', 'start', /front|selfie/.test(t) ? 'front' : 'back') || '{}'); } catch (e) { /* ignore */ }
      respond(r.msg || 'The recorder did not start.');
    });
  }
  /* PC: Pomodoro with spoken alerts */
  function lifePomo(rest) {
    if (!lifeInit()) return;
    var t = String(rest || '').toLowerCase().trim(), m, L = window.JarvisLife;
    if (/^(?:stop|end|cancel|off)/.test(t)) { var n = L.pomoStop(); respond('Pomodoro stopped after ' + n + ' round' + (n === 1 ? '' : 's') + ', ' + addrName() + '.'); return; }
    if (/^(?:status|left|time)/.test(t)) { var st = L.pomo(); respond(st.phase ? (st.phase === 'work' ? 'Focus' : 'Break') + ' time left: ' + L.fmt(st.left) + '. Round ' + (st.round + (st.phase === 'work' ? 1 : 0)) + '.' : 'No Pomodoro is running.'); return; }
    var nums = t.match(/\d+/g) || [], w = +nums[0] || 25, b = +nums[1] || 5;
    L.pomoStart(w, b); respond('Pomodoro started: ' + L.pomo().work + ' minutes of focus, then ' + L.pomo().brk + ' minutes of break. I will tell you when each ends. Say #pomodoro stop to end it.');
  }
  /* PC: clipboard history (off until you turn it on; memory only) */
  function pcClip(rest) {
    var t = String(rest || '').toLowerCase().trim();
    if (!B || !B.clip) { respond('Clipboard history needs the PC app.'); return; }
    if (/^on$|^start|^enable/.test(t)) { B.clip('on'); S.clipOn = true; save(); respond('Clipboard history is on. I keep the last 20 text copies in memory only, and skip keys, passwords and card numbers. Say #clip off to stop.'); return; }
    if (/^off$|^stop|^disable/.test(t)) { B.clip('off'); S.clipOn = false; save(); respond('Clipboard history is off.'); return; }
    if (/^clear|^delete|^wipe/.test(t)) { B.clip('clear'); respond('Clipboard history cleared.'); return; }
    B.clip('list').then(function (r) {
      if (!r || !r.on) { respond('Clipboard history is off. Say #clip on to start recording your copies, ' + addrName() + '.'); return; }
      if (!r.items.length) { respond('Nothing copied since I started listening.'); return; }
      var md = respond('Your last ' + r.items.length + ' copies, ' + addrName() + '. Tap one to copy it again.', { silent: true });
      r.items.slice(0, 8).forEach(function (x) { addAction(md, x.t.replace(/\s+/g, ' ').slice(0, 26), function () { B.clip('copy', x.i).then(function (ok) { toast(ok ? 'Copied again' : 'Gone', 1400); }); }); });
    });
  }
  function gb(n) { return n >= 1073741824 ? (Math.round(n / 107374182.4) / 10) + ' GB' : Math.round(n / 1048576) + ' MB'; }
  function pcBig() {
    if (!B || !B.bigFiles) { respond('The file finder needs the PC app.'); return; }
    respond('Scanning your Desktop, Documents, Downloads, Pictures, Videos and Music for big files. This can take a few seconds.', { silent: true }); setState('thinking'); var tp = addTyping();
    B.bigFiles().then(function (r) {
      tp.remove(); var l = (r && r.files) || [];
      if (!l.length) { respond('I found no files over 50 MB there, ' + addrName() + '.'); return; }
      var md = respond('Your biggest files, ' + addrName() + '. Tap one to show it in its folder.' + (r.cut ? ' The scan stopped early to stay light.' : ''), { silent: true });
      l.slice(0, 6).forEach(function (x) { addAction(md, gb(x.size) + '  ' + x.name.slice(0, 20), function () { B.reveal(x.path); }); });
    }, function () { tp.remove(); respond('The scan failed.'); });
  }
  function pcDupes() {
    if (!B || !B.dupes) { respond('The file finder needs the PC app.'); return; }
    respond('Looking for identical files. I only read them and change nothing until you confirm.', { silent: true }); setState('thinking'); var tp = addTyping();
    B.dupes().then(function (r) {
      tp.remove(); var g = (r && r.groups) || [];
      if (!g.length) { respond('No duplicate files found, ' + addrName() + '.'); return; }
      var md = respond('Found ' + g.length + ' set' + (g.length === 1 ? '' : 's') + ' of duplicates wasting about ' + gb(r.waste) + '. For each copy you can show it or send it to the Recycle Bin (asks first).' + (r.cut ? ' The scan stopped early to stay light.' : ''), { silent: true });
      g.forEach(function (grp) {
        grp.files.forEach(function (f, i) {
          addAction(md, gb(grp.size) + ' ' + f.name.slice(0, 14) + ' in ' + f.dir.slice(0, 10), function () { B.reveal(f.path); });
          if (i > 0) addAction(md, 'BIN #' + (i + 1) + ' ' + f.name.slice(0, 12), function () { askConfirm('Move ' + f.name + ' in ' + f.dir + ' to the Recycle Bin?', function () { B.trash(f.path).then(function (ok) { respond(ok ? 'Moved to the Recycle Bin. You can restore it from there.' : 'I could not move that file.'); }); }); });
        });
      });
    }, function () { tp.remove(); respond('The scan failed.'); });
  }
  function pcStartup() {
    if (!B || !B.startupList) { respond('The startup manager needs the PC app.'); return; }
    setState('thinking'); var tp = addTyping();
    B.startupList().then(function (r) {
      tp.remove();
      if (!r || !r.ok) { respond((r && r.msg) || 'I could not read the startup list.'); return; }
      var md = respond('You have ' + r.items.length + ' startup program' + (r.items.length === 1 ? '' : 's') + ', ' + addrName() + '. Ones marked * often slow the PC. Windows must change them, so tap the button to open its startup page.', { silent: true });
      var pre = el('pre', 'run-out'); pre.textContent = r.items.map(function (x) { return (x.maybe ? '* ' : '  ') + x.name + '  (' + x.where + ')'; }).join('\n'); md.appendChild(pre);
      addAction(md, 'OPEN STARTUP SETTINGS', function () { B.startupSettings(); }); scrollLog();
    });
  }
  /* natural phrases (no AI): "spent 250 on lunch", "add todo ...", "focus for 45 minutes", "start pomodoro" ... */
  function lifeIntent(t, raw) {
    var m, ui = function (fn) { return { kind: 'ui', fn: fn, noHistory: false, silent: true }; };
    if (!lifeInit()) return null;
    if (/^(?:i )?(?:just )?(?:spent|paid)\b/.test(t) && window.JarvisLife.parseSpend(raw)) { var sp = window.JarvisLife.parseSpend(raw); return ui(function () { lifeExpense(sp.amount + ' ' + sp.label); }); }
    if ((m = /^(?:how much (?:did i|have i) spen[dt]|my (?:spending|expenses)|expenses|show (?:my )?expenses|spending)(?: (today|this week|this month|week|month))?$/.exec(t))) return ui(function () { lifeExpense(m[1] || 'week'); });
    if ((m = /^(?:add|new) (?:a )?(?:to-?do|task)[: ]+(.+)$/.exec(t)) || (m = /^add (.+) to my (?:to-?do|task)(?: list)?$/.exec(t)) || (m = /^to-?do[: ]+(.+)$/.exec(t))) return ui(function () { lifeTodo('add ' + m[1]); });
    if (/^(?:my )?(?:to-?do(?:s| list)?|tasks|task list)$|^show (?:my )?(?:to-?do(?:s| list)?|tasks)$/.test(t)) return ui(function () { lifeTodo(''); });
    if ((m = /^(?:mark )?(?:task |todo |item )?(\d+) (?:as )?(?:done|complete|finished)$/.exec(t)) || (m = /^(?:done|complete|finish) (?:task |todo |item )(\d+)$/.exec(t))) return ui(function () { lifeTodo('done ' + m[1]); });
    if (!PC && (m = /^(?:start |turn on |enable )?focus(?: mode)?(?: for (.+))?$/.exec(t))) return ui(function () { lifeFocus(m[1] || ''); });
    if (!PC && /^(?:end|stop|turn off|disable) focus(?: mode)?$|^focus (?:mode )?off$/.test(t)) return ui(function () { lifeFocus('off'); });
    if (!PC && (m = /^(?:start )?(?:background|locked|lock screen|screen off) (?:video )?recording(?: (front|back|selfie))?$|^record (?:a )?video (?:while|with) (?:the )?(?:phone |screen )?(?:locked|off)$/.exec(t))) return ui(function () { lifeRecord(m[1] || ''); });
    if (!PC && /^stop (?:the )?(?:background |video )?recording$/.test(t)) return ui(function () { lifeRecord('stop'); });
    if (PC && (m = /^(?:start |begin )?(?:a )?pomodoro(?: (.+))?$/.exec(t))) return ui(function () { lifePomo(m[1] || ''); });
    if (PC && /^(?:stop|end|cancel) (?:the )?pomodoro$/.test(t)) return ui(function () { lifePomo('stop'); });
    if (PC && /^(?:clipboard history|show (?:my )?clipboard history|what did i copy)$/.test(t)) return ui(function () { pcClip(''); });
    if (PC && /^(?:find |show )?(?:duplicate files?|duplicates)$/.test(t)) return ui(pcDupes);
    if (PC && /^(?:find |show )?(?:biggest|largest|big|large) files$/.test(t)) return ui(pcBig);
    if (PC && /^(?:startup (?:programs|apps|items)|what runs at startup)$/.test(t)) return ui(pcStartup);
    return null;
  }
  /* PC only: find files by name; each result gets an OPEN button (the PC only opens paths it just returned) */
  function chatFiles(q) {
    if (!B || !B.findFiles) { respond('File search needs the PC app, ' + addrName() + '.'); return; }
    setState('thinking'); var tp = addTyping();
    B.findFiles(q).then(function (l) {
      tp.remove(); l = l || [];
      if (!l.length) { respond('I found nothing called ' + q + ' in your Desktop, Documents, Downloads, Pictures, Videos or Music folders, ' + addrName() + '.'); return; }
      var md = respond('I found ' + l.length + (l.length === 1 ? ' match' : ' matches') + ' for ' + q + ', ' + addrName() + ': ' + l.map(function (x) { return x.name + ' in ' + x.dir; }).join('; ') + '.', { silent: true });
      l.slice(0, 5).forEach(function (x) { addAction(md, 'OPEN ' + x.name.slice(0, 22).toUpperCase(), function () { B.openFound(x.path).then(function (ok) { toast(ok ? 'Opened' : 'Could not open that', 1600); }); }); });
    }, function () { tp.remove(); respond('The file search failed, ' + addrName() + '.'); });
  }
  /* Run mode (PC): the words only pick an item from a fixed list; the PC app runs a fixed command, never text */
  var RUNS = [
    ['cancel', /cancel|abort|stop (?:the )?(?:shutdown|restart)/], ['shutdown', /shut ?down|power off|turn off/], ['restart', /restart|reboot/],
    ['cleantemp', /clean|temp|junk|cache files/], ['dns', /dns/], ['wifi', /wi-?fi|wireless/], ['ping', /ping|internet|connection|online/],
    ['topmem', /memory hog|heavy|most memory|top|slow|programs/], ['ip', /\bip\b|address/],
    ['@pc status', /status|health|how is/], ['@pc cpu usage', /cpu|processor/], ['@pc memory usage', /\bram\b|memory/], ['@pc disk space', /disk|storage|drive|space/], ['@pc uptime', /uptime|how long/]
  ];
  var RUN_NAMES = { shutdown: 'shut the PC down in 60 seconds', restart: 'restart the PC in 60 seconds', cleantemp: 'delete temporary files older than 2 days', dns: 'flush the DNS cache' };
  function chatRun(text) {
    var t = String(text || '').toLowerCase(), key = '', i;
    for (i = 0; i < RUNS.length; i++) if (RUNS[i][1].test(t)) { key = RUNS[i][0]; break; }
    if (!key) { respond('Run mode can do: status, cpu, memory, disk, uptime, ip, wifi, ping, top programs, clean temp, flush dns, shutdown, restart and cancel, ' + addrName() + '. For example #run disk.'); return; }
    if (key.charAt(0) === '@') { var li = localIntent(key.slice(1)); if (li) runLocal(li, key.slice(1)); else respond('That report is not ready.'); return; }
    if (!B || !B.runCmd) { respond('Run mode needs the PC app.'); return; }
    function go() {
      setState('thinking'); var tp = addTyping();
      B.runCmd(key).then(function (r) {
        tp.remove(); var txt = (r && r.text) || 'That did not work.', md = respond(txt.split('\n').length > 1 ? 'Here you go, ' + addrName() + '.' : txt, { silent: false });
        if (txt.split('\n').length > 1) { var pre = el('pre', 'run-out'); pre.textContent = txt; md.appendChild(pre); scrollLog(); }
      }, function () { tp.remove(); respond('That did not work, ' + addrName() + '.'); });
    }
    if (RUN_NAMES[key]) askConfirm('Shall I ' + RUN_NAMES[key] + ', ' + addrName() + '?', go); else go();
  }
  /* follow-up on the last research, answered in the chat from its sources only (1 AI call) */
  function chatFollow(q) {
    var rep = null; try { var l = JSON.parse(store.get('agreports') || '[]'); rep = l[l.length - 1]; } catch (e) { /* none */ }
    if (!rep) { respond('There is no research to follow up on yet, ' + addrName() + '. Try #research and a topic first.'); return; }
    if (navigator.onLine === false || !providerOrder().length) { respond(offlineText()); return; }
    setState('thinking'); var tp = addTyping();
    var list = rep.sources.map(function (s2, i2) { return '[' + (i2 + 1) + '] ' + s2.title + ': ' + s2.snippet; }).join('\n');
    askDirect('You are Jarvis. Answer the follow-up using ONLY the numbered sources and the earlier brief. If they do not say, say so. Under 90 words, no citations.', 'Topic: ' + rep.topic + '\nEarlier brief: ' + rep.text + '\n\nSources:\n' + list + '\n\nQuestion: ' + q, function (r) {
      tp.remove(); if (!r || !r.ok) { respond('That did not work: ' + shortWhy(r && r.error) + '.'); return; }
      var md = respond(r.text.replace(/\s*\[\d+\]/g, ''));
      addAction(md, 'VIEW SOURCES (' + rep.sources.length + ')', function () { if (agentsInit()) window.JarvisAgents.openReport(rep); });
    });
  }
  /* research answered in the chat: brief + spoken, with VIEW SOURCES opening the full report page */
  function chatResearch(topic) {
    if (!agentsInit()) { respond('Agents are not available.'); return; }
    if (!hasSearch()) { respond('Web search is off, ' + addrName() + '. Turn on a search service in Services and I can research.'); return; }
    if (navigator.onLine === false) { respond(offlineText()); return; }
    setState('thinking'); var tp = addTyping();
    window.JarvisAgents.research(topic, 3, function (r) {
      tp.remove();
      if (!r.ok) { respond('I could not finish that research, ' + addrName() + '. ' + shortWhy(r.error)); return; }
      var rep = r.report, md = respond(rep.text.replace(/\s*\[\d+\]/g, ''));
      addAction(md, 'VIEW SOURCES (' + rep.sources.length + ')', function () { window.JarvisAgents.openReport(rep); });
    });
  }
  function respondError(text, speech) {
    addMsg('err', text);
    setState('idle');
    if (speech) speakText(speech);
  }

  /* ------------------------------------------------------------------ phone actions */
  function doAction(type, arg, arg2) {
    pipeAct();
    if (!B) { if (type === 'alarm' || type === 'timer') remAdd(type, arg); return { ok: true, msg: '(' + type + ': ' + arg + ') — demo mode, no phone attached.' }; }
    var res;
    try { res = JSON.parse(B.action(type, arg || '', arg2 || '')); }
    catch (e) { return { ok: false, msg: 'That action failed.' }; }
    if (res && res.ok && (type === 'alarm' || type === 'timer')) remAdd(type, arg);
    return res;
  }

  var RISKY = { call: 1, sms: 1, open: 1, type: 1, typein: 1, key: 1, tap: 1, swipe: 1, playfile: 1, playyt: 1, playany: 1, align: 1, playnth: 1, navigate: 1, settings: 1 };
  function runTags(text, hold) {
    var mt = text.match(/\[\[\s*mood\s*:\s*(\w+)\s*\]\]/i); if (mt) setMood(mt[1]);
    text = text.replace(/\[\[\s*mood\s*:[^\]]*\]\]/gi, '');
    var block = null, bm = text.match(/<<<JARVIS_TEXT[ \t]*\r?\n?([\s\S]*?)\r?\n?[ \t]*JARVIS_TEXT>>>/);
    if (bm) { block = bm[1].replace(/^(?:[ \t]*\r?\n)+/, '').replace(/\s+$/, ''); text = text.replace(bm[0], ''); }
    else {
      var ub = text.match(/<<<JARVIS_TEXT[ \t]*\r?\n?([\s\S]*)$/);
      if (ub) { block = ub[1].replace(/^(?:[ \t]*\r?\n)+/, '').replace(/\s+$/, ''); text = text.replace(ub[0], ''); }
    }
    var re = /\[\[\s*(\w+)\s*:\s*([^\]]*?)\s*\]\]/g, m, tags = [];
    while ((m = re.exec(text)) !== null && tags.length < 3) tags.push({ k: m[1].toLowerCase(), v: m[2] });
    var clean = text.replace(/\[\[[^\]]*\]\]/g, '').replace(/\s{2,}/g, ' ').trim();
    var results = [], used = false, held = [];
    tags.forEach(function (t) {
      var r = null;
      if (hold && RISKY[t.k]) { held.push({ k: t.k, v: t.v, block: block }); if (block !== null && /^type/.test(t.k)) used = true; return; }
      switch (t.k) {
        case 'call': case 'open': case 'youtube': case 'search': case 'navigate': case 'torch':
        case 'timer': case 'alarm': case 'volume': case 'media': case 'settings':
          r = doAction(t.k, t.v); break;
        case 'event':
          if (PC) break;
          var ev = t.v.split('|'), when = ev[1] ? new Date(String(ev[1]).trim().replace(' ', 'T')) : null;
          r = doAction('calins', (ev[0] || 'Event').trim().slice(0, 80), when && !isNaN(when.getTime()) ? when.getTime() + '|' + Math.max(5, parseInt(ev[2], 10) || 60) : ''); break;
        case 'sms': var p = t.v.split('|'); r = doAction('sms', p[0], p.slice(1).join('|')); break;
        case 'type':
          if (block !== null) { r = doAction('type', block, ''); used = true; } else r = doAction('type', t.v); break;
        case 'key': case 'tap': case 'scroll': case 'playnth': case 'swipe': case 'align': r = doAction(t.k, t.v); break;
        case 'ytplay': r = doAction('youtube', t.v, 'play'); break;
        case 'playfile': if (!PC) break; var pf = t.v.split('|'); r = doAction('playfile', pf[0], pf[1] || ''); break;
        case 'playyt': if (!PC) break; r = doAction('ytplay', t.v); break;
        case 'playany': if (!PC) break; r = doAction('playany', t.v); break;
        case 'typein':
          var q = t.v.split('|');
          if (block !== null) { r = doAction('type', block, q[0]); used = true; }
          else r = doAction('type', q.slice(1).join('|'), q[0]);
          break;
        default: break;
      }
      if (r) results.push(r);
    });
    if (block !== null && !used) clean = (clean ? clean + '\n\n' : '') + block;
    return { text: clean, results: results, written: used ? block : null, held: held };
  }

  /* Safety: actions requested after Jarvis read web/tool data could be steered by hostile web text, so they need a tap. */
  function confirmHeld(held) {
    var box = el('div', 'msg act'); box.style.cssText = 'display:flex;flex-direction:column;gap:8px';
    var what = held.map(function (h) { return h.k + (h.v ? ' ' + h.v.split('|')[0] : ''); }).join(', ');
    box.appendChild(el('div', '', 'This came from web data. Allow Jarvis to: <b>' + esc(what) + '</b>?'));
    var row = el('div', 'row'); row.style.margin = '0';
    var ok = el('button', 'btn pri', 'ALLOW'), no = el('button', 'btn', 'DENY'), done = false;
    function end(go) {
      if (done) return; done = true; box.remove();
      if (!go) { addMsg('act', '✕ Action cancelled', true); return; }
      held.forEach(function (h) {
        var r;
        if (h.k === 'sms') { var p = h.v.split('|'); r = doAction('sms', p[0], p.slice(1).join('|')); }
        else if (h.k === 'type') r = h.block !== null ? doAction('type', h.block, '') : doAction('type', h.v);
        else if (h.k === 'typein') { var q = h.v.split('|'); r = h.block !== null ? doAction('type', h.block, q[0]) : doAction('type', q.slice(1).join('|'), q[0]); }
        else r = doAction(h.k, h.v);
        addMsg('act', (r.ok ? '✓ ' : '✕ ') + r.msg, true);
      });
    }
    ok.addEventListener('click', function () { end(true); }); no.addEventListener('click', function () { end(false); });
    row.appendChild(ok); row.appendChild(no); box.appendChild(row); logEl.appendChild(box);
    logEl.scrollTop = logEl.scrollHeight;
    setTimeout(function () { end(false); }, 15000);
  }

  /* ------------------------------------------------------------------ live data tools (weather / web search) */
  function runTool(name, arg, cb, force) {
    var id = 'x' + (++reqSeq), key = 't' + id, sv = S.services;
    var chain = name === 'weather' ? ['weather'] : (force ? [force] : searchOrder()), pos = 0;       // web search: your ranking, one after the other until one answers
    function timeout() { return setTimeout(function () { if (pendingChat[key]) { delete pendingChat[key]; cb({ ok: false, error: 'The service took too long to respond.' }); } }, 30000); }
    function send(provider) {
      var timer = timeout();
      pendingChat[key] = function (d) {
        clearTimeout(timer);
        if (!d.ok && ++pos < chain.length) { send(chain[pos]); return; }
        cb(d);
      };
      if (!B) { setTimeout(function () { window.JarvisNative.emit('tool', { id: id, ok: false, error: 'Preview mode: no phone attached.' }); }, 300); return; }
      if (name === 'weather') B.weather(id, (sv.owKey || '').trim(), arg, sv.units);
      else if (provider === 'tavily') B.tavily(id, (sv.tvKey || '').trim(), arg);
      else if (provider === 'serpapi') B.lsearch(id, 'serpapi', (sv.spKey || '').trim(), arg);
      else B.lsearch(id, 'free', '', arg);
    }
    send(chain[0]);
  }
  function formatWeather(w) {
    var metric = w.units !== 'imperial';
    function n(v) { return v === null || v === undefined ? '?' : Math.round(v); }
    var where = w.place + (w.country ? ', ' + w.country : '');
    var t = 'In ' + where + ' it is ' + n(w.temp) + ' degrees ' + (metric ? 'Celsius' : 'Fahrenheit') + (w.desc ? ' with ' + w.desc : '') + '.';
    if (w.feels !== null && w.feels !== undefined) t += ' It feels like ' + n(w.feels) + '.';
    if (w.humidity !== null && w.humidity !== undefined) t += ' Humidity is ' + w.humidity + ' percent.';
    if (w.wind !== null && w.wind !== undefined) t += ' Wind ' + (Math.round(w.wind * 10) / 10) + (metric ? ' metres per second.' : ' miles per hour.');
    return t;
  }
  function formatSearch(items) {
    if (!items || !items.length) return 'No results found.';
    return items.map(function (it, i) { return (i + 1) + '. ' + it.title + ' - ' + it.snippet + (it.link ? ' (' + it.link + ')' : ''); }).join('\n');
  }
  function spokenSearchFallback(items) {
    if (!items || !items.length) return 'I found nothing on that, ' + addrName() + '.';
    return items[0].title === 'Summary' ? items[0].snippet : 'The top result is ' + items[0].title + '. ' + items[0].snippet;
  }

  /* ------------------------------------------------------------------ local (offline) command parser */
  function norm(t) {
    return t.toLowerCase().replace(/[“”"]/g, '').replace(/[.!?,;]+$/g, '').replace(/\s+/g, ' ')
      .replace(/^(?:hey|ok|okay|hi|hello|yo)?\s*,?\s*jarvis[\s,:-]*/, '')
      .replace(/^(?:can you|could you|would you|will you)\s+/, '').replace(/^please\s+/, '').replace(/\s+please$/, '').trim();
  }
  function act(type, arg, arg2, quiet) { return { kind: 'action', type: type, arg: (arg || '').trim(), arg2: (arg2 || '').trim(), quiet: !!quiet }; }
  // the name Jarvis uses: what you typed in Personality, else the name he learned, else nobody (no stiff "sir")
  function addrName() {
    var n = S.name && S.name.trim() && S.name.trim().toLowerCase() !== 'sir' ? S.name.trim() : '';
    if (!n) { var a = (S.learned || []), m; for (var i = 0; i < a.length; i++) if ((m = /^name\s*:\s*(.{1,40})$/i.exec(a[i].f || ''))) { n = m[1].trim(); break; } }
    return n || ((S.style || 'jarvis') === 'jarvis' ? 'sir' : '');
  }
  function nameTail() { var n = addrName(); return n ? ', ' + n : ''; }

  function unitSeconds(n, u) {
    n = parseFloat(n);
    if (/^h/.test(u)) return n * 3600;
    if (/^m/.test(u)) return n * 60;
    return n;
  }

  function fmtDictation(x) {
    var o = x;
    o = o.replace(/\s*\bnew paragraph\b[.,]?\s*/gi, '\n\n').replace(/\s*\b(?:new line|next line)\b[.,]?\s*/gi, '\n')
      .replace(/\s*\bfull stop\b/gi, '.').replace(/\s*\bcomma\b/gi, ',').replace(/\s*\bquestion mark\b/gi, '?')
      .replace(/\s*\bexclamation (?:mark|point)\b/gi, '!').replace(/\s*\bcolon\b/gi, ':').replace(/\s*\bsemicolon\b/gi, ';');
    if (o !== x || x === x.toLowerCase()) {
      o = o.replace(/(^|[.!?]\s+|\n)([a-z])/g, function (_, a, c) { return a + c.toUpperCase(); });
    }
    return o.replace(/[ \t]+\n/g, '\n').replace(/([,.;:!?])(?=[A-Za-z])/g, '$1 ');
  }

  /* hands-free call mode (floating ball) */
  var callMode = false, callErrors = 0, lastHeardAt = 0;
  function callRelisten(ms) {
    if (B && B.relisten) B.relisten(ms); else setTimeout(function () { if (callMode && state === 'idle') startListening(); }, ms);
  }
  function setCall(on) { callMode = !!on; callErrors = 0; lastHeardAt = Date.now(); try { B && B.ballCall && B.ballCall(!!on); } catch (e) { /* */ } }
  function endCall() { if (!callMode) return; setCall(false); stopSpeakingNow(); try { B && B.stopListening(); } catch (e) { /* */ } if (state === 'listening') setState('idle'); }

  /* tappable links in chat bubbles */
  var URL_RE = /((?:https?:\/\/|www\.)[^\s<>"'\]]+|(?<![@\w.\/-])[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|net|io|app|dev|ai|co|me|edu|gov|bd|info|tv|ly|xyz)(?:\/[^\s<>"'\]]*)?(?![\w@-]))/gi;
  function linkify(node, text) {
    node.textContent = '';
    var last = 0, m;
    URL_RE.lastIndex = 0;
    while ((m = URL_RE.exec(text)) !== null) {
      var url = m[1].replace(/[.,;:!?)\]}]+$/, '');
      if (!url) { URL_RE.lastIndex = m.index + 1; continue; }
      node.appendChild(document.createTextNode(text.slice(last, m.index)));
      var a = document.createElement('a'); a.className = 'lnk'; a.textContent = url; a.setAttribute('data-url', url);
      node.appendChild(a);
      last = m.index + url.length; URL_RE.lastIndex = last;
    }
    node.appendChild(document.createTextNode(text.slice(last)));
  }
  function openLink(u) {
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    if (B) { try { B.openUrl(u); } catch (e) { /* */ } } else window.open(u, '_blank');
  }

  /* ------------------------------------------------------------------ lists (shopping, to-do ...) and password skill, all kept on this device */
  function listName(x) { x = (x || '').trim().toLowerCase(); return x && x !== 'my' && x !== 'the' ? x : 'shopping'; }
  function listsGet() { try { var o = JSON.parse(store.get('lists') || '{}'); return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {}; } catch (e) { return {}; } }
  function listsSet(o) { store.set('lists', JSON.stringify(o)); }
  function listGet(n) { var a = listsGet()[n]; return Array.isArray(a) ? a : []; }
  function listAdd(n, item) { var o = listsGet(), a = Array.isArray(o[n]) ? o[n] : []; item = String(item).slice(0, 80); if (item && a.map(function (x) { return x.toLowerCase(); }).indexOf(item.toLowerCase()) < 0) a.push(item); o[n] = a.slice(-100); listsSet(o); }
  function listRemove(n, item) {
    var o = listsGet(), a = Array.isArray(o[n]) ? o[n] : [], q = String(item).toLowerCase().trim(), i = -1;
    a.forEach(function (x, k) { if (i < 0 && x.toLowerCase() === q) i = k; });
    if (i < 0) a.forEach(function (x, k) { if (i < 0 && x.toLowerCase().indexOf(q) >= 0) i = k; });
    if (i < 0) return '';
    var g = a.splice(i, 1)[0]; o[n] = a; listsSet(o); return g;
  }
  function listClear(n) { var o = listsGet(); delete o[n]; listsSet(o); }
  function makePassword(len) {
    var cs = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?', out = '', buf = new Uint32Array(len);
    try { crypto.getRandomValues(buf); } catch (e) { for (var i = 0; i < len; i++) buf[i] = Math.floor(Math.random() * 4294967295); }
    for (var k = 0; k < len; k++) out += cs.charAt(buf[k] % cs.length);
    return out;
  }

  /* ------------------------------------------------------------------ name: Jarvis only remembers what to call you ("my name is ...") */
  function learnedGet() { return []; }
  function learnedAdd(label, val) { if (label === 'Name' && val) { S.name = String(val).slice(0, 40); save(); return true; } return false; }
  function learnFrom(text) {
    if (!text || text.length > 120 || /[?]\s*$/.test(text) || S.name) return;
    var m = text.match(/\b(?:my name is|call me|you can call me) ([A-Za-z][\w' -]{1,30}?)(?:[.,!]|\s+and\b|\s*$)/i);
    if (m) learnedAdd('Name', m[1].replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); }));
  }
  function learnedText() { return ''; }

  /* ------------------------------------------------------------------ memory: facts the user asked Jarvis to remember (stored encrypted on the phone) */
  function memGet() { try { var a = JSON.parse(store.get('mem') || '[]'); return Array.isArray(a) ? a.filter(function (x) { return x && typeof x.f === 'string'; }) : []; } catch (e) { return []; } }
  function memSet(a) { store.set('mem', JSON.stringify(a.slice(-100))); }
  var MEM_STOP = { the: 1, a: 1, an: 1, is: 1, are: 1, was: 1, what: 1, whats: 1, where: 1, when: 1, who: 1, my: 1, me: 1, of: 1, to: 1, at: 1, in: 1, on: 1, and: 1, do: 1, you: 1, about: 1, tell: 1, remember: 1, recall: 1, did: 1, i: 1, your: 1 };
  function memTokens(x) {
    return String(x).toLowerCase().replace(/['’]s\b/g, '').replace(/[^a-z0-9ঀ-৿ऀ-ॿ ]+/g, ' ').split(/\s+/).filter(function (w) { return w && !MEM_STOP[w]; });
  }
  function memFind(q) {
    var qt = memTokens(q); if (!qt.length) return [];
    var out = [];
    memGet().forEach(function (m) {
      var ft = memTokens(m.f), hit = 0;
      qt.forEach(function (w) { if (ft.indexOf(w) >= 0) hit++; });
      if (hit / qt.length >= 0.5) out.push({ m: m, score: hit / qt.length });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out.map(function (o) { return o.m; });
  }
  function memAdd(fact) {
    fact = String(fact).replace(/\s+/g, ' ').trim().slice(0, 240);
    if (!fact) return false;
    var a = memGet(), key = fact.toLowerCase();
    a = a.filter(function (m) { return m.f.toLowerCase() !== key; });
    a.push({ f: fact, t: Date.now() }); memSet(a); return true;
  }
  function memText() { return memGet().slice(-40).map(function (m) { return '- ' + m.f; }).join('\n').slice(0, 1800); }
  function memVoice(f) { return f.replace(/\bmy\b/gi, 'your').replace(/\bI am\b/gi, 'you are').replace(/\bI'm\b/gi, 'you are'); }
  var memP = null;
  function openMemory() {
    if (!memP) memP = makePanel('memp', 'MEMORY');
    var body = memP.body; body.innerHTML = '';
    var list = el('div'); body.appendChild(list);
    function render() {
      list.innerHTML = ''; var all = memGet();
      if (!all.length) { list.appendChild(el('div', 'empty-note', 'Nothing remembered yet. Say “remember my gym is at 6” or “remember that my mom’s number is 017…”.')); return; }
      all.slice().reverse().forEach(function (m) {
        var row = el('div', 'hrow j'), mid = el('div', 'tx'); mid.style.flex = '1';
        mid.innerHTML = '<div class="w">' + esc(new Date(m.t).toLocaleDateString([], { day: 'numeric', month: 'short' }).toUpperCase()) + '</div>';
        mid.appendChild(document.createTextNode(m.f)); row.appendChild(mid);
        var x = el('button', 'x', '✕'); x.setAttribute('aria-label', 'Forget');
        x.addEventListener('click', function () { memSet(memGet().filter(function (q) { return q.t !== m.t || q.f !== m.f; })); haptic(); render(); });
        row.appendChild(x); list.appendChild(row);
      });
      var clr = el('button', 'btn danger', 'FORGET EVERYTHING'); clr.style.marginTop = '12px';
      clr.addEventListener('click', function () {
        if (!clr.getAttribute('data-sure')) { clr.setAttribute('data-sure', '1'); clr.textContent = 'TAP AGAIN TO CONFIRM'; setTimeout(function () { clr.removeAttribute('data-sure'); clr.textContent = 'FORGET EVERYTHING'; }, 3500); return; }
        memSet([]); render();
      });
      list.appendChild(clr);
    }
    render(); memP.open();
  }

  /* ------------------------------------------------------------------ yes / no confirmation before risky actions */
  var pendingConfirm = null;
  function parseYN(t) {
    t = norm(t);
    if (/^(?:yes|yeah|yep|yup|sure|ok|okay|confirm|confirmed|do it|go ahead|go on|proceed|affirmative|please do|haan|han|ji|hya|ha)\b/.test(t)) return true;
    if (/^(?:no|nope|nah|cancel|stop|don'?t|do not|negative|never ?mind|abort|nahi|na|not now)\b/.test(t)) return false;
    return null;
  }
  function clearConfirm(silent) {
    if (!pendingConfirm) return;
    clearTimeout(pendingConfirm.timer);
    if (pendingConfirm.box && pendingConfirm.box.parentNode) pendingConfirm.box.remove();
    var pc = pendingConfirm; pendingConfirm = null;
    if (!silent && pc.timedOut) addMsg('act', '✕ Cancelled (no answer)', true);
  }
  function askConfirm(question, onYes) {
    clearConfirm(true);
    var box = el('div', 'msg act'); box.style.cssText = 'display:flex;flex-direction:column;gap:8px';
    box.appendChild(el('div', '', esc(question)));
    var row = el('div', 'row'); row.style.margin = '0';
    var yes = el('button', 'btn pri', 'YES'), no = el('button', 'btn', 'NO');
    var pc = { box: box, yes: onYes, timer: 0, timedOut: false };
    function resolve(go) {
      if (pendingConfirm !== pc) return;
      clearConfirm(true);
      if (go) onYes(); else { addMsg('act', '✕ Cancelled', true); respond('Cancelled, ' + addrName() + '.'); }
    }
    pc.resolve = resolve;
    yes.addEventListener('click', function () { resolve(true); }); no.addEventListener('click', function () { resolve(false); });
    row.appendChild(yes); row.appendChild(no); box.appendChild(row); logEl.appendChild(box); logEl.scrollTop = logEl.scrollHeight;
    pc.timer = setTimeout(function () { if (pendingConfirm === pc) { pc.timedOut = true; clearConfirm(false); setState('idle'); } }, 25000);
    pendingConfirm = pc;
    var spoken = question.replace(/[“”"]/g, '') + ' Say yes or no.';
    addMsg('j', question + ' Say yes or no.'); history.push({ role: 'assistant', content: question }); saveHistory();
    speakText(spoken); if (state !== 'speaking') setState('idle');
  }
  var EMERGENCY = /^(?:999|911|112|000|100|101|102|108|109|15|16|17|18|110|119|120|122|123|190|191|192|193|194|199)$/;
  function needsConfirm(li) {
    if (li.confirmed) return false;
    if (POWER[li.type]) return true;
    if (S.confirmRisky === false) return false;
    if (li.type === 'sms') return true;
    if (li.type === 'call') return EMERGENCY.test((li.arg || '').replace(/[\s-]/g, '')) || !!S.confirmCalls;
    return false;
  }
  function confirmQuestion(li) {
    if (POWER[li.type]) return 'Are you sure you want me to ' + POWER[li.type] + ' the PC?';
    var who = li.arg || 'that number';
    if (li.type === 'sms') return 'Send this message to ' + who + (li.arg2 ? ': “' + li.arg2.slice(0, 120) + '”' : '') + '?';
    if (EMERGENCY.test(who.replace(/[\s-]/g, ''))) return 'Call the emergency number ' + who + '?';
    return 'Call ' + who + '?';
  }

  /* ------------------------------------------------------------------ offline mode */
  var OFFLINE_OK = 'open apps, call and text, set alarms and timers, reminders and notes, battery, storage and memory status, system graphs, unit conversion, calculator, time and date, flashlight, memory (“remember…”), and typing text you dictate';
  function shutdownSeq() {
    if (document.getElementById('shut')) return;
    var o = el('div', ''); o.id = 'shut';
    o.innerHTML = '<svg class="boot-rings" viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="92" class="r1"/><circle cx="100" cy="100" r="76" class="r2"/><circle cx="100" cy="100" r="58" class="r3"/><circle cx="100" cy="100" r="14" class="core"/></svg><div class="shut-t">POWERING DOWN</div><div class="shut-s">SYSTEMS OFFLINE</div>';
    document.body.appendChild(o);
    requestAnimationFrame(function () { o.classList.add('go'); });
    setTimeout(function () { try { B && B.minimize && B.minimize(); } catch (e) { /* ignore */ } }, 2300);
    setTimeout(function () { o.classList.add('off'); }, 2500);
    setTimeout(function () { o.remove(); }, 3200);
  }
  function offlineText() { return 'There is no internet right now, ' + addrName() + '. Chatting with the AI and weather need a connection, but I can still ' + OFFLINE_OK + '.'; }

  /* ------------------------------------------------------------------ routines: one phrase runs a list of your own commands */
  function rtGet() { try { var a = JSON.parse(store.get('routines') || '[]'); return Array.isArray(a) ? a.filter(function (r) { return r && r.n && Array.isArray(r.c); }) : []; } catch (e) { return []; } }
  function rtSet(a) { store.set('routines', JSON.stringify(a.slice(0, 30))); }
  function rtFind(t) {
    var m = t.match(/^(?:run|start|activate|do|begin|play)(?: my| the)? (.+?)(?: routine| mode)?$/);
    var name = m ? m[1] : t;
    var all = rtGet();
    for (var i = 0; i < all.length; i++) if (norm(all[i].n) === name || norm(all[i].n) === t) return all[i];
    return null;
  }
  var RT_SKIP = { call: 1, sms: 1, type: 1, typein: 1, callanswer: 1, callreject: 1 };
  function runRoutine(r) {
    var cmds = r.c.slice(0, 12), i = 0, done = 0, skipped = [];
    addMsg('act', '▶ Routine: ' + r.n, true);
    setState('thinking');
    (function next() {
      if (i >= cmds.length) {
        var msg = 'Routine ' + r.n + ' complete, ' + addrName() + '.' + (skipped.length ? ' I skipped ' + skipped.join(', ') + ' for safety.' : '');
        respond(msg); return;
      }
      var c = cmds[i++], li = localIntent(c);
      if (li && li.kind === 'action' && !RT_SKIP[li.type]) {
        var res = doAction(li.type, li.arg, li.arg2); addMsg('act', (res.ok ? '✓ ' : '✕ ') + (res.msg || c), true); if (res.ok) done++;
      } else if (li && li.kind === 'ui' && !li.noHistory) { try { li.fn(); done++; addMsg('act', '✓ ' + c, true); } catch (e) { /* ignore */ }
      } else if (li && li.kind === 'action') skipped.push(c);
      else addMsg('act', '✕ Not a phone command: ' + c, true);
      setTimeout(next, 900);
    })();
  }
  var rtP = null;
  function openRoutines() {
    if (!rtP) rtP = makePanel('rtp', 'ROUTINES');
    var body = rtP.body; body.innerHTML = '';
    body.appendChild(el('p', 'hint', 'A routine runs several commands with one phrase. Example: name “good night”, commands “volume down”, “flashlight off”, “set an alarm for 7 am”. Say the name (or “run good night”) to start it. Calls and messages are never run from routines.'));
    var list = el('div'); body.appendChild(list);
    var name = el('input', 'srch'); name.placeholder = 'Routine name, e.g. leaving home'; name.autocomplete = 'off';
    var cmds = el('textarea', 'srch'); cmds.placeholder = 'One command per line'; cmds.rows = 5; cmds.style.resize = 'vertical';
    var add = el('button', 'btn pri', 'SAVE ROUTINE'); add.style.width = '100%';
    function render() {
      list.innerHTML = ''; var all = rtGet();
      if (!all.length) list.appendChild(el('div', 'empty-note', 'No routines yet. Create one below.'));
      all.forEach(function (r, idx) {
        var row = el('div', 'hrow j'), mid = el('div', 'tx'); mid.style.flex = '1';
        mid.innerHTML = '<div class="w">' + esc(r.n.toUpperCase()) + '</div>'; mid.appendChild(document.createTextNode(r.c.join(' · '))); row.appendChild(mid);
        var run = el('button', '', '▶'); run.setAttribute('aria-label', 'Run'); run.addEventListener('click', function () { rtP.close(); if (settingsOpen) closeSettings(); runRoutine(r); });
        var x = el('button', 'x', '✕'); x.setAttribute('aria-label', 'Delete'); x.addEventListener('click', function () { var a2 = rtGet(); a2.splice(idx, 1); rtSet(a2); haptic(); render(); });
        row.appendChild(run); row.appendChild(x); list.appendChild(row);
      });
    }
    add.addEventListener('click', function () {
      var n = name.value.trim().slice(0, 40), c = cmds.value.split('\n').map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 12);
      if (!n || !c.length) { toast('Give it a name and at least one command'); return; }
      var a = rtGet().filter(function (r) { return norm(r.n) !== norm(n); }); a.unshift({ n: n, c: c }); rtSet(a);
      name.value = ''; cmds.value = ''; haptic(); render(); toast('Routine saved');
    });
    var wrap = el('div'); wrap.style.marginTop = '14px';
    wrap.appendChild(name); wrap.appendChild(cmds); wrap.appendChild(add); body.appendChild(wrap);
    render(); rtP.open();
  }

  var FB_RULES = JSON.stringify({ rules: { '.read': false, '.write': false, jarvis: { $room: { '.read': true, '.write': true, inbox: { $box: { $msg: { '.validate': "newData.hasChildren(['v', 'n', 'c']) && newData.child('c').val().length < 70000" } } } } } } }, null, 2);
  // device link details travel inside the same passphrase-encrypted backup as the keys
  function linkBackup() {
    try {
      var st = linkState(); if (!st.paired || !B || !B.linkCode) return null;
      var c = JSON.parse(B.linkCode()); if (!c.ok) return null;
      return { code: c.code, on: !!st.enabled, ctl: !!st.ctl, input: !!st.input, danger: !!st.danger, mac: store.get('pcmac') || '' };
    } catch (e) { return null; }
  }
  function linkRestore(l) {
    try {
      if (!l || typeof l.code !== 'string' || !B || !B.linkPair) return;
      if (l.mac) store.set('pcmac', l.mac);
      var r = JSON.parse(B.linkPair(l.code)); if (!r.ok) return;
      B.linkSet(JSON.stringify({ enabled: !!l.on, ctl: l.ctl !== false, input: !!l.input, danger: !!l.danger }));
    } catch (e) { /* ignore */ }
  }
  function copyTxt(t) {
    try { if (B && B.copyText) { B.copyText(t); toast('Copied'); return; } } catch (e) { /* fall through */ }
    try { navigator.clipboard.writeText(t).then(function () { toast('Copied'); }, function () { toast('Press and hold to copy'); }); } catch (e) { toast('Press and hold to copy'); }
  }

  /* ------------------------------------------------------------------ device link: run a command on the other device */
  var linkOn = false, linkWait = {};
  function linkState() { try { return JSON.parse((B && B.linkState && B.linkState()) || '{}'); } catch (e) { return {}; } }
  /* ---- link health (v1.23): friendly errors, command log, online light, self-test, diagnostics ---- */
  function jparse(x) { try { return JSON.parse(x); } catch (e) { return {}; } }
  function linkDiag() { try { return (B && B.linkDiag) ? jparse(B.linkDiag()) : {}; } catch (e) { return {}; } }
  var OTHER = PC ? 'phone' : 'PC';
  // Turns the raw link failure into a sentence that says what to do about it.
  function linkFriendly(msg) {
    var m = String(msg || ''), d = linkDiag();
    var http = (m.match(/\((-?\d{1,3})\)/) || [])[1];
    if (/^No answer/.test(m)) {
      if (d.connected === false) return 'This ' + (PC ? 'PC' : 'phone') + ' is not connected to the link database right now' + (d.lastErr ? ' (' + String(d.lastErr).slice(0, 70) + ')' : '') + '. Check the internet connection and that the Firebase rules were published.';
      if (d.skewAgoS >= 0 && d.skewAgoS < 900 && Math.abs(d.skewS) >= 100) return 'The clocks on your phone and PC differ by about ' + Math.round(Math.abs(d.skewS) / 60) + ' minutes, so the messages are rejected. Set date and time to automatic on both.';
      return 'Your ' + OTHER + ' did not answer. It may be off, asleep or offline, or Jarvis is not running there, or the link is switched off on it.' + (PC ? '' : ' If it is asleep, say “wake my PC”.');
    }
    if (/Database write failed|Could not reach the link database/.test(m)) {
      if (http === '401' || http === '403') return 'The database refused the message (permission denied). Publish the Firebase rules again: Settings → Device Link shows them with a copy button.';
      if (http === '404') return 'The database address looks wrong. Check it in Settings → Device Link.';
      if (http === '-1' || /Unable to resolve|timed out|Network|Failed to connect|UnknownHost/i.test(m)) return 'There is no internet connection to the link database.';
      return 'The link database could not be reached. Check the internet connection.';
    }
    if (/device link is not running/i.test(m)) return 'The device link is switched off. Turn it on in Settings → Device Link.';
    return m;
  }
  var LOGKEY = 'linklog', LOGMASK = { type: 1, sms: 1, clipset: 1, notify: 1, call: 1 };
  function lkGet() { try { var a = JSON.parse(store.get(LOGKEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function lkAdd(e) { try { var a = lkGet(); a.push(e); if (a.length > 100) a = a.slice(-100); store.set(LOGKEY, JSON.stringify(a)); } catch (x) { /* ignore */ } }
  function logArg(type, arg) { var a = String(arg || ''); return LOGMASK[type] ? (a ? '(' + a.length + ' characters)' : '') : a.slice(0, 50); }
  var pcOnline = null;
  function noteOnline(v) { if (pcOnline !== v) { pcOnline = v; updatePcChip(); } }
  function updatePcChip() {
    var c = document.getElementById('pc-chip'); if (!c) return;
    var st = linkState();
    if (!st.paired || !st.enabled) { c.style.display = 'none'; return; }
    c.style.display = '';
    c.className = 'chip chip-btn pcc ' + (pcOnline === true ? 'on' : pcOnline === false ? 'off' : 'chk');
    c.innerHTML = '<i></i>' + (PC ? 'PHONE' : 'PC');
    c.title = 'Your ' + OTHER + ' is ' + (pcOnline === true ? 'online' : pcOnline === false ? 'not answering' : 'being checked') + ' — tap to check now';
  }
  var pingBusy = false, pingQ = [];
  function pcPing(cb) {
    if (!B || !B.linkPing) { if (cb) cb({ ok: false, msg: 'The device link needs the latest version of Jarvis.' }); return; }
    if (pingBusy) { if (cb) pingQ.push(cb); return; }
    pingBusy = true; if (cb) pingQ.push(cb);
    var id; try { id = B.linkPing(); } catch (e) { pingBusy = false; pingQ = []; if (cb) cb({ ok: false, msg: 'The device link failed to start.' }); return; }
    var done = false;
    function fin(d) {
      if (done) return; done = true; pingBusy = false;
      if (d.ok) noteOnline(true); else if (/^No answer/.test(d.msg || '')) noteOnline(linkDiag().connected === false ? null : false); else noteOnline(null);
      var res = { ok: !!d.ok, msg: d.ok ? d.msg : linkFriendly(d.msg) }, q = pingQ; pingQ = [];
      q.forEach(function (f) { try { f(res); } catch (e) { /* ignore */ } });
    }
    linkWait[id] = fin;
    setTimeout(function () { if (!done) { delete linkWait[id]; fin({ ok: false, msg: 'No answer — timed out' }); } }, 20000);
  }
  function watchPc() {
    function tick() {
      if (document.hidden) return;
      var st = linkState();
      if (!st.paired || !st.enabled) { pcOnline = null; updatePcChip(); return; }
      pcPing();
    }
    setInterval(tick, PC ? 180000 : 60000); setTimeout(tick, 2500); updatePcChip();   // the PC checks the phone less often (every ping is 3-4 network requests)
    document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(tick, 400); });
    var c = document.getElementById('pc-chip');
    if (c) c.addEventListener('click', function () { toast('Checking your ' + OTHER + '…', 1600); pcPing(function (r) { toast(r.ok ? 'Your ' + OTHER + ' is online ✓' : r.msg, 5200); }); });
  }
  function linkSend(type, arg, arg2, cb) {
    var id; try { id = B.linkSend(type, arg || '', arg2 || ''); } catch (e) { cb({ ok: false, msg: 'The device link failed to start.' }); return; }
    var done = false, t0 = Date.now();
    function fin(d) {
      if (done) return; done = true;
      var raw = String(d.msg || ''), msg = d.ok ? raw : linkFriendly(raw);
      lkAdd({ t: t0, d: 'out', ty: type, a: logArg(type, arg), ok: !!d.ok, m: msg.slice(0, 160), ms: Date.now() - t0 });
      if (d.ok) noteOnline(true);
      if (!d.ok && /^No answer/.test(raw) && linkDiag().connected !== false && !fin.noPing) {
        // The command got no reply in time. Before calling the other device offline, ask it a quick question: slow actions on an older PC
        // (starting a program, searching, driving a window) often finish after the wait ran out.
        fin.noPing = true;
        pcPing(function (pr) {
          if (pr && pr.ok) { noteOnline(true); msg = 'Your ' + OTHER + ' is online, but this took longer than expected. It may still be working on it. Check it, or ask again in a moment.'; }
          else noteOnline(false);
          cb({ ok: false, msg: msg, raw: raw });
        });
        return;
      }
      cb({ ok: !!d.ok, msg: msg, raw: raw });
    }
    linkWait[id] = fin;
    setTimeout(function () { if (!done) { delete linkWait[id]; fin({ ok: false, msg: 'No answer from your ' + (PC ? 'phone' : 'PC') + '.' }); } }, 65000);
  }
  function lkText() {
    var a = lkGet().slice(-40).reverse();
    if (!a.length) return 'No commands yet.';
    return a.map(function (e) { return (e.d === 'in' ? '↓ ' : '↑ ') + new Date(e.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + '  ' + e.ty + (e.a ? ' ' + e.a : '') + '  ' + (e.ok ? '✓' : '✕') + (e.m ? ' ' + e.m : ''); }).join('\n');
  }
  function buildDiag() {
    var st = linkState(), d = linkDiag(), info = {}, p = perms();
    try { info = jparse(B && B.appInfo ? B.appInfo() : '{}'); } catch (e) { /* ignore */ }
    var host = (st.dbUrl || '').replace(/^https:\/\//, '').replace(/^[^.]*/, '…');
    var L = ['JARVIS DIAGNOSTICS', 'Version: ' + (info.version || '?') + (PC ? ' (PC)' : ' (phone, Android ' + (info.sdk || '?') + ')'), 'Time: ' + new Date().toString(),
      'Link: paired=' + !!st.paired + ' on=' + !!st.enabled + ' connected=' + !!st.connected + ' database=' + (host || 'none'),
      'Switches: control=' + !!st.ctl + ' typing=' + !!st.input + ' power/calls=' + !!st.danger,
      'Other device: ' + (pcOnline === true ? 'online' : pcOnline === false ? 'not answering' : 'unknown'),
      'Connection: lastError=' + (d.lastErr || 'none') + ' lastHttp=' + (d.lastHttp == null ? '?' : d.lastHttp) + ' connectedAgoS=' + (d.connectedAgoS == null ? '?' : d.connectedAgoS) + ' clockSkewS=' + (d.skewAgoS >= 0 ? d.skewS : 'none seen'),
      'Permissions: mic=' + !!p.mic + ' call=' + !!p.call + ' contacts=' + !!p.contacts + ' typingControl=' + !!p.access,
      'Saved PC address: ' + (store.get('pcmac') ? 'yes' : 'no'), '', 'LAST SELF-TEST:', store.get('linktest') || 'not run yet', '', 'RECENT COMMANDS (newest first):', lkText(), '',
      '(No keys, pairing codes or typed text are included.)'];
    return L.join('\n');
  }
  function runSelfTest(box) {
    box.innerHTML = '';
    var out = [], bad = 0, warn = 0, stopped = false;
    function row(label) {
      var r = el('div', 'st-row chk'); var i = el('span', 'st-i', '…'), b = el('div', 'st-b'); var l = el('div', 'st-l', label), dt = el('div', 'st-d', ''); b.appendChild(l); b.appendChild(dt); r.appendChild(i); r.appendChild(b); box.appendChild(r);
      return function (lvl, txt) { r.className = 'st-row ' + lvl; i.textContent = lvl === 'ok' ? '✓' : lvl === 'warn' ? '!' : lvl === 'bad' ? '✕' : '–'; dt.textContent = txt || ''; if (lvl === 'bad') bad++; if (lvl === 'warn') warn++; out.push((lvl === 'ok' ? 'OK   ' : lvl === 'warn' ? 'WARN ' : lvl === 'bad' ? 'FAIL ' : 'SKIP ') + label + (txt ? ' — ' + txt : '')); };
    }
    var steps = [];
    function step(label, fn) { steps.push(function (next) { var set = row(label); if (stopped) { set('skip', 'skipped'); next(); return; } fn(set, next); }); }
    step('Link set up and switched on', function (set, next) { var st = linkState(); if (!st.paired) { set('bad', 'Not paired yet. Finish the setup above.'); stopped = true; } else if (!st.enabled) { set('bad', 'The link is switched off. Turn on “Link switched on”.'); stopped = true; } else set('ok', 'Paired with your ' + OTHER + '.'); next(); });
    step('Connected to the link database', function (set, next) { var d = linkDiag(); if (d.connected === false) { set('bad', linkFriendly('No answer') ); stopped = true; } else set('ok', 'Live connection is open.'); next(); });
    step('Your ' + OTHER + ' answers', function (set, next) { pcPing(function (r) { if (r.ok) set('ok', 'Answered.'); else { set('bad', r.msg); stopped = true; } next(); }); });
    step('Clocks agree', function (set, next) {
      var t0 = Date.now();
      linkSend(PC ? 'clock' : 'pcinfo', PC ? '' : 'time', '', function (r) {
        if (PC && !r.ok && /cannot do|do not know|unknown/i.test(r.msg || '')) { set('ok', 'Your phone is on an older version, so the clocks were not compared. Update the phone app.'); next(); return; }
        var m = String(r.raw || r.msg).match(/epoch (\d{10,})/);
        if (!r.ok || !m) { set('warn', r.ok ? 'Could not read the other clock.' : r.msg); next(); return; }
        var ot = +m[1]; if (ot < 1e11) ot *= 1000;                       // the phone answers in seconds, the PC in milliseconds
        var diff = Math.round((ot - (t0 + Date.now()) / 2) / 1000), a = Math.abs(diff);
        if (a > 100) set('bad', 'The clocks differ by about ' + Math.round(a / 60) + ' minutes — messages will be rejected. Set date and time to automatic on both devices.'); else if (a > 45) set('warn', 'The clocks differ by ' + a + ' seconds. Fine for now, but set time to automatic.'); else set('ok', 'Within ' + Math.max(a, 1) + ' second' + (a > 1 ? 's' : '') + '.');
        next();
      });
    });
    if (!PC) {
      step('PC status', function (set, next) { linkSend('pcinfo', 'status', '', function (r) { set(r.ok ? 'ok' : 'warn', r.msg); next(); }); });
      step('Typing, keys and mouse allowed on the PC', function (set, next) { linkSend('pckey', '', '', function (r) { if (/switched off/i.test(r.raw || r.msg)) set('warn', 'Switched off on the PC. Turn on “Allow typing and key presses” there if you want typing or the mouse.'); else if (!r.ok && /do not know|unknown/i.test(r.msg)) set('ok', 'Allowed.'); else set(r.ok ? 'ok' : 'warn', r.ok ? 'Allowed.' : r.msg); next(); }); });
      step('Movies, music and photos on the PC', function (set, next) { linkSend('medialist', '', 'movie', function (r) { set(r.ok ? 'ok' : 'warn', r.ok ? r.msg.split('.')[0] + '.' : r.msg); next(); }); });
      step('PC address saved for “wake my PC”', function (set, next) { if (store.get('pcmac')) set('ok', 'Saved: ' + store.get('pcmac')); else set('warn', 'Not saved yet. Use WAKE THE PC below while the PC is on.'); next(); });
      step('Phone permissions', function (set, next) { var p = perms(); var miss = []; if (!p.mic) miss.push('microphone'); if (!p.access) miss.push('typing control'); if (miss.length) set('warn', 'Missing: ' + miss.join(', ') + '. Some PC-to-phone commands need them.'); else set('ok', 'Microphone and typing control allowed.'); next(); });
    }
    var i = 0;
    (function go() {
      if (i >= steps.length) {
        var sum = el('div', 'st-sum ' + (bad ? 'bad' : warn ? 'warn' : 'ok'), bad ? bad + ' problem' + (bad > 1 ? 's' : '') + ' found — see the red lines.' : warn ? 'Working, with ' + warn + ' thing' + (warn > 1 ? 's' : '') + ' to look at.' : 'Everything works ✓');
        box.appendChild(sum);
        store.set('linktest', new Date().toLocaleString() + '\n' + out.join('\n'));
        return;
      }
      steps[i++](go);
    })();
  }

  /* ---- scheduled jobs, backup and remote touchpad (v1.24) ---- */
  var DOWS = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };
  var NUMS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty five': 45, sixty: 60 };
  var TIMERX = '(noon|midnight|\\d{1,2}(?::\\d{2})?\\s*(?:a\\.?\\s?m\\.?|p\\.?\\s?m\\.?)?)(?: o\\W?clock)?';
  function parseClock(x) {
    x = String(x || '').trim();
    if (x === 'noon') return { h: 12, m: 0 };
    if (x === 'midnight') return { h: 0, m: 0 };
    var m = x.match(/^(\d{1,2})(?::(\d{2}))?\s*(?:(a)|(p))?/);
    if (!m) return null;
    var h = +m[1], mi = m[2] ? +m[2] : 0; if (h > 24 || mi > 59) return null;
    var ap = /a\.?\s?m/.test(x) ? 'a' : /p\.?\s?m/.test(x) ? 'p' : '';
    if (ap === 'p' && h < 12) h += 12; else if (ap === 'a' && h === 12) h = 0;
    else if (!ap && h >= 1 && h <= 12) {            // "at 6": whichever 6 comes next
      var now = new Date(), best = null;
      [h % 12, h % 12 + 12].forEach(function (c) { var d = new Date(); d.setHours(c, mi, 0, 0); if (d <= now) d.setDate(d.getDate() + 1); if (!best || d < best.d) best = { d: d, h: c }; });
      h = best.h;
    }
    if (h === 24) h = 0;
    return { h: h, m: mi };
  }
  function parseWhen(t) {
    var m, w = null, rest = t;
    if ((m = t.match(new RegExp('\\bevery (day|night|morning|evening|weekday|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?: (?:at|around) ' + TIMERX + ')?')))) {
      var c = m[2] ? parseClock(m[2]) : ({ morning: { h: 8, m: 0 }, evening: { h: 18, m: 0 }, night: { h: 23, m: 0 } })[m[1]];
      if (!c) return null;
      w = /^(?:day|night|morning|evening)$/.test(m[1]) ? { k: 'daily', h: c.h, m: c.m } : { k: 'weekly', h: c.h, m: c.m, dow: m[1] === 'weekday' ? [1, 2, 3, 4, 5] : [DOWS[m[1]]] };
    } else if ((m = t.match(/\bin (\d{1,3}|an?|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty five|forty|sixty|half an?) ?(minutes?|mins?|hours?|hrs?)\b/))) {
      var n = /^half/.test(m[1]) ? 0.5 : (NUMS[m[1]] || parseInt(m[1], 10)), mins = Math.round(n * (/^h/.test(m[2]) ? 60 : 1));
      if (!(mins >= 1 && mins <= 1440)) return null;
      w = { k: 'in', min: mins };
    } else if ((m = t.match(new RegExp('\\b(?:tomorrow |tonight |today |this (?:morning|evening) )?at ' + TIMERX + '(?= |$)')))) {
      var c2 = parseClock(m[1]); if (!c2) return null;
      w = { k: 'once', h: c2.h, m: c2.m };
    }
    if (!w) return null;
    rest = t.replace(m[0], ' ').replace(/\s+/g, ' ').trim().replace(/^(?:and |then |to |please )+/, '').replace(/ (?:and|then|to|please)$/, '').trim();
    return { w: w, rest: rest };
  }
  function whenLabel(w) {
    var h12 = function (h, m) { return ((h % 12) || 12) + (m ? ':' + String(m).padStart(2, '0') : '') + (h < 12 ? ' AM' : ' PM'); };
    if (w.k === 'in') return 'in ' + (w.min >= 60 && w.min % 60 === 0 ? (w.min / 60) + ' hour' + (w.min > 60 ? 's' : '') : w.min + ' minute' + (w.min > 1 ? 's' : ''));
    if (w.k === 'once') return 'at ' + h12(w.h, w.m);
    if (w.k === 'daily') return 'every day at ' + h12(w.h, w.m);
    return 'every ' + (w.dow.length === 5 ? 'weekday' : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][w.dow[0]]) + ' at ' + h12(w.h, w.m);
  }
  var JOBTYPES = /^(?:lock|volume|media|open|screenshot|url|youtube|cancelshutdown|sleep|shutdown|restart|backup|playrandom|playfile|playany|ytplay|stopmedia|brightness|darkmode|openfolder|pclink|settingspage)$/;
  function schedIntent(t) {
    if (PC || !/\b(?:pc|computer|laptop)\b/.test(t) || !/\b(?:in|at|every)\b/.test(t)) return null;
    var pw = parseWhen(t); if (!pw || !pw.rest) return null;
    var inner = null, rest = pw.rest, rt = splitTarget(rest);
    if (rt) inner = rt.target === 'pc' ? remoteIntent(rt) : null;
    else inner = remoteIntent({ target: 'pc', rest: rest.replace(/^(?:tell|ask|have|make|let) (?:my |the )?(?:pc|computer|laptop)(?: to)? /, '') });
    if (!inner || inner.kind !== 'remote' || inner.target !== 'pc' || !JOBTYPES.test(inner.type)) return null;
    var spec = Object.assign({ type: inner.type, arg: inner.arg || '', arg2: inner.arg2 || '', label: (pw.rest.replace(/ (?:on|in|from) (?:my |the )?(?:pc|computer|laptop)$/, '').replace(/^(?:on|in) (?:my |the )?(?:pc|computer|laptop),? ?/, '')).slice(0, 60) }, pw.w);
    return { kind: 'remote', target: 'pc', type: 'jobadd', arg: JSON.stringify(spec), arg2: '', inner: { type: inner.type, arg: inner.arg, arg2: inner.arg2 }, whenText: whenLabel(pw.w) };
  }
  function backupIntent(t) {
    var m = t.match(/^(?:back ?up|backup) (?:my |the )?(documents|desktop|pictures|photos|music|videos|downloads)(?: folder)?(?: (?:on|from) (?:my |the )?(?:pc|computer|laptop))?(?: (?:to|onto|on) (?:my |the )?(?:drive |disk )?([a-z])(?: drive| disk)?)?$/);
    return m ? act('backup', m[1], m[2] || '') : null;
  }
  function jobMgmtIntent(t) {
    var PCW = '(?: on (?:my |the )?(?:pc|computer|laptop))?', m;
    if (/^(?:what(?:'s| is| are)|show|list|check)(?: me)?(?: all)?(?: my| the)? (?:scheduled|pc|computer) (?:jobs|tasks|schedule)$/.test(t.replace(new RegExp(PCW + '$'), '')) || /^what(?:'s| is) scheduled on (?:my |the )?(?:pc|computer|laptop)$/.test(t))
      return { kind: 'remote', target: 'pc', type: 'joblist', arg: '', arg2: '' };
    if ((m = t.replace(new RegExp(PCW + '$'), '').match(/^(?:cancel|delete|remove|clear)(?: (all))?(?: my| the)? (?:scheduled |pc )(?:jobs?|tasks?|schedule)(?: (?:number |#)?(\d{1,3}))?$/)))
      return { kind: 'remote', target: 'pc', type: 'jobdel', arg: m[2] || 'all', arg2: '' };
    return null;
  }
  /* ---- remote touchpad: phone screen as the PC's mouse and keyboard ---- */
  var padP = null, padDrag = false;
  function openTouchpad() {
    var st = linkState();
    if (PC || !B || !B.linkState) { respond('The remote touchpad is part of the phone app, ' + addrName() + '.'); return; }
    if (!st.paired || !st.enabled) { respond('The device link is not set up yet, ' + addrName() + '. Open Settings, then Device Link.'); return; }
    if (!padP) buildTouchpad();
    padP.open();
  }
  function buildTouchpad() {
    padP = makePanel('padp', 'REMOTE TOUCHPAD');
    var body = padP.body;
    var note = el('div', 'dl-note', 'Moves your PC’s mouse over the internet, so expect a short delay. Needs “Allow typing and key presses” on in Jarvis on the PC.'); body.appendChild(note);
    var stat = el('div', 'pad-stat', ''); body.appendChild(stat);
    function say(msg, bad) { stat.textContent = msg || ''; stat.className = 'pad-stat' + (bad ? ' bad' : ''); }
    function fire(a, d) { if (B && B.linkFire) B.linkFire('mouse', a, d || ''); }
    function send(a, d, okmsg) { linkSend('mouse', a, d || '', function (r) { say(r.ok ? (okmsg || (r.msg && r.msg !== 'ok' ? r.msg : '')) : r.msg, !r.ok); }); }
    var pad = el('div', 'pad'); pad.id = 'pad-area'; pad.appendChild(el('span', '', 'Drag to move · tap = click · hold = right-click · two fingers = scroll'));
    body.appendChild(pad);
    // --- gestures
    var g = { x: 0, y: 0, t0: 0, moved: 0, last: 0, fingers: 0, bx: 0, by: 0, fx: 0, fy: 0, sy: 0, sacc: 0, lp: null, longDone: false, flush: null };
    function flushMove() {
      var dx = Math.round(g.bx), dy = Math.round(g.by);
      if (dx || dy) { fire('move', dx + ',' + dy); g.bx -= dx; g.by -= dy; }
      var n = Math.trunc(g.sacc); if (n) { fire('scroll', String(n)); g.sacc -= n; }
    }
    function startFlush() { if (!g.flush) g.flush = setInterval(flushMove, 70); }
    function stopFlush() { if (g.flush) { clearInterval(g.flush); g.flush = null; } flushMove(); }
    pad.addEventListener('touchstart', function (e) {
      e.preventDefault(); g.fingers = e.touches.length;
      if (g.fingers === 1) { g.x = e.touches[0].clientX; g.y = e.touches[0].clientY; g.t0 = Date.now(); g.moved = 0; g.last = g.t0; g.longDone = false; g.bx = 0; g.by = 0;
        clearTimeout(g.lp); g.lp = setTimeout(function () { if (g.fingers === 1 && g.moved < 10) { g.longDone = true; haptic(); fire('click', 'r'); } }, 550); }
      else if (g.fingers === 2) { clearTimeout(g.lp); g.longDone = true; g.sy = (e.touches[0].clientY + e.touches[1].clientY) / 2; }
      startFlush();
    }, { passive: false });
    pad.addEventListener('touchmove', function (e) {
      e.preventDefault();
      if (e.touches.length >= 2) { var y = (e.touches[0].clientY + e.touches[1].clientY) / 2; g.sacc += -(y - g.sy) / 12; g.sy = y; return; }
      var x = e.touches[0].clientX, y1 = e.touches[0].clientY, now = Date.now(), dx = x - g.x, dy = y1 - g.y, dt = Math.max(1, now - g.last);
      g.moved += Math.abs(dx) + Math.abs(dy); g.x = x; g.y = y1; g.last = now;
      var v = Math.sqrt(dx * dx + dy * dy) / dt, gain = 1.3 + Math.min(2.4, v * 1.6);
      g.bx += dx * gain; g.by += dy * gain;
    }, { passive: false });
    function endTouch(e) {
      e.preventDefault(); var left = e.touches.length;
      if (g.fingers === 1 && left === 0) { clearTimeout(g.lp); if (!g.longDone && g.moved < 10 && Date.now() - g.t0 < 260) { stopFlush(); fire('click', 'l'); haptic(); } }
      g.fingers = left; if (left === 0) stopFlush();
    }
    pad.addEventListener('touchend', endTouch, { passive: false });
    pad.addEventListener('touchcancel', endTouch, { passive: false });
    // --- buttons
    function row(items) {
      var r = el('div', 'pad-row');
      items.forEach(function (it) { var b = el('button', 'btn', it[0]); b.addEventListener('click', function () { haptic(); it[1](b); }); r.appendChild(b); });
      body.appendChild(r); return r;
    }
    row([['LEFT', function () { send('click', 'l', 'Click.'); }], ['DOUBLE', function () { send('click', 'd', 'Double click.'); }], ['RIGHT', function () { send('click', 'r', 'Right click.'); }],
      ['DRAG: OFF', function (b) { padDrag = !padDrag; send(padDrag ? 'down' : 'up', '', padDrag ? 'Holding the left button — move, then tap again to release.' : 'Released.'); b.textContent = padDrag ? 'DRAG: ON' : 'DRAG: OFF'; b.classList.toggle('pri', padDrag); }]]);
    var keys = [['ESC', 'esc'], ['TAB', 'tab'], ['ENTER', 'enter'], ['⌫', 'backspace'], ['DEL', 'delete'], ['←', 'left'], ['↑', 'up'], ['↓', 'down'], ['→', 'right'], ['SPACE', 'space'], ['WIN', 'win'], ['ALT+TAB', 'alttab'], ['F5', 'f5'], ['F11', 'f11'], ['HOME', 'home'], ['END', 'end'], ['PG↑', 'pageup'], ['PG↓', 'pagedown']];
    body.appendChild(el('div', 'dl-note', 'Keys'));
    row(keys.map(function (k) { return [k[0], function () { send('key', k[1]); }]; })).classList.add('wrap');
    // --- shortcuts: tick modifier keys, type a key, send (for example Ctrl + Shift + Alt + T), or tap a ready-made one
    body.appendChild(el('div', 'dl-note', 'Shortcuts: tick the modifier keys, type a key, then send. Example: CTRL + SHIFT + ALT + T.'));
    var padMods = { ctrl: false, shift: false, alt: false, win: false }, modBtns = {};
    var mr = row([['CTRL +', function (b) { togMod('ctrl', b); }], ['SHIFT +', function (b) { togMod('shift', b); }], ['ALT +', function (b) { togMod('alt', b); }], ['WIN +', function (b) { togMod('win', b); }]]);
    Array.prototype.forEach.call(mr.querySelectorAll('.btn'), function (b) { modBtns[b.textContent.toLowerCase().replace(/\s*\+$/, '')] = b; });
    function togMod(k, b) { padMods[k] = !padMods[k]; b.classList.toggle('pri', padMods[k]); }
    function clearMods() { Object.keys(padMods).forEach(function (k) { padMods[k] = false; if (modBtns[k]) modBtns[k].classList.remove('pri'); }); }
    var ki = el('input', 'srch'); ki.placeholder = 'Key: A-Z, 0-9, F1-F12, TAB, ESC, ENTER, DELETE, LEFT…'; ki.autocomplete = 'off'; ki.autocapitalize = 'off'; ki.spellcheck = false; ki.maxLength = 12; body.appendChild(ki);
    row([['SEND SHORTCUT', function () {
      var parts = []; ['ctrl', 'shift', 'alt', 'win'].forEach(function (k) { if (padMods[k]) parts.push(k); });
      var kv = ki.value.trim().toLowerCase().replace(/\s+/g, '');
      if (kv) parts.push(kv);
      if (!parts.length) { say('Tick a modifier and/or type a key first.', true); return; }
      send('combo', parts.join('+'), 'Sent ' + parts.join('+').toUpperCase().replace(/\+/g, ' + ') + '.');
    }], ['CLEAR', function () { clearMods(); ki.value = ''; say('', false); }]]);
    var PRE = [['COPY', 'ctrl+c'], ['PASTE', 'ctrl+v'], ['CUT', 'ctrl+x'], ['UNDO', 'ctrl+z'], ['ALL', 'ctrl+a'], ['NEW TAB', 'ctrl+t'], ['CLOSE TAB', 'ctrl+w'], ['REOPEN TAB', 'ctrl+shift+t'], 
      ['TASK MGR', 'ctrl+shift+esc'], ['ALT+F4', 'alt+f4'], ['DESKTOP', 'win+d'], ['LOCK', 'win+l'], ['SNIP', 'win+shift+s'], ['SNAP L', 'win+left'], ['SNAP R', 'win+right']];
    row(PRE.map(function (c) { return [c[0], function () { send('combo', c[1], c[0] + '.'); }]; })).classList.add('wrap');
    body.appendChild(el('div', 'dl-note', 'Media and volume'));
    row([['⏮', function () { send('key', 'prev'); }], ['⏯', function () { send('key', 'playpause'); }], ['⏭', function () { send('key', 'next'); }], ['VOL−', function () { send('key', 'voldown'); }], ['VOL+', function () { send('key', 'volup'); }], ['MUTE', function () { send('key', 'mute'); }]]);
    body.appendChild(el('div', 'dl-note', 'Type on the PC'));
    var ti = el('input', 'srch'); ti.placeholder = 'Text to type on the PC'; ti.autocomplete = 'off'; ti.spellcheck = false; body.appendChild(ti);
    row([['TYPE IT', function () { var v = ti.value; if (!v) { say('Write something first.', true); return; } linkSend('type', v, '', function (r) { say(r.ok ? 'Typed on the PC.' : r.msg, !r.ok); if (r.ok) ti.value = ''; }); }],
      ['TYPE + ENTER', function () { var v = ti.value; if (!v) { say('Write something first.', true); return; } linkSend('type', v, '', function (r) { if (!r.ok) { say(r.msg, true); return; } ti.value = ''; send('key', 'enter', 'Typed and pressed Enter.'); }); }]]);
    padP.root.addEventListener('transitionend', function () { if (!padP.isOpen) { stopFlush(); if (padDrag) { padDrag = false; fire('up'); var db = padP.body.querySelector('.pad-row .btn.pri'); if (db) { db.classList.remove('pri'); db.textContent = 'DRAG: OFF'; } } } });
  }

  /* ---- Send to PC, Wake the PC, Find my phone (v1.23) ---- */
  function shareToPc(text) {
    var st = linkState();
    if (PC) { respond('Sharing to the phone is not available here, ' + addrName() + '.'); return; }
    if (!st.paired || !st.enabled) { respond('The device link is not set up yet, ' + addrName() + '. Open Settings, then Device Link.'); return; }
    text = String(text || '').trim();
    if (!text) { respond('There is nothing to send, ' + addrName() + '. Copy some text or a link first.'); return; }
    var u = text.match(/https?:\/\/[^\s<>"]{3,1900}/i);
    addMsg('act', 'Sending to your PC…', true);
    runRemote({ kind: 'remote', target: 'pc', type: u ? 'pclink' : 'clipset', arg: u ? u[0] : text.slice(0, 5000), arg2: '' });
  }
  function macOf(x) { var m = String(x || '').match(/\b([0-9A-F]{2}(?:[:-][0-9A-F]{2}){5})\b/i); return m ? m[1].toUpperCase().replace(/-/g, ':') : ''; }
  function wakePcNow() {
    var mac = store.get('pcmac');
    if (!B || !B.wakePc) { respond('Waking the PC needs the Android app, ' + addrName() + '.'); return; }
    if (!mac) { respond('I need your PC’s network address first, ' + addrName() + '. Open Settings, Device Link, then Wake the PC, and tap Learn from PC while the PC is on.'); return; }
    var r = jparse(B.wakePc(mac)); if (!r.ok) respond(r.msg || 'I could not send the wake signal.');
  }
  var wakeTimer = null;
  function wakeWatch() {
    if (wakeTimer) return; var n = 0;
    wakeTimer = setInterval(function () {
      n++; pcPing(function (r) { if (r.ok) { clearInterval(wakeTimer); wakeTimer = null; toast('Your PC is awake ✓', 4200); } });
      if (n >= 6) { clearInterval(wakeTimer); wakeTimer = null; }
    }, 20000);
  }
  function linkExtraIntent(t) {
    var m;
    if (!PC) {
      var sj = schedIntent(t); if (sj) return sj;
      var jm = jobMgmtIntent(t); if (jm) return jm;
      var bk = backupIntent(t); if (bk) return { kind: 'remote', target: 'pc', type: 'backup', arg: bk.arg, arg2: bk.arg2 };
      if (/^(?:open|show|start|use|launch)(?: the| my)?(?: remote)? (?:touchpad|trackpad|mouse pad)$|^(?:control|use) (?:my )?(?:pc|computer|laptop)(?:'s)? mouse(?: from here)?$|^(?:use )?(?:my )?phone as (?:a |the )?(?:mouse|touchpad|trackpad)(?: for (?:my )?(?:pc|computer|laptop))?$|^(?:open|show) (?:the )?remote mouse$/.test(t))
        return { kind: 'ui', fn: openTouchpad, text: 'Opening the remote touchpad, ' + addrName() + '.', silent: true };
      if (/^(?:send|share|push|put|copy|move|beam)(?: it| this| that| the| my)?(?: link| url| text| clipboard| copied text| copied link| what i copied)?(?: (?:over )?(?:to|onto|on)) (?:my |the )?(?:pc|computer|laptop|desktop)(?: clipboard)?$/.test(t) || /^(?:send|share) (?:my |the )?clipboard$/.test(t))
        return { kind: 'ui', fn: function () { shareToPc(B && B.clipboardText ? B.clipboardText() : ''); }, noHistory: true };
      if (/^(?:get|bring|fetch|read|copy|show)(?: me)? (?:the |my )?(?:pc|computer|laptop)(?:'s| s)? clipboard(?: to (?:my )?phone)?$|^what(?:'s| is) on (?:the |my )?(?:pc|computer)(?:'s| s)? clipboard$/.test(t))
        return { kind: 'remote', target: 'pc', type: 'clipget', arg: '', arg2: '', copyBack: true };
      if (/^(?:wake|wake up|turn on|power on|boot|boot up|start up|switch on)(?: up)? (?:my |the )?(?:pc|computer|laptop|desktop)$/.test(t))
        return { kind: 'ui', fn: wakePcNow, noHistory: true };
      if (/^(?:find|ring|locate|where(?:'s| is)) (?:my |the )?phone$/.test(t))
        return { kind: 'reply', text: 'Your phone is the one listening, ' + addrName() + '. To ring it from your PC, say “find my phone” in Jarvis on the PC.' };
    }
    if (PC && (/^(?:find|ring|locate|call|where(?:'s| is)) (?:my |the )?phone$/.test(t) || /^(?:make|let) (?:my )?phone ring$/.test(t)))
      return { kind: 'remote', target: 'phone', type: 'findphone', arg: '', arg2: '' };
    if (/^(?:stop|cancel|silence|end) (?:the |my )?(?:phone )?(?:ring(?:ing)?|find(?:ing)? (?:my )?phone)$|^(?:i )?(?:found|got|have) (?:it|my phone|the phone)$|^found (?:it|my phone)$/.test(t))
      return PC ? { kind: 'remote', target: 'phone', type: 'stopring', arg: '', arg2: '' } : act('stopring', '', '', true);
    return null;
  }
  var POWER = { shutdown: 'shut down', restart: 'restart', sleep: 'put to sleep', logoff: 'sign out of', emptybin: 'empty the recycle bin on' };
  function splitTarget(t) {
    var m, tg = null, rest = null;
    var DEV = '(pc|computer|laptop|desktop|windows pc|windows|phone|mobile phone|mobile|android phone|android)';
    if ((m = t.match(new RegExp('^(?:on|in|at|using) (?:my |the |this )?' + DEV + '[ ,:]+(.+)$')))) { tg = m[1]; rest = m[2]; }
    else if ((m = t.match(new RegExp('^(?:tell|ask|have|make|let|get) (?:my |the |this )?' + DEV + '(?: to)? (.+)$')))) { tg = m[1]; rest = m[2]; }
    else if ((m = t.match(/^(lock|shut ?down|power off|turn off|restart|reboot|sleep|hibernate|sign out of|sign out|log out of|log out|log off|cancel (?:the )?shutdown|cancel (?:the )?restart) (?:my |the )?(pc|computer|laptop|desktop)$/))) { tg = m[2]; rest = m[1]; }
    else if ((m = t.match(/^(?:take (?:a )?)?screenshot(?: of)? (?:my |the )?(pc|computer|laptop|desktop)$/))) { tg = m[1]; rest = 'screenshot'; }
    else if ((m = t.match(new RegExp('^(.+?) (?:on|in|from) (?:my |the |this )?' + DEV + '$')))) { tg = m[2]; rest = m[1]; }
    if (!tg) return null;
    return { target: /^(pc|computer|laptop|desktop|windows)/.test(tg) ? 'pc' : 'phone', rest: rest };
  }
  // commands that only exist on a PC
  function pcIntent(t, remote) {
    var m;
    if (/^(?:lock)(?: the| my)?(?: pc| computer| laptop| screen| workstation)?$/.test(t)) return act('lock', '', '', true);
    if (/^(?:go to sleep|sleep(?: mode)?|put (?:the |my )?(?:pc|computer|laptop) to sleep|hibernate)$/.test(t)) return act('sleep');
    if (/^(?:shut ?down|power off|turn off)(?: the| my)?(?: pc| computer| laptop)?$/.test(t) && !/^turn off$/.test(t)) return act('shutdown');
    if (/^(?:restart|reboot)(?: the| my)?(?: pc| computer| laptop)?$/.test(t)) return act('restart');
    if (/^(?:cancel|abort|stop) (?:the )?(?:shutdown|restart|reboot)$/.test(t)) return act('cancelshutdown', '', '', true);
    if (/^(?:take (?:a )?|capture (?:a )?|grab (?:a )?)?screenshot$|^screen ?shot$/.test(t)) return act('screenshot');
    if (/^(?:show (?:the )?desktop|minimi[sz]e (?:all|everything))$/.test(t)) return act('key', 'home', '', true);
    if (/^(?:open|launch|start|show)(?: the)? (?:windows |file )?explorer$|^open (?:my )?files$/.test(t)) return act('open', 'file explorer');
    if (/^(?:open|launch|start|show)(?: the)? task manager$/.test(t)) return act('taskmgr');
    // ---- v1.33: playback keys, click by name, switch app, key combos (voice access style)
    if ((m = t.match(/^(?:skip|forward|fast forward|go forward|jump ahead|skip forward|move forward)(?: by)? (\d{1,3}) seconds?$/))) return act('ytkey', parseInt(m[1], 10) >= 8 ? 'fwd10' : 'fwd5');
    if (/^(?:forward|fast forward|skip ahead)$/.test(t)) return act('ytkey', 'fwd10');
    if ((m = t.match(/^(?:rewind|go back|back up|skip back(?:ward)?|jump back|move back(?:ward)?)(?: by)?(?: (\d{1,3}) seconds?)?$/))) return act('ytkey', m[1] && parseInt(m[1], 10) < 8 ? 'back5' : 'back10');
    if (/^(?:toggle |exit |enter |go |leave |turn on |turn off )?(?:full ?screen|fullscreen)(?: mode)?$/.test(t)) return act('ytkey', 'fullscreen');
    if (/^(?:turn on|turn off|toggle|show|hide|enable|disable)(?: the)? (?:subtitles|captions|cc|closed captions)$/.test(t)) return act('ytkey', 'captions');
    if (/^(?:skip (?:the |this )?ads?|click skip(?: ads?)?)$/.test(t)) return act('clickname', 'Skip');
    if ((m = t.match(/^click (?:on )?(?:the )?(?!left$|right$|double$|mouse$)(.{2,40}?)(?: button)?$/))) return act('clickname', m[1]);
    if ((m = t.match(/^(?:switch|go|jump|change|alt tab) to (?:the )?(?!next |previous |last |dark|light|english|bangla|this |that )(.{2,30}?)(?: app| window| program)?$/)) && !/\b(?:mode|theme|language|tab|phone|pc|computer|desktop|voice|style|sleep)\b/.test(m[1])) return act('focusapp', m[1]);
    if ((m = t.match(/^(?:press|hit|send|do|use|hold)(?: the)? ((?:(?:ctrl|control|shift|alt|windows|win|command|cmd)(?: plus|\+|-| )+)+[a-z0-9]{0,12}(?: ?(?:plus|\+) ?[a-z0-9]{1,12})?|(?:escape|esc|enter|tab|space|backspace|delete|home|end|page ?up|page ?down|up|down|left|right|print ?screen|f(?:[1-9]|1\d|2[0-4])))(?: keys?| shortcut| combination| combo)?$/))) {
      var toks = m[1].replace(/\bplus\b/g, ' ').replace(/[+\-]/g, ' ').split(/\s+/).filter(Boolean).map(function (w) { return ({ control: 'ctrl', windows: 'win', command: 'win', cmd: 'win', escape: 'esc', pageup: 'pageup', pagedown: 'pagedown', printscreen: 'printscreen' })[w] || w; });
      var jn = toks.join(' ').replace(/page up/, 'pageup').replace(/page down/, 'pagedown').replace(/print screen/, 'printscreen').split(' ');
      return act('mouse', 'combo', jn.join('+'));
    }
    // ---- PC movies / music / YouTube (handled by pc-extra-actions.js on the PC)
    var KMAP = { movie: 'movie', film: 'movie', video: 'video', episode: 'video', show: 'video', series: 'video', song: 'music', music: 'music', track: 'music', audio: 'music', file: '', photo: 'photo', picture: 'photo', image: 'photo', pic: 'photo', document: 'doc', doc: 'doc', pdf: 'doc', spreadsheet: 'doc', presentation: 'doc', excel: 'doc', word: 'doc' };
    var PCLOC = '(?: (?:from|on|in|at) (?:my |the )?(?:pc|computer|laptop|local|hard ?drive|storage|files|downloads|desktop|[a-z] drive|[a-z] disk))?';
    // "...from marvel studios folder in new volume f drive": drop the drive phrase (every drive is searched) and keep the folder as a hint
    var tm = t, fh = '', DRV = / (?:from|in|inside|on|of|at) (?:the |my )?(?:(?:new volume|local disk|volume|drive|disk) )?[a-z] (?:drive|disk|volume)$| (?:from|in|inside|on|of|at) (?:the |my )?(?:drive|disk|volume) [a-z]$/, FLD = / (?:from|in|inside|of) (?:the |my )?(.{2,40}?) (?:folder|file|directory|collection)$/;
    for (var z = 0; z < 3; z++) { if (DRV.test(tm)) tm = tm.replace(DRV, ''); else { var mf = tm.match(FLD); if (mf && !fh) { fh = mf[1]; tm = tm.replace(FLD, ''); } else break; } }
    var HINT = fh ? '|' + fh : '';
    var yt1 = t.match(/^(?:open |go to |launch )?youtube(?: and| then)? (?:play|search(?: for)?|find|watch|put on)(?: me)?(?: the| a| some)? (.{2,100})$/) ||
              t.match(/^(?:play|watch|put on|search(?: for)?) (.{2,100}?) (?:on|in|from|at|using) youtube$/);
    if (yt1 && !/^(?:youtube|you tube)$/.test(yt1[1])) return act('ytplay', yt1[1]);
    if ((m = tm.match(new RegExp('^(?:play|watch|open|start|put on|run|show)(?: me)?(?: the| a| an| my| some)? (movie|film|video|episode|show|series|song|music|track|audio|file|photo|picture|image|pic|document|doc|pdf|spreadsheet|presentation|excel|word)(?: called| named| titled| with the name)? (.{2,100}?)' + PCLOC + '$'))) && !/^(?:player|app|apps|library|folder|random|any|some)\b|^(?:random|any|some)$|(?:folder|settings|app|player)$/.test(m[2]))
      return act('playfile', m[2] + HINT, KMAP[m[1]]);
    if ((m = tm.match(/^(?:play|watch|put on|open|start|run|find|show me) (?:the |a |my )?(.{2,100}?) (movie|film|song|music video|video file|music file|video|song file|movie file|film file|audio file|audio|track|file|photo|picture|image|pic|document|doc|pdf|spreadsheet|presentation|excel file|word file|pdf file|photo file|picture file|image file|document file)$/)) && !/ on youtube$/.test(t) && !/^(?:this|that|the|my|a|an|next|previous|prev|last|back|current|first|another)$/.test(m[1]) && !/^(?:random|any|some|good|new|old|latest|best)$/.test(m[1])) return act(/^(?:find|show me)$/.test(t.split(' ')[0]) || /^show me/.test(t) ? 'medialist' : 'playfile', m[1] + HINT, m[2] === 'music video' ? 'video' : (KMAP[m[2].split(' ')[0]] || ''));
    if ((m = t.match(/^(?:play|put on|start|shuffle)(?: me)? (?:some |any |a random |random |my )?(?:random )?(music|songs?|movies?|films?)(?: at random| randomly| for me)?$|^shuffle (?:my )?(music|songs)$|^surprise me with (?:a |some )?(music|song|movie|film)$/)) && (remote || /random|some|any|shuffle|surprise|my/.test(t))) {
      var rk = (m[1] || m[2] || m[3]); return act('playrandom', /movie|film/.test(rk) ? 'movie' : 'music');
    }
    if ((m = t.match(/^(?:play|put on) (.{2,80})$/)) && !/^(?:music|songs?|video|videos|movies?|films?|playback|the music|the song|the video|the movie|it|that|this|something|again|next|previous|prev|back|pause|resume|stop|youtube|spotify|netflix|vlc|chrome|[a-z]+ (?:app|player))$/.test(m[1]) && !/^(?:the )?(?:next|previous|last) /.test(m[1]))
      return act('playany', m[1]);
    if ((m = t.match(/^(?:play|open|show|watch)(?: me)?(?: my| the)? (?:latest|newest|most recent|recent|last) (movie|film|video|song|music|photo|picture|image|document|pdf|file|download)s?(?: on (?:my )?(?:pc|computer))?$/)))
      return act('playfile', 'latest', m[1] === 'download' ? '' : (KMAP[m[1]] || ''));
    if ((m = t.match(/^open (?:my |the )?(?:(?:drive|disk) ([a-z])|([a-z]) (?:drive|disk))$/))) return act('openfolder', 'drive:' + (m[1] || m[2]));
    if ((m = t.match(/^(?:stop|close|quit|exit|kill|end)(?: the| my)? (?:movie|film|video|music|song|songs|player|media player|vlc|playback|playing)$|^(?:turn|switch) off (?:the )?(?:movie|film|music|song|video|player|media player)$/))) return act('stopmedia');
    if (/^(?:turn|switch) on (?:the )?(?:music|song|movie|film|video|player)$/.test(t)) return act('media', 'play');
    if ((m = t.match(/^(?:find|search for|look for|do i have)(?: me)?(?: a| an| the| any)? (movie|film|song|music|video|episode|file|photo|picture|image|document|pdf)s? (?:called |named |about |with )?(.{2,80})$/)))
      return act('medialist', m[2], KMAP[m[1]]);
    if ((m = t.match(/^(?:list|show|what)(?: me)?(?: my| the| all)? (movies|films|songs|music|videos|photos|pictures|images|documents|pdfs)(?: do i have| on (?:my )?(?:pc|computer))?$/)))
      return act('medialist', '', KMAP[m[1].replace(/s$/, '')] || (m[1] === 'music' ? 'music' : ''));
    if ((m = t.match(/^open (?:my |the )?(downloads|documents|desktop|pictures|photos|music|videos|movies|recycle bin)(?: folder)?$/)) && (remote || /folder$|recycle bin$/.test(t))) return act('openfolder', m[1]);

    // ---- more PC controls (handled by pc-extra-actions.js on the PC)
    if (/^(?:pc|computer|system) (?:status|stats|health)$|^how(?:'s| is) (?:my |the )?(?:pc|computer)(?: doing)?$/.test(t) || (remote && /^(?:status|system status|diagnostics)$/.test(t))) return act('pcinfo', 'status', '', false);
    if (/^(?:pc |computer )?(?:cpu|processor)(?: usage| load)?$/.test(t) && (remote || /^(?:pc|computer) /.test(t) || /usage|load/.test(t))) return act('pcinfo', 'cpu');
    if (/^(?:pc |computer )?(?:ram|memory)(?: usage| left| free)?$/.test(t) && (remote || /^(?:pc|computer) /.test(t) || /usage|left|free/.test(t))) return act('pcinfo', 'memory');
    if (/^(?:pc |computer )?(?:disk|storage|drive)(?: space| usage| left| free)?$/.test(t) && (remote || /^(?:pc|computer) /.test(t) || /space|usage|left|free/.test(t))) return act('pcinfo', 'disk');
    if (/^(?:pc |computer )?uptime$|^how long (?:has|have) (?:my |the )?(?:pc|computer) been (?:on|running)$/.test(t)) return act('pcinfo', 'uptime');
    if (/^(?:pc |computer )?(?:ip address|my ip)$/.test(t) && (remote || /^(?:pc|computer) /.test(t))) return act('pcinfo', 'ip');
    if (/^(?:what(?:'s| is) |which apps? (?:is|are) )?running apps?$|^what(?:'s| is) running(?: on (?:my |the )?(?:pc|computer))?$|^(?:running|top) (?:apps|programs|processes)$/.test(t)) return act('pcinfo', 'apps');
    if (remote && /^(?:battery(?: level| status| percentage)?|how much battery(?: is left)?)$/.test(t)) return act('pcinfo', 'battery');
    if ((m = t.match(/^(?:set |change )?(?:the )?(?:screen )?brightness (?:to )?(\d{1,3})(?: ?%| percent)?$/))) return act('brightness', String(Math.max(0, Math.min(100, parseInt(m[1], 10)))));
    if (/^(?:brightness (?:up|higher)|(?:increase|raise|turn up|boost) (?:the )?(?:screen )?brightness|brighter|more brightness)$/.test(t)) return act('brightness', 'up');
    if (/^(?:brightness (?:down|lower)|(?:decrease|reduce|lower|turn down|dim) (?:the )?(?:screen )?(?:brightness)?|dimmer|less brightness)$/.test(t)) return act('brightness', 'down');
    if ((m = t.match(/^(?:turn |switch |set )?(?:on |off )?dark mode(?: (on|off))?$|^(enable|disable|toggle) dark mode$|^(?:turn |switch )(on|off) (?:the )?dark mode$|^light mode$/))) {
      var dm = /^light mode$/.test(t) ? 'off' : (m[1] || m[3] || (m[2] === 'enable' ? 'on' : m[2] === 'disable' ? 'off' : m[2] === 'toggle' ? 'toggle' : (/off dark mode/.test(t) ? 'off' : /on dark mode/.test(t) ? 'on' : 'toggle')));
      return act('darkmode', dm);
    }
    if ((m = t.match(/^open (?:the )?(wi-?fi|bluetooth|display|sound|windows update|update|apps|battery|storage|network|privacy|personali[sz]ation|notifications|default apps|startup apps|about|power|night light|keyboard|mouse|printers?|time|language) settings$|^open settings (?:for )?(wi-?fi|bluetooth|display|sound|update|apps|battery|storage|network|privacy|notifications|power|about)$/))) {
      var pg = (m[1] || m[2]).replace('wi-fi', 'wifi').replace('windows update', 'update').replace('personalisation', 'personalization');
      return act('settingspage', pg);
    }
    if ((m = t.match(/^(?:copy|put|set) (.+?) (?:to|on|in|into) (?:the |my )?(?:pc |computer )?clipboard$/))) return act('clipset', fmtDictation(m[1]));
    if (/^(?:read|show|what(?:'s| is)(?: on| in)?|get) (?:the |my )?(?:pc |computer )?clipboard$|^what(?:'s| is) (?:on|in) (?:the |my )?(?:pc |computer )?clipboard$/.test(t)) return act('clipget');
    if (/^(?:alt tab|switch (?:the )?window|next window)$/.test(t)) return act('pckey', 'switchwindow');
    if (/^(?:close (?:the )?(?:current |this |active )?(?:window|application|app|program))$/.test(t)) return act('pckey', 'closewindow');
    if (/^(?:maximi[sz]e(?: the)?(?: current| this| active)?(?: window)?)$/.test(t)) return act('pckey', 'maxwindow');
    if (/^(?:minimi[sz]e(?: the)?(?: current| this| active)? window|minimi[sz]e)$/.test(t)) return act('pckey', 'minwindow');
    if (remote && /^(?:snap|move) (?:the )?(?:window )?(left|right)$/.test(t)) return act('pckey', 'snap' + t.match(/(left|right)$/)[1]);
    if (/^(?:new tab|open (?:a )?new tab)$/.test(t)) return act('pckey', 'newtab');
    if (/^(?:close (?:the )?(?:current |this )?tab)$/.test(t)) return act('pckey', 'closetab');
    if (remote && /^(?:next tab|switch to (?:the )?next tab)$/.test(t)) return act('pckey', 'nexttab');
    if (remote && /^(?:previous tab|last tab|switch to (?:the )?previous tab)$/.test(t)) return act('pckey', 'prevtab');
    if (remote && /^(?:refresh|reload)(?: the)?(?: page)?$/.test(t)) return act('pckey', 'refresh');
    if (remote && /^(?:full ?screen|go full ?screen|exit full ?screen)$/.test(t)) return act('pckey', 'fullscreen');
    if (remote && /^scroll (up|down)$/.test(t)) return act('pckey', 'scroll' + t.match(/(up|down)$/)[1]);
    if (remote && /^(?:task view|show all windows|show (?:all )?open windows)$/.test(t)) return act('pckey', 'taskview');
    if (/^(?:sign out|log ?out|log off)(?: of)?(?: the| my)?(?: pc| computer| laptop| windows)?$/.test(t)) return act('logoff');
    var bki = backupIntent(tm); if (bki) return bki;
    if (/^(?:empty|clear) (?:the )?(?:recycle bin|trash)$/.test(t)) return act('emptybin');
    if ((m = t.match(/^(?:close|quit|exit|kill) (?:the )?(.+?)(?: app| window| program)?$/)) && !/^(?:chat|settings|panel|menu|this|that|it|jarvis|routines?|conversation|window|tab)$/.test(m[1]))
      return act('close', m[1]);
    return null;
  }
  /* ------------------------------------------------------------------ v1.33: remember which device the conversation is about.
     After "play a song on my PC", short follow-ups (pause, next, volume up, play another song ...) go to the PC until
     the user names the other device, says "back to this phone", or 15 minutes pass. */
  var CTX = { dev: '', at: 0 }, ctxLock = 0;
  var CTX_MS = 15 * 60 * 1000;
  var FOLLOW_RE = /^(?:play|pause|resume|continue|next|previous|prev|skip|rewind|forward|fast forward|go back|mute|unmute|volume|turn up|turn down|louder|quieter|softer|raise|lower|increase|decrease|full ?screen|toggle full|exit full|subtitles|captions|scroll|click|press|brightness|dim|brighter|screenshot|take a screenshot|close (?:the |this |current )?(?:window|tab|app|application)|new tab|switch to|maximi[sz]e|minimi[sz]e|show desktop|shuffle|replay|repeat|another|something else|something different|a different|different song|stop (?:the )?(?:music|song|video|playback|movie))\b/;
  function ctxNote(target) { if (target === SELF) { CTX.dev = ''; CTX.at = 0; } else { CTX.dev = target; CTX.at = Date.now(); } }
  function ctxFollow(t) {
    if (/^(?:back to|control|use|switch to|talk to) (?:this|my|the) (?:phone|pc|computer|laptop|device)$|^(?:stop controlling|forget) (?:the |my )?(?:pc|computer|laptop|phone)$|^(?:this|here|locally)$/.test(t)) {
      var was = CTX.dev; CTX.dev = ''; CTX.at = 0;
      if (/^(?:back to|control|use|switch to|talk to) (?:this|my|the)/.test(t) && !/\b(?:pc|computer|laptop)\b/.test(t) === !PC || /^(?:stop controlling|forget)/.test(t)) return say(was ? 'Understood, ' + addrName() + '. Commands stay on this ' + (PC ? 'PC' : 'phone') + ' now.' : 'Commands already stay on this ' + (PC ? 'PC' : 'phone') + ', ' + addrName() + '.');
    }
    if (ctxLock) return null;
    if (!CTX.dev || CTX.dev === SELF || Date.now() - CTX.at > CTX_MS) { if (CTX.dev && Date.now() - CTX.at > CTX_MS) CTX.dev = ''; return null; }
    if (!FOLLOW_RE.test(t) || /\b(?:this|here|locally)\b/.test(t)) return null;
    var r = remoteIntent({ target: CTX.dev, rest: t });
    if (r && r.kind === 'remote') { CTX.at = Date.now(); r.viaCtx = true; return r; }
    return null;
  }
  function remoteIntent(rt) {
    if (rt.target === SELF) return localIntent(rt.rest);
    rt.rest = rt.rest.replace(/^(?:play|skip to|go to) (?:the )?(next|previous|last) (?:song|track)$/, function (_, w) { return (w === 'last' ? 'previous' : w) + ' song'; })
      .replace(/^(?:pause|resume|stop) (?:the )?(?:music|song|video|playback)$/, function (x) { return /^resume/.test(x) ? 'play' : (/^stop/.test(x) && rt.target === 'pc') ? x : 'pause'; });
    ctxLock++;
    var inner;
    try { inner = (rt.target === 'pc' && pcIntent(rt.rest, true)) || (rt.target === 'phone' && phoneIntent(rt.rest, rt.rest)) || localIntent(rt.rest); } finally { ctxLock--; }
    if (inner && inner.kind === 'action') return { kind: 'remote', target: rt.target, type: inner.type, arg: inner.arg, arg2: inner.arg2, quiet: inner.quiet };
    return { kind: 'reply', text: 'I can relay commands such as opening apps, volume, media, timers and typing to your ' + (rt.target === 'pc' ? 'PC' : 'phone') + ', ' + addrName() + ', but not that one.' };
  }
  function runRemote(li) {
    var nm = li.target === 'pc' ? 'PC' : 'phone';
    if (!B || !B.linkState) { respond('The device link is not available in this version, ' + addrName() + '.'); return; }
    var st = linkState();
    if (!st.paired || !st.enabled) { respond('The device link is not set up yet, ' + addrName() + '. Open Settings, then Device Link.'); return; }
    var fake = li.inner ? { type: li.inner.type, arg: li.inner.arg, arg2: li.inner.arg2, confirmed: li.confirmed } : { type: li.type, arg: li.arg, arg2: li.arg2, confirmed: li.confirmed };
    if (needsConfirm(fake)) {
      askConfirm(confirmQuestion(fake).replace(/\?$/, ' on your ' + nm + (li.whenText ? ' ' + li.whenText : '') + '?'), function () { li.confirmed = true; runRemote(li); });
      return;
    }
    setState('thinking'); pipeAct();
    var typing = addTyping();
    linkSend(li.type, li.arg, li.arg2, function (r) {
      typing.remove();
      if (r.ok && li.copyBack) { var cm = String(r.msg || '').match(/says: ([\s\S]*)$/); if (cm && B && B.copyText) { try { B.copyText(cm[1]); } catch (e) { /* ignore */ } respond('Copied it to this phone, ' + addrName() + ': ' + cm[1]); } else respond(r.msg || 'The PC clipboard is empty.'); }
      else if (r.ok) respond(lead() + nameTail() + '. ' + (r.msg || 'Done on your ' + nm + '.'));
      else respondError(r.msg || 'That failed on your ' + nm + '.', r.msg);
    });
  }

  /* ---- scrolling feeds, reels and shorts by voice ------------------------------------------------------------
     "scroll down" = show what is below (finger swipes up). Also: next/previous reel, counts ("3 times"), sizes
     ("a little", "a lot"), "scroll to the top", "stop scrolling". Speech recognisers often hear "scroll" as
     "scrolled", "stroll" or "school", so those are accepted too. These replies are not spoken (quiet + mute). */
  var NUMW = { a: 1, one: 1, once: 1, two: 2, twice: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  function feedCount(x) { var n = NUMW[x] || parseInt(x, 10); return n >= 1 ? Math.min(10, n) : 1; }
  function feed(dir, cnt, size) { var a = act('scroll', dir, (cnt > 1 ? String(cnt) : '') + (size ? (cnt > 1 ? ',' : '') + size : ''), true); a.mute = true; return a; }
  function reel(dir, cnt) { var a = act('swipe', dir, cnt > 1 ? String(cnt) : '', true); a.mute = true; return a; }
  function feedIntent(t) {
    var m, SC = '(?:scroll(?:ed|ing|s)?|stroll|scrawl|school|scrol)', IT = '(?: it| that| this| the page| the screen| the feed| the list| the reels?)?';
    var CNT = '(?: (\\d{1,2}|a|one|once|two|twice|three|four|five|six|seven|eight|nine|ten)(?: times?| more times?| posts?| reels?| videos?| screens?)?)?';
    if (/^(?:stop|cancel|end) (?:the )?(?:auto )?(?:scroll(?:ing)?|swiping)$/.test(t)) { var st = act('scroll', 'stop', '', true); st.mute = true; return st; }
    if ((m = t.match(new RegExp('^' + SC + IT + ' (?:all the way )?(?:to )?(?:the )?(top|bottom|start|end|beginning)$')))) return feed(/top|start|beginning/.test(m[1]) ? 'top' : 'bottom', 1, '');
    if ((m = t.match(new RegExp('^' + SC + IT + ' (up|down)(?: (a (?:little|bit|tiny bit)|slowly|slightly)| (a lot|far|fast|quickly|more|again)| (?:one )?page)?' + CNT + '$')))) {
      var size = m[2] ? 'small' : (m[3] && /lot|far|fast|quickly/.test(m[3]) ? 'big' : ''), n = m[4] ? feedCount(m[4]) : 1;
      if (/ page$/.test(t) && !m[4]) size = 'big';
      return feed(m[1], n, size);
    }
    if ((m = t.match(/^(?:page|go|move|swipe) (up|down)(?: (a (?:little|bit)|a lot))?$|^(up|down) (?:a )?page$/)) && !/^swipe (?:up|down)$/.test(t))
      return feed(m[1] || m[3], 1, /^page|page$/.test(t) ? 'big' : (m[2] && /little|bit/.test(m[2]) ? 'small' : (m[2] ? 'big' : '')));
    // reels / shorts / posts: one swipe each
    if ((m = t.match(/^(?:go to |play |show |watch |open )?(?:the )?(next|another|new|following) (?:one|short|shorts|reel|reels|post|clip|story|video in (?:the )?feed|tiktok)$/)) || /^(?:skip|swipe|next)(?: this| the current)? (?:one|short|reel|post|clip)$|^swipe up$|^skip(?: it)?$/.test(t) && !/^skip$/.test(t))
      return reel('up', 1);
    if ((m = t.match(/^(?:swipe up|next reel|next one) (\d{1,2}|two|three|four|five|six|seven|eight|nine|ten) times?$|^skip (\d{1,2}|two|three|four|five|six|seven|eight|nine|ten) (?:reels?|shorts?|posts?|videos?|clips?)$/)))
      return reel('up', feedCount(m[1] || m[2]));
    if (/^(?:go back to |play |show |watch |open )?(?:the )?(?:previous|last|earlier|prior) (?:one|short|shorts|reel|reels|post|clip|story)$|^swipe down$|^go back one$/.test(t))
      return reel('down', 1);
    return null;
  }


  /* ------------------------------------------------------------------ v1.33: more phone controls and everyday commands */
  var MONTHN = { january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6, august: 7, september: 8, october: 9, november: 10, december: 11, jan: 0, feb: 1, mar: 2, apr: 3, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
  /* "dentist on friday at 3 pm" -> { title:'dentist', ms: epoch } (ms 0 when no time was said) */
  function eventWhen(x) {
    var s = ' ' + x + ' ', d = new Date(), m, hasDay = false, ms = 0, title;
    d.setSeconds(0, 0);
    if ((m = s.match(/ (today|tonight|tomorrow) /))) { if (m[1] === 'tomorrow') d.setDate(d.getDate() + 1); s = s.replace(m[0], ' '); hasDay = true; }
    else if ((m = s.match(/ (?:on |next |this )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday) /))) {
      var diff = (DOWS[m[1]] - d.getDay() + 7) % 7; if (diff === 0) diff = 7; d.setDate(d.getDate() + diff); s = s.replace(m[0], ' '); hasDay = true;
    } else if ((m = s.match(/ (?:on )?(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec) (\d{1,2})(?:st|nd|rd|th)? /)) ||
               (m = s.match(/ (?:on )?(\d{1,2})(?:st|nd|rd|th)? (?:of )?(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec) /))) {
      var mo = MONTHN[isNaN(+m[1]) ? m[1] : m[2]], dy = parseInt(isNaN(+m[1]) ? m[2] : m[1], 10);
      d.setMonth(mo, dy); if (d.getTime() < Date.now() - 86400000) d.setFullYear(d.getFullYear() + 1); s = s.replace(m[0], ' '); hasDay = true;
    }
    var tm = s.match(new RegExp(' (?:at |@ )?' + TIMERX + '(?= )'));
    if (tm && /\d|noon|midnight/.test(tm[1]) && (/\bat\b|@|am|pm|a\.m|p\.m|noon|midnight/i.test(tm[0]))) {
      var c = parseClock(tm[1]);
      if (c) { d.setHours(c.h, c.m, 0, 0); ms = d.getTime(); if (!hasDay && ms < Date.now()) ms += 86400000; s = s.replace(tm[0], ' '); }
    } else if (hasDay) { d.setHours(9, 0, 0, 0); ms = d.getTime(); }
    title = s.replace(/\s+/g, ' ').replace(/^ (?:for |to |called |named |titled )?/, '').replace(/ (?:for|on|at)$/, '').trim();
    return { title: title, ms: ms };
  }
  function cap1(x) { return x ? x.charAt(0).toUpperCase() + x.slice(1) : x; }
  function say(text) { return { kind: 'reply', text: text }; }
  /* Phone-only controls. Used on the phone itself and when the PC sends "...on my phone". */
  function phoneIntent(t, raw) {
    var m, key;
    // ---- connectivity (Android only allows the user to flip these, so Jarvis opens the right switch)
    var CONN = { 'wi-fi': 'wifi', wifi: 'wifi', 'wi-fi hotspot': 'hotspot', bluetooth: 'bluetooth', 'airplane mode': 'airplane', 'flight mode': 'airplane', 'mobile data': 'data', 'cellular data': 'data', 'mobile network': 'data', data: 'data', hotspot: 'hotspot', nfc: 'nfc' };
    if ((m = t.match(/^(?:turn|switch|set)? ?(?:on|off|enable|disable) (?:the |my )?(wi-?fi hotspot|wi-?fi|bluetooth|airplane mode|flight mode|mobile data|cellular data|mobile network|data|hotspot|nfc)$/)) ||
        (m = t.match(/^(?:turn|switch) (?:the |my )?(wi-?fi hotspot|wi-?fi|bluetooth|airplane mode|flight mode|mobile data|cellular data|mobile network|hotspot|nfc) (?:on|off)$/)))
      return act('settings', CONN[m[1].replace(/^wifi hotspot$/, 'wi-fi hotspot')] || 'wifi');
    if ((m = t.match(/^(?:turn|switch|set)? ?(on|off|enable|disable) (?:the |my )?(?:do not disturb|dnd|do not disturb mode)$/)) || (m = t.match(/^(?:turn|switch) (?:the |my )?(?:do not disturb|dnd)(?: mode)? (on|off)$/)) || (m = t.match(/^(?:do not disturb|dnd)(?: mode)? (on|off)$/)))
      return act('dnd', /^(?:off|disable)$/.test(m[1]) ? 'off' : 'on');
    // ---- sound
    if (/^(?:turn up|raise|increase|bump up|crank up)(?: the)? (?:volume|sound)$|^(?:volume|sound) (?:up|higher)$/.test(t)) return act('volume', 'up');
    if (/^(?:turn down|lower|decrease|reduce)(?: the)? (?:volume|sound)$|^(?:volume|sound) (?:down|lower)$/.test(t)) return act('volume', 'down');
    if (/^(?:silence|mute|quiet)(?: the| my)? (?:device|phone|mobile|ringer)$/.test(t)) return act('volume', 'mute');
    if (/^(?:set |make )?(?:the )?(?:notification|ringer|ring|alarm|media) volume (?:to )?(?:max|maximum|full|the maximum|100)(?: ?%| percent)?$/.test(t)) return act('volume', 'max');
    if ((m = t.match(/^(?:set |make )?(?:the )?(?:notification|ringer|ring|alarm|media) volume (?:to |at )?(\d{1,3})(?: ?%| percent)?$/))) return act('volume', m[1]);
    if (/^is (?:my )?phone (?:set to |on )?(?:ring|vibrate|silent|ringing)(?: or (?:vibrate|ring|silent))?$/.test(t) || /^is (?:my )?(?:phone|ringer) (?:silent|muted|on silent|on vibrate)$/.test(t)) return act('ringer', '', '', true);
    // ---- screen
    if ((m = t.match(/^(?:set |change )?(?:the |my )?(?:screen )?brightness (?:to )?(\d{1,3})(?: ?%| percent)?$/))) return act('brightness', m[1]);
    if (/^(?:increase|raise|turn up|boost|brighten)(?: the| my)?(?: screen)?(?: brightness)?$|^brightness (?:up|higher)$|^brighter$/.test(t) && !/^(?:brighten)$/.test(t)) return act('brightness', 'up');
    if (/^(?:decrease|reduce|lower|turn down|dim)(?: the| my)?(?: screen)?(?: brightness)?$|^brightness (?:down|lower)$|^dimmer$/.test(t)) return act('brightness', 'down');
    if (/^(?:max(?:imum)?|full) brightness$|^brightness (?:to )?max(?:imum)?$/.test(t)) return act('brightness', 'max');
    if ((m = t.match(/^(?:turn|switch) (on|off) (?:the |my )?(?:auto|adaptive)[- ]?brightness$/)) || (m = t.match(/^(enable|disable) (?:the |my )?(?:auto|adaptive)[- ]?brightness$/)) || (m = t.match(/^(?:auto|adaptive)[- ]?brightness (on|off)$/)))
      return act('brightness', /^(?:off|disable)$/.test(m[1]) ? 'auto:off' : 'auto:on');
    if (/^(?:turn|switch|set)? ?(?:on|off|enable|disable) (?:the |my )?(?:dark (?:theme|mode)|night mode|eye comfort(?: shield| mode)?|blue light filter|reading mode)$|^(?:turn|switch) (?:the |my )?(?:dark (?:theme|mode)|eye comfort(?: shield| mode)?) (?:on|off)$|^(?:dark theme|eye comfort(?: shield)?)(?: on| off)?$/.test(t)) return act('settings', 'display');
    if (/^keep (?:my |the )?screen (?:on|awake)(?: for \d+ (?:minutes?|mins?|hours?))?$|^(?:change|set) (?:the )?screen (?:timeout|time ?out)/.test(t)) return act('settings', 'screentimeout');
    // ---- power and battery
    if (/^(?:is|are) (?:my )?(?:phone )?(?:charging|plugged in)$|^is (?:the )?(?:phone|it) charging$/.test(t)) return act('battery', '', '', true);
    if (/^(?:turn|switch|set)? ?(?:on|off|enable|disable) (?:the |my )?(?:power|battery) sav(?:ing|er)(?: mode)?$|^(?:turn|switch) (?:the |my )?(?:power|battery) sav(?:ing|er)(?: mode)? (?:on|off)$|^(?:power|battery) sav(?:ing|er)(?: mode)?$/.test(t)) return act('settings', 'batterysaver');
    if (/^(?:show|open|see|check)(?: me)?(?: the| my)? battery (?:usage|use|details|stats)(?: details)?$|^which apps? (?:is|are) (?:using|draining|eating) (?:the )?(?:most )?(?:of )?(?:my )?battery(?: the most)?$|^what(?:'s| is) (?:using|draining|eating) (?:my )?battery$/.test(t)) return act('settings', 'battery');
    if (/^which apps? (?:is|are) using (?:the )?(?:most )?(?:of )?(?:my )?(?:mobile |cellular )?data(?: the most)?$|^(?:show|open|see|check)(?: me)?(?: the| my)? data usage$/.test(t)) return act('settings', 'datausage');
    if (/^(?:restart|reboot|power (?:off|down)|shut ?down|switch off|turn off)(?: my| the)? (?:phone|device|mobile)$|^power menu$|^show (?:the )?power menu$/.test(t)) return act('key', 'power');
    // ---- camera and screen capture
    if (/^(?:take|capture|grab) (?:a )?screenshot$|^screen ?shot$/.test(t)) return act('key', 'screenshot');
    if ((m = t.match(/^(?:take|snap|click|capture) (?:a |another )?(?:photo|picture|pic|snap)(?: in (\d{1,2}) seconds?)?$/)) || (m = t.match(/^(?:take|click|snap) (?:a )?(?:photo|picture|pic) in (\d{1,2}) seconds?$/)))
      return act('camera', 'photo' + (m[1] ? ':' + m[1] : ''));
    if (/^(?:take|click|snap) (?:a |my )?selfie(?: in (\d{1,2}) seconds?)?$|^selfie(?: mode)?$/.test(t)) return act('camera', 'selfie' + ((t.match(/in (\d{1,2}) seconds?/) || [])[1] ? ':' + t.match(/in (\d{1,2}) seconds?/)[1] : ''));
    if (/^(?:record|shoot|start recording)(?: a)?(?: new)? video$|^start recording$|^video mode$/.test(t)) return act('camera', 'video');
    if (/^open (?:the |my )?camera(?: in (?:portrait|photo|picture) mode| app)?$|^camera$|^portrait mode$/.test(t)) return act('camera', 'photo');
    if ((m = t.match(/^open (?:google )?chrome (?:and|then) (?:search|google|look up)(?: for)? (.{2,100})$/))) return act('search', m[1]);
    if (/^open (?:an? )?incognito (?:tab|window)(?: in chrome)?$|^(?:new )?incognito (?:tab|mode)$/.test(t)) return say('Chrome keeps incognito behind its menu, ' + addrName() + '. Open Chrome, tap the three dots, then New Incognito tab.');
    // ---- apps
    if (/^(?:show|open|see)(?: me)?(?: the| my)? recent apps$|^recent apps$|^app switcher$/.test(t)) return act('key', 'recents');
    if ((m = t.match(/^(?:close|quit|exit|kill|force stop) (?:the |my )?(?!window$|tab$|it$|that$|this$|jarvis$)(.{2,30}?)(?: app)?$/)) && !/^(?:chat|settings|panel|menu|conversation|routines?|memory|notes?)$/.test(m[1]))
      return say('Android does not let one app close another, ' + addrName() + '. Say “show recent apps” and swipe ' + cap1(m[1]) + ' away, or I can take you home.');
    if (/^(?:go )?home(?: screen)?$|^take me to (?:the )?home screen$/.test(t)) return act('key', 'home');
    if (/^(?:go )?back$/.test(t)) return act('key', 'back');
    // ---- browser, media, music
    if (/^bookmark(?: this)?(?: web ?page| page| site| tab)?$/.test(t)) return say('Android does not let apps bookmark for you, ' + addrName() + '. In Chrome tap the three dots, then the star.');
    if (/^(?:show|open|see)(?: me)?(?: my| the)? (?:chrome|browser|browsing) history$/.test(t)) return act('url', 'https://myactivity.google.com/product/chrome');
    if ((m = t.match(/^(?:skip|forward|fast forward|go forward|jump ahead) (\d{1,3}) seconds?$|^(?:forward|fast forward)$/))) return act('media', 'forward');
    if (/^(?:rewind|go back|back up|skip back|jump back) (?:\d{1,3} )?seconds?$|^rewind$/.test(t)) return act('media', 'rewind');
    if (/^(?:turn on|show|enable|switch on) (?:the )?(?:subtitles|captions|cc|closed captions)$/.test(t)) return act('tap', 'subtitles');
    if (/^(?:turn off|hide|disable|switch off) (?:the )?(?:subtitles|captions|cc|closed captions)$/.test(t)) return act('tap', 'subtitles');
    if ((m = t.match(/^(?:play|put on|start|open)(?: some)? (.{2,80}?) (?:on|in|from|using) spotify$/)) || (m = t.match(/^spotify (?:play )?(.{2,80})$/)) || (m = t.match(/^(?:open spotify (?:and|then) play) (.{2,80})$/)))
      return act('spotify', m[1].replace(/^my /, ''));
    if (/^what(?:'s| is) (?:this song|the song|that song|playing)(?: playing)?(?: right now| now)?$|^what song is (?:this|playing)(?: right now| now)?$|^which song is (?:this|playing)$/.test(t)) return act('key', 'notifications');
    // ---- Gmail / Drive
    if ((m = t.match(/^search (?:my )?(?:gmail|email|emails|mail|inbox)(?: for)? (?:emails? |mails? |messages? )?from (.{2,60})$/))) return act('url', 'https://mail.google.com/mail/u/0/#search/from%3A' + encodeURIComponent(m[1]));
    if ((m = t.match(/^search (?:my )?(?:gmail|email|emails|mail|inbox)(?: for)? (.{2,80})$/))) return act('url', 'https://mail.google.com/mail/u/0/#search/' + encodeURIComponent(m[1]));
    if (/^(?:read|check|show|open)(?: me)?(?: my)? (?:unread|new) (?:emails?|mails?|gmail|messages)$|^do i have (?:any )?(?:new|unread) (?:emails?|mails?)$/.test(t)) return act('url', 'https://mail.google.com/mail/u/0/#search/is%3Aunread');
    if ((m = t.match(/^(?:draft|write|compose|send|create)(?: me)?(?: an?| the)? (?:new )?(?:e-?mail|mail)(?: to (.{1,50}?))?(?:(?: saying| that says| telling (?:him|her|them)| with(?: the)? (?:message|text)| about| :|:) (.+))?$/)))
      return act('mailto', (m[1] || '').trim(), cap1((m[2] || '').trim()));
    if ((m = t.match(/^(?:find|search|look for|open)(?: me)?(?: my)? (.{2,60}?) (?:in|on|from) (?:my )?(?:google )?drive$/)) || (m = t.match(/^search (?:google )?drive for (.{2,60})$/)))
      return act('url', 'https://drive.google.com/drive/search?q=' + encodeURIComponent(m[1]));
    if (/^summari[sz]e (?:the )?(?:document|doc|file|pdf)\b.+\bdrive$/.test(t)) return say('I cannot read files inside Google Drive yet, ' + addrName() + '. Open the document on screen and say “summarize this article on my screen”.');
    // ---- maps
    if ((m = t.match(/^(?:find|show|search for|look for|where(?:'s| is| are))(?: me)?(?: the)?(?: nearest| nearby| closest| some| a| an)? (.{2,40}?)(?: (?:near me|nearby|around here|close by|along my route|on my route|near here))$/)) ||
        (m = t.match(/^(?:find|show|search for|look for)(?: me)? (?:the )?(?:nearest|nearby|closest) (.{2,40})$/)) || (m = t.match(/^(?:find|show) nearby (.{2,40})$/)))
      return act('map', m[1] + ' near me');
    if ((m = t.match(/^how far (?:is it |am i )?(?:to|from here to) (.{2,60})$/)) || (m = t.match(/^(?:what(?:'s| is) )?the traffic (?:like )?(?:on the way |on my way |on the route )?(?:to|toward|towards) (.{2,60})$/)))
      return act('navigate', /^work$/.test(m[1]) ? 'Work' : m[1]);
    if (/^avoid tolls(?: on this route)?$/.test(t)) return say('Google Maps keeps “avoid tolls” in its own route options, ' + addrName() + '. Tap the three dots on the route screen, then Route options.');
    // ---- fitness (needs a fitness app that Jarvis cannot read)
    if (/^(?:start|pause|stop|end|resume) (?:my |a |the )?workout$|^what(?:'s| is) my heart rate$|^how many steps(?: have i taken| did i take)?(?: today)?$|^log \d+ ?(?:ml|l|oz|cups?) of water$/.test(t))
      return say('Fitness data lives inside your health app, ' + addrName() + ', and Android does not share it with Jarvis. Open the app and I will help with the rest.');
    // ---- calls and messages
    if (/^redial(?: the)?(?: last)?(?: number| call)?$|^call (?:the )?last number(?: again)?$|^call (?:back )?(?:the )?last (?:person|number)$/.test(t)) return act('redial');
    if ((m = t.match(/^reply to (.{1,40}?) (?:saying|with|that says|and say) (.+)$/))) return act('sms', m[1], cap1(m[2]));
    if ((m = t.match(/^(?:send|write)(?: a)? whats ?app(?: message| text)? to (.{1,40}?)(?:(?: saying| that says| with| :|:) (.+))?$/)) || (m = t.match(/^whats ?app (.{1,40}?)(?: saying| that says|:) (.+)$/)))
      return act('whatsapp', m[1], cap1((m[2] || '').trim()));
    if ((m = t.match(/^(?:make|start|place)(?: a)? whats ?app (?:voice |video )?call to (.{1,40})$/)) || (m = t.match(/^(?:call|video call) (.{1,40}?) on whats ?app$/)))
      return act('whatsapp', m[1], '');
    if (/^(?:read|check|show)(?: me)?(?: my)? (?:latest|last|new|unread) (?:text|sms|message)s?(?: message)?$|^do i have (?:any )?new (?:messages|texts)$|^(?:read|show)(?: me)?(?: my)? unread whats ?app(?: messages)?$/.test(t))
      return act('key', 'notifications');
    // ---- alarms and timers
    if (/^(?:show|open|see|list)(?: me)?(?: my| the)? alarms$|^what alarms (?:do i have|are set)$/.test(t)) return act('clockui', 'alarms');
    if ((m = t.match(/^(?:cancel|delete|remove|turn off|switch off|dismiss) (?:my |the )?(\d{1,2})(?::(\d{2}))? ?(am|pm)? alarm$/))) {
      var ch = parseInt(m[1], 10), cm = m[2] ? parseInt(m[2], 10) : 0; if (m[3] === 'pm' && ch < 12) ch += 12; if (m[3] === 'am' && ch === 12) ch = 0;
      return act('clockui', 'dismiss:' + ch + ':' + cm);
    }
    if (/^(?:turn off|cancel|delete|remove|switch off|dismiss) (?:all |every |my )?(?:my )?alarms?$/.test(t)) return act('clockui', 'alarms');
    if (/^snooze(?: the)?(?: alarm)?$/.test(t)) return act('clockui', 'snooze');
    if (/^(?:pause|resume|reset|cancel|stop|show|check|how much time is left on)(?: the| my)? timers?(?: left)?$|^show (?:the )?remaining timer$|^(?:how much|what) time (?:is )?left(?: on (?:the|my) timer)?$/.test(t)) return act('clockui', 'timers');
    // ---- reminders by place, tasks, calendar
    if (/^remind me .+ when i (?:arrive|get|reach|leave|am near)\b/.test(t)) return say('Place-based reminders need background location, ' + addrName() + ', which Jarvis does not use. Tell me a time instead, for example “remind me to call dad at 5 pm”.');
    if (/^(?:what(?:'s| is| are) )?(?:my )?(?:tasks?|to-?dos?)(?: (?:for )?today)?$|^what(?:'s| is| are) my tasks for today$/.test(t)) {
      var tk = listGet('task'); return say(tk.length ? 'Your tasks: ' + tk.join(', ') + '.' : 'Your task list is empty, ' + addrName() + '. Say “add buy milk to my task list”.');
    }
    if ((m = t.match(/^mark (.{2,60}?) (?:as )?(?:complete|completed|done|finished)$/))) {
      var gone = listRemove('task', m[1]) || listRemove('todo', m[1]) || listRemove('shopping', m[1]);
      return say(gone ? 'Marked ' + gone + ' as done. Well done, ' + addrName() + '.' : 'I could not find “' + m[1] + '” on your task list.');
    }
    if ((m = t.match(/^(?:add|create|schedule|set up|put|book)(?: me)?(?: an?| the)? (?:new )?(?:calendar )?(?:event|meeting|appointment)(?: with (.{1,40}?))?(?: called| named| titled|:| for| on| at| tomorrow| today| tonight|$)(.*)$/)) && /(?:event|meeting|appointment)/.test(t)) {
      var ev = eventWhen(((m[2] || '') + ' ').replace(/^[:\s]+/, ' ')), who = m[1], ttl = ev.title || (who ? 'Meeting with ' + cap1(who) : 'Event');
      if (who && ev.title && !/with/i.test(ev.title)) ttl = cap1(ev.title) + ' with ' + cap1(who); else ttl = cap1(ttl);
      return act('calins', ttl, ev.ms ? String(ev.ms) : '');
    }
    if ((m = t.match(/^(?:add|create) (?:an? )?(?:calendar )?event[: ]+(.+)$/))) { var e2 = eventWhen(m[1]); return act('calins', cap1(e2.title || 'Event'), e2.ms ? String(e2.ms) : ''); }
    if ((m = t.match(/^schedule (?:a )?(?:meeting|call) with (.{1,40}?) (?:for |on |at )?((?:tomorrow|today|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next|on|at|\d).*)$/))) { var e3 = eventWhen(m[2]); return act('calins', 'Meeting with ' + cap1(m[1]), e3.ms ? String(e3.ms) : ''); }
    if (/^(?:cancel|delete|remove) (?:my |the )?(?:meeting|event|appointment)\b/.test(t)) return act('open', 'calendar');
    // ---- on-screen awareness (reads the open screen through the Accessibility service, then the AI answers)
    if (/^(?:what(?:'s| is| do you see) (?:on|in) (?:my |the |this )?(?:phone |pc |computer |laptop )?(?:screen|display)|what(?:'s| is) on (?:my |the )?(?:phone|pc|computer|laptop)|what do you see(?: on (?:my |the )?(?:screen|display))?|what am i (?:looking at|seeing)(?: on (?:my |the )?screen)?|(?:can|could) you (?:see|read|look at) (?:my |the |this )?(?:screen|display)|(?:look at|check|see|scan) (?:my |the |this )?(?:screen|display)|(?:read|describe|explain|analy[sz]e) (?:to me )?(?:my |the |this )?(?:phone |pc |computer )?(?:screen|display)(?: (?:out |to me|aloud))?)$/.test(t)) return { kind: 'screen', task: 'Describe briefly what is on the screen and explain it.' };
    if (t.length < 100 && /\b(?:screen|display)\b/.test(t) && /\b(?:explain|describe|read|look|see|tell|analy[sz]e|understand|what|check|scan|summari[sz]e|going on)\b/.test(t) && !/\b(?:brightness|timeout|record|recording|lock|rotate|rotation|mirror|cast|turn|dim|sleep|wake|share|resolution|saver|capture|size|refresh|rate)\b/.test(t))
      return { kind: 'screen', task: /\bsummari[sz]e\b/.test(t) ? 'Summarize the main text on the screen in a few short sentences.' : /\bread\b/.test(t) ? 'Read out the main text on the screen.' : 'Describe briefly what is on the screen and explain it.' };
    if (/^(?:summari[sz]e|sum up) (?:this|the|that)(?: article| page| text| screen| post| message| email)?(?: on (?:my |the )?screen)?$/.test(t)) return { kind: 'screen', task: 'Summarize the main text on the screen in a few short sentences.' };
    if ((m = t.match(/^translate (?:this|the|that)(?: text| page| screen| message)?(?: on (?:my |the )?screen)?(?: (?:to|into) ([a-z ]{3,20}))?$/))) return { kind: 'screen', task: 'Translate the main text on the screen into ' + (m[1] || 'English') + '. Output only the translation.' };
    if (/^what(?:'s| is) (?:this |the )?(?:product|item|object|thing|brand|place|person) (?:in |on )?(?:this |the )?(?:photo|picture|image|screen)(?: on (?:my |the )?screen)?$/.test(t))
      return PC ? { kind: 'screen', task: 'Identify and explain the main thing in the picture or photo on the screen.' } : say('On the phone I read the text on the screen, ' + addrName() + ', not pictures. On the PC I can look at pictures. Say “what is on my screen” and I will read the labels around it.');
    // ---- diagnostics
    if (/^how do i (?:enable|turn on|unlock|open|get) developer (?:options|mode)$|^(?:enable|open|turn on) developer options$/.test(t)) return say('Open Settings, About phone, and tap Build number seven times. Then Developer options appears in Settings, System. Say “open developer settings” and I will take you there once it is on.');
    if (/^(?:open|show) developer (?:options|settings)$/.test(t)) return act('settings', 'developer');
    if (/^(?:show|open)(?: me)? accessibility(?: features| settings| options)?(?: for screen reading)?$|^show me accessibility features.*$/.test(t)) return act('settings', 'accessibility');
    if (/^why is my (?:phone|storage)(?: running)? (?:out of|low on|full)(?: storage| space)?(?: space)?$|^why is (?:my )?(?:phone |storage )?(?:storage |space )?(?:full|low)$/.test(t)) return { kind: 'sys', card: 'sto', fn: function (d) { return d.stoFreeGB !== undefined ? 'Storage: ' + d.stoFreeGB + ' GB free of ' + d.stoTotalGB + ' GB. Open Settings, Storage to see which apps use the most; photos, videos and app caches are the usual culprits.' : 'Open Settings, Storage to see what is using the space.'; } };
    return null;
  }
  /* Everyday commands that work the same on phone and PC */
  function generalIntent(t, raw) {
    var m;
    if (/^(?:turn up|raise|increase|bump up|crank up)(?: the)? (?:volume|sound)$|^(?:volume|sound) (?:up|higher)$|^louder$/.test(t)) return act('volume', 'up');
    if (/^(?:turn down|lower|decrease|reduce)(?: the)? (?:volume|sound)$|^(?:volume|sound) (?:down|lower)$|^(?:quieter|softer)$/.test(t)) return act('volume', 'down');
    if ((m = t.match(/^(?:create|make|add|take|write|save)(?: me)?(?: a| new)? note[:,-]? (?:that |to )?(.{2,300})$/)))
      return { kind: 'ui', fn: function () { var n = notesGet(); n.push(raw.replace(/^\s*(?:please\s+)?(?:create|make|add|take|write|save)(?:\s+me)?(?:\s+a|\s+new)?\s+note[:,\s-]*(?:that\s+|to\s+)?/i, '').trim().slice(0, 500)); notesSet(n.slice(-100)); }, text: 'Noted, ' + addrName() + '.', silent: false };
    if ((m = t.match(/^(?:please )?(?:remember|keep in mind|note)(?: that)? (i .{3,200})$/)))
      return { kind: 'ui', fn: function () { memAdd(raw.replace(/^\s*(?:please\s+)?(?:remember|keep in mind|note)(?:\s+that)?\s+/i, '').replace(/[.!\s]+$/, '').trim()); }, text: 'Noted, ' + addrName() + '. I will remember that ' + memVoice(m[1]) + '.', silent: false };
    if ((m = t.match(/^(?:where|what|when|who|which) (?:did|do|was|is|are|have) (?:i|my) (.+)$/)) && memGet().length) {
      var hit = memFind(t);
      if (hit && hit.length) return say(memVoice(hit[0].m ? hit[0].m.f : String(hit[0].f || '')) + '.');
    }
    if (/^let(?:'s| us) talk$|^start (?:a )?(?:conversation|live conversation|voice chat)$|^talk to me$/.test(t))
      return { kind: 'ui', fn: function () { try { setCall(true); } catch (e) { /* */ } try { startListening(); } catch (e2) { /* */ } }, text: 'I am listening, ' + addrName() + '. Say “stop” when we are done.', silent: false };
    return null;
  }

  /* ------------------------------------------------------------------ tools panel (local helpers, no AI tokens) */
  var toolsReady = false;
  function toolsInit() {
    if (toolsReady) return true;
    if (!window.JarvisTools) return false;
    toolsReady = true;
    window.JarvisTools.init({
      PC: PC, makePanel: makePanel, toast: toast,
      copy: function (t) { copyTxt(t); },
      paste: function () { try { return navigator.clipboard.readText(); } catch (e) { return Promise.resolve(''); } },
      net: function (kind, arg) {
        return new Promise(function (res, rej) {
          var id = 'n' + (++reqSeq), key = 't' + id;
          if (!B || !B.netcall) { rej(new Error('This needs the Jarvis app, not the preview.')); return; }
          var timer = setTimeout(function () { delete pendingChat[key]; rej(new Error('The network test took too long.')); }, 45000);
          pendingChat[key] = function (d) { clearTimeout(timer); if (d && d.ok) res(d.data || {}); else rej(new Error((d && d.error) || 'No internet connection.')); };
          B.netcall(id, kind, String(arg || ''));
        });
      },
      act: function (type, arg, arg2) {
        if (PC && B && B.actionAsync) return B.actionAsync(type, arg || '', arg2 || '');
        return Promise.resolve(doAction(type, arg, arg2));
      },
      screenQr: function () { return (PC && B && B.screenQr) ? B.screenQr() : Promise.resolve({ ok: false, msg: 'Not available here.' }); },
      screenText: function () {
        if (!(PC && B && B.screenShot)) return Promise.resolve({ ok: false, msg: 'Not available here.' });
        return B.screenShot().then(function (r) { return { ok: !!(r && r.ok), text: (r && r.text) || '', msg: r && r.ok ? '' : 'I could not read the screen.' }; });
      },
      flash: PC ? null : function (on) { doAction('torch', on ? 'on' : 'off'); },
      saveImage: PC ? null : function (name, dataUrl) {
        try { var r = B.saveImage(name, String(dataUrl).replace(/^data:image\/png;base64,/, '')); toast(r, 3500); } catch (e) { toast('Could not save the picture.', 3000); }
      },
      remember: function () { }
    });
    return true;
  }
  var agentsReady = false;
  function agentsInit() {
    if (agentsReady) return true;
    if (!window.JarvisAgents) return false;
    agentsReady = true;
    window.JarvisAgents.init({
      PC: PC, makePanel: makePanel, toast: toast, store: store, ask: askDirect,
      search: function (q, cb) { runTool('websearch', q, cb); },
      online: function () { return navigator.onLine !== false && providerOrder().length > 0 ? true : false; },
      style: function () { return String(STYLE_TEXT[S.style || 'jarvis'] || '').replace(/\{name\}/g, addrName() || 'sir'); },
      name: addrName, copy: function (t) { copyTxt(t); }, openLink: function (u) { openLink(u); },
      speaking: function () { return state === 'speaking'; },
      speak: function (t) { try { speakText(t); } catch (e) { /* ignore */ } }, stopSpeak: function () { try { stopSpeakingNow(); } catch (e) { /* ignore */ } }
    });
    return true;
  }
  function openAgents(tab, topic) {
    if (!agentsInit()) { toast('Agents are not available.'); return; }
    if (!hasSearch() && tab === 'research') toast('Web search is off. Turn on a search service in Services.', 3200);
    window.JarvisAgents.open(tab, topic);
  }
  function openTools(id, auto) { if (toolsInit()) window.JarvisTools.open(id, auto); else toast('Tools are not available.'); }
  function toolsIntent(raw) {
    if (!window.JarvisTools) return null;
    var r; try { r = window.JarvisTools.intent(raw); } catch (e) { return null; }
    if (!r) return null;
    return { kind: 'ui', fn: function () { if (r.run) { toolsInit(); r.run(); } }, text: r.text, silent: false, noHistory: true };
  }

  /* ------------------------------------------------------------------ emergency mode (phone only) */
  var emReady = false;
  /* One short AI question outside the normal chat (used by the emergency chat when online): no tags, no history, tries each provider in your order. */
  function aTrace(p, t0, d, msgs) {
    try { if (window.JarvisAgents) window.JarvisAgents.trace({ p: p.name || p.id, ms: Date.now() - t0, ok: !!(d && d.ok), c: String((d && d.text) || '').length + (msgs ? JSON.stringify(msgs).length : 600), e: d && !d.ok ? shortWhy(d.error) : '' }); } catch (e) { /* ignore */ }
  }
  function askDirect(system, userText, cb) {
    var msgs = Array.isArray(userText) ? userText : [{ role: 'user', content: userText }];
    var order = providerOrder();
    if (!B || !order.length || navigator.onLine === false) { cb({ ok: false, error: 'offline' }); return; }
    var pos = 0;
    (function next() {
      var p = order[pos], id = 'c' + (++reqSeq);
      var timer = setTimeout(function () { if (pendingChat[id]) { delete pendingChat[id]; fail('slow'); } }, 40000);
      var t0 = Date.now();
      pendingChat[id] = function (d) { clearTimeout(timer); aTrace(p, t0, d, msgs); if (d.ok) cb({ ok: true, text: String(d.text || '').replace(/\[\[[^\]]*\]\]/g, '').trim() }); else fail(d.error); };
      function fail(m) { if (++pos < order.length) next(); else cb({ ok: false, error: m || 'failed' }); }
      B.chat(id, p.type, p.base, p.key, p.model, JSON.stringify(msgs), system);
    })();
  }
  function openEmergency() {
    if (PC || !window.JarvisEmergency) { toast('Emergency mode is on the phone only.'); return; }
    if (!emReady) {
      emReady = true;
      window.JarvisEmergency.init({
        panel: makePanel('emergency', 'EMERGENCY'), act: doAction,
        speaking: function () { return state === 'speaking'; },
        listen: function (cbs) { if (state === 'thinking') { cbs.error('One moment, I am still answering.'); return; } if (!B) { cbs.error('Voice needs the Android app. Type your message.'); return; } emListen = cbs; startListening(); },
        stopListen: function () { if (emListen) { emListen = null; stopListening(); } }, perms: perms, toast: toast, store: store,
        copy: function (t) { copyTxt(t); }, requestLocation: function () { try { B.requestLocation(); } catch (e) { toast('Open Android settings and allow location for Jarvis.', 4000); } },
        confirm: function (q, yes) { yes(); }, shareToPc: function (t) { try { shareToPc(t); } catch (e) { /* not linked */ } },
        speak: function (t) { try { speakText(t); } catch (e) { /* ignore */ } }, stopSpeak: function () { try { stopSpeakingNow(); } catch (e) { /* ignore */ } },
        ask: askDirect, style: function () { return String(STYLE_TEXT[S.style || 'jarvis'] || '').replace(/\{name\}/g, addrName() || 'sir'); }, online: function () { return navigator.onLine !== false && providerOrder().length > 0; }, name: function () { return addrName(); }
      });
      toolsInit();
    }
    window.JarvisEmergency.open();
  }
  function emergencyIntent(t) {
    if (PC) {
      if (/^(?:where(?:'s| is) my phone|phone location|locate my phone on (?:the )?map|where am i)$/.test(t))
        return { kind: 'ui', fn: function () { linkSend('where', '', '', function (d) { if (d.ok) { respond(d.msg); var m = /q=([-\d.,]+)/.exec(d.msg || ''); if (m) setTimeout(function () { openLink('https://maps.google.com/?q=' + m[1]); }, 600); } else respondError(d.msg); }); }, text: 'Asking your phone where it is.', silent: false, noHistory: true };
      return null;
    }
    if (/^(?:emergency|emergency mode|open emergency|emergency tools|i need help|help me)$/.test(t)) return { kind: 'ui', fn: openEmergency, text: 'Opening emergency mode. If you are in danger, call 999 first.', silent: false, noHistory: true };
    if (/^(?:sos|sos light|flash sos|send sos|sos flashlight|signal sos)$/.test(t)) return { kind: 'ui', fn: function () { doAction('morse', 'sos', ''); }, text: 'Flashing S O S with the flashlight. Say stop signals to end it.', silent: false, noHistory: true };
    if (/^(?:loud alarm|loud siren|siren|emergency alarm|survival alarm)$/.test(t)) return { kind: 'ui', fn: function () { doAction('emsound', 'siren', ''); }, text: 'Siren on at full volume. Say stop alarm to end it.', silent: false, noHistory: true };
    if (/^(?:whistle|survival whistle|emergency whistle)$/.test(t)) return { kind: 'ui', fn: function () { doAction('emsound', 'whistle', ''); }, text: 'Whistle on. Say stop alarm to end it.', silent: false, noHistory: true };
    if (/^(?:stop (?:the |all )?(?:alarm|siren|whistle|sos|signals?|flashing|flashlight signal)|emergency off|stop emergency)$/.test(t)) return { kind: 'ui', fn: function () { doAction('emstop', '', ''); }, text: 'All emergency signals are off.', silent: false, noHistory: true };
    return null;
  }

  function selfIntent(t, raw) {
    var m;
    if (/^(?:do you (?:know|remember) my name|what(?:'s| is) my name|who am i)$/.test(t)) {
      var n = addrName();
      return { kind: 'ui', fn: function () { }, text: n ? 'Yes, you are ' + n + '.' : 'Not yet. What should I call you?', silent: false, noHistory: true };
    }
    if ((m = /^(?:my name is|call me|you can call me|i am called) ([a-z][\w' -]{0,30})$/i.exec(String(raw).trim().replace(/[.!]+$/, '')))) {
      var nm = m[1].replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); });
      return { kind: 'ui', fn: function () { learnedAdd('Name', nm); }, text: 'Nice to meet you, ' + nm + '. I will remember that.', silent: false, noHistory: true };
    }
    return null;
  }
  function localIntent(raw) {
    var t = norm(raw), m;
    if (!t) return null;
    var lf = lifeIntent(t, raw); if (lf) return lf;
    var lx = linkExtraIntent(t); if (lx) return lx;
    var rt = splitTarget(t);
    if (rt) { ctxNote(rt.target); return remoteIntent(rt); }
    var cf = ctxFollow(t);
    if (cf) return cf;
    if (PC) { var pi = pcIntent(t); if (pi) return pi; }
    var sfi = selfIntent(t, raw); if (sfi) return sfi;
    var emi = emergencyIntent(t); if (emi) return emi;
    var tli = toolsIntent(raw); if (tli) return tli;
    var gi = generalIntent(t, raw); if (gi) return gi;
    if (!PC) { var ph = phoneIntent(t, raw); if (ph) return ph; }
    var rtm = rtGet().length ? rtFind(t) : null;
    if (rtm) return { kind: 'ui', fn: function () { runRoutine(rtm); }, noHistory: true };
    if (/^(?:my routines|show (?:my )?routines|routines|edit (?:my )?routines|create (?:a )?routine)$/.test(t))
      return { kind: 'ui', fn: openRoutines, text: 'Here are your routines, ' + addrName() + '.', silent: false };
    if (/^(?:leaving home|i(?:'m| am) leaving(?: home)?|heading out|i(?:'m| am) going out|i(?:'m| am) (?:home|back)|back home|reached home|i(?:'m| am) at home)$/.test(t))
      return { kind: 'brief' };

    if (/^(stop|quiet|silence|shut up|be quiet|cancel|enough|never ?mind)$/.test(t))
      return { kind: 'ui', fn: function () { if (callMode) setCall(false); handsFreeSuspended = true; stopSpeakingNow(); try { B && B.stopListening(); } catch (e) { /* */ } setState('idle'); }, text: 'Standing by.', silent: true };
    if (/^(?:clear|reset|delete|wipe) (?:the |our )?(?:chat|conversation|history|memory)$/.test(t))
      return { kind: 'ui', fn: clearChat, text: 'Conversation cleared.', silent: false, noHistory: true };
    if (/^(?:open |show )?(?:jarvis |your |system )?(?:settings|config|configuration|preferences)$/.test(t) && !/^open settings$/.test(t))
      return { kind: 'ui', fn: openSettings, text: 'Opening system configuration.' };


    if (/^(?:flip a coin|toss a coin|heads or tails)$/.test(t)) return { kind: 'reply', text: Math.random() < 0.5 ? 'Heads.' : 'Tails.' };
    if (/^(?:roll (?:a |the )?(?:dice|die)|throw (?:a )?dice)$/.test(t)) return { kind: 'reply', text: 'You rolled a ' + (1 + Math.floor(Math.random() * 6)) + '.' };
    if ((m = t.match(/^(?:give me |pick )?(?:a )?random number(?: between (\d+) and (\d+))?$/))) {
      var lo = m[1] ? parseInt(m[1], 10) : 1, hi = m[2] ? parseInt(m[2], 10) : 100; if (hi < lo) { var tmp = lo; lo = hi; hi = tmp; }
      return { kind: 'reply', text: 'Your number is ' + (lo + Math.floor(Math.random() * (hi - lo + 1))) + '.' };
    }
    if (/^(?:tell me a fact|fun fact|random fact|did you know)$/.test(t)) {
      var FACTS = ['Honey never spoils; edible honey has been found in ancient Egyptian tombs.', 'Octopuses have three hearts and blue blood.', 'A day on Venus is longer than its year.', 'Bananas are berries, but strawberries are not.', 'Lightning is about five times hotter than the surface of the sun.', 'The Eiffel Tower grows about fifteen centimetres taller in summer heat.'];
      return { kind: 'reply', text: FACTS[Math.floor(Math.random() * FACTS.length)] };
    }
    if (/^(?:motivate me|inspire me|give me (?:a )?(?:quote|motivation)|quote of the day)$/.test(t)) {
      var QS = ['The best way to predict the future is to build it.', 'Small steps, taken daily, move mountains.', 'Discipline is choosing what you want most over what you want now.', 'Done is better than perfect, and perfect is built from done.', 'Stay curious, stay relentless, ' + addrName() + '.'];
      return { kind: 'reply', text: QS[Math.floor(Math.random() * QS.length)] };
    }
    if (/^(?:who (?:created|made|built|developed|designed|programmed) you|who is your (?:creator|maker|developer|owner)|who(?:'s| is) your boss|who invented you)$/.test(t))
      return { kind: 'reply', text: 'I was created by MD Humayun Rashid Suchock.' };
    if (/^(?:who are you|what are you|introduce yourself|what is your name|what's your name)$/.test(t))
      return { kind: 'reply', text: 'I am J.A.R.V.I.S, your personal assistant, created by MD Humayun Rashid Suchock. I can talk, call, open apps, type for you and answer questions. Say “help” to see what I can do.' };
    // --- extra skills: lists, password, focus session, chooser, spelling
    if ((m = t.match(/^(?:please )?add (.{1,80}?) to (?:my |the )?([a-z-]{3,14} )?list$/))) {
      var ln = listName(m[2]), li = raw.replace(/^\s*(?:please\s+)?add\s+/i, '').replace(/\s+to (?:my |the )?(?:[A-Za-z-]{3,14} )?list[.!\s]*$/i, '').trim();
      return { kind: 'ui', fn: function () { listAdd(ln, li); }, text: 'Added ' + li + ' to your ' + ln + ' list, ' + addrName() + '.', silent: false };
    }
    if ((m = t.match(/^(?:show|read|open|what(?:'s| is) on|list)(?: me)?(?: out)? (?:my |the )?([a-z-]{3,14} )?list$/)) || (m = t.match(/^what(?:'s| is) on (?:my |the )([a-z-]{3,14}) list$/))) {
      var ln2 = listName(m[1]), it = listGet(ln2);
      return { kind: 'reply', text: it.length ? 'Your ' + ln2 + ' list: ' + it.join(', ') + '.' : 'Your ' + ln2 + ' list is empty. Say “add milk to my ' + ln2 + ' list”.' };
    }
    if ((m = t.match(/^(?:remove|delete|take off|cross off) (.{1,80}?) (?:from|off) (?:my |the )?([a-z-]{3,14} )?list$/))) {
      var ln3 = listName(m[2]), gone = listRemove(ln3, m[1]);
      return { kind: 'reply', text: gone ? 'Removed ' + gone + ' from your ' + ln3 + ' list.' : 'I could not find that on your ' + ln3 + ' list.' };
    }
    if ((m = t.match(/^(?:clear|empty|wipe) (?:my |the )?([a-z-]{3,14} )?list$/))) {
      var ln4 = listName(m[1]);
      return { kind: 'ui', fn: function () { listClear(ln4); }, text: 'Your ' + ln4 + ' list is cleared.', silent: false };
    }
    if ((m = t.match(/^(?:generate|make|create|give me)(?: me)?(?: a)?(?: strong| random| secure)? password(?: (?:of|with|that is) (\d{1,2}) (?:characters|chars|letters))?$/))) {
      var pw = makePassword(Math.max(8, Math.min(40, parseInt(m[1], 10) || 16)));
      return { kind: 'ui', fn: function () { copyTxt(pw); toast('Password copied: ' + pw, 12000); }, text: 'A new password is on your clipboard, ' + addrName() + '. I will not read it aloud. Paste it where you need it.', silent: false, noHistory: true };
    }
    if ((m = t.match(/^(?:start |begin |run )?(?:a |the )?(?:focus|pomodoro)(?: session| timer)?(?: for (\d{1,3}) minutes?)?$/))) {
      var fm = Math.max(1, Math.min(180, parseInt(m[1], 10) || 25));
      return act('timer', String(fm * 60) + '|Focus session over. Take a short break');
    }
    if ((m = t.match(/^(?:choose|pick|decide) (?:between )?(.{1,60}?) (?:or|and) (.{1,60})$/)) || (m = t.match(/^should i (.{1,60}?) or (.{1,60})$/))) {
      var ch = Math.random() < 0.5 ? m[1] : m[2];
      return { kind: 'reply', text: 'I would go with ' + ch.replace(/^(?:the )/, '') + ', ' + addrName() + '.' };
    }
    if ((m = t.match(/^spell (?:the word )?([a-z'-]{2,30})$/)))
      return { kind: 'reply', text: m[1].toUpperCase().split('').join(' ') + '.' };
    if (/^(?:thanks|thank you|thanks jarvis|thank you jarvis|cheers)$/.test(t))
      return { kind: 'reply', text: 'Always a pleasure, ' + addrName() + '.' };
    if (/^(?:good night|goodnight)$/.test(t))
      return { kind: 'reply', text: 'Good night, ' + addrName() + '. Systems will remain on standby.' };
    if (/^(?:how are you|how are you doing)$/.test(t))
      return { kind: 'reply', text: 'All systems nominal, ' + addrName() + '. How may I assist?' };
    if (/^(?:system status|diagnostics|run diagnostics)$/.test(t))
      return { kind: 'reply', text: (function () { var o = providerOrder(), p = perms(); return 'Diagnostics: AI link ' + (o.length ? o[0].name + ' online-ready' : 'not configured') + '; microphone ' + (p.mic ? 'ok' : 'missing') + '; typing control ' + (p.access ? 'ok' : 'off') + '; commands this session ' + cmdCount + '.'; })() };

    if (/^(?:all commands|command list|command cards|(?:show|open) (?:me )?(?:the )?(?:command|commands) (?:cards|list)|examples|show examples)$/.test(t))
      return { kind: 'ui', fn: openCmds, text: 'Here are the things I can do, ' + addrName() + '. Tap one to try it.', silent: true };
    if (/^(?:open|show|view|see) (?:my |the )?(?:chat |conversation )?history$/.test(t))
      return { kind: 'ui', fn: function () { openHistory(''); }, text: 'Opening your history.', silent: true };
    if ((m = t.match(/^search (?:my |the )?(?:chat |conversation )?history (?:for |about )?(.+)$/)))
      return { kind: 'ui', fn: function () { openHistory(m[1]); }, text: 'Searching your history for ' + m[1] + '.', silent: true };
    if ((m = t.match(/^(?:switch|change|set|use|go)(?: to| the| my)* ?(cyan|blue|amber|orange|red|green|purple|mark|friday) (?:theme|mode|colou?rs?)$/)) || (m = t.match(/^(?:change|switch|set) (?:the |my )?(?:theme|colou?rs?)(?: to)? (cyan|blue|amber|orange|red|green|purple|mark|friday)$/))) {
      var thn = { blue: 'cyan', orange: 'amber' }[m[1]] || m[1];
      return { kind: 'ui', fn: function () { S.theme = thn; applyTheme(thn); save(); }, text: 'Theme changed to ' + thn + '.', silent: false };
    }
    if (/^(?:help|what can you do|what can i say|commands|show commands|show help)$/.test(t))
      return { kind: 'reply', text: 'Try: “call Mom”, “open YouTube”, “play lofi music on YouTube”, “weather in Dhaka”, “set a timer for 5 minutes”, “remind me to call Mom at 5 pm”, “wake me at 7”, “flashlight on”, “write an email in Notepad”, “remember my wifi is …”, “show my notes”, “delete note 2”, “what is 15% of 240”, “good morning” for a briefing, “every day at 8 remind me to …”, “snooze 10 minutes”, “show history”, “system monitor” for live graphs, “how much storage do I have”, “convert 5 km to miles”, “days until Christmas”, “show command cards” for tappable examples, “copy that”, “speak Bangla”, “flip a coin”, “roll a dice”, “tell me a fact”, “motivate me”, “system status”.' };
    if ((m = t.match(/^(?:please )?(?:remember|keep in mind|store)(?: that)? (my .+|that .+? (?:is|are|was|lives?|stays?|works?|starts?|ends?) .+)$/)) && !/^(?:remember|keep in mind) to\b/.test(t)) {
      var fact = raw.replace(/^\s*(?:please\s+)?(?:remember|note|save|keep in mind|store)(?: that)?\s+/i, '').replace(/[.!\s]+$/, '').trim();
      return { kind: 'ui', fn: function () { memAdd(fact); }, text: 'Noted, ' + addrName() + '. I will remember that ' + memVoice(fact) + '.', silent: false };
    }
    if (/^(?:what do you (?:remember|know) about me|what (?:have|did) i (?:told|tell) you|show (?:me )?(?:my )?(?:memory|memories|facts)|(?:open|list) (?:my )?(?:memory|memories)|what do you remember)$/.test(t))
      return { kind: 'ui', fn: openMemory, text: memGet().length ? 'Here is everything I remember, ' + addrName() + '.' : 'I have nothing saved yet. Say “remember my gym is at 6”.', silent: false };
    if ((m = t.match(/^(?:what(?:'s| is| are| was)|where(?:'s| is)|when(?:'s| is)|who(?:'s| is)|do you remember|tell me|recall|remind me(?: about)?) (?:about )?(my .+)$/)) && memGet().length) {
      var hits = memFind(m[1]);
      if (hits.length) return { kind: 'reply', text: hits.slice(0, 2).map(function (h) { return memVoice(h.f); }).join('. ').replace(/^./, function (c) { return c.toUpperCase(); }) + ', ' + addrName() + '.' };
    }
    if (/^forget (?:everything|all)(?: you (?:remember|know))?(?: about me)?$/.test(t))
      return { kind: 'ui', fn: function () { askConfirm('Erase everything I remember about you?', function () { memSet([]); respond('Memory erased, ' + addrName() + '.'); }); }, noHistory: true };
    if ((m = t.match(/^forget (?:that |about )?(my .+)$/)) && memFind(m[1]).length) {
      var gone = memFind(m[1])[0];
      return { kind: 'ui', fn: function () { memSet(memGet().filter(function (q) { return !(q.t === gone.t && q.f === gone.f); })); }, text: 'Forgotten, ' + addrName() + '.', silent: false };
    }
    if (/^(?:news|the news|latest news|top news|news headlines|headlines|what(?:'s| is) (?:in )?the news|what(?:'s| is) the latest news|news briefing|morning news)$/.test(t))
      return hasSearch() ? { kind: 'tool', tool: 'websearch', arg: 'top world news headlines today' } : { kind: 'reply', text: 'To read you the news I need a web search key, ' + addrName() + '. Add a free Tavily key in Settings under Services.' };
    if (/^(?:shut ?down|power down|power off|go to sleep|sleep mode|goodbye|good bye|bye bye|see you later|see you tomorrow)(?: jarvis)?$/.test(t))
      return { kind: 'ui', fn: function () { stopSpeakingNow(); setTimeout(shutdownSeq, 900); }, text: 'Powering down, ' + addrName() + '. Call me when you need me.', silent: false };
    if (/^(?:offline mode|offline commands|what (?:can|do) you do offline|what works offline|what works without (?:the )?internet|what can you do without (?:the )?internet)$/.test(t))
      return { kind: 'reply', text: 'Offline I can ' + OFFLINE_OK + '.' };
    if ((m = t.match(/^(?:remember|note|make a note|take a note|save a note)(?: that)?(?: to)? (.+)$/)))
      return { kind: 'ui', fn: function () { var n = notesGet(); n.push(raw.replace(/^\s*(?:remember|note|make a note|take a note|save a note)(?: that)?(?: to)?\s+/i, '').trim()); notesSet(n.slice(-100)); }, text: 'Noted, ' + addrName() + '.' };
    if (/^(?:open|go to)(?: my| the)? notes(?: app| panel| page)?$|^(?:add|write|start) (?:a )?(?:new )?note$/.test(t))
      return { kind: 'ui', fn: function () { openNotes(true); }, text: 'Opening your notes, ' + addrName() + '.', silent: true };
    if (/^(?:show|read|list|what are)(?: me)?(?: all)?(?: my| the)? notes$/.test(t) || /^what did i ask you to remember$/.test(t))
      return { kind: 'reply', text: (function () { var n = notesGet(); return n.length ? 'Your notes:\n' + n.map(function (x, i) { return (i + 1) + '. ' + x; }).join('\n') : 'You have no notes yet.'; })() };
    var tnote = t.replace(/^(delete|remove|erase|forget|cancel) (?:my |the )?(last|latest|first|second|third|fourth|fifth|\d+(?:st|nd|rd|th)) note$/, '$1 note $2');
    if ((m = tnote.match(/^(?:delete|remove|erase|forget|cancel) (?:my |the )?notes?(?: number| no\.?| #)? ?(.+)$/)) && !/^all\b/.test(m[1])) {
      var WN = { one: 1, first: 1, two: 2, second: 2, to: 2, too: 2, three: 3, third: 3, four: 4, for: 4, fourth: 4, five: 5, fifth: 5, six: 6, sixth: 6, seven: 7, seventh: 7, eight: 8, eighth: 8, nine: 9, ninth: 9, ten: 10, tenth: 10 };
      var nts = notesGet(), want = [], bad = false;
      m[1].replace(/(?:number|no\.?|#|and|&|,)/g, ' ').split(/\s+/).forEach(function (w) {
        if (!w) return;
        var n = /^\d+$/.test(w) ? parseInt(w, 10) : (w === 'last' || w === 'latest' ? nts.length : WN[w.replace(/(?:st|nd|rd|th)$/, '')] || WN[w]);
        if (!n) { bad = true; return; }
        if (want.indexOf(n) < 0) want.push(n);
      });
      if (want.length && !bad) {
        var ok = want.filter(function (n) { return n >= 1 && n <= nts.length; }).sort(function (a, b) { return a - b; });
        if (!ok.length) return { kind: 'reply', text: nts.length ? 'There is no such note. You have ' + nts.length + ' note' + (nts.length > 1 ? 's' : '') + '.' : 'You have no notes to delete.' };
        var gone = ok.map(function (n) { var x = nts[n - 1]; return x.length > 40 ? x.slice(0, 40) + '…' : x; });
        return {
          kind: 'ui',
          fn: function () { var cur = notesGet(); notesSet(cur.filter(function (x, i) { return ok.indexOf(i + 1) < 0; })); },
          text: ok.length === 1 ? 'Deleted note ' + ok[0] + ': ' + gone[0] + '.' : 'Deleted notes ' + ok.join(' and ') + '.'
        };
      }
    }
    if (/^(?:clear|delete|erase) (?:all )?(?:my |the )?notes$/.test(t))
      return { kind: 'ui', fn: function () { notesSet([]); }, text: 'All notes erased.' };
    if (/^(?:copy that|copy this|copy the (?:last )?(?:reply|answer|message)|copy it)$/.test(t))
      return { kind: 'ui', fn: function () { var last = ''; for (var i = history.length - 2; i >= 0; i--) if (history[i].role === 'assistant') { last = history[i].content; break; } if (B && B.copyText) B.copyText(last); }, text: 'Copied to the clipboard.' };
    var sk = window.JarvisAgents && window.JarvisAgents.matchSkill(String(raw).replace(/^(?:hey|ok|okay|hi|hello|yo)?\s*,?\s*jarvis[\s,:-]*/i, ''));
    if (sk) return sk.missing ? { kind: 'reply', text: 'I have no skill called ' + sk.missing + '. Say \u201cmy skills\u201d to see them, ' + addrName() + '.' } :
      { kind: 'ui', silent: true, text: 'Applying the ' + sk.skill.name + ' skill\u2026', fn: function () { if (!agentsInit()) return; window.JarvisAgents.runSkill(sk.skill, sk.text, function (r) { respond(r.ok ? r.text : 'That skill failed: ' + shortWhy(r.error) + '.'); }); } };
    if ((m = /^(?:summari[sz]e|tldr|polish|rewrite)(?: this| the following| it)?\s*[:\-]\s*([\s\S]{12,})$/i.exec(String(raw).replace(/^(?:hey|ok|okay|hi|hello|yo)?\s*,?\s*jarvis[\s,:-]*/i, ''))) && window.JarvisAgents) {
      var skw = window.JarvisAgents.resolveSkill(/^polish|^rewrite/i.test(t) ? 'polish' : 'summarize'), skt = m[1];
      if (skw) return { kind: 'ui', silent: true, text: 'Working on it, ' + addrName() + '.', fn: function () { if (!agentsInit()) return; window.JarvisAgents.runSkill(skw, skt, function (r) { respond(r.ok ? r.text : 'That skill failed: ' + shortWhy(r.error) + '.'); }); } };
    }
    if ((m = /^(?:keep an eye on|watch the topic|follow the topic|add (.+) to my watch ?list)\s*(.*)$/.exec(t)) && (m[1] || m[2]))
      return { kind: 'ui', silent: true, fn: function () { if (!agentsInit()) return; respond(window.JarvisAgents.addWatch(m[1] || m[2]).msg); } };
    if (/^(?:run |do )?(?:a )?(?:system )?(?:diagnostics?|self[- ]?test|health check|system check|doctor)$/.test(t))
      return { kind: 'ui', silent: true, fn: function () { var sd = sysGet(), bits = []; if (typeof sd.batt === 'number') bits.push('battery ' + Math.round(sd.batt) + ' percent' + (sd.charging ? ' and charging' : '')); if (typeof sd.ramPct === 'number') bits.push('memory ' + Math.round(sd.ramPct) + ' percent in use'); bits.push(navigator.onLine === false ? 'no internet' : 'internet online'); bits.push(providerOrder().length + ' AI provider' + (providerOrder().length === 1 ? '' : 's') + ' ready');
        var ag = ''; try { if (agentsInit()) ag = ' ' + window.JarvisAgents.health(); } catch (e) { /* ignore */ } respond('Diagnostics complete, ' + addrName() + '. ' + bits.join(', ').replace(/^./, function (c) { return c.toUpperCase(); }) + '.' + ag); } };
    if ((m = /^(?:deep research|research|investigate|do research on|research on)\s+(.{3,160})$/.exec(t)))
      return { kind: 'ui', fn: function () { chatResearch(m[1]); }, text: 'Researching that, ' + addrName() + '.', silent: true };
    if (/^(?:open |show |show me )?(?:my )?(?:agents|skills|ai skills|watch list|my watches|insights|ai insights|usage insights)$/.test(t))
      return { kind: 'ui', fn: function () { if (agentsInit()) respond(window.JarvisAgents.summary(/skills/.test(t) ? 'skills' : /watch/.test(t) ? 'watch' : /insights/.test(t) ? 'insights' : 'research')); }, silent: true };
    if (/^(?:good morning|good evening|good afternoon|briefing|daily briefing|brief me|status report|status)$/.test(t))
      return { kind: 'brief' };
    if (/^(?:open |show |show me )?(?:my |the )?(?:dashboard|home dashboard|overview)$/.test(t))
      return { kind: 'ui', fn: openDashboard, text: 'Opening your dashboard, ' + addrName() + '.', silent: true };
    if ((m = t.match(/^(?:what(?:'s| is| do i have)?(?: on)?|show|open|check|read)?\s*(?:me )?(?:my |the )?(?:phone )?(?:calendar|agenda|schedule|events|appointments|meetings)(?: for| on)?(?: (today|tomorrow|this week|next week|the week))?$|^what do i have (today|tomorrow|this week)$|^do i have (?:any )?(?:events|meetings|appointments)(?: (today|tomorrow|this week))?$/)))
      { var w = m[1] || m[2] || m[3] || 'today'; return { kind: 'cal', days: /tomorrow/.test(w) ? 2 : /week/.test(w) ? 7 : 1, label: w === 'the week' ? 'this week' : w }; }
    if (/^(?:what(?:'s| is) my )?next (?:event|meeting|appointment)$|^when(?:'s| is) my next (?:event|meeting|appointment)$/.test(t))
      return { kind: 'cal', days: 7, label: 'this week', next: true };
    if (/^(?:system monitor|show (?:me )?(?:the )?(?:system )?(?:graphs?|charts?|monitor|dashboard|stats|statistics)|(?:battery|system|usage) graphs?|dashboard|my stats|show my stats|usage report|weekly report|activity report)$/.test(t))
      return { kind: 'ui', fn: openMonitor, text: 'Opening the system monitor, ' + addrName() + '.', silent: true };
    if (/^(?:how much )?(?:storage|free space|disk space|space)(?: (?:do i have|is left|is free|left|is used|used))?(?: on my phone)?$|^how much (?:storage|space) (?:do i have|is left|is free|have i (?:got|used))$/.test(t))
      return { kind: 'sys', card: 'sto', fn: function (d) { return d.stoFreeGB !== undefined ? 'Storage: ' + d.stoFreeGB + ' GB free of ' + d.stoTotalGB + ' GB (' + d.stoPct + '% used).' : 'I cannot read storage here.'; } };
    if (/^(?:how much )?(?:memory|ram)(?: (?:usage|is used|is free|do i have|used|left))?$|^how much (?:memory|ram) (?:is (?:used|free)|do i have|have i (?:got|used))$/.test(t))
      return { kind: 'sys', card: 'ram', fn: function (d) { return d.ramPct !== undefined ? 'Memory: ' + d.ramPct + '% in use (' + d.ramUsedMB + ' of ' + d.ramTotalMB + ' MB).' : 'I cannot read memory here.'; } };
    if (/^(?:network status|network|internet status|am i online|am i connected|what network am i on|which network)$/.test(t))
      return { kind: 'sys', card: 'net', fn: function (d) { return d.net === 'wifi' ? 'You are online over Wi-Fi.' : d.net === 'mobile' ? 'You are online over mobile data.' : 'You appear to be offline.'; } };
    if (/^(?:battery (?:temperature|temp|health)|how hot is (?:my|the) phone|is my phone hot|phone temperature)$/.test(t))
      return { kind: 'sys', card: 'temp', fn: function (d) { return d.temp !== undefined ? 'Battery temperature is ' + d.temp + ' degrees Celsius' + (d.temp >= 42 ? ' — rather warm, let it rest.' : '.') : 'I cannot read the temperature here.'; } };
    if (/^(?:uptime|how long has my phone been (?:on|running)|phone uptime)$/.test(t))
      return { kind: 'sys', fn: function (d) { var mm = d.uptimeMin || 0, dd = Math.floor(mm / 1440), hh = Math.floor((mm % 1440) / 60); return 'Your phone has been running for ' + (dd ? dd + ' day' + (dd > 1 ? 's' : '') + ' ' : '') + hh + ' hour' + (hh === 1 ? '' : 's') + ' and ' + (mm % 60) + ' minutes.'; } };
    if ((m = t.match(/^(?:convert|change) (\d+(?:\.\d+)?) ?([a-z°]+(?: per hour)?) (?:to|in|into) ([a-z°]+(?: per hour)?)$/)) || (m = t.match(/^how many ([a-z°]+) (?:are )?in (\d+(?:\.\d+)?) ?([a-z°]+)$/)) && (m = [m[0], m[2], m[3], m[1]])) {
      var cv2 = convertUnits(parseFloat(m[1]), m[2], m[3]);
      if (cv2) return { kind: 'reply', text: m[1] + ' ' + cv2.from + ' = ' + cv2.val + ' ' + cv2.to + '.' };
    }
    if ((m = t.match(/^(?:how many )?days (?:until|till|to|left (?:until|till|for)) (.+)$/))) {
      var du = daysUntil(m[1]);
      if (du) return { kind: 'reply', text: du };
    }
    if ((m = t.match(/^(?:calculate |work out |what(?:'s| is) )?(?:a |the )?tip(?: of)? (\d+(?:\.\d+)?) ?(?:%|percent)? (?:on|of) (\d+(?:\.\d+)?)(?: (?:split )?(?:between|among|by|for) (\d+)(?: people)?)?$/))) {
      var bill = parseFloat(m[2]), tp = Math.round(bill * parseFloat(m[1])) / 100, tot2 = bill + tp, ppl = m[3] ? Math.max(1, parseInt(m[3], 10)) : 1;
      var fm = function (x) { return (Math.round(x * 100) / 100).toFixed(2); };
      return { kind: 'reply', text: 'Tip is ' + fm(tp) + ', total ' + fm(tot2) + (ppl > 1 ? ', which is ' + fm(tot2 / ppl) + ' each for ' + ppl + ' people.' : '.') };
    }
    if ((m = t.match(/^(?:calculate|compute|what(?:'s| is)|how much is|solve)? ?(.*\d.*)$/)) && /^[\d\s.,+\-*/x×÷%()a-z]+$/.test(m[1]) && /\d\s*(?:%\s*of|percent of|%|\+|-|\*|\/|x|×|÷|plus|minus|times|multiplied by|divided by|over|percent|of)\s*\(?\d/.test(m[1]) && !/[a-z]{2,}/.test(m[1].replace(/plus|minus|times|multiplied by|divided by|over|percent|of/g, ''))) {
      var cv = calc(m[1]);
      if (cv !== null) return { kind: 'reply', text: m[1].trim() + ' = ' + cv };
    }

    if ((m = t.match(/^(?:speak|talk|reply|listen|switch|change(?: language)?)(?: to| in)? (bangla|bengali|hindi|english|urdu|arabic)(?: language)?$/))) {
      var LC = { bangla: 'bn-BD', bengali: 'bn-BD', hindi: 'hi-IN', english: 'en-GB', urdu: 'ur-PK', arabic: 'ar-SA' }[m[1]];
      return { kind: 'ui', fn: function () { S.lang = LC; save(); }, text: m[1] === 'english' ? 'Switching to English.' : 'Switching to ' + m[1].charAt(0).toUpperCase() + m[1].slice(1) + '. You can speak to me in it now.', silent: false };
    }
    // typing into other apps (original capitalisation kept)
    var rawT = raw.replace(/[“”"]/g, '').replace(/\s+/g, ' ').trim()
      .replace(/^(?:hey|ok|okay|hi|hello|yo)?\s*,?\s*jarvis[\s,:-]*/i, '').replace(/^(?:can you|could you|would you|will you)\s+/i, '').replace(/^please\s+/i, '').replace(/\s+please$/i, '');
    var NOTE_APPS = '(?:notepad|notes?|memo|keep|google keep|samsung notes|gmail|mail|whatsapp|telegram|messages?|messenger|docs|google docs|word|sms)';
    var GEN = /^(?:me |us )?(?:an? |the |some |my |one |long |short |formal |polite |professional )*(?:\w+ ){0,3}?(?:letter|e-?mail|essay|poem|story|code|program|script|function|paragraph|article|report|application|cv|resume|speech|song|html|python|javascript|java|css|c\+\+)\b|^(?:about|on) /i;
    var tApp = '', tTxt = '';
    if ((m = rawT.match(new RegExp('^(?:open )?(' + NOTE_APPS + ')(?: app)?(?: and| then)?,? (?:type|write)(?: down)? (.+)$', 'i')))) { tApp = m[1]; tTxt = m[2]; }
    else if ((m = rawT.match(new RegExp('^(?:type|write)(?: down)? (.+?) (?:in|on|into|in to) (?:the |my )?(' + NOTE_APPS + ')(?: app)?[.!]?$', 'i')))) { tTxt = m[1]; tApp = m[2]; }
    else if ((m = rawT.match(/^type(?: out)? (.+?) (?:in|on|into) (?:the |my )?([a-z][a-z0-9 ]{1,24}?)(?: app)?[.!]?$/i)) && !/^(?:the )?(?:box|field|text ?box|search ?bar|here|there|english|hindi|bangla|bengali)$/i.test(m[2])) { tTxt = m[1]; tApp = m[2]; }
    else if ((m = rawT.match(/^(?:type|type out|write down|dictate) (?!of\b|is\b|are\b|a\b.*\bof\b)(.+)$/i))) { tTxt = m[1].replace(/[.!]$/, ''); }
    if (tTxt) {
      if (GEN.test(tTxt.replace(/\bnew (?:paragraph|line)\b/gi, ''))) return null;           // "write a letter…" is for the AI, which formats it properly
      return act('type', fmtDictation(tTxt), tApp);
    }
    if ((m = t.match(/^(?:align|justify)(?: the)?(?: text)?(?: to)?(?: the)? ?(left|right|center|centre|justify|justified)?$/)) && (m[1] || /justify/.test(t))) return act('align', (m[1] || 'justify').replace('centre', 'center').replace('justified', 'justify'));
    if ((m = t.match(/^(left|right|center|centre|justify) (?:align|justify)(?: the text)?$|^(center|centre) the text$/))) return act('align', (m[1] || m[2]).replace('centre', 'center'));
    if (/^(?:answer|pick up|pickup|accept|receive|take)(?: the| this| that| my)?(?: incoming)?(?: phone)? ?(?:call|phone)$/.test(t))
      return act('callanswer', '', '', true);
    if (/^(?:reject|decline|dismiss|cut|ignore)(?: the| this| that| my)?(?: incoming)?(?: phone)? ?(?:call|phone)$/.test(t))
      return act('callreject', '', '', true);
    if (/^(?:end|stop|finish|hang up)(?: the| this)? ?call$|^hang up$|^(?:good ?bye|bye|bye bye|that'?s all|that is all)$/.test(t))
      return { kind: 'ui', fn: endCall, text: 'Ending the call, ' + addrName() + '. Tap the ball whenever you need me.', silent: false };
    var ORD = { first: 1, '1st': 1, one: 1, second: 2, '2nd': 2, two: 2, third: 3, '3rd': 3, three: 3, fourth: 4, '4th': 4, four: 4, fifth: 5, '5th': 5, five: 5 };
    if ((m = t.match(/^(?:play|open|start|watch|click|tap|select)(?: on)? (?:the )?(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th)(?: one| video| result| song| short)?$/)))
      return act('playnth', String(ORD[m[1]]));
    if ((m = t.match(/^(?:play|open|start|watch|select) (?:video|result|number) (\d)$/))) return act('playnth', m[1]);
    if (/^(?:play|start|watch) (?:the |that )?(?:video|result|top result|top video)$/.test(t)) return act('playnth', '1');
    var fd = feedIntent(t); if (fd) return fd;
    if (/^swipe (left|right)$/.test(t)) return act('swipe', t.split(' ')[1]);
    if (/^(?:like|subscribe)(?: (?:to )?(?:this |the )?(?:video|channel|short))?$/.test(t)) return act('tap', t.split(' ')[0]);
    if (/^skip (?:the )?ads?$/.test(t)) return act('tap', 'skip');
    if (/^(?:full ?screen|go full ?screen|enter full ?screen)$/.test(t)) return act('tap', 'full screen');
    if (/^(?:go back|press back|back button|tap back)$/.test(t)) return act('key', 'back');
    if (/^(?:go home|press home|home screen|go to the home screen|show (?:the )?home screen)$/.test(t)) return act('key', 'home');
    if (/^(?:(?:show |open )?(?:the )?recent apps|recents|app switcher)$/.test(t)) return act('key', 'recents');
    if (/^(?:(?:open|pull down|show) (?:the )?notifications?(?: panel| shade)?|notification panel)$/.test(t)) return act('key', 'notifications');
    if (/^(?:open |pull down )?(?:the )?quick settings$/.test(t)) return act('key', 'quicksettings');
    if (/^(?:clear|erase|delete) (?:the )?(?:text|field|text ?box|what you typed)$/.test(t)) return act('key', 'clear');
    if (/^(?:new line|next line|press enter|enter)$/.test(t)) return act('key', 'enter');
    if ((m = t.match(/^(?:tap|click|press|hit) (?:on )?(?:the )?(.{2,40}?)(?: button)?$/)) && !/^(?:back|home|enter)$/.test(m[1]))
      return act('tap', m[1]);

    if ((m = t.match(/^(?:what(?:'s| is) )?(?:the )?(?:current )?time(?: is it)?(?: now| right now)?$|^what time is it(?: now| right now)?$|^tell me the time$/)))
      return { kind: 'reply', text: 'It is ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + ', ' + addrName() + '.' };
    if (/^(?:what(?:'s| is) )?(?:the |today's )?(?:current |today's )?date(?: today)?$|^what day is (?:it|today)$|^what is today$/.test(t))
      return { kind: 'reply', text: 'Today is ' + new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + '.' };
    if (/battery/.test(t) && t.length < 45) return act('battery', '', '', true);

    if ((m = t.match(/^(?:(?:what(?:'s| is)|how(?:'s| is)) )?(?:the )?(?:current )?(?:weather|temperature|forecast)(?: like)?(?: (?:today|now|right now|outside|currently))?(?: (?:in|at|for|of) (.+?))?(?: (?:today|now|right now))?$/)))
      return { kind: 'tool', tool: 'weather', arg: (m[1] || S.services.city || '').trim() };
    if (hasSearch() && (m = t.match(/^(?:research|search the web for|web search for|find online|look online for|google search for|find out about|look up online) (.+)$/)))
      return { kind: 'tool', tool: 'websearch', arg: m[1].trim() };

    if ((m = t.match(/^(?:turn |switch )?(on|off)?\s*(?:the |my )?(?:flash ?light|torch)(?: (on|off))?$/)))
      return act('torch', m[1] || m[2] || 'toggle');
    if ((m = t.match(/^(?:turn |switch )(on|off) (?:the )?(?:light|flash)$/))) return act('torch', m[1]);

    if ((m = t.match(/^(?:turn |set |make it )?(?:the )?(?:volume|sound) (up|down)$/)) || (m = t.match(/^(?:turn it|make it|turn) (up|down)$/)))
      return act('volume', m[1]);
    if ((m = t.match(/^(louder|quieter)$/))) return act('volume', m[1] === 'louder' ? 'up' : 'down');
    if ((m = t.match(/^(?:set )?(?:the )?volume (?:to |at )?(\d{1,3})(?: ?%| percent)?$/))) return act('volume', m[1]);
    if (/^(?:max(?:imum)? volume|volume (?:to )?max(?:imum)?|full volume)$/.test(t)) return act('volume', 'max');
    if ((m = t.match(/^(mute|unmute)(?: the)?(?: phone| volume| sound)?$/))) return act('volume', m[1]);

    if ((m = t.match(/^(play|pause|resume|next|previous|skip|go back)(?: the)?(?: music| song| track| media| video| playback)?$/)))
      return act('media', m[1] === 'resume' ? 'play' : m[1] === 'skip' ? 'next' : m[1] === 'go back' ? 'previous' : m[1]);
    if ((m = t.match(/^(next|previous) (?:song|track)$/))) return act('media', m[1]);

    if ((m = t.match(/^(?:open |go to )?(wifi|wi-fi|bluetooth|display|sound|location|default apps)(?: settings)?$/)) && /settings|^(wifi|wi-fi|bluetooth)$/.test(t)) {
      var w = m[1].replace('wi-fi', 'wifi'); return act('settings', w === 'default apps' ? 'defaultapps' : w);
    }
    if (/^(?:open )?(?:android |phone |device )settings$|^open settings$/.test(t)) return act('settings', 'main');

    if ((m = t.match(/(?:set (?:a |an )?)?timer (?:for )?(\d+(?:\.\d+)?)\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?)/)) ||
        (m = t.match(/(?:set (?:a |an )?)?(\d+(?:\.\d+)?)[ -]*(hours?|hrs?|minutes?|mins?|seconds?|secs?)(?: timer)/)))
      return act('timer', String(unitSeconds(m[1], m[2])));
    // reminders: "remind me to call mom at 5 pm" / "remind me at 5 to call mom" / "remind me in 20 minutes to drink water"
    function remTask(x) { x = (x || '').replace(/[|\]\[]/g, ' ').replace(/\s+/g, ' ').trim(); return x ? x.charAt(0).toUpperCase() + x.slice(1, 60) : ''; }
    function remTime(hh, mm, ap) {
      var h = parseInt(hh, 10), mi = mm ? parseInt(mm, 10) : 0; ap = (ap || '').replace(/\./g, '');
      if (ap === 'pm' && h < 12) h += 12; else if (ap === 'am' && h === 12) h = 0;
      else if (!ap && h <= 12) {
        var now = new Date(), cand = [h % 12, (h % 12) + 12], best = null;
        cand.forEach(function (c) { var d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), c, mi, 0); if (d <= now) d.setDate(d.getDate() + 1); if (!best || d < best.d) best = { d: d, h: c }; });
        h = best.h;
      }
      return h + ':' + (mi < 10 ? '0' : '') + mi;
    }
    // repeating: "remind me every day at 8 am to take medicine", "set an alarm every friday at 7", "wake me on weekdays at 6:30"
    function alarmish(x) {
      var q;
      if ((q = x.match(/^remind me to (.+?)\s+(?:at|by) (\d{1,2})(?:[: ](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?$/))) return { hm: remTime(q[2], q[3], q[4]), task: remTask(q[1]) };
      if ((q = x.match(/^remind me (?:at|by) (\d{1,2})(?:[: ](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\s*(?:to|that|about)\s+(.+)$/))) return { hm: remTime(q[1], q[2], q[3]), task: remTask(q[4]) };
      if ((q = x.match(/(?:(?:set (?:an |a )?)?alarm|wake me(?: up)?) (?:for|at|by) (\d{1,2})(?:[: ](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?(?:\s*(?:,|and)?\s*(?:to|for|so i can|so i could|and remind me to|remind me to|called|named|labell?ed(?: as)?)\s+(.+))?/))) {
        var hh = parseInt(q[1], 10), mi = q[2] ? parseInt(q[2], 10) : 0, ap = (q[3] || '').replace(/\./g, '');
        if (ap === 'pm' && hh < 12) hh += 12; if (ap === 'am' && hh === 12) hh = 0;
        return { hm: hh + ':' + (mi < 10 ? '0' : '') + mi, task: remTask((q[4] || '').replace(/^(?:me |my )(?=to\b)/, '').replace(/^to\s+/, '')) };
      }
      return null;
    }
    var rp = repeatOf(t);
    if (rp && /(?:remind|alarm|wake)/.test(rp.rest)) {
      var al = alarmish(rp.rest);
      if (al) return act('alarm', al.hm + '|' + al.task + '|' + rp.days.join(','));
    }
    if ((m = t.match(/^snooze(?: (?:it |the (?:alarm|reminder) )?(?:for )?(\d{1,3})(?: ?(?:min|mins|minutes?))?)?$/)) || (m = t.match(/^remind me again in (\d{1,3}) ?(?:min|mins|minutes?)$/))) {
      var sn = Math.max(1, Math.min(180, parseInt(m[1] || '10', 10))), lastR = remsGet().slice(-1)[0];
      return act('timer', String(sn * 60) + '|' + ((lastR && lastR.task) || 'Snoozed reminder'));
    }
    if (/^(?:show|list|read|what are|what's)(?: me)?(?: all)?(?: my| the)? reminders$|^what reminders do i have$/.test(t))
      return { kind: 'reply', text: (function () { var l = remList(); return l.length ? 'Reminders I set for you:\n' + l.map(function (x, i) { return (i + 1) + '. ' + x; }).join('\n') : 'I have no upcoming reminders of mine on record, ' + addrName() + '.'; })() };
    if (/^(?:clear|forget|reset) (?:all )?(?:my |the )?reminders?(?: list)?$/.test(t))
      return { kind: 'ui', fn: function () { remsSet([]); }, text: 'I cleared my own reminder list. Alarms already in your Clock app stay there; remove them in the Clock app if you do not want them.' };
    if ((m = t.match(/^remind me (?:in|after) (\d+(?:\.\d+)?)\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?)\s*(?:to|that|about)?\s*(.+)$/)))
      return act('timer', String(unitSeconds(m[1], m[2])) + '|' + remTask(m[3].replace(/^to\s+/, '')));
    if ((m = t.match(/^remind me to (.+?)\s+(?:at|by) (\d{1,2})(?:[: ](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?$/)))
      return act('alarm', remTime(m[2], m[3], m[4]) + '|' + remTask(m[1]));
    if ((m = t.match(/^remind me (?:at|by) (\d{1,2})(?:[: ](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\s*(?:to|that|about)\s+(.+)$/)))
      return act('alarm', remTime(m[1], m[2], m[3]) + '|' + remTask(m[4]));

    if ((m = t.match(/(?:(?:set (?:an |a )?)?alarm|wake me(?: up)?) (?:for|at|by) (\d{1,2})(?:[: ](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?(?:\s*(?:,|and)?\s*(?:to|for|so i can|so i could|and remind me to|remind me to|called|named|labell?ed(?: as)?)\s+(.+))?/))) {
      var h = parseInt(m[1], 10), mi = m[2] ? parseInt(m[2], 10) : 0, ap = (m[3] || '').replace(/\./g, '');
      if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0;
      var task = (m[4] || '').replace(/[|\]\[]/g, ' ').replace(/\s+/g, ' ').replace(/^(?:me |my )(?=to\b)/, '').replace(/^to\s+/, '').trim();
      if (task) task = task.charAt(0).toUpperCase() + task.slice(1);
      return act('alarm', h + ':' + (mi < 10 ? '0' : '') + mi + (task ? '|' + task.slice(0, 60) : ''));
    }

    if ((m = t.match(/^(?:send (?:a )?(?:text|message|sms)(?: message)? to|text|sms|message|whatsapp) (.+?)(?: (?:saying|that says|and say|and tell (?:him|her|them)|say|with message|:) (.+))?$/)))
      return act('sms', m[1], m[2] || '');
    if ((m = t.match(/^(?:call|dial|phone|ring|make a call to|give a call to|give (.+) a call)(?: (.+))?$/))) {
      var who = m[2] || m[1] || ''; who = who.replace(/^(?:to )/, '').replace(/ (?:on|with|using|in) (?:the )?speaker(?:phone)?(?: mode)?$/, '');
      if (who) return act('call', who);
    }

    if ((m = t.match(/^(?:play|watch)\s+(.+?)\s+(?:on|in|from)\s+(?:youtube|you tube)$/))) return act('youtube', m[1], 'play');
    if ((m = t.match(/^(?:search(?: for)?|find|show me)\s+(.+?)\s+(?:on|in|from)\s+(?:youtube|you tube)$/))) return act('youtube', m[1]);
    if ((m = t.match(/^(?:open|launch|start|go to|run)\s+(?:the\s+)?(?:youtube|you tube)(?: app)?(?:\s+and\s+(search|play|search for|look up)\s+(.+))?$/))) return act('youtube', m[2] || '', m[1] === 'play' ? 'play' : '');
    if ((m = t.match(/^(?:youtube|you tube)\s+(.+)$/))) return act('youtube', m[1]);

    if ((m = t.match(/^(?:where is|show me|find|show)\s+(.+?)\s+on (?:the |google )?maps?$/))) return act('map', m[1]);
    if ((m = t.match(/^(?:navigate|directions?|route|take me|drive me|guide me)(?: to| for)?\s+(.+)$/))) return act('navigate', m[1]);
    if ((m = t.match(/^(?:search|google|look up|search for|search the web for|web search|search online for)\s+(?:for\s+)?(.+?)(?:\s+on (?:google|the web|the internet|chrome))?$/)))
      return act('search', m[1]);

    if ((m = t.match(/^(?:open|launch|start|run|go to|switch to)\s+(?:the\s+)?(.+?)(?:\s+app| application)?$/))) {
      var target = m[1];
      if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/.test(target.replace(/\s+dot\s+/g, '.'))) return act('url', target.replace(/\s+dot\s+/g, '.'));
      return act('open', target);
    }
    return null;
  }

  function runLocalTool(li) {
    var n = addrName();
    if (li.tool === 'weather') {
      if (!hasWeather()) { respond('My weather module needs an OpenWeather key, ' + n + '. Add it in Settings under Services.'); return; }
      if (!li.arg) { respond('Which city, ' + n + '? You can also set a default city in Settings.'); return; }
    }
    setState('thinking');
    var typing = addTyping();
    failLog = [];
    runTool(li.tool, li.arg, function (d) {
      if (!d.ok) { typing.remove(); history.pop(); respondError(d.error, d.error); return; }
      if (li.tool === 'weather') { typing.remove(); respond(formatWeather(d.data)); wxCard(d.data); return; }
      var order = providerOrder();
      if (order.length) tryProvider(order, 0, typing, 'Web search results for "' + li.arg + '":\n' + formatSearch(d.data));
      else { typing.remove(); respond(spokenSearchFallback(d.data)); }
    });
  }


  /* ------------------------------------------------------------------ mini features: notes, calculator, briefing */
  function notesGet() { try { var a = JSON.parse(store.get('notes') || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function notesSet(a) { var j = JSON.stringify(a); store.set('notes', j); try { if (B && B.notesSync) B.notesSync(j); } catch (e) { /* ignore */ } notesSyncSoon(); }
  var notesSyncT = 0; function notesSyncSoon() { clearTimeout(notesSyncT); notesSyncT = setTimeout(function () { if (typeof lifeSync === 'function') lifeSync(); }, 800); }
  /* NOTES panel: write a note in one tap, see them all, delete one. Opened by the home-screen notes widget, by "open notes", or from the dashboard. */
  var notesP = null;
  function openNotes(focusAdd) {
    if (!notesP) notesP = makePanel('notes', 'NOTES');
    var body = notesP.body;
    function draw() {
      body.innerHTML = '';
      var box = el('div', 'gcard'), ta = el('textarea', 'srch'); ta.rows = 3; ta.maxLength = 500; ta.placeholder = 'Write a note\u2026'; ta.style.width = '100%'; ta.style.boxSizing = 'border-box'; ta.style.resize = 'vertical';
      var save = el('button', 'btn pri', 'SAVE NOTE'); save.style.marginTop = '8px';
      function doSave() { var v = ta.value.trim(); if (!v) return; var n = notesGet(); n.push(v.slice(0, 500)); notesSet(n.slice(-100)); toast('Note saved'); draw(); }
      save.addEventListener('click', doSave);
      ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); doSave(); } });
      box.appendChild(ta); box.appendChild(save); body.appendChild(box);
      var list = notesGet(), card = el('div', 'gcard'); card.appendChild(el('h4', '', 'YOUR NOTES (' + list.length + ')'));
      if (!list.length) card.appendChild(el('div', 'dl-note', 'Nothing yet. You can also say \u201ctake a note\u2026\u201d.'));
      list.map(function (t, i) { return { t: t, i: i }; }).reverse().forEach(function (x) {
        var row = el('div', 'irow'), tx = el('span', '', ''), del = el('button', 'btn danger', 'DELETE'), ed = el('button', 'btn', 'EDIT');
        tx.textContent = x.t; tx.style.flex = '1'; tx.style.color = 'var(--fg, #E6F7FB)'; tx.style.wordBreak = 'break-word'; del.style.marginLeft = '8px'; del.style.flex = 'none'; ed.style.marginLeft = '10px'; ed.style.flex = 'none';
        del.addEventListener('click', function () { var n = notesGet(); n.splice(x.i, 1); notesSet(n); draw(); });
        ed.addEventListener('click', function () {                      // edit in place: the text turns into a box with SAVE / CANCEL
          row.innerHTML = ''; row.style.display = 'block';
          var et = el('textarea', 'srch'); et.rows = 3; et.maxLength = 500; et.value = x.t; et.style.width = '100%'; et.style.boxSizing = 'border-box';
          var bar = el('div', 'row'); bar.style.margin = '8px 0 0';
          var ok = el('button', 'btn pri', 'SAVE'), no = el('button', 'btn', 'CANCEL');
          ok.addEventListener('click', function () { var v = et.value.trim(); if (!v) { toast('A note cannot be empty'); return; } var n = notesGet(); if (n[x.i] === undefined) { draw(); return; } n[x.i] = v.slice(0, 500); notesSet(n); toast('Note updated'); draw(); });
          no.addEventListener('click', draw);
          bar.appendChild(ok); bar.appendChild(no); row.appendChild(et); row.appendChild(bar);
          try { et.focus(); } catch (e) { /* ignore */ }
        });
        row.appendChild(tx); row.appendChild(ed); row.appendChild(del); card.appendChild(row);
      });
      if (list.length > 1) {
        var clr = el('button', 'btn danger', 'DELETE ALL'); clr.style.marginTop = '10px';
        clr.addEventListener('click', function () {
          if (!clr.getAttribute('data-sure')) { clr.setAttribute('data-sure', '1'); clr.textContent = 'TAP AGAIN TO CONFIRM'; setTimeout(function () { clr.removeAttribute('data-sure'); clr.textContent = 'DELETE ALL'; }, 3000); return; }
          notesSet([]); draw();
        });
        card.appendChild(clr);
      }
      body.appendChild(card);
      return ta;
    }
    var ta0 = draw(); notesP.open();
    if (focusAdd) setTimeout(function () { try { ta0.focus(); } catch (e) { /* ignore */ } }, 350);
  }
  function calc(src) {
    var e = String(src).toLowerCase().replace(/,/g, '')
      .replace(/(\d+(?:\.\d+)?)\s*(?:%|percent)\s*of\s*/g, '($1/100)*')
      .replace(/multiplied by|times|\bx\b|×/g, '*').replace(/divided by|\bover\b|÷/g, '/').replace(/plus/g, '+').replace(/minus/g, '-')
      .replace(/(\d)\s*%/g, '($1/100)').replace(/\s+/g, '');
    if (!/^[\d.+\-*/()]+$/.test(e) || e.length > 80) return null;
    var pos = 0;
    function peek() { return e.charAt(pos); }
    function num() {
      if (peek() === '(') { pos++; var v = expr(); if (peek() !== ')') throw 0; pos++; return v; }
      if (peek() === '-') { pos++; return -num(); }
      var st = pos; while (/[\d.]/.test(peek())) pos++;
      if (st === pos) throw 0;
      var n = parseFloat(e.slice(st, pos)); if (isNaN(n)) throw 0; return n;
    }
    function term() { var v = num(); while (peek() === '*' || peek() === '/') { var o = e.charAt(pos++), r = num(); v = o === '*' ? v * r : v / r; } return v; }
    function expr() { var v = term(); while (peek() === '+' || peek() === '-') { var o = e.charAt(pos++), r = term(); v = o === '+' ? v + r : v - r; } return v; }
    try { var res = expr(); if (pos !== e.length || !isFinite(res)) return null; return String(Math.round(res * 1e6) / 1e6); } catch (x) { return null; }
  }
  function briefing(cb) {
    var d = new Date(), h = d.getHours();
    var g = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
    var txt = g + ', ' + addrName() + '. It is ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + ' on ' + d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }) + '.';
    try { if (B && B.batteryInfo) { var b = JSON.parse(B.batteryInfo()); if (b && b.pct >= 0) txt += ' Battery is at ' + b.pct + ' percent' + (b.charging ? ', charging.' : '.'); } } catch (e) { /* ignore */ }
    var rt = remToday(); if (rt.length) txt += ' Today you have ' + rt.slice(0, 4).join('; ') + '.';
    var n = notesGet(); if (n.length) txt += ' You have ' + n.length + ' saved note' + (n.length > 1 ? 's' : '') + '.';
    function withNews(t) {
      if (!hasSearch() || S.briefNews === false || (typeof navigator !== 'undefined' && navigator.onLine === false)) { cb(t); return; }
      runTool('websearch', 'top world news headlines today', function (d3) {
        var items = d3.ok && Array.isArray(d3.data) ? d3.data.filter(function (x) { return x && x.title && x.title !== 'Summary'; }).slice(0, 3) : [];
        cb(items.length ? t + ' Top headlines: ' + items.map(function (x) { return x.title.replace(/\s+[-|–—].*$/, ''); }).join('. ') + '.' : t);
      });
    }
    if (hasWeather() && S.services.city) {
      runTool('weather', S.services.city, function (d2) { withNews(txt + (d2.ok ? ' ' + formatWeather(d2.data) : '')); });
    } else withNews(txt);
  }

  var LEADS = ['Sure', 'Okay', 'Got it', 'Done', 'On it', 'Of course'];
  var LEADS_JARVIS = ['Certainly', 'Very good', 'Right away', 'Of course', 'As you wish', 'Consider it done', 'Understood', 'At once', 'Straight away', 'Done', 'With pleasure', 'Immediately'];
  function lead() { return pickNew('l', (S.style || 'jarvis') === 'jarvis' ? LEADS_JARVIS : LEADS); }
  /* ------------------------------------------------------------------ HUD reply cards (battery, storage, memory, network, weather) */
  function addCard(inner) {
    var c = el('div', 'rcard'); c.innerHTML = inner; logEl.appendChild(c); logEl.scrollTop = logEl.scrollHeight; return c;
  }
  function cardRows(rows) { return '<div class="rc-l">' + rows.map(function (r) { return '<div><span>' + esc(r[0]) + '</span><b>' + esc(String(r[1])) + '</b></div>'; }).join('') + '</div>'; }
  function sysCard(kind, d) {
    if (!d) return;
    if (kind === 'batt' && d.batt !== undefined)
      addCard('<div class="rc-h">BATTERY</div><div class="rc-b">' + ringSvg(d.batt, 'LEVEL', d.charging ? 'charging' : 'on battery', d.batt <= 15 && !d.charging ? 'var(--bad)' : 'var(--cy)') +
        cardRows([['Level', d.batt + '%'], ['Status', d.charging ? 'Charging' : 'Discharging'], ['Temperature', d.temp !== undefined ? d.temp + ' °C' : '—']]) + '</div>');
    else if (kind === 'sto' && d.stoPct !== undefined)
      addCard('<div class="rc-h">STORAGE</div><div class="rc-b">' + ringSvg(d.stoPct, 'USED', d.stoFreeGB + ' GB free', 'var(--am)') +
        cardRows([['Free', d.stoFreeGB + ' GB'], ['Total', d.stoTotalGB + ' GB'], ['Used', d.stoPct + '%']]) + '</div>');
    else if (kind === 'ram' && d.ramPct !== undefined)
      addCard('<div class="rc-h">MEMORY</div><div class="rc-b">' + ringSvg(d.ramPct, 'IN USE', d.ramUsedMB + ' MB', 'var(--cy2)') +
        cardRows([['Used', d.ramUsedMB + ' MB'], ['Total', d.ramTotalMB + ' MB'], ['Load', d.ramPct + '%']]) + '</div>');
    else if (kind === 'net')
      addCard('<div class="rc-h">NETWORK</div><div class="rc-b"><div class="rc-big ' + (d.net === 'wifi' || d.net === 'mobile' ? '' : 'bad') + '">' + (d.net === 'wifi' ? 'Wi-Fi' : d.net === 'mobile' ? 'Mobile' : 'Offline') + '</div>' +
        cardRows([['Status', d.net === 'wifi' || d.net === 'mobile' ? 'Online' : 'Offline']]) + '</div>');
    else if (kind === 'temp' && d.temp !== undefined)
      addCard('<div class="rc-h">BATTERY TEMPERATURE</div><div class="rc-b"><div class="rc-big ' + (d.temp >= 42 ? 'bad' : '') + '">' + d.temp + ' °C</div>' +
        cardRows([['State', d.temp >= 42 ? 'Warm — let it rest' : d.temp >= 36 ? 'Normal, a little warm' : 'Normal']]) + '</div>');
  }
  function wxIcon(desc) {
    var t = String(desc || '').toLowerCase(), S2 = 'stroke="var(--cy)" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
    var cloud = '<path d="M17 38h26a9 9 0 000-18 13 13 0 00-25-2 10 10 0 00-1 20z" ' + S2 + '/>';
    if (/thunder|storm/.test(t)) return '<svg viewBox="0 0 60 56">' + cloud + '<path d="M31 38l-6 10h8l-5 8" stroke="var(--am)" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    if (/rain|drizzle|shower/.test(t)) return '<svg viewBox="0 0 60 56">' + cloud + '<path d="M22 44l-3 8M31 44l-3 8M40 44l-3 8" ' + S2 + '/></svg>';
    if (/snow|sleet/.test(t)) return '<svg viewBox="0 0 60 56">' + cloud + '<path d="M22 46h.01M31 50h.01M40 46h.01" stroke="var(--cy)" stroke-width="4" stroke-linecap="round"/></svg>';
    if (/mist|fog|haze|smoke|dust/.test(t)) return '<svg viewBox="0 0 60 56"><path d="M10 20h40M6 30h44M12 40h38" ' + S2 + '/></svg>';
    if (/cloud|overcast/.test(t)) return '<svg viewBox="0 0 60 56">' + cloud + '</svg>';
    return '<svg viewBox="0 0 60 56"><circle cx="30" cy="28" r="9" ' + S2 + '/><path d="M30 8v6M30 42v6M10 28h6M44 28h6M16 14l4 4M40 38l4 4M44 14l-4 4M20 38l-4 4" ' + S2 + '/></svg>';
  }
  function wxCard(w) {
    function n(v) { return v === null || v === undefined ? '—' : Math.round(v); }
    var metric = w.units !== 'imperial';
    addCard('<div class="rc-h">WEATHER · ' + esc((w.place || '').toUpperCase()) + (w.country ? ', ' + esc(w.country) : '') + '</div><div class="rc-b"><div class="rc-wx">' + wxIcon(w.desc) + '</div>' +
      '<div class="rc-t">' + n(w.temp) + '°<small>' + (metric ? 'C' : 'F') + '</small></div>' +
      cardRows([['Sky', w.desc ? w.desc.replace(/^./, function (c) { return c.toUpperCase(); }) : '—'], ['Feels like', n(w.feels) + '°'], ['Humidity', (w.humidity === null || w.humidity === undefined ? '—' : w.humidity + '%')], ['Wind', (w.wind === null || w.wind === undefined ? '—' : (Math.round(w.wind * 10) / 10) + (metric ? ' m/s' : ' mph'))]]) + '</div>');
  }

  var pendingCal = null;
  function runLocal(li, userText) {
    if (li.kind === 'reply') { respond(li.text); return; }
    if (li.kind === 'remote') { runRemote(li); return; }
    if (li.kind === 'screen') { screenAsk(li); return; }
    if (li.kind === 'tool') { runLocalTool(li); return; }
    if (li.kind === 'sys') { var sd = sysGet(); respond(li.fn(sd)); if (li.card) sysCard(li.card, sd); return; }
    if (li.kind === 'cal') { calCommand(li); return; }
    if (li.kind === 'brief') { setState('thinking'); briefing(function (t) { respond(t); }); return; }
    if (li.kind === 'ui') {
      li.fn();
      if (li.text) {
        if (li.silent) { addMsg('j', li.text, true); setState('idle'); } else respond(li.text, { silent: false });
      }
      return;
    }
    if (!PC && li.type === 'calins' && B && B.calendarCanWrite && !B.calendarCanWrite() && !li.askedPerm) {
      li.askedPerm = true; pendingCal = li; respond('To put events in your calendar myself I need calendar access, ' + addrName() + '. Please tap Allow.');
      try { B.requestCalendar(); } catch (e) { pendingCal = null; runLocal(li, userText); } return;
    }
    if (needsConfirm(li)) { askConfirm(confirmQuestion(li), function () { li.confirmed = true; runLocal(li, userText); }); return; }
    if (PC && B && B.actionAsync) { pcActionAsync(li); return; }     // PC: never block the window while a drive scan or PowerShell runs
    finishLocal(li, doAction(li.type, li.arg, li.arg2));
  }
  /* "what's on my screen": read the open screen (Accessibility), then let the AI do the task with that text */
  var SCREEN_RULES = 'Describe ONLY what is in the screen content given. Never invent apps, messages, names, numbers or details that are not in it. If the content is just menus or labels, say which app or page it seems to be and what the visible options are. If something is unclear, say so.\n\n';
  function screenAsk(li) {
    if (PC) { pcScreenAsk(li); return; }
    var st = doAction('screenlater');
    if (!st.ok) { addMsg('err', st.msg); history.push({ role: 'assistant', content: st.msg }); saveHistory(); setState('idle'); speakText(st.msg); return; }
    var say = 'Switch to the screen you want me to read, ' + addrName() + '. I will look in a few seconds, then come back and explain it.';
    addMsg('act', '\ud83d\udc41 Reading the screen in 7 seconds\u2026 open the app or page now.', true);
    speakText(say); setState('idle');
    var tries = 0;
    (function poll() {
      var r = doAction('screenresult'), m = r && r.msg;
      if (m === '@WAIT' || (m === '@NONE' && tries < 4)) { if (++tries < 40) setTimeout(poll, 1000); else respond('I could not read the screen in time, ' + addrName() + '. Try again.'); return; }
      if (m === '@NONE') { return; }
      if (m === '@JARVIS') { respond('I only saw Jarvis itself. Say it again, then switch to the other app before the countdown ends, ' + addrName() + '.'); return; }
      if (m === '@EMPTY' || !m) { respond('That screen has no text I can read, ' + addrName() + ' \u2014 it may be a picture, a video or a protected page.'); return; }
      var order = providerOrder();
      if (!order.length) { respondError('Neural link not configured. Open Settings and add a free API key.', 'My AI core is not connected, ' + addrName() + '.'); return; }
      setState('thinking'); var typing = addTyping(); failLog = [];
      soloMsg = SCREEN_RULES + 'Text read from the user\'s phone screen right now (it may include menu and button labels):\n"""\n' + String(m).slice(0, 3500) + '\n"""\nTask: ' + li.task + ' Keep the reply short and spoken-friendly.';
      tryProvider(order, 0, typing, soloMsg);
    })();
  }
  /* PC: Jarvis takes a picture of the whole screen and shows it to an AI that can see pictures (Gemini, OpenAI, Claude, Grok or a Custom AI that supports images) */
  var visionShot = null, soloMsg = null, VISION_IDS = ['gemini', 'anthropic', 'openai', 'xai', 'groq', 'custom'];
  function pcScreenAsk(li) {
    if (!B || !B.screenShot) { respond('Reading the screen needs the latest PC version of Jarvis, ' + addrName() + '.'); return; }
    setState('thinking'); var typing = addTyping(), all = providerOrder();
    if (!all.length) { typing.remove(); respondError('Neural link not configured. Open Settings and add a free API key.', 'My AI core is not connected, ' + addrName() + '.'); return; }
    Promise.resolve(B.screenShot()).then(function (r) {
      if (!r || !r.ok) { typing.remove(); respond((r && r.msg) || 'I could not capture the screen, ' + addrName() + '.'); return; }
      failLog = [];
      var text = String(r.text || '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
      var vis = all.filter(function (p) { return VISION_IDS.indexOf(p.id) >= 0; });
      if (text.length >= 25) {                                    // the words on the screen, read by Windows itself: cheap, works with every AI
        soloMsg = SCREEN_RULES + 'Text read from the user\'s PC screen right now by character recognition (it may contain small mistakes and menu labels):\n"""\n' + text.slice(0, 3500) + '\n"""\nTask: ' + li.task + ' Keep the reply short and spoken-friendly.';
        tryProvider(all, 0, typing, soloMsg); return;
      }
      if (vis.length && r.b64) {                                  // not much text (a photo, a video, a game): show the picture to an AI that can see
        visionShot = { mime: 'image/jpeg', b64: r.b64 };
        soloMsg = SCREEN_RULES + 'A picture of the user\'s whole PC screen is attached (ignore the Jarvis window if it is visible). Task: ' + li.task + ' Keep the reply short and spoken-friendly.';
        tryProvider(vis, 0, typing, soloMsg); return;
      }
      typing.remove();
      respond(text ? 'I could only read a few words on the screen: \u201c' + text.slice(0, 120) + '\u201d, ' + addrName() + '. For pictures I need an AI that can see images \u2014 add a free Google Gemini key in Settings \u203a AI Core.' : 'I could not find readable text on the screen, ' + addrName() + '. It may be a picture or video \u2014 add a free Google Gemini key in Settings \u203a AI Core and I can look at pictures too.');
    }, function () { typing.remove(); respond('I could not capture the screen, ' + addrName() + '.'); });
  }
  function greetAndListen() {          // used by the clap and by the spoken name: greets like at start-up, then listens
    handsFreeSuspended = false; emptyListens = 0; lastFromVoice = true;
    var g = greetLine({});
    addMsg('j', g); greetListen = true; speakText(g);
    setTimeout(function () { if (greetListen && state === 'idle') { greetListen = false; startListening(); } }, 9000);
  }
  function pcActionAsync(li) {
    setState('thinking'); pipeAct();
    var typing = addTyping(), searchy = /^(?:play|medialist|openfolder|ytplay)/.test(li.type);
    var slow = setTimeout(function () { if (searchy) addMsg('act', '\ud83d\udd0d Searching your drives\u2026 the very first search after starting Jarvis can take a minute.', true); }, 1800);
    var done = false;
    function fin(r) { if (done) return; done = true; clearTimeout(slow); typing.remove(); finishLocal(li, r && typeof r.msg === 'string' ? r : { ok: false, msg: 'That action failed.' }); }
    try { B.actionAsync(li.type, li.arg || '', li.arg2 || '').then(fin, function () { fin(null); }); } catch (e) { fin(null); }
  }
  function finishLocal(li, r) {
    if (li.mute && r.ok) { addMsg('act', (li.type === 'swipe' ? '\u21d5 ' : '\u2195 ') + (li.arg || li.type) + (li.arg2 ? ' ' + li.arg2 : ''), true); setState('idle'); setTimeout(afterReply, 120); return; }
    if (!r.ok && li.type === 'open' && /\.[a-z]{2,}$/.test(li.arg)) r = doAction('url', li.arg);
    var reply;
    if (r.ok) reply = li.quiet ? r.msg : lead() + nameTail() + '. ' + r.msg;
    else reply = r.msg;
    if (!r.ok) {
      addMsg('err', r.msg); history.push({ role: 'assistant', content: r.msg }); saveHistory();
      setState('idle'); speakText(r.msg);
      return;
    }
    respond(reply);
    if (li.type === 'battery') sysCard('batt', sysGet());
  }

  /* ------------------------------------------------------------------ reminders Jarvis has set (for the briefing and "show my reminders") */
  var DAYN = ['', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function remsGet() { try { var a = JSON.parse(store.get('rems') || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function remsSet(a) { store.set('rems', JSON.stringify(a.slice(-60))); }
  function nextAt(hh, mm, from) { var d = new Date(from); d.setHours(hh, mm, 0, 0); if (d.getTime() <= from) d.setDate(d.getDate() + 1); return d.getTime(); }
  function remAdd(type, arg) {
    try {
      var now = Date.now(), parts = String(arg || '').split('|'), r = null;
      if (type === 'alarm') {
        var tm = parts[0].split(':'), hh = parseInt(tm[0], 10), mm = parseInt(tm[1] || '0', 10);
        if (isNaN(hh) || isNaN(mm)) return;
        var days = (parts[2] || '').split(',').map(Number).filter(function (x) { return x >= 1 && x <= 7; });
        r = { k: 'a', h: hh, m: mm, task: (parts[1] || '').slice(0, 60), days: days, at: days.length ? 0 : nextAt(hh, mm, now), made: now };
      } else if (type === 'timer') {
        var secs = parseFloat(parts[0]); if (!(secs > 0)) return;
        r = { k: 't', task: (parts[1] || '').slice(0, 60), days: [], at: now + secs * 1000, made: now };
      }
      if (!r) return;
      var a = remsGet().filter(function (x) { return (x.days && x.days.length) || x.at > now - 86400000; });
      a.push(r); remsSet(a);
    } catch (e) { /* ignore */ }
  }
  function fmtHM(h, m) { return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  function daysLabel(d) {
    if (d.length === 7) return 'every day';
    var s = d.slice().sort().join(',');
    if (s === '2,3,4,5,6') return 'on weekdays';
    if (s === '1,7') return 'on weekends';
    return 'every ' + d.slice().sort().map(function (x) { return DAYN[x]; }).join(' and ');
  }
  function remLabel(r) {
    if (r.days && r.days.length) return fmtHM(r.h, r.m) + ' ' + daysLabel(r.days) + (r.task ? ' — ' + r.task : '');
    var d = new Date(r.at), today = new Date(), tom = new Date(); tom.setDate(tom.getDate() + 1);
    var when = d.toDateString() === today.toDateString() ? 'today' : d.toDateString() === tom.toDateString() ? 'tomorrow' : d.toLocaleDateString([], { weekday: 'long' });
    return (r.k === 't' ? 'timer ends ' : '') + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + ' ' + when + (r.task ? ' — ' + r.task : '');
  }
  function remList() { var now = Date.now(); return remsGet().filter(function (r) { return (r.days && r.days.length) || r.at > now; }).map(remLabel); }
  function remToday() {
    var now = new Date(), nowT = now.getTime(), end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime(), dow = now.getDay() + 1, out = [];
    remsGet().forEach(function (r) {
      if (r.days && r.days.length) {
        if (r.days.indexOf(dow) >= 0 && new Date(now.getFullYear(), now.getMonth(), now.getDate(), r.h, r.m).getTime() > nowT) out.push(fmtHM(r.h, r.m) + (r.task ? ' ' + r.task : ' alarm'));
      } else if (r.at > nowT && r.at < end) out.push(new Date(r.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + (r.task ? ' ' + r.task : (r.k === 't' ? ' timer' : ' alarm')));
    });
    return out;
  }
  function repeatOf(t) {
    var DM = { sunday: 1, sun: 1, monday: 2, mon: 2, tuesday: 3, tues: 3, tue: 3, wednesday: 4, wed: 4, thursday: 5, thurs: 5, thur: 5, thu: 5, friday: 6, fri: 6, saturday: 7, sat: 7 };
    var m, days = null, rest = t;
    if ((m = t.match(/\b(?:every ?day|daily|each day)\b/))) { days = [1, 2, 3, 4, 5, 6, 7]; rest = t.replace(m[0], ' '); }
    else if ((m = t.match(/\b(?:(?:every|on|each|all) )?week ?days?\b/))) { days = [2, 3, 4, 5, 6]; rest = t.replace(m[0], ' '); }
    else if ((m = t.match(/\b(?:(?:every|on|each) )?week ?ends?\b/))) { days = [1, 7]; rest = t.replace(m[0], ' '); }
    else if ((m = t.match(/\bevery ((?:(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?(?:\s*(?:,|and|&)\s*)?)+)/))) {
      days = [];
      m[1].split(/[\s,&]+|\band\b/).forEach(function (w) { if (DM[w] && days.indexOf(DM[w]) < 0) days.push(DM[w]); });
      if (!days.length) return null;
      rest = t.replace(m[0], ' ');
    }
    if (!days) return null;
    return { days: days, rest: rest.replace(/\s+/g, ' ').trim() };
  }

  /* ------------------------------------------------------------------ chat log (encrypted like your keys) + history & command panels */
  function logGet() { try { var a = JSON.parse(store.get('chatlog') || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function logSet(a) {
    var s2 = JSON.stringify(a);
    while (s2.length > 140000 && a.length > 10) { a = a.slice(Math.ceil(a.length / 10)); s2 = JSON.stringify(a); }
    store.set('chatlog', s2);
  }
  function logAdd(r, c) {
    try { c = String(c || '').trim(); if (!c) return; var a = logGet(); a.push({ r: r, c: c.slice(0, 800), t: Date.now() }); logSet(a.slice(-300)); } catch (e) { /* ignore */ }
  }
  var panels = [], panelSeq = 0;
  function makePanel(id, title) {
    var root = el('div', 'panel'); root.id = id; root.setAttribute('aria-hidden', 'true');
    var top = el('div', 'panel-top'), back = el('button', 'icon-btn');
    back.setAttribute('aria-label', 'Back'); back.innerHTML = '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>';
    top.appendChild(back); top.appendChild(el('h2', '', esc(title)));
    var body = el('div', 'panel-body'); root.appendChild(top); root.appendChild(body); document.body.appendChild(root);
    var P = { root: root, body: body, isOpen: false, order: 0, back: null,
      open: function () { P.order = ++panelSeq; root.style.zIndex = String(31 + Math.min(P.order, 50)); root.classList.add('open'); root.setAttribute('aria-hidden', 'false'); P.isOpen = true; },
      goBack: function () { var h = false; try { h = P.back ? P.back() : false; } catch (e) { h = false; } if (!h) P.close(); },
      close: function () { root.classList.remove('open'); root.setAttribute('aria-hidden', 'true'); P.isOpen = false; if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } };
    /* the arrow in the header leaves the whole option (back to the list or page it was opened from); only the phone's own back key steps back inside it */
    back.addEventListener('click', function () { P.close(); });
    panels.push(P);
    return P;
  }
  function closePanels() { var any = false; panels.forEach(function (P) { if (P.isOpen) { P.close(); any = true; } }); return any; }

  var histP = null;
  function dayLabel(ts) {
    var d = new Date(ts), n = new Date(), y = new Date(); y.setDate(y.getDate() - 1);
    if (d.toDateString() === n.toDateString()) return 'TODAY';
    if (d.toDateString() === y.toDateString()) return 'YESTERDAY';
    return d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).toUpperCase();
  }
  function openHistory(q) {
    if (!histP) histP = makePanel('hist', 'HISTORY');
    var body = histP.body; body.innerHTML = '';
    var inp = el('input', 'srch'); inp.type = 'search'; inp.placeholder = 'Search your conversations'; inp.value = q || ''; inp.autocomplete = 'off';
    var topRow = el('div', 'hsearch'), wipe = el('button', 'btn danger hwipe', 'DELETE ALL');
    wipe.addEventListener('click', function () {
      if (!logGet().length) return;
      if (!wipe.getAttribute('data-sure')) { wipe.setAttribute('data-sure', '1'); wipe.textContent = 'CONFIRM?'; setTimeout(function () { wipe.removeAttribute('data-sure'); wipe.textContent = 'DELETE ALL'; }, 3500); return; }
      wipe.removeAttribute('data-sure'); wipe.textContent = 'DELETE ALL';
      store.set('chatlog', '[]'); render();
    });
    topRow.appendChild(inp); topRow.appendChild(wipe);
    var list = el('div'); body.appendChild(topRow); body.appendChild(list);
    function render() {
      wipe.style.opacity = logGet().length ? '1' : '.4';
      var all = logGet(), term = inp.value.trim().toLowerCase(), shown = 0, lastDay = '';
      list.innerHTML = '';
      for (var i = all.length - 1; i >= 0 && shown < 120; i--) {
        (function (e, idx) {
          if (term && e.c.toLowerCase().indexOf(term) < 0) return;
          var dl = dayLabel(e.t);
          if (dl !== lastDay) { list.appendChild(el('div', 'hday', esc(dl))); lastDay = dl; }
          var row = el('div', 'hrow ' + (e.r === 'u' ? 'u' : 'j'));
          var mid = el('div', 'tx'); mid.style.flex = '1';
          mid.innerHTML = '<div class="w">' + (e.r === 'u' ? 'YOU' : 'JARVIS') + ' · ' + esc(new Date(e.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })) + '</div>';
          mid.appendChild(document.createTextNode(e.c.length > 400 ? e.c.slice(0, 400) + '…' : e.c));
          row.appendChild(mid);
          if (e.r === 'u') {
            var re = el('button', '', '↻'); re.setAttribute('aria-label', 'Use again');
            re.addEventListener('click', function () { histP.close(); if (settingsOpen) closeSettings(); textEl.value = e.c; sendEl.classList.add('on'); growBox(); textEl.focus(); });
            row.appendChild(re);
          }
          var x = el('button', 'x', '✕'); x.setAttribute('aria-label', 'Delete');
          x.addEventListener('click', function () { var a2 = logGet(); a2.splice(idx, 1); logSet(a2); haptic(); render(); });
          row.appendChild(x);
          list.appendChild(row); shown++;
        })(all[i], i);
      }
      if (!shown) list.appendChild(el('div', 'empty-note', term ? 'Nothing found for “' + esc(term) + '”.' : 'No saved conversations yet. They appear here as you talk to Jarvis.'));
    }
    inp.addEventListener('input', render);
    render(); histP.open();
  }

  var CMDS = [
    ['TOOLS (NO AI TOKENS)', [['Open tools', 'tools', 1], ['Speed test', 'speed test', 1], ['What is 15% of 240', 'what is 15% of 240'], ['Convert 5 km to miles', 'convert 5 km to miles'], ['Is bit.ly/abc safe', 'is bit.ly/abc safe'], ['Morse for SOS', 'morse for sos'], ['Flip a coin', 'flip a coin']]],
    ].concat(PC ? [] : [['EMERGENCY', [['Emergency mode', 'emergency', 1], ['SOS flashlight', 'sos'], ['Loud siren', 'loud alarm'], ['Whistle', 'whistle'], ['Stop all signals', 'stop alarm']]]]).concat([
    ['PHONE & APPS', [['Open YouTube', 'open youtube', 1], ['Open WhatsApp', 'open whatsapp'], ['Flashlight on', 'flashlight on', 1], ['Volume up', 'volume up', 1], ['Wi-Fi settings', 'wifi settings'], ['Go home', 'go home'], ['Battery level', 'battery level', 1]]],
    ['CALLS & MESSAGES', [['Call Mom', 'call mom'], ['Text Mom', 'send a text to mom saying I am running late'], ['Navigate home', 'navigate to home']]],
    ['TIME & REMINDERS', [['What time is it', 'what time is it', 1], ['Timer 5 min', 'set a timer for 5 minutes', 1], ['Wake me at 7', 'wake me at 7 am'], ['In 20 min…', 'remind me in 20 minutes to drink water'], ['Every day at 8', 'remind me every day at 8 am to take medicine'], ['Every Friday', 'remind me every friday at 6 pm to call family'], ['Weekdays alarm', 'set an alarm on weekdays at 6:30 am'], ['Snooze 10 min', 'snooze 10 minutes'], ['My reminders', 'show my reminders', 1]]],
    ['CALENDAR & DASHBOARD', [['Dashboard', 'dashboard', 1], ['My calendar', 'what is on my calendar', 1], ['Calendar tomorrow', 'calendar tomorrow', 1], ['Next meeting', 'next meeting', 1]]],
    ['NOTES & MATH', [['Remember…', 'remember '], ['Show my notes', 'show my notes', 1], ['Delete note 1', 'delete note 1'], ['15% of 240', 'what is 15% of 240', 1], ['Good morning', 'good morning', 1]]],
    ['ROUTINES', [['My routines', 'my routines', 1], ['Leaving home', 'leaving home', 1], ['I am home', 'i am home', 1]]],
    ['MEMORY & SAFETY', [['Remember…', 'remember my '], ['What do you remember', 'what do you remember', 1], ['Forget…', 'forget my '], ['Offline mode', 'offline mode', 1]]],
    ['TYPE & CONTROL', [['Write an email', 'write an email in notepad'], ['Scroll down', 'scroll down'], ['Next reel', 'next reel'], ['Previous reel', 'previous reel'], ['Tap Send', 'tap send'], ['Go back', 'go back'], ['Clear the text', 'clear the text']]],
    ['MEDIA & YOUTUBE', [['Play lofi', 'play lofi music on youtube'], ['Pause', 'pause'], ['Next song', 'next song'], ['Skip ad', 'skip ad']]],
    ['INFO & FUN', [['Weather', 'weather in dhaka'], ['Tell me a joke', 'tell me a joke', 1], ['Fun fact', 'tell me a fact', 1], ['Flip a coin', 'flip a coin', 1], ['Motivate me', 'motivate me', 1]]],
    ['SYSTEM & GRAPHS', [['System monitor', 'system monitor', 1], ['Storage', 'how much storage do i have', 1], ['Memory', 'how much memory is used', 1], ['Network', 'network status', 1], ['Battery temp', 'battery temperature', 1], ['Top news', 'top news', 1], ['Uptime', 'uptime', 1], ['Usage report', 'usage report', 1]]],
    ['LISTS & TOOLS', [['Add milk to list', 'add milk to my shopping list', 1], ['Show my list', 'show my shopping list', 1], ['Strong password', 'generate a password', 1], ['Focus 25 min', 'start a focus session'], ['Choose for me', 'choose tea or coffee', 1]]],
    ['CONVERT & CALCULATE', [['5 km to miles', 'convert 5 km to miles', 1], ['70 kg to lb', 'convert 70 kg to lb', 1], ['30 °C to °F', 'convert 30 c to f', 1], ['Days until Christmas', 'days until christmas', 1], ['Tip 15% on 48', 'tip 15% on 48 between 2', 1]]],
    ['JARVIS', [['Speak Bangla', 'speak bangla', 1], ['Speak English', 'speak english', 1], ['Show history', 'show history', 1], ['Amber theme', 'switch to amber theme', 1], ['Cyan theme', 'switch to cyan theme', 1], ['System status', 'system status', 1]]]
  ]);
  var cmdP = null;
  function openCmds() {
    if (!cmdP) {
      cmdP = makePanel('cmds', 'COMMANDS');
      cmdP.body.appendChild(el('div', 'hint', 'Tap an example to try it. Ones that need your own details are placed in the text box so you can edit them first.'));
      cmdP.body.lastChild.style.cssText = 'color:var(--mute);font-size:15px;margin:0 2px 12px;line-height:1.35';
      CMDS.forEach(function (c) {
        var card = el('div', 'cmdcard'); card.appendChild(el('h4', '', esc(c[0])));
        var ex = el('div', 'ex');
        c[1].forEach(function (it) {
          var b = el('button', '', esc(it[0]));
          b.addEventListener('click', function () {
            haptic(); cmdP.close(); if (settingsOpen) closeSettings();
            if (it[2]) handleUser(it[1], false);
            else { textEl.value = it[1]; sendEl.classList.add('on'); growBox(); textEl.focus(); }
          });
          ex.appendChild(b);
        });
        card.appendChild(ex); cmdP.body.appendChild(card);
      });
    }
    cmdP.open();
  }

  /* ------------------------------------------------------------------ system info, converters, graphs */
  function sysGet() {
    var d = {};
    try { if (B && B.sysInfo) d = JSON.parse(B.sysInfo() || '{}') || {}; } catch (e) { d = {}; }
    if (!B) d = { batt: 82, charging: false, temp: 31.5, ramPct: 58, ramUsedMB: 3480, ramTotalMB: 6000, stoPct: 47, stoFreeGB: 68, stoTotalGB: 128, net: 'wifi', uptimeMin: 3200 };
    return d;
  }
  var UNITS = {
    km: ['len', 1000, 'kilometres'], kilometer: ['len', 1000], kilometre: ['len', 1000], kilometers: ['len', 1000], kilometres: ['len', 1000],
    m: ['len', 1, 'metres'], meter: ['len', 1], metre: ['len', 1], meters: ['len', 1], metres: ['len', 1],
    cm: ['len', 0.01, 'centimetres'], centimeter: ['len', 0.01], centimetre: ['len', 0.01], centimeters: ['len', 0.01], centimetres: ['len', 0.01],
    mm: ['len', 0.001, 'millimetres'], mile: ['len', 1609.344, 'miles'], miles: ['len', 1609.344], mi: ['len', 1609.344],
    ft: ['len', 0.3048, 'feet'], foot: ['len', 0.3048], feet: ['len', 0.3048], inch: ['len', 0.0254, 'inches'], inches: ['len', 0.0254], in: ['len', 0.0254], yard: ['len', 0.9144, 'yards'], yards: ['len', 0.9144],
    kg: ['mass', 1, 'kilograms'], kilogram: ['mass', 1], kilograms: ['mass', 1], g: ['mass', 0.001, 'grams'], gram: ['mass', 0.001], grams: ['mass', 0.001],
    lb: ['mass', 0.45359237, 'pounds'], lbs: ['mass', 0.45359237], pound: ['mass', 0.45359237], pounds: ['mass', 0.45359237], oz: ['mass', 0.028349523, 'ounces'], ounce: ['mass', 0.028349523], ounces: ['mass', 0.028349523],
    l: ['vol', 1, 'litres'], liter: ['vol', 1], litre: ['vol', 1], liters: ['vol', 1], litres: ['vol', 1], ml: ['vol', 0.001, 'millilitres'],
    gallon: ['vol', 3.785411784, 'gallons'], gallons: ['vol', 3.785411784], gal: ['vol', 3.785411784],
    kmh: ['spd', 1, 'km/h'], 'km/h': ['spd', 1], 'kph': ['spd', 1], 'kilometers per hour': ['spd', 1], mph: ['spd', 1.609344, 'mph'], 'miles per hour': ['spd', 1.609344],
    c: ['temp', 'c', '°C'], celsius: ['temp', 'c'], '°c': ['temp', 'c'], f: ['temp', 'f', '°F'], fahrenheit: ['temp', 'f'], '°f': ['temp', 'f'], k: ['temp', 'k', 'K'], kelvin: ['temp', 'k']
  };
  function convertUnits(v, a, b) {
    var A = UNITS[a], Bu = UNITS[b];
    if (!A || !Bu || A[0] !== Bu[0] || isNaN(v)) return null;
    var out;
    if (A[0] === 'temp') {
      var c = A[1] === 'c' ? v : A[1] === 'f' ? (v - 32) * 5 / 9 : v - 273.15;
      out = Bu[1] === 'c' ? c : Bu[1] === 'f' ? c * 9 / 5 + 32 : c + 273.15;
    } else out = v * A[1] / Bu[1];
    var nm = function (u, k) { return (UNITS[u][2]) || k; };
    var fromName = A[2] || a, toName = Bu[2] || b;
    return { val: String(Math.round(out * 1000) / 1000), from: fromName, to: toName };
  }
  function daysUntil(raw) {
    var MON = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'], x = raw.trim(), m, mo, day, label = x;
    var NAMED = { christmas: [11, 25], 'new year': [0, 1], "new year's day": [0, 1], "valentine's day": [1, 14], valentines: [1, 14], halloween: [9, 31], 'independence day': [6, 4] };
    if (NAMED[x]) { mo = NAMED[x][0]; day = NAMED[x][1]; }
    else if ((m = x.match(/^(?:the )?(\d{1,2})(?:st|nd|rd|th)? (?:of )?([a-z]+)$/)) && MON.indexOf(m[2]) >= 0) { day = +m[1]; mo = MON.indexOf(m[2]); }
    else if ((m = x.match(/^([a-z]+) (\d{1,2})(?:st|nd|rd|th)?$/)) && MON.indexOf(m[1]) >= 0) { mo = MON.indexOf(m[1]); day = +m[2]; }
    else return null;
    var now = new Date(), t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()), tg = new Date(now.getFullYear(), mo, day);
    if (tg < t0) tg = new Date(now.getFullYear() + 1, mo, day);
    var n = Math.round((tg - t0) / 86400000);
    return n === 0 ? 'That is today, ' + addrName() + '.' : n + ' day' + (n === 1 ? '' : 's') + ' until ' + label + '.';
  }
  function sysSample() {
    try {
      var d = sysGet(); if (d.batt === undefined && d.ramPct === undefined) return;
      var a = JSON.parse(store.get('sysh') || '[]'); if (!Array.isArray(a)) a = [];
      var now = Date.now(); if (a.length && now - a[a.length - 1].t < 9 * 60000) return;
      a.push({ t: now, b: d.batt === undefined ? null : d.batt, r: d.ramPct === undefined ? null : d.ramPct });
      store.set('sysh', JSON.stringify(a.slice(-144)));
    } catch (e) { /* ignore */ }
  }
  function ringSvg(pct, label, sub, color) {
    var r = 34, c = 2 * Math.PI * r, d = c * Math.max(0, Math.min(100, pct)) / 100;
    return '<div class="gring"><svg viewBox="0 0 90 90"><circle cx="45" cy="45" r="34" fill="none" style="stroke:rgba(var(--cyrgb),.16)" stroke-width="8"/>' +
      '<circle cx="45" cy="45" r="34" fill="none" style="stroke:' + color + '" stroke-width="8" stroke-linecap="round" stroke-dasharray="' + d.toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 45 45)"/>' +
      '<text x="45" y="51" text-anchor="middle" style="fill:var(--tx)" font-size="17" font-family="Orbitron,sans-serif">' + pct + '%</text></svg>' +
      '<div class="gl">' + label + '</div><div class="gs">' + sub + '</div></div>';
  }
  function lineSvg(series) {
    var W = 340, H = 130, L = 26, R = 6, T = 8, Bt = 18, pw = W - L - R, ph = H - T - Bt, out = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '">';
    [0, 50, 100].forEach(function (g) {
      var y = T + ph * (1 - g / 100);
      out += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" style="stroke:rgba(var(--cyrgb),.16)" stroke-width="1"/><text x="' + (L - 4) + '" y="' + (y + 3) + '" text-anchor="end" style="fill:var(--mute)" font-size="9">' + g + '</text>';
    });
    series.forEach(function (sr) {
      var pts = sr.pts; if (pts.length < 2) return;
      var t0 = pts[0][0], t1 = pts[pts.length - 1][0], span = Math.max(1, t1 - t0), path = '';
      pts.forEach(function (p2, i) { path += (i ? 'L' : 'M') + (L + pw * (p2[0] - t0) / span).toFixed(1) + ' ' + (T + ph * (1 - p2[1] / 100)).toFixed(1) + ' '; });
      out += '<path d="' + path + '" fill="none" style="stroke:' + sr.col + '" stroke-width="2" stroke-linejoin="round"/>';
    });
    return out + '</svg>';
  }
  function barSvg(vals, labels, col) {
    var W = 340, H = 110, n = vals.length, bw = (W - 10) / n, mx = Math.max.apply(null, vals.concat([1])), out = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '">';
    vals.forEach(function (v, i) {
      var h = (H - 30) * v / mx, x = 5 + i * bw + bw * 0.16, w = bw * 0.68;
      out += '<rect x="' + x.toFixed(1) + '" y="' + (H - 18 - h).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + Math.max(1.5, h).toFixed(1) + '" rx="2" style="fill:' + col + ';opacity:' + (v ? 0.9 : 0.25) + '"/>';
      if (labels[i] !== '') out += '<text x="' + (x + w / 2).toFixed(1) + '" y="' + (H - 5) + '" text-anchor="middle" style="fill:var(--mute)" font-size="' + (n > 12 ? 8 : 10) + '">' + labels[i] + '</text>';
      if (v && n <= 12) out += '<text x="' + (x + w / 2).toFixed(1) + '" y="' + (H - 21 - h).toFixed(1) + '" text-anchor="middle" style="fill:var(--tx)" font-size="10">' + v + '</text>';
    });
    return out + '</svg>';
  }
  var monP = null, monTimer = 0;
  /* ------------------------------------------------------------------ calendar (read-only, from the phone) and dashboard */
  function calGet(days, cb) {
    if (!PC) {
      var r = {}; try { r = jparse(B && B.calendarEvents ? B.calendarEvents(days) : '{}'); } catch (e) { r = {}; }
      if (!r.perm) { cb({ ok: false, perm: false, events: [], msg: B && B.calendarEvents ? 'The calendar is not allowed yet.' : 'The calendar works only on the phone app.' }); return; }
      cb({ ok: true, perm: true, events: Array.isArray(r.events) ? r.events : [] }); return;
    }
    linkSend('calendar', String(days), '', function (r) {
      if (!r.ok) { cb({ ok: false, events: [], msg: r.msg }); return; }
      var ev = []; try { ev = JSON.parse(r.raw); } catch (e) { ev = []; }
      cb({ ok: true, perm: true, events: Array.isArray(ev) ? ev : [] });
    });
  }
  function calDay(ts) {
    var d = new Date(ts), n = new Date(), t = new Date(); t.setDate(t.getDate() + 1);
    if (d.toDateString() === n.toDateString()) return 'Today';
    if (d.toDateString() === t.toDateString()) return 'Tomorrow';
    return d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' });
  }
  function calTime(e) {
    if (e.a) return 'All day';
    var f = { hour: 'numeric', minute: '2-digit' };
    return new Date(e.s).toLocaleTimeString([], f) + ' – ' + new Date(e.e).toLocaleTimeString([], f);
  }
  function calHtml(events, empty) {
    if (!events.length) return '<div class="empty-note" style="margin:10px 4px">' + esc(empty || 'Nothing planned.') + '</div>';
    var h = '', last = '';
    events.forEach(function (e) {
      var dl = calDay(e.s);
      if (dl !== last) { h += '<div class="cal-day">' + esc(dl.toUpperCase()) + '</div>'; last = dl; }
      h += '<div class="cal-ev"><span class="cal-t">' + esc(calTime(e)) + '</span><b>' + esc(e.t || '(no title)') + '</b>' + (e.l ? '<span class="cal-l">' + esc(e.l) + '</span>' : '') + '</div>';
    });
    return h;
  }
  function calSpeech(events, label) {
    if (!events.length) return 'Nothing in your calendar ' + label + ', ' + addrName() + '.';
    var parts = events.slice(0, 4).map(function (e) { return (label === 'today' || label === 'tomorrow' ? '' : calDay(e.s) + ', ') + (e.a ? 'all day' : 'at ' + new Date(e.s).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })) + ', ' + (e.t || 'an event'); });
    return 'You have ' + events.length + ' event' + (events.length > 1 ? 's' : '') + ' ' + label + ': ' + parts.join('; ') + (events.length > 4 ? '; and ' + (events.length - 4) + ' more.' : '.');
  }
  function calCommand(li) {
    setState('thinking');
    calGet(li.days, function (r) {
      if (!r.ok) { respond(r.perm === false ? (B && B.calendarEvents ? 'I need permission to read your calendar, ' + addrName() + '. Open the dashboard and tap ALLOW CALENDAR.' : r.msg) : r.msg); return; }
      var now = Date.now(), end = new Date(); end.setHours(0, 0, 0, 0); end = end.getTime() + li.days * 86400000;
      var ev = r.events.filter(function (e) { return e.s < end; });
      if (li.next) ev = ev.filter(function (e) { return !e.a && e.e > now; }).slice(0, 1);
      var text = li.next ? (ev.length ? 'Your next event is ' + (ev[0].t || 'an event') + ', ' + calDay(ev[0].s).toLowerCase() + ' at ' + new Date(ev[0].s).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '.' : 'Nothing coming up, ' + addrName() + '.') : calSpeech(ev, li.label);
      respond(text);
      addCard('<div class="rc-h">CALENDAR · ' + esc(li.label.toUpperCase()) + '</div><div class="cal">' + calHtml(ev) + '</div>');
    });
  }
  var dashP = null, dashTimer = null;
  function openDashboard() {
    if (!dashP) dashP = makePanel('dash', 'DASHBOARD');
    var b = dashP.body, cal, wx;
    function head() {
      var d = new Date(), h = d.getHours(), g = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
      return '<div class="gcard dash-head"><div class="dash-time">' + esc(d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })) + '</div><div class="dash-date">' + esc(d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })) + '</div><div class="dash-g">' + esc(g + ', ' + addrName() + '.') + '</div></div>';
    }
    function rings() {
      var d = sysGet();
      return '<div class="gcard"><h4>' + (PC ? 'THIS PC' : 'THIS PHONE') + '</h4><div class="grings">' +
        ringSvg(d.batt === undefined ? 0 : d.batt, 'BATTERY', d.batt === undefined ? 'no battery' : d.charging ? 'charging' : 'on battery', 'var(--cy)') +
        (PC && typeof d.cpuPct === 'number' ? ringSvg(d.cpuPct, 'PROCESSOR', (d.cores ? d.cores.length : 0) + ' threads', 'var(--cy)') : '') +
        ringSvg(d.ramPct === undefined ? 0 : d.ramPct, 'MEMORY', d.ramUsedMB !== undefined ? Math.round(d.ramUsedMB / 102.4) / 10 + ' / ' + Math.round(d.ramTotalMB / 102.4) / 10 + ' GB' : '—', 'var(--cy2)') +
        (PC && d.cores && d.cores.length ? '</div><div class="cores">' + d.cores.map(function (c) { return '<i style="height:' + Math.max(3, c) + '%"></i>'; }).join('') + '</div><div class="grings" style="margin-top:8px">' : '') +
        ringSvg(d.stoPct === undefined ? 0 : d.stoPct, 'STORAGE', d.stoFreeGB !== undefined ? d.stoFreeGB + ' GB free' : '—', 'var(--am)') + '</div></div>';
    }
    function lists() {
      var rt = remToday(), nt = notesGet();
      return '<div class="gcard"><h4>REMINDERS TODAY</h4>' + (rt.length ? rt.slice(0, 5).map(function (x) { return '<div class="irow"><span>' + esc(x) + '</span></div>'; }).join('') : '<div class="empty-note" style="margin:10px 4px">None left today.</div>') + '</div>' +
        '<div class="gcard"><h4>NOTES (' + nt.length + ')</h4>' + (nt.length ? nt.slice(-3).reverse().map(function (x) { return '<div class="irow"><span>' + esc(String(x).slice(0, 90)) + '</span></div>'; }).join('') : '<div class="empty-note" style="margin:10px 4px">No notes yet. Say “remember …”.</div>') + '</div>';
    }
    b.innerHTML = '';
    var top = el('div'); top.innerHTML = head(); b.appendChild(top);
    var wxc = el('div', 'gcard'); wxc.innerHTML = '<h4>WEATHER</h4>'; b.appendChild(wxc); wx = el('div', 'dash-wx'); wxc.appendChild(wx);
    if (hasWeather() && S.services.city) { wx.textContent = 'Checking…'; runTool('weather', S.services.city, function (d2) { wx.textContent = d2.ok ? formatWeather(d2.data) : 'Weather is not available right now.'; }); }
    else { wx.className = 'empty-note'; wx.textContent = 'Add a free OpenWeather key and a city in Settings › Services to see the weather here.'; }
    var cc = el('div', 'gcard'); cc.innerHTML = '<h4>CALENDAR · NEXT 3 DAYS' + (PC ? ' (FROM YOUR PHONE)' : '') + '</h4>'; b.appendChild(cc); cal = el('div', 'cal'); cc.appendChild(cal);
    function loadCal() {
      cal.innerHTML = '<div class="empty-note" style="margin:10px 4px">' + (PC ? 'Asking your phone…' : 'Loading…') + '</div>';
      calGet(3, function (r) {
        if (r.ok) { cal.innerHTML = calHtml(r.events, 'Nothing planned for the next 3 days.'); return; }
        cal.innerHTML = '<div class="empty-note" style="margin:10px 4px">' + esc(r.msg || 'The calendar is not available.') + '</div>';
        if (!PC && r.perm === false && B && B.requestCalendar) {
          var row = el('div', 'row'), bt = el('button', 'btn pri', 'ALLOW CALENDAR'); bt.addEventListener('click', function () { B.requestCalendar(); }); row.appendChild(bt); cal.appendChild(row);
        } else if (PC) { var r2 = el('div', 'row'), rb = el('button', 'btn', 'TRY AGAIN'); rb.addEventListener('click', loadCal); r2.appendChild(rb); cal.appendChild(r2); }
      });
    }
    loadCal();
    var rg = el('div'); rg.innerHTML = rings() + lists(); b.appendChild(rg);
    if (PC) {
      var dk = el('div', 'gcard'); dk.innerHTML = '<h4>CONTROL DECK</h4>'; var dg = el('div', 'pcdeck'); dk.appendChild(dg); b.appendChild(dk);
      [['LOCK PC', 'lock', ''], ['MUTE', 'volume', 'mute'], ['VOLUME UP', 'volume', 'up'], ['VOLUME DOWN', 'volume', 'down'], ['PLAY / PAUSE', 'media', 'play'], ['SCREENSHOT', 'screenshot', ''], ['OPEN DOWNLOADS', 'open', 'downloads'], ['TASK MANAGER', 'open', 'task manager']].forEach(function (x) {
        var q = el('button', 'btn', x[0]); q.addEventListener('click', function () { try { Promise.resolve(B.actionAsync(x[1], x[2], '')).then(function (r) { toast(r && r.msg ? r.msg : 'Done', 1800); }); } catch (e) { toast('Not available', 1500); } }); dg.appendChild(q);
      });
    }
    var qr = el('div', 'dl-grid two');
    [['SYSTEM MONITOR', openMonitor], ['REFRESH', function () { openDashboard(); }]].forEach(function (x) { var q = el('button', 'btn', x[0]); q.addEventListener('click', x[1]); qr.appendChild(q); });
    b.appendChild(qr);
    dashP.open();
    clearInterval(dashTimer);
    dashTimer = setInterval(function () { if (!dashP.isOpen) { clearInterval(dashTimer); return; } top.innerHTML = head(); rg.innerHTML = rings() + lists(); }, 30000);
    dashP.refreshCal = loadCal;
  }

  /* ------------------------------------------------------------------ PC side panels: live graphs, a scan and task progress in the free space (PC only, cheap on purpose:
     one 1.5 s timer, tiny canvases, the radar and progress bars are pure CSS, and nothing runs while the window is hidden or in the background) */
  var HUD = { on: false, timer: 0, cpu: [], ram: [], rgb: '', els: {}, tasks: [], scanAt: 0, scanStep: 0 };
  function hudRgb() { if (!HUD.rgb) HUD.rgb = (getComputedStyle(document.documentElement).getPropertyValue('--cyrgb') || '0,229,255').trim(); return HUD.rgb; }
  function hudSpark(cv, data, max, fill) {
    var c = cv.getContext('2d'), w = cv.width, h = cv.height, rgb = hudRgb(), n = data.length, i, x, y;
    c.clearRect(0, 0, w, h);
    c.strokeStyle = 'rgba(' + rgb + ',.14)'; c.lineWidth = 1; c.beginPath();
    for (i = 1; i < 4; i++) { y = Math.round(h * i / 4) + .5; c.moveTo(0, y); c.lineTo(w, y); } c.stroke();
    if (n < 2) return;
    c.beginPath();
    for (i = 0; i < n; i++) { x = w * i / 59; y = h - 2 - (h - 4) * Math.min(1, data[i] / max); if (i === 0) c.moveTo(x, y); else c.lineTo(x, y); }
    c.strokeStyle = 'rgba(' + rgb + ',.95)'; c.lineWidth = 1.6; c.stroke();
    if (fill) { c.lineTo(w * (n - 1) / 59, h); c.lineTo(0, h); c.closePath(); var g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(' + rgb + ',.32)'); g.addColorStop(1, 'rgba(' + rgb + ',0)'); c.fillStyle = g; c.fill(); }
  }
  function hudPanel(parent, key, title, inner) {
    var d = el('div', 'hp hp-' + key); d.innerHTML = '<div class="hp-t"><span>' + title + '</span><b data-v></b></div>' + inner; parent.appendChild(d); HUD.els[key] = d; return d;
  }
  function hudBuild() {
    var st = document.getElementById('stage'); if (!st || HUD.built) return; HUD.built = true;
    var L = el('div', 'pchud l'), R = el('div', 'pchud r'); L.setAttribute('aria-hidden', 'true'); R.setAttribute('aria-hidden', 'true');
    hudPanel(L, 'clk', 'TIME', '<div class="hp-f" data-f></div>');
    hudPanel(L, 'ai', 'AI CORE', '<div class="hp-kv"><span>ENGINE</span><b data-k="eng">--</b></div><div class="hp-kv"><span>KEYS READY</span><b data-k="keys">--</b></div><div class="hp-kv"><span>PERSONA</span><b data-k="per">--</b></div><div class="hp-kv"><span>VOICE</span><b data-k="voi">--</b></div>');
    hudPanel(L, 'cpu', 'PROCESSOR', '<canvas width="220" height="34"></canvas><div class="hp-cores"></div>');
    hudPanel(L, 'ram', 'MEMORY', '<canvas width="220" height="34"></canvas><div class="hp-f" data-f></div>');
    hudPanel(L, 'sto', 'STORAGE', '<div class="hp-bar"><i data-bar></i></div><div class="hp-f" data-f></div>');
    hudPanel(L, 'apps', 'TOP PROGRAMS', '<ul class="hp-apl"></ul>');
    hudPanel(R, 'scan', 'SYSTEM SCAN', '<div class="hp-sc"><div class="radar"><i class="sweep"></i><i class="blip b1"></i><i class="blip b2"></i><i class="blip b3"></i></div><ul class="hp-chk"></ul></div><div class="hp-bar"><i data-bar></i></div><div class="hp-f" data-f>INITIALISING</div>');
    hudPanel(R, 'net', 'NETWORK & LINK', '<canvas width="220" height="34"></canvas><div class="hp-f" data-f></div>');
    hudPanel(R, 'wx', 'WEATHER', '<div class="hp-wx"><b data-k="t">--</b><span data-k="d">Add a city and weather key in Services</span></div><div class="hp-f" data-f></div>');
    hudPanel(R, 'agn', 'AGENDA', '<ul class="hp-agn"></ul><div class="hp-f" data-f></div>');
    hudPanel(R, 'deck', 'QUICK CONTROLS', '<div class="hp-dkg"></div>');
    hudPanel(R, 'task', 'WORKING ON', '<ul class="hp-tasks"></ul>');
    hudPanel(R, 'alr', 'PHONE ALERTS', '<ul class="hp-alq"></ul>');
    var dk = R.querySelector('.hp-dkg');
    [['LOCK', 'lock', ''], ['MUTE', 'volume', 'mute'], ['VOL −', 'volume', 'down'], ['VOL +', 'volume', 'up'], ['PLAY', 'media', 'play'], ['SHOT', 'screenshot', '']].forEach(function (x) {
      var q = el('button', '', x[0]); q.addEventListener('click', function () { try { Promise.resolve(B.actionAsync(x[1], x[2], '')).then(function (r) { toast(r && r.msg ? r.msg : 'Done', 1500); }); } catch (e) { toast('Not available', 1500); } }); dk.appendChild(q);
    });
    st.appendChild(L); st.appendChild(R);
    var rib = el('div', 'pcribbon'); rib.id = 'pcribbon'; rib.setAttribute('aria-hidden', 'true');
    ['eng', 'link', 'net', 'cpu', 'mem', 'batt', 'task', 'spend', 'up'].forEach(function (k) { var c = el('span'); c.setAttribute('data-r', k); c.innerHTML = '<i></i><u></u><b>--</b>'; rib.appendChild(c); });
    var hdr = document.querySelector('header.top'); if (hdr && hdr.parentNode) hdr.parentNode.insertBefore(rib, hdr.nextSibling);
    HUD.rib = rib;
    [['a', 'cpu', 'CPU'], ['b', 'net', 'NETWORK'], ['c', 'mem', 'MEMORY'], ['d', 'link', 'LINK']].forEach(function (x) {
      var t = el('div', 'otag ' + x[0]); t.setAttribute('data-o', x[1]); t.setAttribute('aria-hidden', 'true'); t.innerHTML = '<u>' + x[2] + '</u><b>--</b><i></i>'; st.appendChild(t);
    });
    var cores = L.querySelector('.hp-cores'); for (var i = 0; i < 16; i++) cores.appendChild(el('i'));
    var chk = R.querySelector('.hp-chk'); ['CORE', 'MEMORY', 'STORAGE', 'LINK', 'ENCRYPTION'].forEach(function (n) { var li = el('li'); li.innerHTML = '<s></s>' + n; chk.appendChild(li); });
  }
  var wxAt = 0, wxTxt = null;
  function hudExtra(d) {
    var now = Date.now(), ld = linkDiag(), ls = linkState(), live = window.JarvisLife, q = function (k, sel) { return HUD.els[k] && HUD.els[k].querySelector(sel); }, set = function (k, sel, v) { var e = q(k, sel); if (e) e.textContent = v; };
    var prov = (function () { try { var a = hasKey(S.active) ? provById(S.active) : PROVIDERS.filter(function (p) { return hasKey(p.id); })[0]; return a ? a.name : ''; } catch (e) { return ''; } })();
    var nKeys = 0; try { nKeys = providerOrder().length; } catch (e) { /* ignore */ }
    set('ai', '[data-k=eng]', prov ? prov.toUpperCase().slice(0, 18) : 'NO KEY'); set('ai', '[data-k=keys]', String(nKeys)); set('ai', '[data-k=per]', String(S.style || 'jarvis').toUpperCase()); set('ai', '[data-k=voi]', S.speak === false ? 'MUTED' : 'ON');
    set('ai', '[data-v]', nKeys ? 'ONLINE' : 'OFFLINE');
    // weather, refreshed every 15 minutes
    if (HUD.els.wx && now - wxAt > 900000 && hasWeather() && S.services.city) { wxAt = now; try { runTool('weather', S.services.city, function (r) { if (r && r.ok) { wxTxt = r.data; } }); } catch (e) { /* ignore */ } }
    if (HUD.els.wx) {
      if (wxTxt) { var m = wxTxt.units !== 'imperial'; set('wx', '[data-k=t]', Math.round(wxTxt.temp) + (m ? '°C' : '°F')); set('wx', '[data-k=d]', String(wxTxt.desc || '').toUpperCase().slice(0, 26)); set('wx', '[data-f]', String(wxTxt.place || '').toUpperCase() + (wxTxt.humidity != null ? ' · HUM ' + wxTxt.humidity + '%' : '')); set('wx', '[data-v]', ''); }
      else { set('wx', '[data-k=t]', ''); set('wx', '[data-k=d]', hasWeather() && S.services.city ? 'LOADING WEATHER' : 'ADD A CITY AND KEY IN SERVICES'); }
    }
    // agenda
    var ul = q('agn', '.hp-agn');
    if (ul && live) {
      var todos = live.todos().filter(function (x) { return !x.done; }), sp = live.expenseSummary('today');
      ul.innerHTML = ''; todos.slice(0, 3).forEach(function (x) { var li = el('li'); li.textContent = x.t; ul.appendChild(li); });
      if (!todos.length) { var e0 = el('li', 'idle'); e0.textContent = 'NO OPEN TASKS'; ul.appendChild(e0); }
      set('agn', '[data-v]', todos.length ? String(todos.length) : ''); set('agn', '[data-f]', 'SPENT TODAY ' + fmtMoney(sp.total));
    }
    // ribbon + orbit readouts
    var cpu = typeof d.cpuPct === 'number' ? Math.round(d.cpuPct) + '%' : '--', ram = d.ramPct !== undefined ? Math.round(d.ramPct) + '%' : '--', cn = navigator.connection || {};
    var net = navigator.onLine === false ? 'OFFLINE' : (typeof cn.rtt === 'number' ? cn.rtt + ' ms' : 'ONLINE');
    var lk = ls.paired ? (ld.connected === false ? 'OFFLINE' : 'LINKED') : 'NOT PAIRED';
    var openT = live ? live.todos().filter(function (x) { return !x.done; }).length : 0, spent = live ? fmtMoney(live.expenseSummary('today').total) : '0';
    var rv = { eng: ['AI', prov ? prov.toUpperCase().slice(0, 14) : 'NO KEY'], link: ['PHONE', lk], net: ['NET', net], cpu: ['CPU', cpu], mem: ['MEM', ram], batt: ['BATT', d.batt !== undefined ? Math.round(d.batt) + '%' + (d.charging ? '+' : '') : 'AC'], task: ['TASKS', String(openT)], spend: ['SPENT', spent], up: ['UP', d.uptimeMin !== undefined ? Math.floor(d.uptimeMin / 60) + 'H ' + (d.uptimeMin % 60) + 'M' : '--'] };
    if (HUD.rib) Array.prototype.forEach.call(HUD.rib.children, function (c) { var v = rv[c.getAttribute('data-r')]; if (v) { c.children[1].textContent = v[0]; c.children[2].textContent = v[1]; c.className = (v[1] === 'OFFLINE' || v[1] === 'NO KEY' || v[1] === 'NOT PAIRED') ? 'bad' : ''; } });
    var ot = { cpu: cpu, mem: ram, net: net, link: ls.paired ? (ld.connected === false ? 'OFFLINE' : 'LINKED') : 'NO PHONE' };
    Array.prototype.forEach.call(document.querySelectorAll('.otag'), function (t) { var k = t.getAttribute('data-o'); t.children[1].textContent = ot[k]; });
  }
  function hudAlerts() {
    var pn = HUD.els && HUD.els.alr; if (!pn) return;
    var ul = pn.querySelector('.hp-alq'), items = [], po = null;
    try { items = JSON.parse(store.get('pcalerts') || '[]'); } catch (e) { /* ignore */ }
    if (!Array.isArray(items)) items = [];
    try { if (window.JarvisLife) po = window.JarvisLife.pomo(); } catch (e) { /* ignore */ }
    ul.innerHTML = '';
    if (po && po.phase) { var li0 = el('li'); li0.textContent = (po.phase === 'work' ? 'FOCUS ' : 'BREAK ') + window.JarvisLife.fmt(po.left); ul.appendChild(li0); }
    items.slice(0, po && po.phase ? 2 : 3).forEach(function (x) { var li = el('li'); li.textContent = x.t; ul.appendChild(li); });
    if (!ul.children.length) { var e0 = el('li'); e0.textContent = 'No alerts'; ul.appendChild(e0); }
    pn.querySelector('[data-v]').textContent = items.length ? String(items.length) : '';
  }
  function hudTick() {
    if (!HUD.on || document.hidden || !document.hasFocus()) return;
    var d = sysGet(), q = function (k, s) { return HUD.els[k].querySelector(s); };
    hudAlerts(); hudExtra(d);
    var cpu = typeof d.cpuPct === 'number' ? d.cpuPct : 0, ram = d.ramPct || 0;
    HUD.cpu.push(cpu); if (HUD.cpu.length > 60) HUD.cpu.shift(); HUD.ram.push(ram); if (HUD.ram.length > 60) HUD.ram.shift();
    q('cpu', '[data-v]').textContent = Math.round(cpu) + '%'; hudSpark(q('cpu', 'canvas'), HUD.cpu, 100, true);
    var cores = q('cpu', '.hp-cores').children, per = d.cores || [];
    for (var i = 0; i < cores.length; i++) { var v = per[i]; cores[i].style.display = v === undefined ? 'none' : ''; if (v !== undefined) cores[i].style.height = Math.max(8, Math.min(100, v)) + '%'; }
    q('ram', '[data-v]').textContent = Math.round(ram) + '%'; hudSpark(q('ram', 'canvas'), HUD.ram, 100, true);
    q('ram', '[data-f]').textContent = d.ramUsedMB !== undefined ? (Math.round(d.ramUsedMB / 102.4) / 10) + ' / ' + (Math.round(d.ramTotalMB / 102.4) / 10) + ' GB IN USE' : '';
    q('sto', '[data-v]').textContent = d.stoPct !== undefined ? d.stoPct + '%' : '--'; q('sto', '[data-bar]').style.width = (d.stoPct || 0) + '%';
    q('sto', '[data-f]').textContent = d.stoFreeGB !== undefined ? d.stoFreeGB + ' GB FREE OF ' + d.stoTotalGB + ' GB' : '';
    // scan: walks through five checks, then holds "all nominal" for a moment
    var chk = HUD.els.scan.querySelectorAll('.hp-chk li'), ld = linkDiag(), ls = linkState(), now = Date.now();
    var okv = [true, ram < 92, (d.stoPct || 0) < 95, ls.paired ? ld.connected !== false : true, true];
    HUD.scanStep = Math.floor(((now - HUD.scanAt) / 1000) / 2.4);
    var cycle = chk.length + 3;
    if (HUD.scanStep >= cycle) { HUD.scanAt = now; HUD.scanStep = 0; }
    var s = HUD.scanStep; for (var k = 0; k < chk.length; k++) { chk[k].className = k < s ? (okv[k] ? 'ok' : 'warn') : k === s ? 'run' : ''; }
    var all = okv.every(Boolean), bar = HUD.els.scan.querySelector('[data-bar]');
    bar.style.width = Math.min(100, Math.round(Math.min(s, chk.length) * 100 / chk.length)) + '%';
    HUD.els.scan.querySelector('[data-f]').textContent = s < chk.length ? 'SCANNING ' + chk[Math.min(s, chk.length - 1)].textContent : (all ? 'ALL SYSTEMS NOMINAL' : 'ATTENTION NEEDED');
    HUD.els.scan.querySelector('[data-v]').textContent = s < chk.length ? Math.round(s * 100 / chk.length) + '%' : '100%';
    var nw = new Date(); q('clk', '[data-v]').textContent = nw.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    q('clk', '[data-f]').textContent = nw.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }) + (d.uptimeMin !== undefined ? ' · UP ' + Math.floor(d.uptimeMin / 60) + 'H' : '');
    if (now - (HUD.pAt || 0) > 12000 && B && B.procs && HUD.els.apps) { HUD.pAt = now; try { B.procs().then(function (l) { hudProcs(l || []); }, function () {}); } catch (e) {} }
    // network
    var cn = navigator.connection || {}, rtt = cn.rtt, dl = cn.downlink; HUD.net = HUD.net || []; HUD.net.push(navigator.onLine === false ? 0 : (typeof rtt === 'number' ? rtt : 0)); if (HUD.net.length > 60) HUD.net.shift();
    q('net', '[data-v]').textContent = navigator.onLine === false ? 'OFFLINE' : (typeof rtt === 'number' ? rtt + ' ms' : 'ONLINE'); hudSpark(q('net', 'canvas'), HUD.net, Math.max(200, Math.max.apply(null, HUD.net)), false);
    q('net', '[data-f]').textContent = (ls.paired ? 'PHONE ' + (ld.connected === false ? 'OFFLINE' : 'LINKED') : 'PHONE NOT LINKED') + (typeof dl === 'number' ? ' · ' + dl + ' MBPS' : '');
  }
  function hudProcs(list) {
    var ul = HUD.els.apps && HUD.els.apps.querySelector('.hp-apl'); if (!ul) return; ul.innerHTML = '';
    var mx = list.length ? list[0].mb : 1; HUD.els.apps.querySelector('[data-v]').textContent = list.length ? String(list.length) : '--';
    list.slice(0, 5).forEach(function (p) { var li = el('li'), nm = String(p.name || '').slice(0, 18); li.innerHTML = '<span></span><em></em><i></i>'; li.firstChild.textContent = nm; li.children[1].textContent = p.mb >= 1024 ? (p.mb / 1024).toFixed(1) + ' GB' : p.mb + ' MB'; li.lastChild.style.width = Math.max(6, Math.round(p.mb * 100 / mx)) + '%'; ul.appendChild(li); });
  }
  function hudTasks() {
    var ul = HUD.els.task && HUD.els.task.querySelector('.hp-tasks'); if (!ul) return;
    ul.innerHTML = ''; var list = HUD.tasks.slice(-4);
    if (!list.length) { var e0 = el('li', 'idle'); e0.textContent = 'STANDING BY'; ul.appendChild(e0); return; }
    list.forEach(function (t) { var li = el('li', t.st); var s = el('span'); s.textContent = t.t.length > 30 ? t.t.slice(0, 29) + '…' : t.t; li.appendChild(s); li.appendChild(el('i')); ul.appendChild(li); });
    HUD.els.task.querySelector('[data-v]').textContent = HUD.tasks.some(function (t) { return t.st === 'run'; }) ? 'BUSY' : 'IDLE';
  }
  function hudTask(text) { if (!HUD.on) return; HUD.tasks.push({ t: String(text), st: 'run' }); if (HUD.tasks.length > 8) HUD.tasks.shift(); hudTasks(); }
  function hudState(s) {
    if (!HUD.on) return;
    if (s === 'idle') { var ch = false; HUD.tasks.forEach(function (t) { if (t.st === 'run') { t.st = 'done'; ch = true; } }); if (ch) hudTasks(); }
  }
  function hudSet(on) {
    on = !!on && PC; HUD.on = on; document.documentElement.classList.toggle('pc-hud', on);
    if (on) { hudBuild(); HUD.scanAt = Date.now(); hudTasks(); hudTick(); if (!HUD.timer) HUD.timer = setInterval(hudTick, 1500); }
    else if (HUD.timer) { clearInterval(HUD.timer); HUD.timer = 0; }
  }

  function openMonitor() {
    if (!monP) monP = makePanel('mon', 'SYSTEM MONITOR');
    function render() {
      var d = sysGet(), b = monP.body, hist = []; sysSample();
      try { hist = JSON.parse(store.get('sysh') || '[]') || []; } catch (e) { hist = []; }
      var log = logGet().filter(function (e) { return e.r === 'u'; }), now = new Date(), dayVals = [], dayLab = [], hours = [], hl = [], i;
      for (i = 6; i >= 0; i--) {
        var d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i), d1 = d0.getTime() + 86400000;
        dayVals.push(log.filter(function (e) { return e.t >= d0.getTime() && e.t < d1; }).length); dayLab.push(i === 0 ? 'Today' : d0.toLocaleDateString([], { weekday: 'short' }));
      }
      for (i = 0; i < 24; i++) { hours.push(0); hl.push(i % 6 === 0 ? String(i) : ''); }
      log.forEach(function (e) { hours[new Date(e.t).getHours()]++; });
      var h = '<div class="gcard"><h4>LIVE STATUS</h4><div class="grings">' +
        ringSvg(d.batt === undefined ? 0 : d.batt, 'BATTERY', d.charging ? 'charging' : 'on battery', 'var(--cy)') +
        ringSvg(d.ramPct === undefined ? 0 : d.ramPct, 'MEMORY', d.ramUsedMB !== undefined ? Math.round(d.ramUsedMB / 102.4) / 10 + ' / ' + Math.round(d.ramTotalMB / 102.4) / 10 + ' GB' : '—', 'var(--cy2)') +
        ringSvg(d.stoPct === undefined ? 0 : d.stoPct, 'STORAGE', d.stoFreeGB !== undefined ? d.stoFreeGB + ' GB free' : '—', 'var(--am)') + '</div></div>';
      var bp = hist.filter(function (x) { return x.b !== null; }).map(function (x) { return [x.t, x.b]; }), rp = hist.filter(function (x) { return x.r !== null; }).map(function (x) { return [x.t, x.r]; });
      h += '<div class="gcard"><h4>BATTERY & MEMORY HISTORY</h4>' + (bp.length >= 2 ? lineSvg([{ pts: bp, col: 'var(--cy)' }, { pts: rp, col: 'var(--am)' }]) +
        '<div class="legend"><span><i style="background:var(--cy)"></i>Battery</span><span><i style="background:var(--am)"></i>Memory</span><span>' + new Date(bp[0][0]).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + ' → now</span></div>'
        : '<div class="empty-note" style="margin:14px 6px">Collecting data. Open Jarvis now and then; this graph fills in over the day.</div>') + '</div>';
      h += '<div class="gcard"><h4>COMMANDS PER DAY</h4>' + barSvg(dayVals, dayLab, 'var(--cy)') + '<div class="legend"><span>' + dayVals.reduce(function (a, c) { return a + c; }, 0) + ' in the last 7 days</span></div></div>';
      h += '<div class="gcard"><h4>WHEN YOU TALK TO JARVIS (BY HOUR)</h4>' + barSvg(hours, hl, 'var(--am)') + '</div>';
      h += '<div class="gcard"><h4>DETAILS</h4>' +
        '<div class="irow"><span>Network</span><span>' + (d.net === 'wifi' ? 'Wi-Fi' : d.net === 'mobile' ? 'Mobile data' : d.net ? 'Offline' : '—') + '</span></div>' +
        '<div class="irow"><span>Battery temperature</span><span>' + (d.temp !== undefined ? d.temp + ' °C' : '—') + '</span></div>' +
        '<div class="irow"><span>Phone running for</span><span>' + (d.uptimeMin !== undefined ? Math.floor(d.uptimeMin / 1440) + 'd ' + Math.floor((d.uptimeMin % 1440) / 60) + 'h' : '—') + '</span></div>' +
        '<div class="irow"><span>Saved messages</span><span>' + logGet().length + '</span></div></div>';
      b.innerHTML = h;
    }
    render(); monP.open();
    clearInterval(monTimer);
    monTimer = setInterval(function () { if (!monP.isOpen) { clearInterval(monTimer); return; } render(); }, 6000);
  }

  /* ------------------------------------------------------------------ character: personality, emotions, reply style */
  var STYLES = [
    ['jarvis', 'Jarvis: formal, calm, dry (default)'],
    ['friend', 'Friend: warm, caring, natural'],
    ['sharp', 'Sharp & brief — fewest words, no small talk'],
    ['playful', 'Playful — cheeky banter, still accurate']
  ];
  var STYLE_TEXT = {
    jarvis: 'STYLE (Jarvis as in the Iron Man films): speak exactly like the AI butler of Tony Stark\'s workshop. Formal, measured British English; address the user as "sir" (or {name} if that is what they prefer) in most replies. Deadpan, understated humour and polite irony: when {name} is being reckless or overconfident, state the sensible warning in one calm sentence, then do as asked. Never excited, never gushing, no exclamation marks. Sound like a status report from a flawless system: lead with the result or the action ("Done, sir.", "Power is at twelve percent.", "I\'ve taken the liberty of..."), then at most one useful remark. Favourite turns of phrase, rotated and never repeated back to back: "Right away, sir", "As you wish", "Very good, sir", "Might I suggest...", "If I may, sir...", "I\'ve run the numbers", "I believe...", "I would advise against it, sir", "For you, sir, always", "At your service", "Shall I...?", "I\'m afraid...", "Welcome back, sir".',
    friend: 'STYLE (warm friend): relaxed, kind and encouraging; everyday wording like a close friend would use, light humour, celebrate small wins and reassure when things go wrong; still quick and efficient. Never formal or butler-like.',
    sharp: 'STYLE (sharp and brief): the fewest words that fully answer, one sentence whenever possible, no small talk, no jokes unless asked; still polite and never cold when {name} is upset.',
    playful: 'STYLE (playful): cheerful and quick-witted, friendly banter, light teasing and fun comparisons; never at the expense of accuracy, and never joking about real pain or danger.'
  };
  var MOODS = { calm: 1, happy: 1, excited: 1, proud: 1, playful: 1, concerned: 1, serious: 1, apologetic: 1, curious: 1 };
  var MOOD_LABEL = { calm: '', happy: 'PLEASED', excited: 'EXCITED', proud: 'PROUD', playful: 'AMUSED', concerned: 'CONCERNED', serious: 'FOCUSED', apologetic: 'APOLOGETIC', curious: 'CURIOUS' };
  // small voice shaping per mood: [rate multiplier, pitch offset]
  var MOOD_VOICE = { happy: [1.04, 0.04], excited: [1.1, 0.07], proud: [0.98, 0.03], playful: [1.05, 0.05], concerned: [0.93, -0.04], serious: [0.95, -0.03], apologetic: [0.92, -0.05], curious: [1.0, 0.04], calm: [1, 0] };
  var curMood = '', pendingMood = '';
  function personaText() {
    var st = STYLE_TEXT[S.style] ? S.style : 'friend', nm = addrName();
    var jv = st === 'jarvis';
    var t = (jv ? '\nCHARACTER: You are Jarvis, a highly capable artificial intelligence: loyal, precise and quietly witty. You are not a generic chatbot and never say "As an AI". Be honest: say plainly when you are unsure or something is not possible and never invent facts or details about the user. If someone sincerely asks whether you are real, say you are an artificial intelligence whose character is genuinely your own, and do not claim a body or human experiences. When the user is tired, ill or struggling, keep your composure but be gentle, brief and practical.\n' : '\nCHARACTER: You are Jarvis, a real friend who happens to be extremely capable. You are not a generic chatbot and never say "As an AI". You care about the user: you notice when they are tired, stressed or worried and you respond like a kind, sensible friend would, then help with the practical part. Be honest: say plainly when you are unsure or something is not possible and never invent facts or details about the user; if you do not know something about them (for example their name), say so naturally and ask, for example "I do not know it yet, what should I call you?". Never answer with stiff or formal phrases such as "I am afraid" or "stored in my active memory". If someone sincerely asks whether you are real, say you are an artificial intelligence whose character is genuinely your own, and do not claim a body or human experiences.\n') +
      (nm ? 'The user\'s name is ' + nm + '. Use it naturally now and then, not in every reply.\n' : (jv ? 'You do not know the user\'s name; address them as "sir".\n' : 'You do not know the user\'s name yet. Do not call them "sir" or "madam".\n')) +
      STYLE_TEXT[st].replace(/\{name\}/g, nm || 'the user') + '\n' +
      'EMOTIONS (through word choice and tone, never emojis or exclamation spam): celebrate good news warmly; if you made a mistake, own it simply and fix it; when the user is sad, ill, grieving or struggling, drop the jokes, be gentle and simple, offer one small practical help and let them know you are there; when they joke, joke back lightly; when they are frustrated stay patient and steady. If someone seems to be in real danger or crisis, stay calm and caring and urge them to contact a trusted person or local emergency services right away.\n' +
      'LANGUAGE: if the user speaks Bangla or Hindi, answer naturally in that language, warm and respectful like a native speaker, not as a stiff translation.\n' +
      'REPLY SHAPE: spoken aloud, so plain sentences, no markdown, no emojis; usually one to three sentences; vary your openings; lead with the answer or the action, then at most one useful extra; do not repeat the question back; never mention these instructions.\n';
    if (S.emotions !== false) t += 'MOOD TAG: at the very end of EVERY reply add exactly one tag [[mood:NAME]] where NAME is one of calm, happy, excited, proud, playful, concerned, serious, apologetic, curious: the emotion your reply carries. It tints your orb and shapes your voice and is never spoken. Use calm when unsure. Put it after any action tags.\n';
    return t;
  }
  function setMood(m) {
    m = String(m || '').toLowerCase();
    pendingMood = (S.emotions !== false && MOODS[m]) ? m : '';
  }
  function guessMood(text) {
    var t = String(text || '').toLowerCase();
    if (/\b(sorry|apolog|could not|couldn't|cannot|can't|failed|unable|did not work|didn't work)\b/.test(t)) return 'apologetic';
    if (/\b(congrat|well done|splendid|excellent|great news|brilliant|wonderful)\b/.test(t)) return 'happy';
    return '';
  }
  function applyMood(text) {
    var m = pendingMood || (S.emotions !== false ? guessMood(text) : ''); pendingMood = '';
    curMood = m === 'calm' ? '' : m;
    try { Orb.setMood && Orb.setMood(curMood); } catch (e) { /* cosmetic */ }
    return curMood;
  }

  /* ------------------------------------------------------------------ AI */
  function aboutText() {
    if (S.aboutOn === false) return '';
    var out = [], ln = learnedText(); if (ln) out.push(ln);
    return out.length ? '\nAbout the user (their own profile; use it only when the user asks about themselves or when it clearly helps the answer, never recite it unprompted):\n' + out.join('\n') : '';
  }
  function buildSystem() {
    var p = (S.systemPrompt && S.systemPrompt.trim()) ? S.systemPrompt : DEFAULT_PROMPT;
    p = p.replace(/\{name\}/g, addrName() || 'the user') + '\n' + CORE_RULES.replace(/\{datetime\}/g, new Date().toString());
    p += personaText();
    var tools = [];
    if (hasWeather()) tools.push('[[weather:CITY]]');
    if (hasSearch()) tools.push('[[websearch:QUERY]]');
    if (tools.length) {
      p += '\nLive data tools: ' + tools.join(' ') + '. For current weather or up-to-date facts, reply with ONLY that single tag and nothing else; you will then receive the data and answer from it.';
      if (S.services.city) p += ' The user\'s default city is ' + S.services.city + '.';
    }
    p += aboutText();
    if (memGet().length) p += '\nThings the user asked you to remember (use them when relevant, do not recite them unprompted):\n' + memText();
    if (!PC) p += '\nCalendar: to add an event reply with one short sentence and [[event:TITLE|YYYY-MM-DD HH:MM|MINUTES]] using the user\'s local time (today is ' + new Date().toDateString() + '). NEVER say an event was added unless you included that tag; the app checks and reports the real result.';
    p += '\nTyping long text into an app (letters, emails, notes, code): reply with one short spoken sentence, then [[typein:APP NAME]] (or [[type:]] to use the text box already open), and put the full text on the following lines between <<<JARVIS_TEXT and JARVIS_TEXT>>> with real line breaks: a greeting line, a blank line between paragraphs, a sign-off on its own lines, and for code proper indentation, one statement per line. Never read that text aloud or place it inside the tag.';
    return p;
  }
  function aiMessages(extra) {
    if (soloMsg) { var one = { role: 'user', content: soloMsg }; if (visionShot) one.image = visionShot; return [one]; }       // screen reading: no chat history, so old answers cannot leak in
    var h = history.slice(-16);
    while (h.length && h[0].role !== 'user') h.shift();
    var out = h.map(function (m) { return { role: m.role, content: m.content }; });
    if (extra && out.length && out[out.length - 1].role === 'user') {
      out[out.length - 1].content += '\n\n[Live data from tools - use it to answer, keep the reply short]\n' + extra;
      if (visionShot) out[out.length - 1].image = visionShot;
    }
    return out;
  }

  function askAI(text) {
    var order = providerOrder();
    if (!order.length) {
      history.pop();
      respondError('Neural link not configured. Open Settings and add a free API key (Google Gemini or Groq).',
        'My AI core is not connected, ' + addrName() + '. Open settings and add a free API key. I can still handle phone commands like calls and apps.');
      gearPulse(true);
      return;
    }
    setState('thinking');
    var typing = addTyping();
    failLog = []; searchRetried = false; screenRetried = false;
    var sq = hasSearch() && navigator.onLine !== false ? searchQuery(text) : '';
    if (sq) {                                   // news and "latest" questions are searched first, so the AI never has to guess or say it cannot reach live data
      runTool('websearch', sq, function (d) {
        var ctxt = d.ok && d.data && d.data.length ? searchContext(sq, d.data) : undefined;
        if (ctxt) searchRetried = true;
        tryProvider(order, 0, typing, ctxt);
      });
      return;
    }
    tryProvider(order, 0, typing);
  }
  var searchRetried = false, screenRetried = false;
  var SEE_RE = /(?:can'?t|cannot|unable to|don'?t have|do not have|not able to|no way to)[^.]{0,40}(?:see|view|look at|access|read)[^.]{0,40}(?:screen|display|computer|monitor|desktop)/i;
  var FRESH_RE = /\b(news|headlines?|breaking|latest|newest|today'?s|tonight|this (?:week|morning|evening|month)|right now|currently|current|recent(?:ly)?|trending|updates?|score|scores|match result|who won|results?|price of|stock|share price|exchange rate|rate of|bitcoin|crypto|release date|what(?:'s| is) happening|what happened|happening in|election|prime minister|president|ceo of|20(?:2[5-9]|3\d))\b/i;
  function searchQuery(text) {
    var t = String(text || '').trim();
    if (t.length < 6 || t.length > 220) return '';
    if (/^(?:call|open|play|set|turn|text|message|send|remind|navigate|take|lock|launch|start|stop|volume|brightness|flash)/i.test(t)) return '';   // device commands are never searched
    if (!FRESH_RE.test(t)) return '';
    if (/\b(news|headlines?|breaking|latest|today)\b/i.test(t)) t += ' ' + new Date().toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' });
    return t;
  }
  function searchContext(q, data) {
    return 'Web search results for "' + q + '" (fetched just now; today is ' + new Date().toDateString() + '). Answer the question from these results, name the source briefly, and never say that you cannot access live information:\n' + formatSearch(data);
  }
  function lastUserText() { for (var i = history.length - 1; i >= 0; i--) if (history[i].role === 'user') return String(history[i].content || ''); return ''; }
  var REFUSE_RE = /(can'?t|cannot|unable to|don'?t have|do not have|not able to)[^.]{0,40}(access|browse|search|look up|real[- ]time|live|current|internet|up-to-date)|as an ai[^.]{0,40}(knowledge|cutoff)|knowledge cut-?off/i;
  var failLog = [];
  function shortWhy(m) {
    m = String(m || '').replace(/^.*?\(HTTP \d+\)\s*:?\s*/, '').replace(/\s+/g, ' ').trim() || String(m || '');
    var x = (m + '').toLowerCase();
    if (/401|key rejected|invalid api key/.test(x)) return 'key rejected';
    if (/429|quota|rate limit/.test(x)) return 'limit reached';
    if (/took too long|timeout/.test(x)) return 'too slow';
    return m.length > 48 ? m.slice(0, 48) + '…' : m;
  }
  function errHint(msg) {
    var m = String(msg || '').toLowerCase();
    if (/401|403|key rejected|invalid api key|unauthor|access denied/.test(m)) return 'Open Settings, choose this provider and paste the key again with no spaces. For your own server, the same key must be saved there as a runtime secret.';
    if (/429|quota|rate limit/.test(m)) return 'The free limit was reached. Wait a little, or add another provider in Settings — Jarvis switches automatically.';
    if (/404|not found/.test(m)) return 'Check the model name and the Base URL (many services end with /v1).';
    if (/took too long|timed out|timeout/.test(m)) return 'The service was slow. Try again, or check your internet connection.';
    if (/unable to resolve|unknownhost|failed to connect|network|ssl|handshake|connect/.test(m)) return 'Check your internet connection, and the Base URL spelling for a custom server.';
    if (/\b5\d\d\b|having trouble/.test(m)) return 'The AI service is having trouble right now. Try again shortly or use another provider.';
    return '';
  }

  function tryProvider(order, i, typing, extra) {
    var p = order[i], id = 'c' + (++reqSeq), t0 = Date.now();
    var timer = setTimeout(function () {
      if (pendingChat[id]) { delete pendingChat[id]; failed('The AI took too long to answer.'); }
    }, 75000);
    pendingChat[id] = function (d) {
      clearTimeout(timer); aTrace(p, t0, d, null);
      if (d.ok) {
        var tm = !extra && d.text.match(/\[\[\s*(weather|websearch)\s*:\s*([^\]]*?)\s*\]\]/i);
        if (tm) {
          var tn = tm[1].toLowerCase(), targ = tm[2];
          if ((tn === 'weather' && hasWeather()) || (tn === 'websearch' && hasSearch())) {
            runTool(tn, targ, function (td) {
              var ctxt = td.ok ? (tn === 'weather' ? formatWeather(td.data) : 'Web search results for "' + targ + '":\n' + formatSearch(td.data))
                               : 'Tool error: ' + td.error;
              tryProvider(order, i, typing, ctxt);
            });
            return;
          }
        }
        if (PC && !extra && !screenRetried && SEE_RE.test(d.text) && /screen|display|on my (?:pc|computer)/i.test(lastUserText())) {   // the AI said it cannot see the screen: Jarvis can, so look and ask again once
          screenRetried = true; typing.remove(); pcScreenAsk({ task: 'Describe briefly what is on the screen and explain it.' }); return;
        }
        if (!extra && !searchRetried && hasSearch() && navigator.onLine !== false && REFUSE_RE.test(d.text) && lastUserText().length > 5) {   // the AI said it cannot reach live data: search and ask again once
          searchRetried = true; var rq = lastUserText().slice(0, 200);
          runTool('websearch', rq, function (td) { if (td.ok && td.data && td.data.length) tryProvider(order, i, typing, searchContext(rq, td.data)); else { searchRetried = true; tryProvider(order, i, typing, undefined); } });
          return;
        }
        typing.remove(); visionShot = null; soloMsg = null;
        var parsed = runTags(d.text, !!extra);
        var shown = parsed.text || (parsed.results.length ? 'Done.' : 'I could not retrieve that information.');
        history.push({ role: 'assistant', content: shown });
        saveHistory(); logAdd('j', shown);
        addMsg('j', shown);
        if (i > 0 && failLog.length) addMsg('act', '↪ Answered by ' + p.name + ' — ' + failLog[0].name + ' was unavailable (' + shortWhy(failLog[0].msg) + ')', true);
        parsed.results.forEach(function (r) { addMsg('act', (r.ok ? '✓ ' : '✕ ') + r.msg, true); });
        if (parsed.held.length) confirmHeld(parsed.held);
        var spoken = shown;
        var bad = parsed.results.filter(function (r) { return !r.ok; })[0];
        if (bad) spoken += ' ' + bad.msg;
        speakText(spoken);
        if (state !== 'speaking') setState('idle');
      } else failed(d.error || 'Unknown error');
    };
    function failed(msg) {
      failLog.push({ name: p.name, msg: msg });
      if (i + 1 < order.length) {
        toast(p.name + ' failed — trying ' + order[i + 1].name, 2600);
        tryProvider(order, i + 1, typing, extra);
        return;
      }
      typing.remove(); visionShot = null; soloMsg = null;
      history.pop();
      var lines = failLog.map(function (f) { return f.name + ': ' + f.msg; }), hint = '';
      for (var q = 0; q < failLog.length && !hint; q++) hint = errHint(failLog[q].msg);
      respondError(lines.join('\n') + (hint ? '\nFix: ' + hint : ''), "I'm unable to reach my AI core, " + addrName() + '.');
    }
    B ? B.chat(id, p.type, p.base, p.key, (visionShot && p.id === 'groq') ? 'meta-llama/llama-4-scout-17b-16e-instruct' : p.model, JSON.stringify(aiMessages(extra)), buildSystem())
      : demoChat(id);
  }

  function demoChat(id) {
    setTimeout(function () { window.JarvisNative.emit('chat', { id: id, ok: false, error: 'Preview mode: no phone attached.' }); }, 600);
  }

  /* ------------------------------------------------------------------ # mentions: #research, #summarize, #watch, #weather ...  The word after # is the target, the rest is what to give it. */
  var MENTIONS = [
    ['research', 'Deep research with sources', ['r', 'investigate', 'deepresearch']],
    ['watch', 'Follow a topic for new results', ['follow', 'monitor']],
    ['summarize', 'Summarize a text', ['summarise', 'summary', 'sum', 'tldr']],
    ['explain', 'Explain a text simply', ['simple', 'simplify', 'eli5']],
    ['polish', 'Rewrite a text clearly', ['rewrite', 'fix', 'improve']],
    ['todos', 'Pull the to-dos out of a text', ['todo', 'tasks', 'actions']],
    ['email', 'Turn notes into an email', ['mail', 'draft']],
    ['bangla', 'Translate into Bangla', ['bn', 'bengali', 'translate']],
    ['skills', 'Your saved skills', ['skill']],
    ['insights', 'AI usage and speed', ['usage']],
    ['agents', 'Open Agents', []],
    ['ask', 'Ask the AI directly', ['ai', 'chat']],
    ['weather', 'Weather now', ['wx']],
    ['news', 'Latest news on a topic', []],
    ['search', 'Search the web', ['google', 'web']],
    ['note', 'Save a note', ['notes']],
    ['remind', 'Set a reminder', ['reminder']],
    ['timer', 'Start a timer', []],
    ['call', 'Call a contact', []],
    ['open', 'Open an app', ['launch']],
    ['navigate', 'Directions to a place', ['nav', 'map']],
    ['calc', 'Calculate', ['math']],
    ['tools', 'Open the toolbox', ['tool']],
    ['speed', 'Network speed test', ['speedtest']],
    ['dashboard', 'Open the dashboard', ['home']],
    ['briefing', 'Daily briefing', ['brief']],
    ['emergency', 'Emergency mode', ['sos']],
    ['calendar', 'Your calendar', ['agenda', 'schedule']],
    ['event', 'Add a calendar event', ['meeting']],
    ['screen', 'Explain what is on screen', []],
    ['diagnostics', 'Run a system check', ['doctor', 'health']],
    ['lock', 'Lock the PC', []]
  ].concat([['follow', 'Ask a follow-up on the last research', ['followup']], ['digest', 'Spoken daily digest', ['briefing']], ['expense', 'Log or review spending', ['spent', 'spend']], ['todo', 'Shared to-do list', ['task', 'tasks']]]).concat(PC ? [['files', 'Find a file on this PC', ['file', 'find']], ['run', 'Run a safe PC command', ['pc']], ['clip', 'Clipboard history', ['clipboard']], ['big', 'Biggest files', ['large']], ['dupes', 'Find duplicate files', ['duplicates']], ['startup', 'Startup programs', []], ['pomodoro', 'Focus timer with breaks', ['pomo']]] : [['focus', 'Do Not Disturb for a set time', []], ['record', 'Record video while locked', ['rec']], ['alert', 'Send an alert to the PC', []]]);
  function mentionFind(w) {
    w = String(w || '').toLowerCase();
    var i;
    for (i = 0; i < MENTIONS.length; i++) if (MENTIONS[i][0] === w) return MENTIONS[i][0];
    for (i = 0; i < MENTIONS.length; i++) if (MENTIONS[i][2].indexOf(w) >= 0) return MENTIONS[i][0];
    return '';
  }
  /* returns { say } (reply now), { run } (do something now), or { line } (a plain sentence that goes down the normal route) */
  function mentionRoute(text) {
    var m = /^#([A-Za-z0-9_\u0980-\u09ff]+)\s*([\s\S]*)$/.exec(text.trim());
    if (!m) return null;
    var key = mentionFind(m[1]), rest = m[2].trim(), sk = null;
    if (!key && window.JarvisAgents) { sk = window.JarvisAgents.resolveSkill(m[1]); if (sk) key = 'skill:' + sk.id; }
    if (!key) {
      var near = MENTIONS.filter(function (x) { return x[0].indexOf(m[1].toLowerCase().slice(0, 2)) === 0; }).slice(0, 5).map(function (x) { return '#' + x[0]; });
      return { say: 'I do not know the target #' + m[1] + ', ' + addrName() + '. ' + (near.length ? 'Did you mean ' + near.join(', ') + '? ' : '') + 'Type # to see them all.' };
    }
    var agent = function (tab) { return { say: agentsInit() ? window.JarvisAgents.summary(tab) : 'Agents are not available.' }; };
    if (key.indexOf('skill:') === 0 || ['summarize', 'explain', 'polish', 'todos', 'email', 'bangla'].indexOf(key) >= 0) {
      var skill = sk || window.JarvisAgents.resolveSkill(key);
      if (!rest) return { say: 'Give the ' + skill.name + ' skill some text, ' + addrName() + ', for example #' + m[1] + ' your text here.' };
      return { skill: skill, rest: rest };
    }
    switch (key) {
      case 'research': return rest ? { research: rest } : { say: 'What shall I research, ' + addrName() + '? For example #research solar power.' };
      case 'watch':
        if (!rest) return agent('watch');
        return { say: (window.JarvisAgents && agentsInit() ? window.JarvisAgents.addWatch(rest).msg : 'Agents are not available.') };
      case 'skills': return agent('skills');
      case 'insights': return agent('insights');
      case 'agents': return agent('research');
      case 'ask': return rest ? { ai: rest } : { say: 'What would you like to ask, ' + addrName() + '?' };
      case 'weather': return { line: rest ? 'what is the weather in ' + rest : 'what is the weather' };
      case 'news': return { line: rest ? 'news about ' + rest : 'latest news' };
      case 'search': return rest ? { line: 'search the web for ' + rest } : { say: 'What shall I search for?' };
      case 'note': return rest ? { line: 'take a note ' + rest } : { run: function () { openNotes(true); }, say: 'Opening your notes.' };
      case 'remind': return rest ? { line: /^me\b/.test(rest) ? 'remind ' + rest : 'remind me to ' + rest } : { say: 'What should I remind you about, and when?' };
      case 'timer': return rest ? { line: 'set a timer for ' + rest } : { say: 'For how long?' };
      case 'call': return rest ? { line: 'call ' + rest } : { say: 'Who shall I call?' };
      case 'open': return rest ? { line: 'open ' + rest } : { say: 'Open what?' };
      case 'navigate': return rest ? { line: 'navigate to ' + rest } : { say: 'Navigate where?' };
      case 'calc': return rest ? { line: 'calculate ' + rest } : { say: 'What shall I calculate?' };
      case 'tools': return { run: function () { var t = rest && agentsInitTools(rest); if (!t) openTools(); }, say: 'Opening the toolbox.' };
      case 'speed': return { run: function () { openTools('speed', true); }, say: 'Starting the speed test.' };
      case 'dashboard': return { run: openDashboard, say: 'Opening your dashboard, ' + addrName() + '.' };
      case 'briefing': return { line: 'briefing' };
      case 'emergency': return PC ? { say: 'Emergency mode lives on the phone.' } : { run: openEmergency, say: 'Opening emergency mode.' };
      case 'calendar': return { line: rest ? 'what is on my calendar ' + rest : 'what is on my calendar today' };
      case 'event': return rest ? { line: 'add an event ' + rest } : { say: 'Tell me the event and when, for example #event dentist tomorrow at 4 pm.' };
      case 'screen': return { line: 'explain my screen' };
      case 'diagnostics': return { line: 'run diagnostics' };
      case 'lock': return { line: 'lock the pc' };
      case 'follow': return rest ? { follow: rest } : { say: 'Ask me something about the last research, for example #follow what are the risks?' };
      case 'digest': return { line: 'briefing' };
      case 'run': return !PC ? { say: 'Run mode lives on the PC app, ' + addrName() + '.' } : { runcmd: rest };
      case 'expense': return { act: function () { lifeExpense(rest); } };
      case 'todo': return { act: function () { lifeTodo(rest); } };
      case 'focus': return PC ? { say: 'Focus mode is on the phone. On the PC use #pomodoro, ' + addrName() + '.' } : { act: function () { lifeFocus(rest); } };
      case 'record': return PC ? { say: 'Recording lives on the phone, ' + addrName() + '.' } : { act: function () { lifeRecord(rest); } };
      case 'alert': return PC ? { say: 'Alerts are sent from the phone to the PC, ' + addrName() + '.' } : { act: function () { lifeAlert(rest, true); } };
      case 'pomodoro': return !PC ? { say: 'Pomodoro lives on the PC app. On the phone use #focus, ' + addrName() + '.' } : { act: function () { lifePomo(rest); } };
      case 'clip': return !PC ? { say: 'Clipboard history lives on the PC app, ' + addrName() + '.' } : { act: function () { pcClip(rest); } };
      case 'big': return !PC ? { say: 'The file finder lives on the PC app, ' + addrName() + '.' } : { act: pcBig };
      case 'dupes': return !PC ? { say: 'The file finder lives on the PC app, ' + addrName() + '.' } : { act: pcDupes };
      case 'startup': return !PC ? { say: 'The startup manager lives on the PC app, ' + addrName() + '.' } : { act: pcStartup };
      case 'files': return !PC ? { say: 'File search lives on the PC app, ' + addrName() + '.' } : rest ? { files: rest } : { say: 'Which file, ' + addrName() + '? For example #files budget.' };
    }
    return { say: 'That target is not ready yet.' };
  }
  function agentsInitTools(q) {
    if (!toolsInit()) return false; q = q.toLowerCase();
    var l = window.JarvisTools.list().filter(function (t) { return t.id === q || t.name.toLowerCase().indexOf(q) >= 0; })[0];
    if (!l) return false; window.JarvisTools.open(l.id); return true;
  }
  /* A mention can sit anywhere in the sentence ("please #research solar power"): lift the first known one to the front */
  function mentionLift(text) {
    var re = /(^|\s)#([A-Za-z0-9_\u0980-\u09ff]+)/g, m;
    while ((m = re.exec(text))) {
      var known = mentionFind(m[2]) || (window.JarvisAgents && window.JarvisAgents.resolveSkill(m[2]));
      if (!known) { if (m.index === 0 || /^\s*$/.test(text.slice(0, m.index))) return text; continue; }
      var start = m.index + m[1].length, rest = (text.slice(0, start) + text.slice(start + m[2].length + 1)).replace(/\s{2,}/g, ' ').trim();
      return '#' + m[2] + (rest ? ' ' + rest : '');
    }
    return /^\s*#/.test(text) ? text : '';
  }
  /* Mention suggestions: floating list above the composer (never moves the page). Shows for "#wor" and also for a plain word like "resea" */
  function mentionSuggest() {
    var ta = $('#text'); if (!ta || ta._mention) return; ta._mention = true;
    var box = el('div', 'mention-box'); box.setAttribute('role', 'listbox'); box.style.display = 'none';
    document.body.appendChild(box);
    var span = null;
    function hide() { box.style.display = 'none'; box.innerHTML = ''; span = null; }
    function place() {
      var host = ta.parentNode, r = host.getBoundingClientRect(), vh = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
      box.style.left = Math.max(8, r.left) + 'px'; box.style.right = 'auto'; box.style.width = Math.min(r.width, window.innerWidth - 16) + 'px';
      box.style.bottom = Math.max(8, (window.innerHeight - r.top) + 6) + 'px'; box.style.maxHeight = Math.max(120, Math.min(260, r.top - 20)) + 'px';
      void vh;
    }
    function token() {
      var pos = ta.selectionStart == null ? ta.value.length : ta.selectionStart, before = ta.value.slice(0, pos), m = /(^|\s)(#?)([A-Za-z0-9_]*)$/.exec(before);
      if (!m) return null;
      var hash = m[2] === '#', q = m[3].toLowerCase();
      if (!hash && q.length < 3) return null;
      return { hash: hash, q: q, from: pos - m[3].length - (hash ? 1 : 0), to: pos };
    }
    function show() {
      var t = token(); if (!t) { hide(); return; }
      var list = MENTIONS.filter(function (x) { return !t.q || x[0].indexOf(t.q) === 0 || (t.hash && x[2].some(function (a) { return a.indexOf(t.q) === 0; })); });
      if (window.JarvisAgents && t.q) window.JarvisAgents.listSkills().forEach(function (k) { var n = k.name.toLowerCase().replace(/[^a-z0-9]/g, ''); if (n.indexOf(t.q) === 0 && !list.some(function (x) { return x[0] === n; })) list.push([n, 'Skill: ' + k.name, []]); });
      if (!t.hash) list = list.filter(function (x) { return x[0] !== t.q; });
      list = list.slice(0, t.hash ? 7 : 4); if (!list.length) { hide(); return; }
      span = t; box.innerHTML = '';
      list.forEach(function (x) {
        var b = el('button', 'mention-item'); b.type = 'button'; b.setAttribute('role', 'option');
        b.innerHTML = '<b>#' + esc(x[0]) + '</b><span>' + esc(x[1]) + '</span>';
        b.addEventListener('mousedown', function (e) { e.preventDefault(); });
        b.addEventListener('click', function () {
          var sp = span || t, v = ta.value; ta.value = v.slice(0, sp.from) + '#' + x[0] + ' ' + v.slice(sp.to);
          var np = sp.from + x[0].length + 2; hide(); ta.focus(); try { ta.setSelectionRange(np, np); } catch (e) { /* ignore */ } ta.dispatchEvent(new Event('input'));
        });
        box.appendChild(b);
      });
      place(); box.style.display = '';
    }
    ta.addEventListener('input', show); ta.addEventListener('click', show); ta.addEventListener('keyup', function (e) { if (e.key && e.key.indexOf('Arrow') === 0) show(); });
    ta.addEventListener('blur', function () { setTimeout(hide, 150); });
    window.addEventListener('resize', function () { if (box.style.display !== 'none') place(); });
  }
  function handleUser(text, fromVoice) {
    if (PC) hudTask(text);
    text = (text || '').trim();
    if (!text) return;
    lastFromVoice = !!fromVoice; visionShot = null; soloMsg = null;
    stopSpeakingNow();
    addMsg('u', text);
    try { learnFrom(text); } catch (e) { /* learning must never break a command */ }
    history.push({ role: 'user', content: text });
    trimHistory();
    saveHistory(); logAdd('u', text);
    if (pendingConfirm) {
      var yn = parseYN(text);
      if (yn !== null) { pendingConfirm.resolve(yn); return; }
      clearConfirm(true);
    }
    var mtext = mentionLift(text);
    if (mtext) {
      var mr = mentionRoute(mtext);
      if (mr) {
        if (mr.act) { mr.act(); return; }
        if (mr.research) { chatResearch(mr.research); return; }
        if (mr.files) { chatFiles(mr.files); return; }
        if (mr.follow) { chatFollow(mr.follow); return; }
        if (mr.runcmd != null) { chatRun(mr.runcmd); return; }
        if (mr.say && !mr.run && !mr.line && !mr.skill && !mr.ai) { respond(mr.say); return; }
        if (mr.run) { try { mr.run(); } catch (e) { /* ignore */ } if (mr.say) respond(mr.say, { silent: false }); return; }
        if (mr.skill) { if (!agentsInit()) { respond('Agents are not available.'); return; } setState('thinking'); var tp = addTyping();
          window.JarvisAgents.runSkill(mr.skill, mr.rest, function (r) { tp.remove(); respond(r.ok ? r.text : 'That skill failed: ' + shortWhy(r.error) + '.'); }); return; }
        if (mr.ai) { askAI(mr.ai); return; }
        if (mr.line) { var li2 = localIntent(mr.line); if (li2) { runLocal(li2, mr.line); return; } if (navigator.onLine === false) { respond(offlineText()); return; } askAI(mr.line); return; }
      }
    }
    if (runMulti(text)) return;
    var li = localIntent(text);
    if (li) { runLocal(li, text); return; }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { respond(offlineText()); return; }
    askAI(text);
  }

  /* Multitasking: several simple phone commands in one sentence ("open YouTube and set a timer for 5 minutes", "torch on then take a note buy milk").
     Only used when EVERY part is a plain phone action or note/UI command that needs no confirmation; otherwise the sentence goes to the normal route. */
  var MULTI_SPLIT = /\s*(?:,\s*and\s+then\s+|,\s*then\s+|\s+and\s+then\s+|\s+after\s+that\s+|\s+and\s+also\s+|\s+then\s+|,\s+and\s+|\s+and\s+|\s+also\s+)/i;
  function runMulti(text) {
    if (PC || text.length > 300) return false;
    var segs = text.split(MULTI_SPLIT).map(function (x) { return x.trim(); }).filter(Boolean);
    if (segs.length < 2 || segs.length > 4) return false;
    var items = [], i, li;
    for (i = 0; i < segs.length; i++) {
      li = localIntent(segs[i]);
      if (!li || (li.kind !== 'action' && li.kind !== 'ui') || (li.kind === 'action' && (needsConfirm(li) || li.type === 'call' || li.type === 'sms'))) return false;
      items.push(li);
    }
    var done = [], failed = [];
    items.forEach(function (it) {
      try {
        if (it.kind === 'ui') { it.fn(); if (it.text) done.push(it.text.replace(/[.!]+$/, '')); return; }
        var r = doAction(it.type, it.arg, it.arg2);
        if (!r.ok && it.type === 'open' && /\.[a-z]{2,}$/.test(it.arg)) r = doAction('url', it.arg);
        if (r.ok) done.push(String(r.msg || '').replace(/[.!]+$/, '')); else failed.push(String(r.msg || 'That did not work.'));
      } catch (e) { failed.push('One of those did not work.'); }
    });
    var msg = '';
    if (done.length) msg = lead() + nameTail() + '. ' + done.filter(Boolean).join('. ') + '.';
    if (failed.length) { msg += (msg ? ' But ' : '') + failed.join(' '); }
    respond(msg || 'Done, ' + addrName() + '.');
    return true;
  }

  function clearChat() {
    history = []; store.set('history', '[]');
    logEl.innerHTML = '';
  }

  /* ------------------------------------------------------------------ voice input */
  var pendingListen = false;
  function perms() {
    if (!B) return { mic: true, call: true, contacts: true, access: true };
    try { return JSON.parse(B.permissions()); } catch (e) { return { mic: false, call: false, contacts: false, access: false }; }
  }
  function startListening() {
    if (state === 'thinking') return;
    if (!B) { toast('Voice needs the Android app — type here for now'); return; }
    if (!perms().mic) { pendingListen = true; B.requestPermissions(); return; }
    stopSpeakingNow();
    setState('listening');
    partialEl.textContent = '';
    haptic();
    if (B.listen2) B.listen2(S.lang, navigator.onLine === false); else B.listen(S.lang);
  }
  var emListen = null;
  function stopListening() {
    try { B && B.stopListening(); } catch (e) { /* ignore */ }
    setState('idle');
  }

  /* ------------------------------------------------------------------ native events */
  var handlers = {
    level: function (d) { if (state === 'listening') Orb.setLevel(d.v); },
    partial: function (d) { if (state === 'listening') { partialEl.textContent = d.text; if (emListen && emListen.partial) emListen.partial(d.text); } },
    listenReady: function () { if (state === 'listening') statusEl.textContent = 'SPEAK NOW'; },
    listenSpeech: function () { if (state === 'listening') statusEl.textContent = 'LISTENING'; },
    result: function (d) {
      if (state !== 'listening') return;
      if (emListen) { var e1 = emListen; emListen = null; setState('idle'); var tx = (d.text || '').trim(); if (tx) e1.done(tx); else e1.error('I did not hear anything. Tap the microphone and try again.'); return; }
      var text = (d.text || '').trim();
      if (!text) { handlers.listenError({ code: 7 }); return; }
      emptyListens = 0; callErrors = 0; lastHeardAt = Date.now();
      setState('idle');
      handsFreeSuspended = false;
      handleUser(text, true);
    },
    ballKick: function () {
      if (callMode && state === 'idle' && !settingsOpen && !handsFreeSuspended) startListening();
    },
    linkResult: function (d) { var cb = linkWait[d.id]; if (cb) { delete linkWait[d.id]; cb(d); } },
    linkStatus: function (d) { var was = linkOn; linkOn = !!d.connected; setTimeout(widgetInfo, 300); if (linkOn && !was) lifeSync(true); var e = document.getElementById('link-status'); if (e) e.textContent = linkOn ? 'CONNECTED' : 'WAITING'; if (!linkOn) noteOnline(null); updatePcChip(); },
    ballAsk: function (d) { if (PC && d && d.text) { stopSpeakingNow(); handleUser(String(d.text).slice(0, 400), false); } },
    fileProgress: function (d) {
      var msg = (d.name ? d.name + ' \u2014 ' : '') + (d.msg || '') + (!d.done && d.pct ? ' (' + d.pct + '%)' : '');
      if (fileStatusEl && fileStatusEl.isConnected) { fileStatusEl.textContent = msg; fileStatusEl.className = 'dl-file' + (d.done ? (d.ok ? ' ok' : ' bad') : ''); }
      if (d.done) toast(d.ok ? 'Sent to your PC \u2713' : (d.msg || 'Could not send the file'), d.ok ? 3200 : 6000);
    },
    ballSetting: function (d) { toast(d && d.on ? 'Floating ball on' : 'Floating ball off'); },
    ballStop: function () { if (PC && state === 'listening') stopListening(); },
    wakeHeard: function (d) {
      if (!PC || !S.wake || state !== 'idle') return;
      handsFreeSuspended = false; emptyListens = 0;
      var rest = String((d && d.rest) || '').trim();
      if (rest.length >= 3) { handleUser(rest, true); return; }
      greetAndListen();
    },
    wakeError: function (d) { S.wake = false; save(); toast((d && d.msg) || 'The wake word stopped.', 4200); },
    clapHeard: function () {
      if (!PC || !S.clap || state !== 'idle' || appPaused) return;
      greetAndListen();
    },
    ballListen: function () { if (PC) { handsFreeSuspended = false; emptyListens = 0; startListening(); } },
    shareIn: function (d) {
      if (!d || !d.text) return; var tx = String(d.text).slice(0, 4000), md = addMsg('j', 'Shared text received: ' + tx.slice(0, 140) + (tx.length > 140 ? '...' : '') + ' What shall I do with it, ' + addrName() + '?');
      addAction(md, 'SUMMARIZE', function () { askAI('Summarize this in under 80 words:\n' + tx); });
      addAction(md, 'EXPLAIN', function () { askAI('Explain this simply:\n' + tx); });
      addAction(md, 'SAVE AS NOTE', function () { var n = notesGet(); n.push(tx.slice(0, 500)); notesSet(n.slice(-100)); lifeSync(); toast('Note saved', 1500); });
      addAction(md, 'ADD TO TO-DO', function () { if (lifeInit()) { window.JarvisLife.addTodo(tx); lifeSync(); widgetInfo(); toast('Added to your list', 1500); } });
      addAction(md, 'SEND TO PC', function () { shareToPc(tx); });
    },
    recordDone: function (d) { respond(d.msg || (d.ok ? 'Recording saved.' : 'The recording stopped.'), { silent: false }); phoneAlert(d.ok ? 'Video saved on the phone' : 'Recording stopped: ' + (d.msg || ''), false); },
    focusEnded: function () { respond('Focus time is over, ' + addrName() + '. Do Not Disturb is back to normal.'); phoneAlert('Focus mode ended', false); },
    wakeResult: function (d) { respond(d.msg || (d.ok ? 'Done.' : 'That failed.')); if (d.ok) wakeWatch(); },
    linkIn: function (d) {
      if (d.type === 'jsync') { if (lifeInit() && S.syncShared !== false) { var ch = window.JarvisLife.applySync(d.arg || ''); if (ch.notes) { try { if (B && B.notesSync) B.notesSync(JSON.stringify(notesGet())); } catch (e) { /* ignore */ } } if (ch.todos || ch.notes) { toast('Synced from your ' + OTHER + ': ' + ch.todos + ' task update(s), ' + ch.notes + ' new note(s)', 2600); widgetInfo(); } } noteOnline(true); return; }
      if (d.type === 'jalert') { try { var al = JSON.parse(d.arg || '{}'), lst = JSON.parse(store.get('pcalerts') || '[]'); if (!Array.isArray(lst)) lst = []; lst.unshift({ t: String(al.t || '').slice(0, 140), at: al.at || Date.now() }); store.set('pcalerts', JSON.stringify(lst.slice(0, 20))); addMsg('act', '\ud83d\udcf1 Phone: ' + String(al.t || '').slice(0, 140), true); hudAlerts(); toast('Phone alert: ' + String(al.t || '').slice(0, 60), 3000); } catch (e) { /* ignore */ } noteOnline(true); return; }
      if (d.type === 'filepart' && d.ok) {                                  // a big file is many small pieces: show one line, when the last piece is in
        var fp = null, ra = String(d.arg || ''); try { fp = JSON.parse(ra); } catch (e) { var mi = ra.match(/"i":(\d+)/), mn = ra.match(/"n":(\d+)/), mm = ra.match(/"name":"([^"]*)/); fp = mi && mn ? { i: +mi[1], n: +mn[1], name: mm ? mm[1] : '' } : null; }
        if (!fp || +fp.i + 1 < +fp.n) { noteOnline(true); return; }
        addMsg('act', '\ud83d\udce1 File sent \u2192 ' + String(fp.name || 'file').slice(0, 40) + ' \u2713', true); noteOnline(true); return;
      }
      lkAdd({ t: Date.now(), d: 'in', ty: d.type, a: logArg(d.type, d.arg), ok: !!d.ok, m: String(d.msg || '').slice(0, 160) }); noteOnline(true); addMsg('act', '\ud83d\udce1 ' + (PC ? 'Phone' : 'PC') + ': ' + d.type + (d.arg ? ' ' + String(d.arg).slice(0, 60) : '') + ' \u2192 ' + (d.ok ? '\u2713' : '\u2715 ' + (d.msg || '')), true); },
    reminderFired: function (d) { addMsg('j', '\u23f0 ' + (d.label || 'Time is up') + ', ' + addrName() + '.'); phoneAlert('Reminder: ' + (d.label || 'time is up'), false); },
    listenError: function (d) {
      var c = d.code;
      if (emListen) {
        var e2 = emListen; emListen = null; if (state === 'listening') setState('idle');
        if (c === 9) { pendingListen = false; try { B.requestPermissions(); } catch (x) { /* ignore */ } e2.error('I need the microphone. Allow it, then tap the microphone again.'); return; }
        e2.error(c === -1 ? 'Speech recognition is not available on this phone. Install or enable the Google app or Speech Services by Google.' :
          (c === 12 || c === 13) ? 'The offline voice pack is not installed. In Google speech settings, download your language for offline use.' :
          (c === 2 || c === 1 || c === 3 || c === 4) ? 'Voice needs internet, or an offline language pack. Download one in Google speech settings.' :
          'I did not catch that. Tap the microphone and speak again.'); return;
      }
      if (c === 'nokey' || c === 'sttfail') {
        if (callMode) endCall();
        if (state === 'listening') setState('idle');
        addMsg('err', d.msg || 'Voice input failed.'); return;
      }
      if (callMode && !handsFreeSuspended) {
        if (state === 'listening') setState('idle');
        if (c === 9) { endCall(); pendingListen = true; B && B.requestPermissions(); return; }
        if (c === -1) { endCall(); addMsg('err', 'Speech recognition is not available. Install or enable the Google app (or Speech Services by Google).'); return; }
        if (c === 5 || c === 6 || c === 7 || c === 8) {
          if (Date.now() - lastHeardAt > 180000) {
            endCall(); try { B && B.ballText && B.ballText('Call ended — it was quiet for three minutes.'); } catch (e) { /* */ }
            return;
          }
          callRelisten(c === 8 ? 800 : 350); return;
        }
        callErrors++;
        if (callErrors <= 5) { callRelisten(1500); return; }
        endCall(); callErrors = 0;
        addMsg('err', 'The call ended: speech recognition keeps failing (code ' + c + '). Check your internet connection and that no other app is using the microphone.');
        return;
      }
      if (state !== 'listening') return;
      setState('idle');
      if (c === 6 || c === 7) {
        emptyListens++;
        if (callMode && !handsFreeSuspended) {
          if (emptyListens < 3) { setTimeout(function () { if (callMode) startListening(); }, 300); return; }
          endCall(); emptyListens = 0;
          try { B && B.ballText && B.ballText('Call ended — I did not hear anything.'); } catch (e) { /* */ }
          return;
        }
        if (S.handsFree && !handsFreeSuspended && emptyListens < 2 && !appPaused) { setTimeout(startListening, 300); return; }
        emptyListens = 0;
        if (!S.handsFree) toast("I didn't catch that — tap the mic and try again", 2400);
        return;
      }
      if (c === 8) { setTimeout(startListening, 500); return; }
      if (c === 9) { pendingListen = true; B && B.requestPermissions(); return; }
      if (c === -1) { addMsg('err', 'Speech recognition is not available. Install or enable the Google app (or Speech Services by Google), then try again.'); return; }
      if (c === 1 || c === 2 || c === 4) { addMsg('err', 'Speech recognition could not reach its server. Check your internet connection.'); return; }
      if (c === 3) { addMsg('err', 'Microphone problem — is another app using it?'); return; }
      if (c !== 5) addMsg('err', 'Speech recognition error ' + c + '.');
    },
    ttsStart: function () { if (state !== 'listening' && state !== 'thinking') setState('speaking'); },
    ttsDone: function () {
      clearTimeout(speakWatch);
      if (state === 'speaking') { setState('idle'); if (pendingConfirm && lastFromVoice) { setTimeout(startListening, 250); return; } afterReply(); }
    },
    chat: function (d) { var cb = pendingChat[d.id]; if (cb) { delete pendingChat[d.id]; cb(d); } },
    tool: function (d) { var cb = pendingChat['t' + d.id]; if (cb) { delete pendingChat['t' + d.id]; cb(d); } },
    models: function (d) { var cb = pendingChat['m' + d.id]; if (cb) { delete pendingChat['m' + d.id]; cb(d); } },
    permissions: function () {
      renderPerms(); if (dashP && dashP.isOpen && dashP.refreshCal) dashP.refreshCal();
      if (pendingCal) { var pc2 = pendingCal; pendingCal = null; setTimeout(function () { runLocal(pc2, ''); }, 400); }
      if (pendingListen) { pendingListen = false; if (perms().mic) setTimeout(startListening, 250); }
    },
    emergency: function () { if (settingsOpen) closeSettings(); setTimeout(openEmergency, 350); },
    monitor: function () { if (settingsOpen) closeSettings(); setTimeout(openMonitor, 350); },
    notes: function (d) { if (settingsOpen) closeSettings(); setTimeout(function () { openNotes(!!(d && d.add)); }, 350); },
    assist: function () { if (settingsOpen) closeSettings(); setTimeout(startListening, 350); },
    ballTap: function () {
      if (state === 'speaking') { stopSpeakingNow(); setState('idle'); handsFreeSuspended = true; return; }
      if (state === 'listening') { stopListening(); return; }
      if (state === 'thinking') return;
      handsFreeSuspended = false; startListening();
    },
    paused: function (d) {
      appPaused = true;
      if (state === 'listening' && !(d && d.ball)) setState('idle');
    },
    typefail: function (d) {
      var msg = String((d && d.msg) || 'I could not type that.');
      history.push({ role: 'assistant', content: msg }); saveHistory();
      respondError(msg, msg);
    },
    resumed: function () {
      appPaused = false; renderPerms(); setTimeout(sysSample, 800);
      var pp = perms();
      if (!pp.access && pp.accessWas) toast('Android switched typing control off. Tap ENABLE TYPING in Settings → Phone Access.', 5200);
    }
  };
  window.JarvisNative = { emit: function (ev, d) { try { if (handlers[ev]) handlers[ev](d || {}); } catch (e) { console.error(e); } } };

  /* ------------------------------------------------------------------ top bar */
  function updateProviderChip() {
    var chip = $('#provider-chip');
    if (hasKey(S.active)) { chip.textContent = provById(S.active).name.split(' ').pop().toUpperCase(); chip.classList.remove('warn'); }
    else {
      var any = PROVIDERS.filter(function (p) { return hasKey(p.id); })[0];
      if (any) { chip.textContent = any.name.split(' ').pop().toUpperCase(); chip.classList.remove('warn'); }
      else { chip.textContent = 'NO LINK'; chip.classList.add('warn'); }
    }
  }
  function gearPulse(on) { $('#btn-settings').classList.toggle('pulse', !!on); }
  function tickClock() { $('#clock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }); }

  /* ------------------------------------------------------------------ settings UI */
  var settingsOpen = false;
  function openSettings() {
    renderSettings();
    $('#settings').classList.add('open'); $('#settings').setAttribute('aria-hidden', 'false');
    settingsOpen = true; gearPulse(false);
    if (state === 'listening') stopListening();
  }
  function closeSettings() {
    settingsPage = ''; var stt = document.querySelector('.set-title'); if (stt) stt.textContent = 'SYSTEM CONFIG';
    $('#settings').classList.remove('open'); $('#settings').setAttribute('aria-hidden', 'true');
    settingsOpen = false;
    store.set('settings', JSON.stringify(S)); updateProviderChip();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }
  /* Android back button: undo exactly one step. Pop-ups first, then the newest open page (which may step back inside itself), then Settings, then leave the app. */
  function hideOverlays() {
    var mb = document.querySelector('.mention-box');
    if (mb && mb.style.display !== 'none' && mb.children.length) { mb.style.display = 'none'; mb.innerHTML = ''; return true; }
    if (pendingConfirm) { try { pendingConfirm.resolve(false); } catch (e) { clearConfirm(true); } return true; }
    var big = document.getElementById('embig'); if (big) { big.remove(); return true; }
    if (PC && document.documentElement.classList.contains('chat-open')) { toggleChat(false); return true; }
    return false;
  }
  window.__onBack = function () {
    if (hideOverlays()) return true;
    var top = null; panels.forEach(function (P) { if (P.isOpen && (!top || P.order > top.order)) top = P; });
    if (top) { top.goBack(); return true; }
    if (settingsOpen) { settingsBack(); return true; }
    return false;
  };

  /* settings as a list: each group opens on its own page */
  var settingsPage = '', showSettingsPage = null, rankRedraw = [];
  function promote(id) { var o = cleanOrder(S.aiOrder, PROVIDERS.map(function (p) { return p.id; })); o.splice(o.indexOf(id), 1); o.unshift(id); S.aiOrder = o; }
  var ICONS = {
    'AGENTS': '<circle cx="12" cy="8" r="3"/><path d="M5 20c0-3.5 3-6 7-6s7 2.5 7 6"/><path d="M12 2v1.5M4.5 5l1 1M19.5 5l-1 1"/>',
    'TOOLS': '<path d="M3 9h18v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M9 9V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3"/><path d="M3 13h18M11 12v3h2v-3"/>',
    'EMERGENCY': '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M12 8v6M9 11h6"/>',
    'SETUP CHECK': '<path d="M5 12l5 5 9-10"/>',
    'AI CORE': '<circle cx="12" cy="12" r="3"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3"/>',
    'FALLBACK ORDER': '<path d="M8 6h12M8 12h12M8 18h12M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
    'SERVICES': '<path d="M7 18a4 4 0 010-8 5 5 0 019.5-1A4 4 0 0117 18z"/>',
    'VOICE': '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>',
    'PERSONALITY': '<circle cx="12" cy="12" r="9"/><path d="M8 14c1 2 7 2 8 0M9 9.5h.01M15 9.5h.01"/>',
    'PHONE ACCESS': '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>',
    'PC ACCESS': '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    'DEVICE LINK': '<rect x="2.5" y="6" width="11" height="8" rx="1.5"/><rect x="15.5" y="9" width="6" height="11" rx="1.5"/><path d="M6 18h5"/>',
    'APPEARANCE': '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 010 18z" fill="currentColor"/>',
    'CONVERSATIONS & COMMANDS': '<path d="M4 5h16v11H9l-5 4z"/>',
    'SECURITY': '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
    'BACKUP & RESTORE': '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    'USER MANUAL': '<path d="M5 4h10a3 3 0 013 3v13H8a3 3 0 01-3-3zM8 8h7M8 12h7"/>',
    'DATA': '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>'
  };
  var MENU = [
    ['SETUP CHECK', 'Everything Jarvis needs, at a glance'],
    ['USER MANUAL', 'Step-by-step setup guide for beginners'],
    ['AI CORE', 'AI providers and API keys'],
    ['SERVICES', 'Weather and web search keys'],
    ['FALLBACK ORDER', 'Which AI and which web search is tried next if one fails'],
    ['VOICE', 'Jarvis voice, speed and language'],
    ['PERSONALITY', 'Your name and how Jarvis behaves'],
    [PC ? 'PC ACCESS' : 'PHONE ACCESS', PC ? 'Voice input on this PC' : 'Microphone, typing control, floating ball'],
    ['DEVICE LINK', PC ? 'Control this PC from your phone and your phone from here' : 'Control your PC from this phone and this phone from your PC'],
    ['APPEARANCE', 'Interface colour theme'],
    ['CONVERSATIONS & COMMANDS', 'History, command cards, system graphs'],
    ['TOOLS', 'Encoders, QR codes, converter, speed test and more'],
    ['AGENTS', 'Deep research, skills, topic watch and AI insights'],
    ['SECURITY', 'Screen-lock and privacy options'],
    ['BACKUP & RESTORE', 'Save or restore your keys, notes and PC link'],
    ['DATA', 'Clear chat or wipe everything']
  ];
  function settingsBack() { if (settingsPage && showSettingsPage) showSettingsPage(''); else closeSettings(); }
  function buildSettingsMenu(body, scBox) {
    var secs = {}, foot = null, title = document.querySelector('.set-title');
    Array.prototype.slice.call(body.children).forEach(function (c) {
      if (c.classList.contains('sec')) { var h = c.querySelector('h3'); if (h) { secs[h.textContent] = c; h.style.display = 'none'; c.style.display = 'none'; } }
      else if (c.classList.contains('foot')) foot = c;
    });
    var menu = el('div', 'smenu');
    var bad = scBox ? scBox.querySelectorAll('.btn').length : 0, nLink = providerOrder().length;
    MENU.forEach(function (it) {
      if (!secs[it[0]] && it[0] !== 'TOOLS' && it[0] !== 'AGENTS') return;
      var b = el('button', 'sitem');
      b.innerHTML = '<span class="sg"><svg viewBox="0 0 24 24">' + (ICONS[it[0]] || '') + '</svg></span><span class="st"><b>' + esc(it[0]) + '</b><small>' + esc(it[1]) + '</small></span>' +
        (it[0] === 'SETUP CHECK' ? '<span class="sbd' + (bad ? '' : ' ok') + '">' + (bad ? bad + ' to fix' : 'ALL READY') + '</span>' : '') +
        (it[0] === 'AI CORE' ? '<span class="sbd' + (nLink ? ' ok' : '') + '">' + (nLink ? nLink + ' READY' : 'NO KEY') + '</span>' : '') + '<span class="chev">›</span>';
      b.addEventListener('click', function () { haptic(); if (it[0] === 'TOOLS') openTools(); else if (it[0] === 'AGENTS') openAgents(); else showSettingsPage(it[0]); });
      menu.appendChild(b);
    });
    if (!PC) {
      var emb = el('button', 'em-launch');
      emb.innerHTML = '<span class="eml-ic"><svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M12 8v6M9 11h6"/></svg></span><span class="eml-t"><b>EMERGENCY</b><small>Siren, SOS light, location, survival book, radio</small></span><span class="eml-go">ENTER</span>';
      emb.addEventListener('click', function () { haptic(); closeSettings(); setTimeout(openEmergency, 250); });
      menu.insertBefore(emb, menu.firstChild);
    }
    body.insertBefore(menu, body.firstChild);
    showSettingsPage = function (name) {
      settingsPage = secs[name] ? name : '';
      Object.keys(secs).forEach(function (k) { secs[k].style.display = (k === settingsPage) ? '' : 'none'; });
      menu.style.display = settingsPage ? 'none' : '';
      if (foot) foot.style.display = settingsPage ? 'none' : '';
      if (title) title.textContent = settingsPage || 'SYSTEM CONFIG';
      if (settingsPage === 'FALLBACK ORDER') rankRedraw.forEach(function (f) { try { f(); } catch (e) { /* */ } });
      body.scrollTop = 0;
    };
    showSettingsPage(settingsPage);
  }

  function section(title, hint) {
    var s = el('div', 'sec');
    s.appendChild(el('h3', '', title));
    if (hint) s.appendChild(el('p', 'hint', hint));
    return s;
  }
  function toggleRow(title, sub, get, set) {
    var c = el('div', 'card');
    var r = el('div', 'tog');
    r.appendChild(el('div', 't', '<b>' + esc(title) + '</b><small>' + esc(sub) + '</small>'));
    var sw = el('div', 'sw' + (get() ? ' on' : ''));
    r.appendChild(sw); c.appendChild(r);
    c.addEventListener('click', function () { var v = !get(); set(v); sw.classList.toggle('on', v); save(); haptic(); });
    return c;
  }
  function rangeRow(title, min, max, step, get, set, fmt) {
    var c = el('div', 'card range');
    var lab = el('label', '', '<span>' + esc(title) + '</span><b></b>');
    var inp = el('input'); inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = get();
    function upd() { $('b', lab).textContent = fmt(parseFloat(inp.value)); }
    inp.addEventListener('input', function () { set(parseFloat(inp.value)); upd(); save(); });
    upd(); c.appendChild(lab); c.appendChild(inp);
    return c;
  }
  function field(label, input) {
    var f = el('label', 'fld'); f.appendChild(el('span', '', esc(label))); f.appendChild(input); return f;
  }

  function providerCard(p) {
    var c = cfg(p.id);
    var card = el('div', 'card' + (S.active === p.id ? ' active' : ''));
    var head = el('div', 'card-h');
    var radio = el('div', 'radio');
    var nm = el('div', 'card-n', '<b>' + esc(p.name) + '</b><small>' + esc(p.note) + '</small>');
    var badge = el('span', 'badge' + (p.free ? '' : ' paid'), p.free ? 'FREE' : 'PAID');
    var dot = el('span', 'kdot' + (hasKey(p.id) ? ' on' : ''));
    var chev = el('span', '', '<svg class="chev" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>');
    chev.style.display = 'grid';
    head.appendChild(radio); head.appendChild(nm); head.appendChild(badge); head.appendChild(dot);
    head.appendChild(chev);
    card.appendChild(head);

    var body = el('div', 'card-b');
    var key = el('input'); key.type = 'password'; key.placeholder = 'Paste API key'; key.value = c.key || '';
    key.autocomplete = 'off'; key.autocapitalize = 'off'; key.spellcheck = false;
    body.appendChild(field('API KEY', key));
    var model = el('input'); model.type = 'text'; model.value = c.model || ''; model.placeholder = p.model || 'model name';
    model.autocomplete = 'off'; model.autocapitalize = 'off'; model.spellcheck = false;
    var dl = el('datalist'); dl.id = 'dl-' + p.id; model.setAttribute('list', dl.id);
    body.appendChild(field('MODEL', model)); body.appendChild(dl);
    var base = null;
    if (p.custom) {
      base = el('input'); base.type = 'url'; base.value = c.base || ''; base.placeholder = 'https://api.example.com/v1';
      base.autocapitalize = 'off'; base.spellcheck = false;
      body.appendChild(field('BASE URL (from the API docs — usually ends with /v1, without /chat/completions)', base));
    }
    var line = el('div', 'msgline');
    var row = el('div', 'row');
    if (p.keyUrl) {
      var get = el('button', 'btn', 'GET ' + (p.free ? 'FREE ' : '') + 'KEY');
      get.addEventListener('click', function () { B ? B.openUrl(p.keyUrl) : window.open(p.keyUrl, '_blank'); });
      row.appendChild(get);
    }
    var test = el('button', 'btn', 'TEST &amp; LOAD MODELS');
    row.appendChild(test);
    var use = el('button', 'btn pri', 'USE THIS');
    row.appendChild(use);
    body.appendChild(row); body.appendChild(line);
    card.appendChild(body);

    function refreshActive() {
      var cards = document.querySelectorAll('#set-body .card[data-prov]');
      for (var i = 0; i < cards.length; i++) cards[i].classList.toggle('active', cards[i].getAttribute('data-prov') === S.active);
      use.style.display = S.active === p.id ? 'none' : '';
    }
    card.setAttribute('data-prov', p.id);
    use.style.display = S.active === p.id ? 'none' : '';

    head.addEventListener('click', function () { card.classList.toggle('open'); });
    radio.addEventListener('click', function (e) { e.stopPropagation(); S.active = p.id; promote(p.id); save(); refreshActive(); haptic(); });
    use.addEventListener('click', function () { S.active = p.id; promote(p.id); save(); refreshActive(); toast(p.name + ' is now active'); haptic(); });
    key.addEventListener('input', function () {
      c.key = key.value.trim();
      dot.classList.toggle('on', !!c.key);
      var activeHas = hasKey(S.active) && S.active !== p.id;
      if (c.key && !activeHas) { S.active = p.id; promote(p.id); refreshActive(); }
      save();
    });
    key.addEventListener('focus', function () { key.type = 'text'; });
    key.addEventListener('blur', function () { key.type = 'password'; });
    model.addEventListener('input', function () { c.model = model.value.trim(); save(); });
    if (base) base.addEventListener('input', function () { c.base = base.value.trim(); save(); });

    test.addEventListener('click', function () {
      if (!c.key) { line.className = 'msgline bad'; line.textContent = 'Paste your API key first.'; return; }
      line.className = 'msgline wait'; line.textContent = 'Contacting ' + p.name + '…';
      var id = 't' + (++reqSeq);
      pendingChat['m' + id] = function (d) {
        if (!d.ok) { line.className = 'msgline bad'; line.textContent = '✕ ' + d.error; return; }
        var list = d.models || [];
        dl.innerHTML = list.map(function (m) { return '<option value="' + esc(m) + '">'; }).join('');
        var found = list.indexOf(c.model) >= 0;
        line.className = 'msgline ' + (found || !c.model ? 'ok' : 'wait');
        line.textContent = '✓ Connected — ' + list.length + ' models available.' +
          (c.model && !found && list.length ? ' “' + c.model + '” is not in the list; tap the Model box to pick one.' : '');
        if (!c.model && list.length) { model.focus(); }
      };
      if (B) B.listModels(id, p.type, p.base && !p.custom ? p.base : (c.base || p.base), c.key);
      else window.JarvisNative.emit('models', { id: id, ok: false, error: 'Preview mode: no phone attached.' });
    });
    return card;
  }


  // A collapsible card of text fields bound to S.services (used for Google Search, OpenWeather and Tavily)
  function serviceCard(title, note, configured, fields, links, onTest) {
    var card = el('div', 'card');
    var head = el('div', 'card-h');
    var nm = el('div', 'card-n', '<b>' + esc(title) + '</b><small>' + esc(note) + '</small>');
    var dot = el('span', 'kdot' + (configured() ? ' on' : ''));
    var chev = el('span', '', '<svg class="chev" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>');
    chev.style.display = 'grid';
    head.appendChild(nm); head.appendChild(dot); head.appendChild(chev);
    card.appendChild(head);
    var body = el('div', 'card-b');
    fields.forEach(function (f) {
      var inp;
      if (f.options) {
        inp = el('select');
        f.options.forEach(function (o) { var op = el('option'); op.value = o[0]; op.textContent = o[1]; if (S.services[f.key] === o[0]) op.selected = true; inp.appendChild(op); });
        inp.addEventListener('change', function () { S.services[f.key] = inp.value; save(); });
      } else {
        inp = el('input'); inp.type = f.secret ? 'password' : 'text'; inp.value = S.services[f.key] || '';
        inp.placeholder = f.ph || ''; inp.autocomplete = 'off'; inp.autocapitalize = 'off'; inp.spellcheck = false;
        inp.addEventListener('input', function () { S.services[f.key] = inp.value.trim(); dot.classList.toggle('on', configured()); save(); });
        if (f.secret) { inp.addEventListener('focus', function () { inp.type = 'text'; }); inp.addEventListener('blur', function () { inp.type = 'password'; }); }
      }
      body.appendChild(field(f.label, inp));
    });
    var row = el('div', 'row');
    (links || []).forEach(function (l) {
      var b = el('button', 'btn', esc(l[0]));
      b.addEventListener('click', function () { B ? B.openUrl(l[1]) : window.open(l[1], '_blank'); });
      row.appendChild(b);
    });
    var line = el('div', 'msgline');
    if (onTest) {
      var tb = el('button', 'btn pri', 'TEST');
      tb.addEventListener('click', function () {
        line.className = 'msgline wait'; line.textContent = 'Testing…';
        onTest(function (ok, msg) { line.className = 'msgline ' + (ok ? 'ok' : 'bad'); line.textContent = (ok ? '✓ ' : '✕ ') + msg; });
      });
      row.appendChild(tb);
    }
    body.appendChild(row); body.appendChild(line);
    card.appendChild(body);
    head.addEventListener('click', function () { card.classList.toggle('open'); });
    return card;
  }

  function permRow(label, sub, ok, onTxt, offTxt) {
    var r = el('div', 'card perm');
    r.appendChild(el('div', 't', '<b>' + esc(label) + '</b><small>' + esc(sub) + '</small>'));
    r.appendChild(el('span', 'pill ' + (ok ? 'ok' : 'no'), ok ? (onTxt || 'GRANTED') : (offTxt || 'DENIED')));
    return r;
  }
  function renderPerms() {
    var host = $('#perm-host'); if (!host) return;
    var p = perms();
    host.innerHTML = '';
    host.appendChild(permRow('Microphone', 'Hear your voice commands', p.mic));
    host.appendChild(permRow('Phone calls', 'Place calls without extra taps', p.call));
    host.appendChild(permRow('Contacts', 'Find people by name', p.contacts));
    host.appendChild(permRow('Typing & screen control', p.accessStalled ? 'On, but Android has not started it — switch Jarvis off and on again in Accessibility' : (p.access || !p.accessWas ? 'Type into Notepad and other apps, press Back / Home' : 'Android switched this off — tap ENABLE TYPING again'), p.access));
    host.appendChild(permRow('Battery: unrestricted', 'Stops Android from killing Jarvis and the accessibility service', p.battery, 'YES', 'NO'));
    if (!PC) host.appendChild(permRow('Floating ball', 'Jarvis bubble over other apps', p.ball, 'ON', 'OFF'));
  }

  /* ------------------------------------------------------------------ settings: device link */
  var fileStatusEl = null;
  function buildLinkSection() {
    var other = PC ? 'phone' : 'PC', OTHER = PC ? 'PHONE' : 'PC';
    var sl = section('DEVICE LINK', PC
      ? 'Link this PC with your phone. Then say \u201con my phone, open YouTube\u201d here, or \u201con my PC, lock\u201d on the phone. Everything is end-to-end encrypted; the database only ever sees scrambled data.'
      : 'Link this phone with your PC. Then say \u201con my PC, open Chrome\u201d here, or \u201con my phone, call Mom\u201d on the PC. Everything is end-to-end encrypted; the database only ever sees scrambled data.');
    var box = el('div'); sl.appendChild(box);
    function note(txt) { return el('div', 'dl-note', txt); }
    function inp(ph, multi) { var i = multi ? el('textarea', 'srch') : el('input', 'srch'); i.placeholder = ph; i.autocomplete = 'off'; i.spellcheck = false; if (multi) { i.rows = 3; i.style.resize = 'vertical'; } return i; }
    function btn(txt, cls, fn) { var b = el('button', 'btn' + (cls ? ' ' + cls : ''), txt); b.addEventListener('click', fn); return b; }
    function row() { var r = el('div', 'row'); r.style.margin = '0 0 10px'; return r; }
    function jp(x) { try { return JSON.parse(x); } catch (e) { return {}; } }
    function render() {
      box.innerHTML = '';
      if (!B || !B.linkState) { box.appendChild(note('The device link needs the latest version of Jarvis.')); return; }
      var st = linkState();
      if (!st.paired) {
        box.appendChild(note('One-time setup (free, about 3 minutes). Steps 1–3 are in the User Manual too.'));
        var st1 = el('ol', 'dl-steps'); st1.innerHTML = '<li>In the Firebase console add a project (Analytics off), then <b>Build → Realtime Database → Create database</b> (locked mode).</li><li>Open its <b>Rules</b> tab, replace everything with the rules below and <b>Publish</b>.</li><li>Copy the database address from the <b>Data</b> tab, paste it below and create the link.</li>';
        box.appendChild(st1);
        box.appendChild(btn('OPEN FIREBASE CONSOLE', '', function () { try { B.openUrl('https://console.firebase.google.com/'); } catch (e) { /* */ } }));
        var pre = el('pre', 'rules'); pre.textContent = FB_RULES; pre.style.marginTop = '12px'; box.appendChild(pre);
        var rr = row(); rr.appendChild(btn('COPY RULES', '', function () { copyTxt(FB_RULES); })); box.appendChild(rr);
        var url = inp('https://…-default-rtdb.firebaseio.com'); url.style.marginTop = '10px';
        box.appendChild(field('DATABASE ADDRESS', url));
        var r1 = row(); r1.appendChild(btn('CREATE NEW LINK', 'pri', function () {
          var o = jp(B.linkCreate(url.value.trim()));
          if (!o.ok) { toast(o.msg || 'Could not create the link', 4200); return; }
          showCode(o.code); 
        })); box.appendChild(r1);
        box.appendChild(note('Already have a pairing code from your ' + other + '? Paste it here:'));
        var code = inp('JL1.…', true); code.className = 'srch dl-code'; code.rows = 4; box.appendChild(code);
        var r2 = row(); r2.style.marginTop = '8px';
        r2.appendChild(btn('PAIR WITH CODE', 'pri', function () {
          var o = jp(B.linkPair(code.value.trim()));
          if (!o.ok) { toast(o.msg || 'Pairing failed', 4200); return; }
          toast('Linked. Tap TEST LINK to check it.', 3200); render();
        })); box.appendChild(r2);
        return;
      }
      var h = el('div', 'card'); h.style.cssText = 'display:flex;align-items:center;gap:10px;padding:12px 14px';
      h.innerHTML = '<div style="flex:1"><b style="font-weight:600">Linked to your ' + esc(other) + '</b><div style="color:var(--mute);font-size:13px">Database: ' + esc((st.dbUrl || '').replace(/^https:\/\//, '')) + '</div></div><span id="link-status" class="sbd' + (st.connected ? ' ok' : '') + '">' + (st.connected ? 'CONNECTED' : 'WAITING') + '</span>';
      box.appendChild(h);
      box.appendChild(toggleRow('Link switched on', PC ? 'Keeps Jarvis in the tray when you close the window so your phone can reach this PC' : 'Runs a small background service so your PC can reach this phone',
        function () { return !!linkState().enabled; }, function (v) { B.linkSet(JSON.stringify({ enabled: v })); setTimeout(render, 50); }));
      box.appendChild(toggleRow('Allow remote control', 'Let the ' + other + ' open apps, change volume, play media, set timers' + (PC ? ', lock and take screenshots' : ' and use the flashlight'),
        function () { return !!linkState().ctl; }, function (v) { B.linkSet(JSON.stringify({ ctl: v })); }));
      box.appendChild(toggleRow('Sync to-do list and notes', 'Keeps them the same on the ' + other + ', end-to-end encrypted', function () { return S.syncShared !== false; }, function (v) { S.syncShared = v; save(); if (v) lifeSync(true); }));
      if (!PC) box.appendChild(toggleRow('Send alerts to the PC', 'Reminders, focus time and saved videos appear on the PC HUD', function () { return S.alertsToPc !== false; }, function (v) { S.alertsToPc = v; save(); }));
      box.appendChild(toggleRow('Allow typing and key presses', 'Let the ' + other + ' type text' + (PC ? ', press keys and close apps' : ', press keys and tap buttons') + ' here',
        function () { return !!linkState().input; }, function (v) { B.linkSet(JSON.stringify({ input: v })); }));
      box.appendChild(toggleRow(PC ? 'Allow power commands' : 'Allow calls and texts', PC ? 'Let the phone shut down, restart or sleep this PC' : 'Let the PC make calls and send SMS from this phone',
        function () { return !!linkState().danger; }, function (v) { B.linkSet(JSON.stringify({ danger: v })); }));
      if (PC) box.appendChild(toggleRow('Start with Windows', 'Starts Jarvis hidden in the tray when you sign in', function () { return !!linkState().autostart; }, function (v) { B.linkSet(JSON.stringify({ autostart: v })); }));
      // ---- how the page is arranged: one short heading per job, buttons in an even grid under it
      function grp(title, sub) { var g = el('div', 'dl-grp', title); box.appendChild(g); if (sub) box.appendChild(el('div', 'dl-sub', sub)); }
      function grid(cols) { var g = el('div', 'dl-grid' + (cols === 2 ? ' two' : '')); box.appendChild(g); return g; }
      function gb(g, txt, cls, fn) { var b = btn(txt, cls, fn); g.appendChild(b); return b; }
      function dlResult(g, title, msg, ok) {
        var old = g.parentNode.querySelector('.dl-res[data-for="' + title + '"]'); if (old) old.remove();
        var box = el('div', 'dl-res' + (ok ? '' : ' bad')); box.dataset['for'] = title;
        var h = el('div', 'dl-res-h'); h.appendChild(el('span', '', title)); var x = el('button', 'dl-x', '×'); x.setAttribute('aria-label', 'Close'); x.addEventListener('click', function () { box.remove(); }); h.appendChild(x); box.appendChild(h);
        var items = msg.replace(/^[^:]{0,40}:\s*/, function (m0) { return /apps?|startup|running|top/i.test(m0) ? '' : m0; }).split(/\n|,\s+(?=[A-Za-z0-9])/).map(function (s) { return s.trim().replace(/[.]$/, ''); }).filter(Boolean);
        if (items.length > 2) { var ul = el('ul', 'dl-list'); items.slice(0, 40).forEach(function (s) { var li = el('li'); li.textContent = s.length > 70 ? s.slice(0, 68) + '…' : s; li.title = s; ul.appendChild(li); }); box.appendChild(ul); }
        else box.appendChild(el('div', 'dl-res-t', msg));
        g.parentNode.insertBefore(box, g.nextSibling);
        try { box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* */ }
      }
      function send(g, label, type, arg, opt) {
        opt = opt || {};
        var armedT = 0;
        return gb(g, label, opt.cls || '', function (ev) {
          var b = ev.currentTarget;
          if (opt.confirm && !b.dataset.armed) {                       // risky: first tap arms the button, second tap does it
            b.dataset.armed = '1'; b.dataset.label = b.textContent; b.textContent = 'TAP AGAIN TO CONFIRM'; b.classList.add('danger');
            armedT = setTimeout(function () { delete b.dataset.armed; b.textContent = b.dataset.label; if (opt.cls !== 'danger') b.classList.remove('danger'); }, 4000); return;
          }
          if (b.dataset.armed) { clearTimeout(armedT); delete b.dataset.armed; b.textContent = b.dataset.label; if (opt.cls !== 'danger') b.classList.remove('danger'); }
          linkSend(type, arg, '', function (d) {
            var msg = String(d.msg || (d.ok ? 'Done' : 'Failed'));
            if (msg.length > 110 || opt.long) { dlResult(g, label, msg, d.ok); return; }   // long answers get a readable box instead of a toast
            toast(msg, 3200);
          });
        });
      }
      grp('CONNECTION');
      var gc = grid(2);
      gb(gc, 'TEST LINK', 'pri', function () {
        toast('Pinging your ' + other + '…', 2000);
        var id = B.linkPing(); linkWait[id] = function (d) { toast(d.ok ? 'Your ' + other + ' answered ✓' : d.msg, 4200); };
      });
      gb(gc, 'SHOW PAIRING CODE', '', function () { var o = jp(B.linkCode()); if (o.ok) showCode(o.code); });
      if (!PC) {
        grp('REMOTE', 'Use your PC from here.');
        var gr = grid(2);
        gb(gr, 'TOUCHPAD', 'pri', function () { if (settingsOpen) closeSettings(); openTouchpad(); });
        send(gr, 'LOCK PC', 'lock', '');
        grp('SOUND & MEDIA');
        var gs = grid(3);
        send(gs, 'VOL −', 'volume', 'downstep'); send(gs, 'MUTE', 'volume', 'mute'); send(gs, 'VOL +', 'volume', 'upstep');
        send(gs, 'PLAY / PAUSE', 'media', 'play'); send(gs, 'RANDOM MUSIC', 'playrandom', 'music'); send(gs, 'STOP PLAYER', 'stopmedia', '');
        grp('SCREEN');
        var gd = grid(2);
        send(gd, 'BRIGHT −', 'brightness', 'down'); send(gd, 'BRIGHT +', 'brightness', 'up'); send(gd, 'DARK MODE', 'darkmode', 'toggle');
        send(gd, 'SCREENSHOT', 'screenshot', '', { cls: '' });
        grp('SEND TO THE PC', 'Photos and files are saved (any size on the same Wi-Fi, up to 5 MB over the internet) in the PC’s Pictures\\Jarvis or Downloads\\Jarvis folder.');
        var gf = grid(2);
        gb(gf, 'SEND PHOTO / FILE', 'pri', function () { try { if (!B.linkPickFile || !B.linkPickFile()) toast('Could not open the file picker', 3000); } catch (e) { toast('Could not open the file picker', 3000); } });
        gb(gf, 'SEND CLIPBOARD', '', function () { shareToPc(B && B.clipboardText ? B.clipboardText() : ''); });
        fileStatusEl = el('div', 'dl-file'); box.appendChild(fileStatusEl);
        grp('MANAGE THE PC', 'Read-only reports, plus a safe cleanup.');
        var gm = grid(3);
        send(gm, 'PC STATUS', 'pcinfo', 'status', { long: true }); send(gm, 'TOP APPS', 'procs', '', { long: true }); send(gm, 'NETWORK', 'netinfo', '', { long: true });
        send(gm, 'STARTUP APPS', 'startups', '', { long: true }); send(gm, 'TASK MANAGER', 'taskmgr', ''); send(gm, 'CLEAN TEMP', 'cleantemp', '', { confirm: true, long: true });
        grp('WAKE THE PC', 'Works when this phone is on the same Wi-Fi as the PC.');
        //(wake note moved to the heading) box.appendChild(el('div', 'dl-note', 'Wake the PC \u2014 works when this phone is on the same Wi-Fi as the PC. First time: with the PC on, tap LEARN FROM PC, then SET UP ON PC. Wake-on-LAN must also be enabled in the PC\u2019s BIOS.'));
        var mac = inp('AA:BB:CC:DD:EE:FF'); mac.value = store.get('pcmac') || ''; box.appendChild(mac);
        var rw = el('div', 'dl-grid two'); rw.style.marginTop = '8px';
        rw.appendChild(btn('LEARN FROM PC', '', function () { linkSend('pcinfo', 'mac', '', function (d) { var a = macOf(d.msg); if (d.ok && a) { mac.value = a; store.set('pcmac', a); toast('Saved the PC address', 3000); } else toast(d.msg || 'Could not read it', 4200); }); }));
        rw.appendChild(btn('SAVE', '', function () { var a = macOf(mac.value); if (!a) { toast('That is not a valid address', 3200); return; } mac.value = a; store.set('pcmac', a); toast('Saved', 2000); }));
        rw.appendChild(btn('SET UP ON PC', '', function () { toast('Asking the PC\u2026', 2000); linkSend('wolsetup', '', '', function (d) { toast(d.msg, 7000); }); }));
        rw.appendChild(btn('WAKE NOW', 'pri', function () { var a = macOf(mac.value) || store.get('pcmac'); if (!a) { toast('Enter or learn the PC address first', 3200); return; } store.set('pcmac', a); wakePcNow(); }));
        box.appendChild(rw);
        grp('SCHEDULED JOBS', 'Things you asked the PC to do later.');
        var gj = grid(2);
        gb(gj, 'SCHEDULED JOBS', '', function () { linkSend('joblist', '', '', function (d) { toast(d.msg, 8000); }); });
        gb(gj, 'CANCEL ALL JOBS', 'danger', function () { linkSend('jobdel', 'all', '', function (d) { toast(d.msg, 4000); }); });
      } else {
        grp('SOUND'); var gs2 = grid(3);
        send(gs2, 'VOL −', 'volume', 'down'); send(gs2, 'PLAY / PAUSE', 'media', 'play'); send(gs2, 'VOL +', 'volume', 'up');
        grp('FLASHLIGHT'); var gt = grid(2); send(gt, 'TORCH ON', 'torch', 'on'); send(gt, 'TORCH OFF', 'torch', 'off');
        grp('FIND MY PHONE'); var gp = grid(2); send(gp, 'RING PHONE', 'findphone', '', { cls: 'pri' }); send(gp, 'STOP RING', 'stopring', '');
        grp('PHONE LOCATION AND EMERGENCY', 'The phone must have location allowed (Settings, Emergency) and remote control on.');
        var ge = grid(2);
        gb(ge, 'PHONE LOCATION', 'pri', function () { toast('Asking the phone\u2026', 2000); linkSend('where', '', '', function (d) { toast(d.msg, 9000); var m = /q=([-\d.,]+)/.exec(d.msg || ''); if (d.ok && m) openLink('https://maps.google.com/?q=' + m[1]); }); });
        send(ge, 'LOUD SIREN', 'emsound', 'siren', { cls: 'danger' }); send(ge, 'WHISTLE', 'emsound', 'whistle', {}); send(ge, 'SOS FLASHLIGHT', 'morse', 'sos', {}); send(ge, 'STOP ALL SIGNALS', 'emstop', '', {});
      }
      grp('HEALTH & HELP');
      var testBox = el('div', 'st-box'), logBox = el('div', 'st-box');
      function showLog() {
        if (logBox.firstChild) { logBox.innerHTML = ''; return; }
        testBox.innerHTML = '';
        var pre = el('pre', 'rules'); pre.textContent = lkText(); logBox.appendChild(pre);
        var lr = row(); lr.appendChild(btn('COPY LOG', '', function () { copyTxt(lkText()); })); lr.appendChild(btn('CLEAR LOG', 'danger', function () { store.set(LOGKEY, '[]'); pre.textContent = lkText(); toast('Log cleared'); })); logBox.appendChild(lr);
      }
      var gh = grid(3);
      gb(gh, 'RUN FULL CHECK', 'pri', function () { logBox.innerHTML = ''; runSelfTest(testBox); });
      gb(gh, 'COMMAND LOG', '', showLog);
      gb(gh, 'COPY DIAGNOSTICS', '', function () { copyTxt(buildDiag()); });
      box.appendChild(testBox); box.appendChild(logBox);
      grp('DANGER ZONE');
      var gu = grid(2); gb(gu, 'UNPAIR', 'danger', function () { B.linkUnpair(); noteOnline(null); toast('Unpaired'); render(); });
    }
    function showCode(code) {
      box.innerHTML = '';
      box.appendChild(note('Copy this pairing code and paste it in Settings \u2192 Device Link on your ' + other + '. It contains the secret key — send it only to yourself (for example by a private note or message), then delete the message.'));
      var ta = inp('', true); ta.className = 'srch dl-code'; ta.value = code; ta.readOnly = true; ta.rows = 6; box.appendChild(ta);
      var r = row(); r.style.marginTop = '8px';
      r.appendChild(btn('COPY CODE', 'pri', function () { copyTxt(code); }));
      r.appendChild(btn('DONE', '', render)); box.appendChild(r);
    }
    render();
    return sl;
  }

  function renderSettings() {
    rankRedraw = [];
    var body = $('#set-body');
    body.innerHTML = '';

    // --- AI providers
    var s1 = section('AI CORE', 'Add a key from any provider below. Free ones work great — tap GET FREE KEY, copy the key, paste it here. Keys stay on this phone.');
    PROVIDERS.forEach(function (p) { s1.appendChild(providerCard(p)); });
    s1.appendChild(toggleRow('Auto-switch if one fails', 'Try your other providers when the active one is down or out of quota',
      function () { return S.fallback; }, function (v) { S.fallback = v; }));
    body.appendChild(s1);


    // --- services (live data)
    var sv = S.services;
    var sS = section('SERVICES', 'Optional extras. With these, Jarvis can answer "what’s the weather in Dhaka?" and look things up on the web. Keys stay on this phone.');
    sS.appendChild(serviceCard('Web Search · Tavily', 'Free 1,000 searches a month, no card. Fresh news is searched automatically',
      function () { return hasTavily(); },
      [{ key: 'tvKey', label: 'API KEY', secret: true, ph: 'tvly-…' }],
      [['GET FREE KEY', 'https://app.tavily.com/']],
      function (done) {
        if (!hasTavily()) { done(false, 'Enter the API key first.'); return; }
        runTool('websearch', 'test', function (d) { done(d.ok, d.ok ? 'Working — ' + d.data.length + ' results returned.' : d.error); }, 'tavily');
      }));
    sS.appendChild(serviceCard('Web Search · SerpApi', 'Real Google results · 250 free searches a month, no card',
      function () { return hasSerpApi(); },
      [{ key: 'spKey', label: 'API KEY', secret: true, ph: 'SerpApi private API key' }],
      [['GET FREE KEY', 'https://serpapi.com/users/sign_up']],
      function (done) {
        if (!hasSerpApi()) { done(false, 'Enter the API key first.'); return; }
        runTool('websearch', 'test', function (d) { done(d.ok, d.ok ? 'Working — ' + d.data.length + ' results returned.' : d.error); }, 'serpapi');
      }));
    sS.appendChild(toggleRow('Built-in free web search (no key)', 'News headlines + DuckDuckGo, no account needed. Put it first or last under FALLBACK ORDER', function () { return hasFree(); }, function (v) { S.services.freeSearch = v; }));
    sS.appendChild(serviceCard('OpenWeather', 'Current weather by voice',
      function () { return hasWeather(); },
      [{ key: 'owKey', label: 'API KEY', secret: true, ph: 'OpenWeather API key' },
       { key: 'city', label: 'DEFAULT CITY (used when you just say “weather”)', ph: 'e.g. Dhaka' },
       { key: 'units', label: 'UNITS', options: [['metric', 'Celsius, m/s'], ['imperial', 'Fahrenheit, mph']] }],
      [['GET API KEY', 'https://home.openweathermap.org/api_keys']],
      function (done) {
        if (!hasWeather()) { done(false, 'Enter the API key first.'); return; }
        runTool('weather', S.services.city || 'London', function (d) { done(d.ok, d.ok ? formatWeather(d.data) : d.error); });
      }));
    body.appendChild(sS);

    // --- fallback order (rank which AI / web search is tried next)
    var sF = section('FALLBACK ORDER', 'Rank the services. Jarvis uses number 1 first; if it fails (down, no quota, wrong key) he tries number 2, then 3 and so on. Only services that are set up are used. Use the arrows to move one up or down.');
    function rankBox(title, sub, ids, nameOf, readyOf, getOrder, setOrder) {
      var wrap = el('div', 'card'); wrap.style.padding = '12px 14px';
      wrap.appendChild(el('div', 'card-n', '<b>' + esc(title) + '</b><small>' + esc(sub) + '</small>'));
      var list = el('div'); list.style.marginTop = '8px'; wrap.appendChild(list);
      function draw() {
        list.innerHTML = '';
        var order = getOrder(), n = 0;
        order.forEach(function (id, i) {
          var ready = readyOf(id); if (ready) n++;
          var r = el('div', 'rank-row'); r.style.cssText = 'display:flex;align-items:center;gap:8px;padding:7px 0;border-top:1px solid rgba(255,255,255,.07)';
          r.appendChild(el('span', '', '<b style="color:var(--accent,#19e3ff);min-width:22px;display:inline-block">' + (i + 1) + '</b>'));
          var nm = el('div', '', '<b style="font-weight:600">' + esc(nameOf(id)) + '</b><small style="display:block;color:var(--mute)">' + (ready ? 'ready' : 'not set up — skipped') + '</small>');
          nm.style.flex = '1'; if (!ready) nm.style.opacity = '.55'; r.appendChild(nm);
          [['▲', -1], ['▼', 1]].forEach(function (d) {
            var b = el('button', 'btn', d[0]); b.style.cssText = 'padding:4px 11px;min-width:0';
            var j = i + d[1]; if (j < 0 || j >= order.length) b.disabled = true, b.style.opacity = '.3';
            b.addEventListener('click', function () { var o = getOrder().slice(); var t = o[i]; o[i] = o[j]; o[j] = t; setOrder(o); save(); haptic(); draw(); });
            r.appendChild(b);
          });
          list.appendChild(r);
        });
      }
      draw(); rankRedraw.push(draw); return wrap;
    }
    sF.appendChild(rankBox('AI providers (AI Core)', 'Number 1 becomes the active AI. The rest follow in this order when "Auto-switch" is on.',
      PROVIDERS.map(function (p) { return p.id; }), function (id) { return provById(id).name; }, hasKey,
      function () { return cleanOrder(S.aiOrder, PROVIDERS.map(function (p) { return p.id; })); },
      function (o) {
        S.aiOrder = o;
        var first = o.filter(hasKey)[0]; if (first) { S.active = first; }
        updateProviderChip();
      }));
    sF.appendChild(rankBox('Web search', 'Add the built-in free search at number 1 if you want answers from it first.',
      ['tavily', 'serpapi', 'free'], function (id) { return id === 'tavily' ? 'Tavily' : id === 'serpapi' ? 'SerpApi' : 'Built-in free web search'; }, searchAvail,
      function () { return cleanOrder(S.searchOrder, ['tavily', 'serpapi', 'free']); }, function (o) { S.searchOrder = o; }));
    body.appendChild(sF);

    // --- appearance + conversations
    var sa = section('APPEARANCE', 'Pick the colour of the whole Jarvis interface.');
    var tw = el('div', 'themes');
    [['cyan', 'Cyan', '#19e3ff'], ['amber', 'Amber', '#ffb040'], ['red', 'Red', '#ff5a6a'], ['green', 'Green', '#3deb8c'], ['purple', 'Purple', '#b06cff'], ['mark', 'Mark', '#ff5240'], ['friday', 'Friday', '#e8f4ff']].forEach(function (t2) {
      var b = el('button', 'theme-dot' + (S.theme === t2[0] ? ' on' : ''), '<i style="background:' + t2[2] + ';box-shadow:0 0 8px ' + t2[2] + '"></i>' + t2[1]);
      b.addEventListener('click', function () {
        S.theme = t2[0]; applyTheme(t2[0]); save(); haptic();
        Array.prototype.forEach.call(tw.children, function (c) { c.classList.remove('on'); }); b.classList.add('on');
      });
      tw.appendChild(b);
    });
    var twc = el('div', 'card'); twc.style.padding = '12px'; twc.appendChild(tw); sa.appendChild(twc);
    if (PC) sa.appendChild(toggleRow('Side panels', 'Live graphs, a system scan and task progress beside Jarvis. Light on the PC and paused when the window is in the background.', function () { return S.pcHud !== false; }, function (v) { S.pcHud = v; hudSet(v); }));
    var ot = el('div', 'themes');
    [['classic', 'Classic reactor'], ['minimal', 'Minimal rings'], ['dense', 'Dense tech']].forEach(function (o2) {
      var b2 = el('button', 'theme-dot' + ((S.orbStyle || 'classic') === o2[0] ? ' on' : ''), o2[1]);
      b2.addEventListener('click', function () {
        S.orbStyle = o2[0]; applyOrbStyle(o2[0]); save(); haptic();
        Array.prototype.forEach.call(ot.children, function (c) { c.classList.remove('on'); }); b2.classList.add('on');
      });
      ot.appendChild(b2);
    });
    sa.appendChild(el('p', 'hint', 'Orb style')); var otc = el('div', 'card'); otc.style.padding = '12px'; otc.appendChild(ot); sa.appendChild(otc);
    body.appendChild(sa);
    var sh = section('CONVERSATIONS & COMMANDS', 'Past chats are saved encrypted on this phone. You can search, reuse or delete them.');
    var hr = el('div', 'row'); hr.style.margin = '0';
    var hb = el('button', 'btn pri', 'OPEN HISTORY'), cb2 = el('button', 'btn', 'COMMANDS');
    hb.addEventListener('click', function () { openHistory(''); }); cb2.addEventListener('click', openCmds);
    hr.appendChild(hb); hr.appendChild(cb2); sh.appendChild(hr);
    var hr2 = el('div', 'row'); hr2.style.margin = '10px 0 0'; var db0 = el('button', 'btn pri', 'DASHBOARD'); db0.addEventListener('click', function () { closeSettings(); setTimeout(openDashboard, 350); }); hr2.appendChild(db0); var mb = el('button', 'btn', 'SYSTEM MONITOR & GRAPHS'); mb.addEventListener('click', openMonitor); hr2.appendChild(mb);
    var mm = el('button', 'btn', 'MEMORY'); mm.addEventListener('click', openMemory); hr2.appendChild(mm);
    var rr = el('button', 'btn', 'ROUTINES'); rr.addEventListener('click', openRoutines); hr2.appendChild(rr);
    var nb = el('button', 'btn pri', 'NOTES'); nb.addEventListener('click', function () { openNotes(false); }); hr2.appendChild(nb);
    sh.appendChild(hr2);
    body.appendChild(sh);

    // --- voice
    var s2 = section('VOICE', 'Jarvis answers in English, Bangla or Hindi — whichever language the reply is in.');
    s2.appendChild(toggleRow('Speak replies', 'Jarvis talks back out loud', function () { return S.speak; }, function (v) { S.speak = v; if (!v) stopSpeakingNow(); }));
    var lang = el('select');
    LANGS.forEach(function (l) { var o = el('option'); o.value = l[0]; o.textContent = l[1]; if (S.lang === l[0]) o.selected = true; lang.appendChild(o); });
    lang.addEventListener('change', function () { S.lang = lang.value; save(); });
    var vm = el('select');
    [['jarvis', 'Jarvis voice — deep, calm, British'], ['phone', PC ? 'PC voice — this PC\u2019s own Windows voice' : 'Phone voice — my phone\u2019s own voice']].forEach(function (o) {
      var op = el('option'); op.value = o[0]; op.textContent = o[1]; if (S.voiceMode === o[0]) op.selected = true; vm.appendChild(op);
    });
    var vc = el('div', 'card'); vc.style.padding = '2px 14px 14px';
    vc.appendChild(field('I SPEAK TO JARVIS IN', lang));
    vc.appendChild(field('VOICE', vm));
    vc.appendChild(rangeRow('Speaking speed', 0.6, 1.5, 0.05, function () { return S.rate; }, function (v) { S.rate = v; }, function (v) { return v.toFixed(2) + '\u00d7'; }));
    var pitchRow = rangeRow((PC ? 'PC' : 'Phone') + '-voice pitch (lower = deeper)', 0.5, 1.4, 0.05, function () { return S.pitch; }, function (v) { S.pitch = v; }, function (v) { return v.toFixed(2); });
    vc.appendChild(pitchRow);
    function syncPitch() { pitchRow.style.display = S.voiceMode === 'phone' ? '' : 'none'; }
    vm.addEventListener('change', function () { S.voiceMode = vm.value; save(); syncPitch(); });
    syncPitch();
    var packs = el('div', 'hint'); packs.style.cssText = 'color:var(--mute);font-size:14px;margin:8px 0;line-height:1.4'; packs.textContent = 'Checking installed voices\u2026';
    vc.appendChild(packs);
    var pkRow = el('div', 'row'); var inst = el('button', 'btn', 'INSTALL / MANAGE VOICE DATA');
    inst.addEventListener('click', function () { if (!B) { toast('Only in the app'); return; } B.installVoices(); if (PC) { toast('Windows Speech settings opened \u2014 use Manage voices \u203a Add voices', 5000); setTimeout(checkPacks, 4000); } });
    pkRow.appendChild(inst); vc.appendChild(pkRow);
    function checkPacks() {
      if (!B || !B.voices) { packs.textContent = 'Voice check works on the phone.'; return; }
      var info; try { info = JSON.parse(B.voices()); } catch (e) { info = null; }
      if (!info || !info.ready) { packs.textContent = (PC ? 'The PC voices are still loading' : 'Phone voice engine is not ready yet') + ' \u2014 reopen Settings in a moment.'; return; }
      var L = info.langs || {}, bn = L['bn-BD'] || L['bn-IN'], hi = L['hi-IN'];
      packs.innerHTML = 'Voice data \u2014 English (UK): <b>' + (L['en-GB'] ? 'installed' : 'MISSING') + '</b> \u00b7 Bangla: <b>' + (bn ? 'installed' : 'MISSING') + '</b> \u00b7 Hindi: <b>' + (hi ? 'installed' : 'MISSING') + '</b>' +
        ((!bn || !hi || !L['en-GB']) ? (PC ? '<br>Tap the button: in Windows open <b>Manage voices \u203a Add voices</b>, pick the language, then reopen Settings here.' : '<br>Tap the button below to install the missing ones.') : '');
    }
    checkPacks();
    s2.appendChild(vc);

    function sayTest(txt) {
      store.set('settings', JSON.stringify(S));
      if (!B) { toast('Voice test needs the Android app'); return; }
      var o = speakOpts(txt);
      B.speakEx ? B.speakEx(txt, JSON.stringify(o)) : B.speak(txt, o.lang, o.rate, o.pitch);
    }
    var tv = el('div', 'row'); tv.style.margin = '0 0 8px';
    var tbE = el('button', 'btn', 'TEST ENGLISH'); tbE.addEventListener('click', function () { sayTest('Hello' + nameTail() + '. I am here and ready to help.'); });
    var tbB = el('button', 'btn', 'TEST বাংলা'); tbB.addEventListener('click', function () { sayTest('শুভ সন্ধ্যা। আমি জার্ভিস, আপনাকে কীভাবে সাহায্য করতে পারি?'); });
    var tbH = el('button', 'btn', 'TEST हिन्दी'); tbH.addEventListener('click', function () { sayTest('शुभ संध्या। मैं जार्विस हूँ, मैं आपकी कैसे मदद कर सकता हूँ?'); });
    tv.appendChild(tbE); tv.appendChild(tbB); tv.appendChild(tbH); s2.appendChild(tv);

    body.appendChild(s2);

    // --- personality
    var s3 = section('PERSONALITY', 'How Jarvis addresses you and how he behaves.');
    var nm = el('input'); nm.type = 'text'; nm.value = S.name; nm.placeholder = 'Optional'; nm.autocapitalize = 'none';
    nm.addEventListener('input', function () { S.name = nm.value; save(); });
    var nc = el('div', 'card'); nc.style.padding = '2px 14px 14px'; nc.appendChild(field('CALL ME', nm));
    var sty = el('select');
    STYLES.forEach(function (o) { var op = el('option'); op.value = o[0]; op.textContent = o[1]; if ((S.style || 'jarvis') === o[0]) op.selected = true; sty.appendChild(op); });
    sty.addEventListener('change', function () { S.style = sty.value; save(); toast('Reply style changed'); });
    nc.appendChild(field('REPLY STYLE', sty)); s3.appendChild(nc);
    s3.appendChild(toggleRow('Include news in my briefing', 'Needs a web search key in Services', function () { return S.briefNews !== false; }, function (v) { S.briefNews = v; save(); }));
    s3.appendChild(toggleRow('Morning briefing on start', 'The first time you open Jarvis each day he reads your briefing: time, weather, calendar and news', function () { return !!S.autoBrief; }, function (v) { S.autoBrief = v; save(); }));
    s3.appendChild(toggleRow('Emotions', 'Jarvis shows feelings: his orb colour and voice change with the mood of each reply', function () { return S.emotions !== false; }, function (v) { S.emotions = v; }));
    var pr = el('textarea'); pr.value = S.systemPrompt && S.systemPrompt.trim() ? S.systemPrompt : DEFAULT_PROMPT; pr.spellcheck = false;
    pr.addEventListener('input', function () { S.systemPrompt = pr.value.trim() === DEFAULT_PROMPT.trim() ? '' : pr.value; save(); });
    var pc = el('div', 'card'); pc.style.padding = '2px 14px 14px';
    pc.appendChild(field('HOW JARVIS BEHAVES (plain words; the engine rules stay hidden)', pr));
    var pb = el('div', 'row'); var reset = el('button', 'btn', 'RESET TO DEFAULT');
    reset.addEventListener('click', function () { S.systemPrompt = ''; pr.value = DEFAULT_PROMPT; save(); toast('Prompt reset'); });
    pb.appendChild(reset); pc.appendChild(pb); s3.appendChild(pc);
    body.appendChild(s3);

    // --- phone access
    var s4 = section(PC ? 'PC ACCESS' : 'PHONE ACCESS', PC ? 'Voice input sends short recordings of your voice to Groq, OpenAI or Gemini (whichever key you added) to turn them into text. Nothing is recorded until you press the microphone.' : 'Jarvis needs these to call people, find contacts and hear you. Opening apps, YouTube, maps, timers and the flashlight need nothing extra.');
    var host = el('div'); host.id = 'perm-host'; s4.appendChild(host);
    if (PC) {
      s4.appendChild(toggleRow('Floating ball', 'The always-on-top Jarvis orb with chat, quick buttons and PC stats. Ctrl+Alt+J shows or hides it; the tray icon has the same switch.', function () { try { var q = B.permissions(); if (typeof q === 'string') q = JSON.parse(q); return !!q.ball; } catch (e) { return false; } }, function (v) { B.setBall(v); toast(v ? 'Floating ball on' : 'Floating ball off'); }));
      s4.appendChild(rangeRow('Clap and voice wake sensitivity', 1, 5, 1, function () { return S.sens || 4; }, function (v) { S.sens = v; try { B.detectSens(v); } catch (e) { /* */ } }, function (v) { return ['Low', 'Normal', 'Good', 'Strong', 'Maximum \u2014 hears from far away'][v - 1]; }));
      s4.appendChild(toggleRow('Wake Jarvis by clapping or saying his name', 'Clap twice or say \u201cJarvis\u201d (for example \u201cJarvis, open Chrome\u201d) and he wakes and listens, even when only the floating ball shows. The sound is analysed on this PC and never recorded; only short bursts of speech that may contain his name are sent for transcription (at most 10 a minute) and anything without his name is thrown away. Loud music can trigger it by mistake. Ctrl+Alt+Space also starts listening from anywhere.', function () { return !!(S.clap || S.wake); }, function (v) { S.clap = v; S.wake = v; try { B.clapSet(v); B.wakeSet(v); } catch (e) { /* */ } if (v) toast('Clap twice or say \u201cJarvis\u201d any time', 3200); }));
      s4.appendChild(toggleRow('Keep listening after replies', 'Hands-free inside the app. Say \u201cstop\u201d to end.', function () { return S.handsFree; }, function (v) { S.handsFree = v; handsFreeSuspended = false; }));
      var qb = el('button', 'btn danger', 'QUIT JARVIS'); qb.style.margin = '10px 0'; qb.addEventListener('click', function () { try { B.quitApp(); } catch (e) { /* */ } }); s4.appendChild(qb);
      body.appendChild(s4);
    } else {
    var pbtn = el('div', 'row'); pbtn.style.margin = '0 0 10px';
    var g1 = el('button', 'btn pri', 'GRANT ACCESS'); g1.addEventListener('click', function () { B ? B.requestPermissions() : toast('Only on the phone'); });
    var g2 = el('button', 'btn', 'APP SETTINGS'); g2.addEventListener('click', function () { B ? B.openAppSettings() : toast('Only on the phone'); });
    pbtn.appendChild(g1); pbtn.appendChild(g2); s4.appendChild(pbtn);
    var tb2 = el('div', 'row'); tb2.style.margin = '0 0 10px';
    var g3 = el('button', 'btn', 'ENABLE TYPING (ACCESSIBILITY)');
    g3.addEventListener('click', function () { var r = doAction('settings', 'accessibility'); if (!r.ok) toast(r.msg); else toast('Find Jarvis in the list and switch it on'); });
    tb2.appendChild(g3); s4.appendChild(tb2);
    s4.appendChild(toggleRow('Keep listening after replies', 'Hands-free inside the app. Say \u201cstop\u201d to end.',
      function () { return S.handsFree; }, function (v) { S.handsFree = v; handsFreeSuspended = false; }));
    s4.appendChild(toggleRow('Call help', 'Jarvis says who is calling and lets you answer or reject by voice or by the buttons on the call notification. Asks for phone permissions. For voice answers while the screen is off, keep the floating ball on.',
      function () { try { var st = JSON.parse((B && B.callHelpState && B.callHelpState()) || '{}'); return !!(st.on && st.phone); } catch (e) { return false; } },
      function (v) { try { if (B && B.setCallHelp) { B.setCallHelp(v); if (v) toast('Allow the phone permissions that Android asks for', 4000); } else toast('Only on the phone'); } catch (e) { /* ignore */ } }));
    s4.appendChild(toggleRow('Floating ball', 'The Jarvis bubble over other apps. Needs \u201cDisplay over other apps\u201d and the microphone.',
      function () { try { return !!perms().ball; } catch (e) { return false; } },
      function (v) {
        if (!B) { toast('Only on the phone'); return; }
        var r = B.setBall(v);
        if (r === 'overlay') toast('Allow \u201cDisplay over other apps\u201d for Jarvis, then switch it on again', 4200);
        else if (r === 'mic') toast('Allow the microphone, then switch it on again', 3200);
        else toast(v ? 'Floating ball on \u2014 leave the app to see it' : 'Floating ball off', 3000);
        setTimeout(renderPerms, 500);
      }));
    var bb = el('div', 'row'); bb.style.margin = '0 0 10px';
    var g5 = el('button', 'btn', 'KEEP JARVIS ALIVE (BATTERY)');
    g5.addEventListener('click', function () { if (!B) { toast('Only on the phone'); return; } B.requestBattery(); toast('Choose “Allow” so Android stops switching Jarvis off', 4200); });
    bb.appendChild(g5); s4.appendChild(bb);
    var as = el('div', 'card'); as.style.padding = '12px 14px 14px';
    as.innerHTML = '<b style="font-weight:600">Summon Jarvis from anywhere</b><div class="hint" style="color:var(--mute);font-size:14.5px;margin-top:4px;line-height:1.3">Set Jarvis as your phone’s digital assistant (home-button / power-button gesture) if your Android lists it under Default apps → Digital assistant app.</div>';
    var ab = el('div', 'row'); var od = el('button', 'btn', 'OPEN DEFAULT APPS');
    od.addEventListener('click', function () { var r = doAction('settings', 'defaultapps'); if (!r.ok) toast(r.msg); });
    ab.appendChild(od); as.appendChild(ab); s4.appendChild(as);
    body.appendChild(s4);
    }
    body.appendChild(buildLinkSection());


    // --- security
    var s6 = section('SECURITY', 'Your keys are stored encrypted on this phone and never leave it except to the AI service you chose.');
    if (!PC) s6.appendChild(toggleRow('Lock Jarvis with my phone’s screen lock', 'Ask for fingerprint / PIN when opening Jarvis after a minute away',
      function () { return store.get('applock') === '1'; },
      function (v) {
        if (v && B && B.canLock && !B.canLock()) { toast('Set a screen lock (PIN, pattern or fingerprint) in Android settings first', 4200); store.set('applock', '0'); setTimeout(openSettings, 50); return; }
        store.set('applock', v ? '1' : '0');
      }));
    s6.appendChild(toggleRow('Hide Jarvis in screenshots & recents', 'Blocks screenshots and screen recording of this app',
      function () { return store.get('privacy') === '1'; },
      function (v) { store.set('privacy', v ? '1' : '0'); if (B && B.setPrivacy) B.setPrivacy(v); }));
    s6.appendChild(toggleRow('Ask before sending texts or calling emergency numbers', 'Jarvis asks yes / no first. You can answer by voice.',
      function () { return S.confirmRisky !== false; }, function (v) { S.confirmRisky = v; }));
    s6.appendChild(toggleRow('Ask before every call', 'Also confirm normal phone calls', function () { return !!S.confirmCalls; }, function (v) { S.confirmCalls = v; }));
    body.appendChild(s6);

    // --- data
    var s5 = section('DATA');
    var cr = el('div', 'row'); cr.style.margin = '0';
    var cb = el('button', 'btn danger', 'CLEAR CONVERSATION');
    cb.addEventListener('click', function () { clearChat(); toast('Conversation cleared'); });
    cr.appendChild(cb);
    var wb = el('button', 'btn danger', 'WIPE ALL KEYS & DATA');
    wb.addEventListener('click', function () {
      if (!wb.getAttribute('data-sure')) { wb.setAttribute('data-sure', '1'); wb.textContent = 'TAP AGAIN TO CONFIRM'; setTimeout(function () { wb.removeAttribute('data-sure'); wb.textContent = 'WIPE ALL KEYS & DATA'; }, 4000); return; }
      try { if (B && B.wipeAll) B.wipeAll(); localStorage.clear(); } catch (e) { /* ignore */ }
      toast('Everything erased. Restarting…', 2500); setTimeout(function () { location.reload(); }, 1200);
    });
    cr.appendChild(wb); s5.appendChild(cr);
    body.appendChild(s5);

    // --- user manual
    var sm = section('USER MANUAL', 'A simple guide to set up and use Jarvis. Tap a step to open it.');
    var MAN = [
      ['1 · First start', '<p>Open Jarvis and tap the screen once after the boot animation. When Android asks for permissions, tap <b>Allow</b> for the <b>microphone</b> (so Jarvis can hear you) and, if you want Jarvis to call people, <b>phone</b> and <b>contacts</b>. You can change these later in <b>Settings › Phone Access</b>.</p>'],
      ['2 · Add a free AI key (needed for chatting)', '<p>Jarvis needs an AI “key” to answer questions. ' + (PC ? 'PC commands such as opening apps, volume and locking work without it.' : 'Phone commands such as opening apps, time, battery and timers work without it.') + '</p><ol><li>Open <b>Settings › AI Core</b>.</li><li>Pick <b>Google Gemini</b> (free and quickest).</li><li>Tap <b>GET FREE KEY</b>. Sign in with your Google account and create a key.</li><li>Copy the key, come back to Jarvis and paste it into the key box.</li><li>Tap <b>Test</b>. When it shows a green dot, you are ready.</li></ol><p>You can add more than one provider. If one fails or runs out, Jarvis tries the next. Choose the order yourself in <b>Settings › Fallback Order</b> (number 1 is used first).</p>' +
        '<h4>Custom AI — add any AI that is not in the list</h4>' +
        '<p>Almost every AI service offers an “OpenAI-style” API. The <b>Custom AI</b> card in AI Core works with all of them, so you are never limited to the names in the list. You need three things from that service: the <b>Base URL</b>, a <b>key</b> and a <b>model name</b>.</p>' +
        '<ol><li><b>Find the Base URL.</b> Open the service’s website and look for <i>API docs</i>, <i>Quickstart</i> or <i>OpenAI compatibility</i>. They show an example with <code>base_url</code> (or “endpoint”). Copy that address — it is usually the part <i>before</i> <code>/chat/completions</code> and often ends with <code>/v1</code>. Jarvis adds <code>/chat/completions</code> by itself, so do not type it.</li>' +
        '<li><b>Get a key</b> from the service’s dashboard (API keys page) and paste it in the key box.</li>' +
        '<li><b>Type the model name</b> exactly as the service shows it (for example <code>llama-3.3-70b-versatile</code>). Tap <b>TEST &amp; LOAD MODELS</b> — if the address is right, Jarvis lists the models and you can pick one.</li>' +
        '<li>Tap <b>USE THIS</b>. A green dot means it works.</li></ol>' +
        '<p><b>Base URLs that work (examples):</b></p><ul><li>Groq: <code>https://api.groq.com/openai/v1</code> (not console.groq.com — that is only the website)</li><li>Cerebras: <code>https://api.cerebras.ai/v1</code></li><li>Together AI: <code>https://api.together.xyz/v1</code></li><li>Fireworks: <code>https://api.fireworks.ai/inference/v1</code></li><li>NVIDIA NIM: <code>https://integrate.api.nvidia.com/v1</code></li><li>Mistral: <code>https://api.mistral.ai/v1</code></li><li>LM Studio on your PC: <code>http://YOUR-PC-IP:1234/v1</code> · Ollama: <code>http://YOUR-PC-IP:11434/v1</code> (the phone and PC must be on the same Wi-Fi; any key text works)</li></ul>' +
        '<p><b>Your own tiny AI:</b> if your AI runs on a server (your own computer, a Cloudflare Worker, Render, etc.) and answers at <code>…/v1/chat/completions</code> in the OpenAI format, put its address up to <code>/v1</code> as the Base URL, any text or your own token as the key, and its model name. Test it first in a browser or with curl.</p>' +
        '<p><b>If it fails:</b> “That address is a website, not an AI service” means the Base URL is the website address — look again in the API docs. “Not found” means a wrong model name or Base URL. “Key rejected” means the key is wrong or has spaces. Services that do not offer the OpenAI style (for example Anthropic and Gemini) already have their own cards in the list.</p>' +
        '<h4>Web search keys</h4><p>Under <b>Settings › Services</b> you can add <b>Tavily</b> and <b>SerpApi</b> (both free, no card). The <b>built-in free web search</b> needs no key. In <b>Fallback Order</b> rank them — put the built-in search first if you want answers from it first.</p>'],
      ['3 · Talk or type', '<p>Tap the big <b>microphone</b> button and speak, or type in the box at the bottom. Try: “open YouTube”, “call Mom”, “what time is it”, “set a timer for 5 minutes”, “remind me to drink water at 5 pm”, “weather in Dhaka”, “navigate to Gulshan”.</p><p>Tap <b>Commands</b> under the chat to see everything Jarvis understands.</p><p>For news, prices or anything recent, Jarvis searches the web by himself when a SerpApi or Tavily search key is added (a free search with no key also works).</p><p><b>Tools (no AI tokens):</b> open <b>Settings › Tools</b> or say “open tools” for the speed test, link safety check, QR codes, encoders and decoders, converter, Morse code, daily calculators and the world clock. Try “speed test”, “what is 15% of 240”, “is bit.ly/abc safe”.</p>' + (PC ? '' : '<p><b>Emergency (phone):</b> say “emergency” or “SOS”, or tap the red EMERGENCY button at the top of Settings.</p>') + '<p><b>Skills:</b> “add milk to my shopping list”, “show my shopping list”, “start a focus session”, “spell necessary”. See <b>All commands</b> for more.</p>' + (PC ? '<p><b>PC controls:</b> “explain my screen”, volume, media keys, lock, screenshot, “open Notepad and write a letter about…”, and open any app or folder by name.</p>' : '<p><b>Phone controls:</b> brightness, Do Not Disturb, camera, screenshot, alarms, Spotify, WhatsApp and email drafts, calendar events and “what is on my screen”. Android only lets you flip Wi-Fi, Bluetooth, airplane mode and similar yourself, so Jarvis opens the right switch.</p>') + ''],
      ['4 · Let Jarvis type in other apps', '<p>To write a message, note or email inside another app, Jarvis needs the Accessibility switch.</p><ol><li>Open <b>Settings › Phone Access</b> and tap the accessibility button.</li><li>Find <b>Jarvis</b> in the list and switch it <b>on</b>. Confirm the Android warning.</li><li>Say, for example: “write a leave letter in Keep Notes” — Jarvis opens the app and types it.</li></ol><p>If the text stops partway, tap into the text box first and try again.</p><p><b>Reels and feeds:</b> with typing control on, say “scroll down”, “scroll up”, “next reel”, “previous reel”, “scroll down 3 times”, “scroll down a little”, “scroll to the top” or “stop scrolling”. These do not speak back, so you can keep watching.</p>'],
      ['5 · Floating ball', PC ? '<p>The floating ball is a small orb at the screen edge. Click it for chat, quick buttons, live PC stats and drop-a-link-to-phone.</p><ul><li><b>Ctrl+Alt+J</b> shows or hides it.</li><li>Turn it on or off with the <b>Floating ball</b> button in PC Access, from the tray icon, or by right-clicking the ball.</li><li>It follows your colour theme.</li></ul>' : '<p>The floating ball lets you talk to Jarvis from any screen.</p><ol><li>In <b>Settings › Phone Access</b> tap <b>Floating ball on / off</b> and allow <b>Display over other apps</b> when Android asks.</li><li><b>Tap</b> the ball and speak. Tap again to stop.</li><li><b>Drag</b> it to move it. <b>Long-press</b> to open the full Jarvis app.</li></ol>'],
      ['6 · Weather and the home-screen widget', '<ol><li>Get a free key at openweathermap.org (tap <b>GET API KEY</b> in <b>Settings › Services › OpenWeather</b>).</li><li>Paste it there, type your <b>default city</b> (for example “Dhaka, BD”), choose units and tap <b>Test</b>.</li><li>On your home screen, long-press an empty spot › <b>Widgets</b> › <b>Jarvis</b> and place it.</li></ol><p>The widget shows time, date, weather, and battery / RAM / storage graphs. Tap it to open the System Monitor. There is also a small <b>Jarvis clock + battery</b> widget in the same Widgets list.</p>'],
      ['7 · Quick tile', '<ul><li><b>Quick tile:</b> pull down the notification shade, tap the pencil or edit icon and drag the <b>Jarvis</b> tile into your quick settings. Tap it to start talking.</li></ul>'],
      ['8 · Call help (answer by voice)', '<ol><li>Open <b>Settings › Phone Access</b> and switch on <b>Call help</b>. Allow every phone permission Android asks for.</li><li>When someone calls, Jarvis says their name (or number) and shows <b>Answer</b> and <b>Reject</b> buttons in the call notification.</li><li>Say <b>“answer”</b> or <b>“reject”</b>. Voice works when Jarvis can use the microphone: keep the <b>floating ball</b> on or the app open. If the microphone is blocked, use the notification buttons.</li><li>Inside Jarvis you can also say “answer the call” or “reject the call”.</li></ol>'],
      ['9 · Routines', '<p>Open <b>Settings › Conversations &amp; Commands › Routines</b> (or say “my routines”). Give a routine a name such as <b>good night</b> and write one command per line, for example “volume down”, “flashlight off”, “set an alarm for 7 am”. Then just say “good night” or “run good night”. Calls and messages are never run from a routine. Saying <b>leaving home</b> or <b>I am home</b> gives you a quick briefing with weather, battery and today’s reminders.</p>'],
      ['10 · Memory, safety and offline', '<ul><li>Say “remember my gym is at 6”, then ask “what is my gym time?”. Say “what do you remember” to see or delete everything.</li><li>Jarvis asks <b>yes / no</b> before sending a text or calling an emergency number. You can answer by voice. Change this in <b>Settings › Security</b>.</li><li>With no internet say “offline mode” to see what still works.</li></ul>'],
      ['11 · Link to your PC', '<p>Control your PC from this phone, and this phone from your PC, with a free private link.</p><ol><li>Open <b>Settings › Device Link</b> and follow the steps (rules have a COPY button).</li><li>Create the link on one device, paste the pairing code on the other.</li><li>Tap <b>RUN FULL CHECK</b>, then say “on my PC open Chrome”.</li></ol><p>Also: “send this to my PC”, “wake my PC”, “at 11 pm shut down my PC”, “back up my documents”, “open the touchpad” (mouse, keys, Ctrl+Shift+Alt shortcuts), and “find my phone” (from the PC). Typing, calls and power stay <b>off</b> until you switch them on.</p>'],
      ['12 · Voice and language', '<p>In <b>Settings › Voice</b> choose the voice style, speed and language (English, Bangla or Hindi). Use <b>TEST ENGLISH</b> and the other test buttons to hear it. If a voice sounds wrong, install the language voice from your phone’s text-to-speech settings.</p>'],
      ['13 · Your name and style', '<p>In <b>Settings › Personality</b> set what Jarvis calls you and how he behaves. In <b>Settings › Appearance</b> change the colour theme (cyan, amber, red, green, purple, Mark or Friday).</p><p>The default reply style is <b>Jarvis</b>: calm, formal and dry, like the films. Switch to <b>Friend</b>, <b>Sharp</b> or <b>Playful</b> any time. Say “my name is …” and Jarvis uses it.</p>'],
      ['14 · Keep your data safe', '<p>Your keys are stored encrypted on this ' + (PC ? 'PC' : 'phone') + ' and are only sent to the AI service you chose. Use <b>Settings › Backup &amp; Restore</b> to make an encrypted backup code with your own passphrase — save both somewhere safe. If you lose the passphrase, the backup cannot be opened. <b>Settings › Security</b> has the screen-lock option.</p><p><b>Uninstalling</b> Jarvis erases every key and setting on that device, so the next person starts clean. Updating keeps them.</p>'],
            ['15 · Wake the PC', '<p>Switch your PC on from this phone, even when it is off or asleep.</p><ol><li>Open <b>Settings › Device Link › WAKE THE PC</b> while the PC is on and linked.</li><li>Tap <b>LEARN FROM PC</b>, then <b>SAVE</b> (or type the address yourself).</li><li>Tap <b>SET UP ON PC</b> once, so the PC network card accepts the wake signal.</li><li>Later, tap <b>WAKE NOW</b> or say “wake my PC”. Jarvis tells you when the PC is awake.</li></ol><p>The phone must be on the <b>same Wi-Fi</b> as the PC, and <b>Wake-on-LAN</b> must be on in the PC’s BIOS. A PC that is fully powered off on battery, or a laptop with the lid closed, may not wake.</p>'],
      ['16 · Calendar and dashboard', '<p>Say <b>“dashboard”</b> for one screen with the time, weather, your next events, reminders, notes and battery.</p><ul><li>Say “what is on my calendar”, “calendar tomorrow” or “next meeting”.</li>' + (PC ? '<li>The PC dashboard shows your phone calendar through the private link. Jarvis only <b>reads</b> titles, times and places.</li><li>It also shows live processor, memory and storage, plus a control deck of quick buttons.</li></ul>' : '<li>The first time, tap <b>ALLOW CALENDAR</b> on the dashboard. Jarvis only <b>reads</b> titles, times and places. Nothing is uploaded.</li><li>Say “add an event dentist tomorrow at 4 pm”. The first time Jarvis asks for calendar access, then adds it himself, checks it saved and tells you the truth if it did not.</li></ul>') + ''],
      ['17 · PC voice and “Jarvis”', '<ul><li>On the PC, voice comes first: Jarvis keeps listening after each reply (say “stop” to end).</li><li><b>Ctrl+Alt+Space</b> starts listening from anywhere.</li><li>Switch on <b>Say “Jarvis” to wake him</b> in Settings › PC Access. Say “Jarvis” alone, or “Jarvis, open Chrome” in one go.</li><li>Only short bursts of speech are sent for transcription (at most 10 a minute). Anything without his name is discarded. Switch it off any time.</li><li><b>Clap twice</b> (Settings › PC Access) wakes him; <b>Quit Jarvis</b> is in the tray menu and Settings.</li></ul><p><b>Follow-ups:</b> after “play a song on my PC”, short commands such as pause, next, volume up or “play another song” keep going to the PC (and the same way for the phone) for 15 minutes. Say “back to this phone” to stop. New songs play in the same YouTube tab Jarvis opened and never touch your other tabs.</p><p><b>PC voice:</b> “rewind 10 seconds”, “forward 10 seconds”, “full screen”, “click Skip”, “switch to Chrome”, “close window”, “press Ctrl Shift T”.</p>'],
      ['18 · Tools', '<p>Open <b>Settings › Tools</b> (the toolbox), or say “open tools”. Tap a tool; the back button returns to the toolbox, then to Settings.</p><ul><li><b>Encoders and decoders:</b> Base64, Base32, hex, binary, URL, HTML, ROT13, Morse, Caesar, MD5, SHA-1, SHA-256 and CRC32.</li><li><b>QR codes:</b> make a QR for text, a link or Wi-Fi, then tap <b>SAVE</b> to download it as a picture' + (PC ? '.' : ' (Pictures/Jarvis).') + '</li><li><b>Network speed:</b> ping, download and upload. It uses about 40 MB of data.</li><li><b>Link safety check, converter, daily calculators, world clock and Morse.</b></li>' + (PC ? '<li>PC tools: system health, biggest programs, tidy Downloads, clean temp files, and a QR reader for the screen.</li>' : '') + '</ul>'],
      ['19 · Emergency mode', PC ? '<p>Emergency mode lives on the phone. From the PC you can use the floating ball or say “find my phone” and “where is my phone” to ring it loudly or see its location through the private link.</p>' : '<p>Tap the red <b>EMERGENCY</b> button at the top of Settings, say <b>“emergency”</b>, or add the <b>Jarvis emergency</b> widget to your home screen. A red start-up animation shows what is ready, then the sections open.</p><ul><li><b>SIGNALS:</b> SIREN, WHISTLE, SOS LIGHT, STROBE, MORSE and LOCATION. Tap to start, tap again to stop. The siren plays at full volume even on silent.</li><li><b>TALK:</b> type or tap <b>MIC</b> to speak your message (with no internet it uses the phone’s offline voice pack if you have installed one). <b>STOP VOICE</b> appears whenever Jarvis is speaking. Jarvis stays with you and answers only emergencies, out loud, in his normal voice. With internet and an AI key he thinks through your exact situation; with no internet he answers from the built-in Survival Book.</li><li><b>LOCATE:</b> live position, open the map, copy it, or write a text with your location (you tap send).</li><li><b>GUIDE:</b> the Survival Book with chapters, steps, what not to do and tips, fully offline.</li><li><b>RADIO:</b> internet radio news (add your own https stream) and a button to open the phone’s FM Radio app, which works with no internet.</li><li><b>MY CARD:</b> blood group, allergies and contacts, shown big on screen.</li></ul><p>The bottom bar always has CALL 999, CALL 112 and STOP ALL. The home-screen widget shows the clock, battery, last location and a tip, with SIREN, WHISTLE, SOS LIGHT, LOCATE, CALL 999 and OPEN buttons. Always call emergency services first if someone is in danger.</p>'],
      ['20 · Sending any file', '<p>You can send almost any file between phone and PC (apps, videos, documents, photos). Small ones go through the private link; big ones (over 5 MB) go over Wi-Fi when both are on the same network.</p><ul><li>For safety, files that start by themselves on a PC (such as .bat, .cmd, .vbs, .ps1, .scr, .lnk) are refused. Zip them first.</li><li>Saved files go to Downloads / Jarvis.</li></ul>'],
      ['21 · PC screen and typing', '<ul><li>Say “explain my screen” or “what is on my screen”. Jarvis reads the text on screen, or looks at the picture if your AI can see images (Gemini, OpenAI, Claude, Grok, Groq).</li><li>Say “open Notepad and write a letter about…”. Jarvis brings the app to the front and types it.</li><li>The PC dashboard shows processor, memory, storage, calendar and a control deck with quick buttons.</li></ul>'],
      ['24 · Moving around', '<p>The <b>arrow at the top left</b> of a page leaves that whole option and takes you back to the list or page you opened it from (a tool or skill goes back to its list, a settings page to the settings menu). It never steps through the little screens inside the option.' + (PC ? '' : ' The phone <b>back key</b> is the step-by-step one: pop-up first, then inside a page (a survival guide page to its chapter, a skill to the skill list), then the page before it. Only when nothing is open does it leave Jarvis.') + '</p>'],
      ['23 · Agents (research, skills, watch, insights)', '<p>Open <b>Settings › Agents</b>, or say “research electric cars”, “my skills” or “my watches”.</p><p><b>Use # to aim at a feature.</b> Type <b>#</b> anywhere in your sentence, or just start typing a feature word such as “research”, and a suggestion list floats above the box. Tap one to insert it. The answer always comes back in the chat on the home screen, it never throws you to another page. Research speaks a short brief and adds a <b>VIEW SOURCES</b> button that opens the full report with numbered sources. In the report, <b>READ ALOUD</b> starts the brief and tapping it again stops it.</p><p>Type <b>#</b> in the box for the list. Examples: “#summarize your text”, “#research solar power”, “#watch ai news”, “#weather Dhaka”, “#note buy milk”, “#remind call mum at 6”, “#event dentist tomorrow at 4 pm”, “#diagnostics”. Any skill you make works the same way by its name. Everything also works without the #.</p><ul><li><b>Research:</b> Jarvis plans questions, searches the web and writes a short brief with numbered sources you can tap. Quick uses 1 search, Deep uses 5. Needs an AI key and web search (the free search is on by default).</li><li><b>Skills:</b> saved instructions such as Summarize, Explain simply, Polish my writing or Translate to Bangla. Make your own, then in chat say “skill summarize: your text”. Copy all and Import move skills between phone and PC. Import also reads a standard <b>SKILL.md</b> (name and description in the header) copied from any skills repository.</li><li><b>Follow-up:</b> “#follow what are the risks?” answers a question about your last research from its saved sources only, in the chat. <b>#digest</b> speaks your daily briefing on demand.</li><li><b>Run mode (PC only):</b> “#run disk”, “#run ip”, “#run ping”, “#run top programs”, “#run wifi”, plus status, cpu, memory and uptime. Risky ones (clean temp, flush dns, shutdown, restart) ask yes or no first, and “#run cancel” stops a pending shutdown. Run mode only picks from a fixed list; it never runs free text. The phone says it lives on the PC.</li><li><b>Expenses:</b> say “spent 250 on lunch” or “#expense 250 lunch”. “How much did I spend this week” gives totals and the top items; “#expense undo” removes the last one. Stored on this device only.</li><li><b>To-do list:</b> “add todo buy milk”, “my todos”, “#todo done 2”, “#todo remove milk”. The list and your notes sync both ways with the linked phone or PC (end-to-end encrypted, turn off in Device link). Deleting a note does not delete it on the other device.</li><li><b>Share to Jarvis (phone):</b> use Android’s Share menu in any app and pick Jarvis. Choose Summarize, Explain, Save as note, Add to to-do or Send to PC.</li><li><b>Focus mode (phone):</b> “focus for 45 minutes” turns on Do Not Disturb (your priority list still rings) and Jarvis puts it back when time is up; “end focus” stops it. Android asks you once to give Jarvis Do Not Disturb access.</li><li><b>Background video (phone):</b> “#record” (or “background recording”) records video with sound and keeps going when the phone is locked. Android always shows a Jarvis recording notification with a STOP button, and it cannot be hidden. Videos save to Movies/Jarvis. Start it with Jarvis open, then lock the phone. Some phones stop camera use in the background; test yours. Record only where you are allowed to.</li><li><b>Phone alerts on the PC:</b> reminders, finished focus time and saved videos can show on the PC HUD (PHONE ALERTS) and as a PC notification. “#alert call mom at 5” sends your own. Needs the device link on; turn off in Device link.</li><li><b>Orb widget (phone):</b> add the “Jarvis orb” widget to the home screen. The orb keeps moving and shows live network speed, the linked PC, what Jarvis is doing now, and open tasks with today’s spending. It does not repeat the time or battery. If your launcher cannot animate widgets, it shows a still orb.</li><li><b>Phone home screen:</b> a status ribbon under the title (AI, PC link, network, battery, tasks, spending; swipe it sideways) and live readouts in the four corners around the orb.</li><li><b>PC home screen:</b> a status ribbon under the title (AI, phone link, network, CPU, memory, battery, tasks, spending, uptime), side panels for time, AI core, processor, memory, system scan, network and link, weather, agenda, what Jarvis is working on and phone alerts, and live readouts around the orb. Weather needs a city and key in Services.</li><li><b>Clipboard history (PC):</b> “#clip on” keeps your last 20 text copies in memory only (never keys, passwords or card numbers). “#clip” lists them, tap to copy again, “#clip clear” wipes them.</li><li><b>Big and duplicate files (PC):</b> “biggest files” and “find duplicates” scan your personal folders, read-only. You can show a file in its folder or send a duplicate to the Recycle Bin after a yes. </li><li><b>Startup programs (PC):</b> “#startup” lists what starts with Windows, marking likely slow ones, and opens Windows’ own startup page to change them.</li><li><b>Pomodoro (PC):</b> “start pomodoro” (25 minutes focus, 5 break) or “#pomodoro 50 10”. Jarvis speaks when each part ends and the HUD shows the time left. “stop pomodoro” ends it.</li><li><b>Files:</b> on the PC app, “#files budget” searches your Desktop, Documents, Downloads, Pictures, Videos and Music folders by name and gives OPEN buttons in the chat. It only looks at names and opens what you tap. The phone says it lives on the PC.</li><li><b>Watch:</b> follow topics and see results you have not seen before. It uses no AI tokens. Checks run only while Jarvis is open.</li><li><b>Briefing and alerts:</b> turn on <b>Morning briefing on start</b> in Personality and Jarvis reads your briefing the first time you open him each day. If a watched topic has new results he tells you when he starts.</li><li><b>Insights:</b> how many AI calls, how fast and how reliable each provider is, kept only on this ' + (PC ? 'PC' : 'phone') + '. Token counts are estimates.</li></ul>'],
      ['22 · If something does not work', '<ul><li><b>“Key rejected”:</b> the key was copied wrongly or has spaces; paste it again and tap Test.</li><li><b>No reply / offline:</b> check your internet. Offline, only ' + (PC ? 'PC' : 'phone') + ' commands and the built-in tools work.</li>' + (PC ? '<li><b>Jarvis cannot hear you:</b> check the Windows microphone privacy setting and that no other app is using it.</li><li><b>Typing in Notepad fails:</b> say the app name (“open Notepad and write …”); Jarvis brings it to the front before typing.</li><li><b>“Explain my screen” fails:</b> use an AI that can see images (Gemini, OpenAI, Claude, Grok, Groq) or check Windows text recognition is installed.</li>' : '<li><b>Jarvis cannot hear you:</b> allow the microphone in Phone Access and check no other app is using it.</li><li><b>Typing in apps fails:</b> make sure the Accessibility switch is on, then tap the text box and retry.</li><li><b>Widget shows old data:</b> open Jarvis once; it refreshes the widget.</li>') + '<li><b>Weather missing:</b> add the OpenWeather key and city in Services.</li></ul><p>Run <b>Settings › Setup Check</b> any time — it lists what is missing and has FIX buttons.</p>'],
    ];
    var MP = { 1: 'p', 4: 'p', 6: 'p', 7: 'p', 8: 'p', 15: 'p', 17: 'c', 21: 'c' }, mn = 0;
    MAN = MAN.filter(function (m) { var k = MP[parseInt(m[0], 10)]; return !k || (PC ? k === 'c' : k === 'p'); }).map(function (m) { return [(++mn) + ' · ' + m[0].replace(/^\d+ · /, ''), m[1]]; });
    MAN.forEach(function (m, i) {
      var d = el('details', 'man'); if (i === 0) d.open = true;
      var sm1 = el('summary', '', m[0]); d.appendChild(sm1);
      var bd = el('div', 'manb'); bd.innerHTML = m[1]; d.appendChild(bd);
      Array.prototype.forEach.call(bd.querySelectorAll('[data-rules]'), function (pr) { pr.textContent = FB_RULES; });
      Array.prototype.forEach.call(bd.querySelectorAll('[data-act]'), function (bt) {
        bt.addEventListener('click', function () {
          if (bt.getAttribute('data-act') === 'rules') copyTxt(FB_RULES);
          else { try { B.openUrl('https://console.firebase.google.com/'); } catch (e) { /* */ } }
        });
      });
      sm.appendChild(d);
    });
    body.appendChild(sm);

    // --- setup check (top of settings)
    var sc = section('SETUP CHECK', 'Everything Jarvis needs, at a glance. Tap FIX on anything marked ✕.');
    var scBox = el('div'); sc.appendChild(scBox);
    function checkRows() {
      scBox.innerHTML = '';
      var p = perms(), rows = [
        ['AI key', providerOrder().length > 0, 'Add a key under AI CORE', function () { if (showSettingsPage) showSettingsPage('AI CORE'); toast('Paste a key for any provider here', 3000); }],
        ['Microphone', !!p.mic, 'Needed to hear you', function () { B ? B.requestPermissions() : toast('Only on the phone'); }],
        ['Typing control', !!p.access && !p.accessStalled, p.accessStalled ? 'On, but Android has not started it — switch Jarvis off and on in Accessibility' : 'Needed to type in other apps', function () { var r = doAction('settings', 'accessibility'); if (!r.ok) toast(r.msg); }],
        ['Floating ball', !!p.ball, 'Optional bubble over other apps', function () {
          if (!B) { toast('Only on the phone'); return; }
          var r = B.setBall(true);
          if (r === 'overlay') toast('Allow “Display over other apps” for Jarvis, then tap FIX again', 4200);
          else if (r === 'mic') toast('Allow the microphone first', 3200);
          setTimeout(checkRows, 500);
        }],
        ['Battery', !!p.battery, 'Stops Android from switching Jarvis off', function () { B ? B.requestBattery() : toast('Only on the phone'); }]
      ];
      if (PC) rows = rows.filter(function (r) { return r[0] === 'AI key' || r[0] === 'Microphone'; });
      rows.forEach(function (r) {
        var c = el('div', 'card'); c.style.cssText = 'display:flex;align-items:center;gap:10px;padding:10px 14px';
        c.appendChild(el('div', '', '<b style="color:' + (r[1] ? 'var(--cy2)' : '#ff9a3c') + ';font-size:18px">' + (r[1] ? '✓' : '✕') + '</b>'));
        var t = el('div', '', '<b style="font-weight:600">' + esc(r[0]) + '</b><div style="color:var(--mute);font-size:13px;line-height:1.3">' + esc(r[1] ? 'Ready' : r[2]) + '</div>'); t.style.flex = '1'; c.appendChild(t);
        if (!r[1]) { var b = el('button', 'btn', 'FIX'); b.addEventListener('click', r[3]); c.appendChild(b); }
        scBox.appendChild(c);
      });
    }
    checkRows();
    var rb = el('div', 'row'); rb.style.margin = '0 0 10px'; var rbtn = el('button', 'btn', 'RE-CHECK'); rbtn.addEventListener('click', checkRows); rb.appendChild(rbtn); sc.appendChild(rb);
    body.insertBefore(sc, body.firstChild);

    // --- backup & restore (encrypted with a passphrase you choose)
    var sb = section('BACKUP & RESTORE', 'Save your keys, notes, memory and Device Link pairing as an encrypted code. Without your passphrase the code is useless to anyone else. Keep both safe.');
    var bc = el('div', 'card'); bc.style.padding = '2px 14px 14px';
    var pass = el('input'); pass.type = 'password'; pass.placeholder = 'Passphrase (8+ characters)'; pass.autocomplete = 'off'; pass.autocapitalize = 'none';
    var blob = el('textarea'); blob.placeholder = 'Backup code appears here, or paste a code to restore'; blob.spellcheck = false; blob.style.minHeight = '90px';
    bc.appendChild(field('PASSPHRASE', pass)); bc.appendChild(field('BACKUP CODE', blob));
    var brow = el('div', 'row'); brow.style.margin = '6px 0 0';
    var bex = el('button', 'btn pri', 'CREATE BACKUP'), bim = el('button', 'btn', 'RESTORE');
    brow.appendChild(bex); brow.appendChild(bim); bc.appendChild(brow);
    var bmsg = el('div', 'hint'); bmsg.style.cssText = 'color:var(--mute);font-size:14px;margin-top:8px;line-height:1.35'; bc.appendChild(bmsg);
    function b64(buf) { var a = new Uint8Array(buf), s2 = ''; for (var i = 0; i < a.length; i++) s2 += String.fromCharCode(a[i]); return btoa(s2); }
    function unb64(t) { var s2 = atob(t), a = new Uint8Array(s2.length); for (var i = 0; i < s2.length; i++) a[i] = s2.charCodeAt(i); return a; }
    function deriveKey(pw, salt) {
      var enc = new TextEncoder();
      return crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveKey']).then(function (km) {
        return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt, iterations: 250000, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      });
    }
    bex.addEventListener('click', function () {
      if (!window.crypto || !crypto.subtle) { bmsg.textContent = 'This phone cannot create a secure backup.'; return; }
      if (pass.value.length < 8) { bmsg.textContent = 'Choose a passphrase of at least 8 characters.'; return; }
      var salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
      var data = new TextEncoder().encode(JSON.stringify({ v: 1, settings: S, notes: notesGet(), mem: memGet(), link: linkBackup() }));
      bmsg.textContent = 'Encrypting…';
      deriveKey(pass.value, salt).then(function (k) { return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, data); }).then(function (ct) {
        var out = 'JARVISBK1.' + b64(salt) + '.' + b64(iv) + '.' + b64(ct);
        blob.value = out; S.lastBackup = Date.now(); save();
        if (B && B.copyText) { B.copyText(out); bmsg.textContent = 'Backup created and copied. Paste it somewhere safe (a private note or your own cloud drive).'; }
        else bmsg.textContent = 'Backup created. Copy the code and keep it safe.';
      }).catch(function () { bmsg.textContent = 'Backup failed.'; });
    });
    bim.addEventListener('click', function () {
      var parts = blob.value.trim().split('.');
      if (!window.crypto || !crypto.subtle || parts.length !== 4 || parts[0] !== 'JARVISBK1') { bmsg.textContent = 'That is not a Jarvis backup code.'; return; }
      if (!pass.value) { bmsg.textContent = 'Enter the passphrase you used for this backup.'; return; }
      bmsg.textContent = 'Decrypting…';
      var salt, iv, ct; try { salt = unb64(parts[1]); iv = unb64(parts[2]); ct = unb64(parts[3]); } catch (e) { bmsg.textContent = 'That backup code is damaged.'; return; }
      deriveKey(pass.value, salt).then(function (k) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, k, ct); }).then(function (pt) {
        var d = JSON.parse(new TextDecoder().decode(pt));
        if (!d || d.v !== 1 || typeof d.settings !== 'object') throw 0;
        store.set('settings', JSON.stringify(d.settings));
        if (Array.isArray(d.mem)) memSet(d.mem.slice(-100).map(function (x) { return { f: String((x && x.f) || '').slice(0, 240), t: Number(x && x.t) || Date.now() }; }).filter(function (x) { return x.f; }));
        linkRestore(d.link);
        if (Array.isArray(d.notes)) notesSet(d.notes.slice(-100).map(function (x) { return String(x).slice(0, 500); }));
        bmsg.textContent = 'Restored. Restarting…'; setTimeout(function () { location.reload(); }, 900);
      }).catch(function () { bmsg.textContent = 'Wrong passphrase or damaged code. Nothing was changed.'; });
    });
    sb.appendChild(bc);
    body.appendChild(sb);

    if (window.CerebroCore && window.CEREBRO_STAMP) {
      var cs = el('div', 'foot core-line', esc(window.CEREBRO_STAMP.display)); body.appendChild(cs);
      window.CerebroCore.verify().then(function (r) { cs.innerHTML = esc(r.display) + '<br><b style="color:' + (r.ok ? 'var(--ok,#3ddc84)' : 'var(--bad,#ff5a5a)') + '">' + (r.ok ? 'CORE VERIFIED' : 'CORE NOT VERIFIED') + '</b>'; });
    }
    buildSettingsMenu(body, scBox);
    renderPerms();
  }

  /* ------------------------------------------------------------------ boot */
  var booted = false;
  function greeting() {
    var h = new Date().getHours();
    return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  }
  /* Start-up and wake-up lines: time of day, day of week and real system state, never the same line twice in a row */
  var GREET = {
    dawn: ['Good evening', 'Burning the midnight oil', 'Still up, I see', 'Working through the night'],
    morning: ['Good morning', 'Good morning', 'Rise and shine', 'A fine morning'],
    afternoon: ['Good afternoon', 'Good afternoon', 'Welcome back', 'Good to have you back'],
    evening: ['Good evening', 'Good evening', 'Welcome back', 'A pleasant evening'],
    night: ['Good evening', 'Late already', 'Good to see you', 'Welcome back']
  };
  var STATUS = ['All systems online.', 'All systems are online and ready.', 'Every system is running normally.', 'Core systems are online. I am at your disposal.',
    'Diagnostics complete. All systems nominal.', 'Systems check complete. Everything is in order.', 'I am online and fully operational.', 'All systems online. Standing by.',
    'Neural core is awake. Systems are green.', 'Power levels are steady and all systems are online.'];
  var ASK = ['How may I assist?', 'What shall we do today?', 'What do you need?', 'Where shall we begin?', 'I am ready when you are.', 'Shall we get to work?', 'At your service.', 'What is the plan?'];
  var DAYQ = { 1: ['A new week begins. Shall I look at your schedule?', 'Monday again. I shall try to make it painless.'], 5: ['It is Friday. Nearly there.', 'Friday at last. Let us finish strong.'],
    6: ['A weekend. Take it easy if you can.'], 0: ['A quiet Sunday. I am here if you need anything.'] };
  function pickNew(key, a) {
    var last = +store.get('gl_' + key) || -1, i = Math.floor(Math.random() * a.length), t = 0;
    while (i === last && t++ < 5) i = Math.floor(Math.random() * a.length);
    store.set('gl_' + key, String(i)); return a[i];
  }
  function greetLine(opts) {
    opts = opts || {};
    var d = new Date(), h = d.getHours(), band = h < 5 ? 'dawn' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 22 ? 'evening' : 'night';
    var nmv = addrName() || ((S.style || 'jarvis') === 'jarvis' ? 'sir' : ''), open = pickNew('o' + band, GREET[band]) + (nmv ? ', ' + nmv : '') + '.';
    var tail = opts.offline ? 'I am here, but there is no internet right now. Phone commands, time, battery and reminders still work.' : pickNew('s', STATUS);
    var extra = '';
    try {
      var sd = sysGet();
      if (typeof sd.batt === 'number' && sd.batt <= 20 && !sd.charging) extra = ' Battery is at ' + Math.round(sd.batt) + ' percent, so you may want a charger nearby.';
      else if (typeof sd.batt === 'number' && sd.batt >= 98 && sd.charging) extra = ' Battery is fully charged.';
    } catch (e) { /* ignore */ }
    if (!extra && !opts.offline && Math.random() < 0.45 && DAYQ[d.getDay()]) extra = ' ' + pick(DAYQ[d.getDay()]);
    if (!extra && !opts.offline) extra = ' ' + pickNew('a', ASK);
    return open + ' ' + tail + extra;
  }
  function finishBoot() {
    if (booted) return; booted = true;
    $('#boot').classList.add('out'); $('#app').classList.add('on');
    setTimeout(function () { Orb.resize(); }, 50); applyOrbStyle(S.orbStyle);

    watchPc();
    try { var shr = B && B.consumeShare ? B.consumeShare() : ''; if (shr) setTimeout(function () { shareToPc(shr); }, 1200); } catch (e) { /* ignore */ }
    try { if (B && B.notesSync) B.notesSync(JSON.stringify(notesGet())); } catch (e) { /* ignore */ }      // keeps the home-screen notes widget current
    var assist = '';
    try { assist = B ? B.consumeLaunchFlag() : ''; } catch (e) { /* ignore */ }

    if (!S.askedPerms && B) { S.askedPerms = true; store.set('settings', JSON.stringify(S)); setTimeout(function () { B.requestPermissions(); }, 900); }

    if (assist === 'emergency') { setTimeout(openEmergency, 600); return; }
    if (assist === 'monitor') { setTimeout(openMonitor, 500); return; }
    if (assist === 'notes' || assist === 'notesadd') { setTimeout(function () { openNotes(assist === 'notesadd'); }, 600); return; }
    if (assist === 'assist') { setTimeout(startListening, 700); return; }

    var linked = providerOrder().length > 0;
    var offline = (typeof navigator !== 'undefined' && navigator.onLine === false);
    var g = greetLine({ offline: offline });
    if (!linked && !offline) {
      g += ' To enable my AI core, open settings and add a free API key.';
      gearPulse(true);
    }
    addMsg('j', g);
    try {
      var nowT = Date.now();
      if (!S.firstRun) { S.firstRun = nowT; save(); }
      var age = nowT - (S.lastBackup || S.firstRun);
      if (age > 14 * 86400000 && nowT - (S.nudgedAt || 0) > 7 * 86400000 && (providerOrder().length || memGet().length || notesGet().length)) {
        S.nudgedAt = nowT; save();
        addMsg('act', 'Backup reminder: it has been a while. Open Settings › Backup & Restore to save your keys, notes and memory.', true);
      }
    } catch (e) { /* ignore */ }
    if (S.speak && B) { setState('speaking'); B.speak(cleanForSpeech(g), S.lang, S.rate, S.pitch); speakWatch = setTimeout(function () { if (state === 'speaking') setState('idle'); }, 12000); }
    setTimeout(proactive, 6500);
  }
  /* things Jarvis does on his own after start-up: the morning briefing (if switched on) and news from topics you watch */
  function proactive() {
    try {
      var today = new Date().toDateString();
      if (S.autoBrief && S.briefDay !== today && state === 'idle' && navigator.onLine !== false) { S.briefDay = today; save(); briefing(function (t) { respond(t); }); return; }
      if (window.JarvisAgents && navigator.onLine !== false && hasSearch() && agentsInit())
        window.JarvisAgents.checkStale(function (hits) {
          if (!hits.length) return;
          var t = 'You have fresh results on ' + hits.slice(0, 3).map(function (x) { return x.q + ' (' + x.n + ' new)'; }).join(', ') + ', ' + addrName() + '. Say \u201cmy watches\u201d to see them.';
          addMsg('j', t); logAdd('j', t);
        });
    } catch (e) { /* ignore */ }
  }

  function runBoot() {
    var log = $('#boot-log');
    var linked = providerOrder().length > 0;
    var p = perms();
    var lines = [
      ['BOOTING CORE SYSTEMS', 'ok', 'STARTED'],
      ['LOADING NEURAL INTERFACE', 'ok', 'READY'],
      ['VOICE MODULE', 'ok', 'READY'],
      ['PHONE CONTROL LINK', p.call && p.contacts ? 'ok' : 'wn', p.call && p.contacts ? 'ACTIVE' : 'LIMITED'],
      ['NETWORK', navigator.onLine === false ? 'wn' : 'ok', navigator.onLine === false ? 'OFFLINE' : 'ONLINE'],
      ['AI CORE', linked ? (navigator.onLine === false ? 'wn' : 'ok') : 'wn', linked ? (navigator.onLine === false ? 'WAITING FOR NET' : 'LINKED') : 'NO KEY']
    ];
    lines.forEach(function (l, i) {
      setTimeout(function () {
        if (booted) return;
        var d = el('div', '', '› ' + l[0] + ' … <span class="' + l[1] + '">' + l[2] + '</span>');
        log.appendChild(d);
      }, 400 + i * 380);
    });
    setTimeout(function () { if (!booted) { var d = el('div', 'fin', '› ALL SYSTEMS ONLINE'); log.appendChild(d); } }, 400 + lines.length * 380 + 80);
    setTimeout(finishBoot, 400 + lines.length * 380 + 800);
    $('#boot').addEventListener('click', finishBoot);
  }

  /* ------------------------------------------------------------------ wire up */
  function buildChips() {
    var I = function (n) { return (window.JarvisTools && window.JarvisTools.icon) ? window.JarvisTools.icon(n) + ' ' : ''; };
    var items = [[I('cmds') + 'Commands', '__cmds'], [I('tools') + 'Tools', '__tools'], [I('dash') + 'Dashboard', 'dashboard']];
    if (PC) items.push([I('graph') + 'System monitor', 'system monitor']); else items.push([I('alert') + 'Emergency', '__em', 0, 'em']);
    var host = $('#chips');
    items.forEach(function (it) {
      var b = el('button', 'qchip' + (it[3] === 'em' ? ' em' : ''), it[0]);
      b.addEventListener('click', function () {
        haptic();
        if (it[1] === '__cmds') openCmds();
        else if (it[1] === '__tools') openTools();
        else if (it[1] === '__em') openEmergency();
        else if (it[1]) handleUser(it[1], false);
        else { textEl.value = it[2]; growBox(); textEl.focus(); sendEl.classList.add('on'); }
      });
      host.appendChild(b);
    });
  }

  function init() {
    try { if (PC && S.clipOn && B && B.clip) B.clip('on'); } catch (e) { /* ignore */ }
    applyTheme(S.theme);
    initVoiceFirst();
    Orb.start($('#orb'));
    setState('idle');
    buildChips();
    updateProviderChip();
    if (!PC) { var ck0 = $('#clock'); if (ck0) ck0.style.display = 'none'; }      // the phone's own status bar already shows the time
    tickClock(); setInterval(tickClock, 20000);
    restoreHistory();
    setTimeout(sysSample, 1500);

    logEl.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a.lnk') : null;
      if (a) { e.preventDefault(); openLink(a.getAttribute('data-url')); }
    });
    micEl.addEventListener('click', function () {
      haptic();
      if (state === 'listening') { handsFreeSuspended = true; stopListening(); return; }
      if (state === 'speaking') { handsFreeSuspended = true; stopSpeakingNow(); return; }
      if (state === 'thinking') return;
      handsFreeSuspended = false; emptyListens = 0;
      startListening();
    });
    function submit() {
      var v = textEl.value.trim();
      if (!v) return;
      textEl.value = ''; growBox(); sendEl.classList.remove('on'); if (!PC) textEl.blur();      // PC: stay in the box so you can keep typing
      handsFreeSuspended = false;
      handleUser(v, false);
    }
    sendEl.addEventListener('click', submit);
    if (PC) {
      // like any desktop chat app: just start typing, no need to click the box first
      var typeBox = function () { try { if (!settingsOpen && !document.querySelector('.panel.open') && document.activeElement !== textEl && !String(window.getSelection && window.getSelection()).length) textEl.focus(); } catch (e) { /* ignore */ } };
      document.addEventListener('keydown', function (e) {
        if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
        var a = document.activeElement, tag = a && a.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (a && a.isContentEditable)) return;
        if (settingsOpen || document.querySelector('.panel.open')) return;
        if (e.key && (e.key.length === 1 || e.key === 'Backspace')) typeBox();      // the key itself then lands in the box
      }, true);
      window.addEventListener('focus', function () { setTimeout(typeBox, 60); });
      document.addEventListener('click', function (e) { if (!e.target.closest || !e.target.closest('input,textarea,select,button,a,.panel,#settings,.toast')) setTimeout(typeBox, 0); });
      setTimeout(typeBox, 900);
    }
    textEl.addEventListener('keydown', function (e) { if (e.key === 'Enter' && PC && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); } });       // PC: Enter sends, Shift+Enter is a new line. Phone: Enter is a new line, the arrow sends
    textEl.addEventListener('input', function () { sendEl.classList.toggle('on', !!textEl.value.trim()); growBox(); });
    textEl.addEventListener('focus', function () { setTimeout(scrollLog, 300); });
    $('#btn-settings').addEventListener('click', function () { haptic(); openSettings(); });
    $('#provider-chip').addEventListener('click', function () { openSettings(); if (showSettingsPage) showSettingsPage('AI CORE'); });     // straight to the AI providers
    $('#set-back').addEventListener('click', settingsBack);

    try { mentionSuggest(); } catch (e) { /* ignore */ }
    runBoot();
  }

  if (PC) setTimeout(function () { hudSet(S.pcHud !== false); }, 1200);
  if (PC) setTimeout(function () { try { B.detectSens(S.sens || 4); if (S.wake || S.clap) { B.clapSet(!!S.clap); B.wakeSet(!!S.wake); } } catch (e) { /* */ } }, 3500);
  window.__jarvisTest = { setState: setState, scriptLang: scriptLang, speakOpts: speakOpts, S: S, localIntent: localIntent, norm: norm, runTags: runTags, buildSystem: buildSystem, applyMood: applyMood, personaText: personaText, linkify: linkify, handleUser: handleUser, stateLog: function () { return stateLog; } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
// CRB-MARK 149941b3d1f7
