/* Jarvis life tools shared by phone and PC: expense log, shared to-do list, note merge, Pomodoro.
   Data stays on the device (and on the linked device when sync is on). No network, no AI calls. */
(function () {
  'use strict';
  var host = null;
  function jget(k, d) { try { var v = host.store.get(k); if (!v) return d; v = JSON.parse(v); return Array.isArray(d) && !Array.isArray(v) ? d : v; } catch (e) { return d; } }
  function jset(k, v) { try { host.store.set(k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function clip(t, n) { t = String(t == null ? '' : t).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) : t; }
  function num(n) { return Math.round(n * 100) / 100; }

  /* ------------------------------------------------------ expenses */
  function parseSpend(text) {
    var t = String(text || '').replace(/[,]/g, '').trim(), m;
    m = /^(?:i\s+)?(?:just\s+)?(?:spent|paid|bought|used)\s+(?:about\s+|around\s+)?(?:[$৳]\s*)?(\d+(?:\.\d+)?)\s*(?:taka|tk|bdt|৳|dollars?|usd|\$|rupees?|inr|euros?|eur)?\s*(?:on|for|at|in)?\s*(.*)$/i.exec(t)
      || /^(?:expense|spend|cost|add expense)\s+(?:[$৳]\s*)?(\d+(?:\.\d+)?)\s*(?:taka|tk|bdt|৳|dollars?|usd|\$)?\s*(?:on|for|at)?\s*(.*)$/i.exec(t)
      || /^(?:[$৳]\s*)?(\d+(?:\.\d+)?)\s*(?:taka|tk|bdt|৳|dollars?|usd|\$)?\s+(?:on|for)\s+(.+)$/i.exec(t);
    if (!m) return null;
    var amt = parseFloat(m[1]); if (!isFinite(amt) || amt <= 0 || amt > 1e9) return null;
    var label = clip(m[2].replace(/^(?:a|an|the|my)\s+/i, ''), 40) || 'other';
    return { amount: num(amt), label: label };
  }
  function addExpense(amount, label) {
    var l = jget('lfexp', []); l.push({ id: uid(), a: num(amount), l: clip(label, 40) || 'other', at: Date.now() });
    jset('lfexp', l.slice(-1000)); return l[l.length - 1];
  }
  function undoExpense() { var l = jget('lfexp', []), x = l.pop(); jset('lfexp', l); return x || null; }
  function startOf(period) {
    var d = new Date(); d.setHours(0, 0, 0, 0);
    if (period === 'week') { var wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); }
    else if (period === 'month') d.setDate(1);
    return d.getTime();
  }
  function expenseSummary(period) {
    period = /week|month|today/.test(period || '') ? period.match(/week|month|today/)[0] : 'week';
    var from = startOf(period === 'today' ? 'today' : period), l = jget('lfexp', []).filter(function (x) { return x && x.at >= from; }), tot = 0, by = {};
    l.forEach(function (x) { tot += x.a; var k = String(x.l).split(' ')[0].toLowerCase(); by[k] = (by[k] || 0) + x.a; });
    var top = Object.keys(by).sort(function (a, b) { return by[b] - by[a]; }).slice(0, 3);
    var label = period === 'today' ? 'today' : 'this ' + period;
    if (!l.length) return { period: period, total: 0, count: 0, text: 'You have logged nothing ' + label + '.' };
    return { period: period, total: num(tot), count: l.length, text: 'You spent ' + num(tot) + ' ' + label + ' over ' + l.length + ' item' + (l.length === 1 ? '' : 's') + '. Most on ' + top.map(function (k) { return k + ' (' + num(by[k]) + ')'; }).join(', ') + '.' };
  }
  function expenseList(n) { return jget('lfexp', []).slice(-(n || 8)).reverse(); }

  /* ------------------------------------------------------ to-do list (syncs by id, newest edit wins, deletes are kept as markers) */
  function todos() { return jget('lftodo', []).filter(function (x) { return x && !x.del; }); }
  function addTodo(text) { var l = jget('lftodo', []); text = clip(text, 120); if (!text) return null; var x = { id: uid(), t: text, done: 0, del: 0, at: Date.now() }; l.push(x); jset('lftodo', l.slice(-200)); return x; }
  function pick(ref) {
    var live = todos(), n = parseInt(ref, 10);
    if (n >= 1 && n <= live.length && String(n) === String(ref).trim()) return live[n - 1];
    ref = String(ref || '').toLowerCase().trim(); if (!ref) return null;
    for (var i = 0; i < live.length; i++) if (live[i].t.toLowerCase().indexOf(ref) >= 0) return live[i];
    return null;
  }
  function touch(id, fn) { var l = jget('lftodo', []), x = null; l.forEach(function (y) { if (y.id === id) { fn(y); y.at = Date.now(); x = y; } }); jset('lftodo', l); return x; }
  function doneTodo(ref) { var x = pick(ref); return x ? touch(x.id, function (y) { y.done = y.done ? 0 : 1; }) : null; }
  function delTodo(ref) { var x = pick(ref); return x ? touch(x.id, function (y) { y.del = 1; }) : null; }
  function clearDone() { var l = jget('lftodo', []), n = 0; l.forEach(function (y) { if (y.done && !y.del) { y.del = 1; y.at = Date.now(); n++; } }); jset('lftodo', l); return n; }
  function mergeTodos(remote) {
    if (!Array.isArray(remote)) return 0;
    var l = jget('lftodo', []), by = {}, ch = 0; l.forEach(function (x) { by[x.id] = x; });
    remote.slice(0, 300).forEach(function (r) {
      if (!r || typeof r.id !== 'string' || typeof r.t !== 'string') return;
      var x = by[r.id], c = { id: r.id.slice(0, 20), t: clip(r.t, 120), done: r.done ? 1 : 0, del: r.del ? 1 : 0, at: +r.at || 0 };
      if (!x) { l.push(c); by[c.id] = c; ch++; } else if (c.at > x.at) { x.t = c.t; x.done = c.done; x.del = c.del; x.at = c.at; ch++; }
    });
    if (ch) jset('lftodo', l.slice(-300)); return ch;
  }
  function mergeNotes(remote) {
    if (!Array.isArray(remote)) return 0;
    var mine = jget('notes', []), have = {}, add = 0; mine.forEach(function (n) { have[String(n).trim()] = 1; });
    remote.slice(0, 100).forEach(function (n) { n = clip(n, 500); if (n && !have[n]) { mine.push(n); have[n] = 1; add++; } });
    if (add) { jset('notes', mine.slice(-100)); } return add;
  }
  function syncPayload() { return JSON.stringify({ todos: jget('lftodo', []).slice(-200), notes: jget('notes', []).slice(-100), t: Date.now() }); }
  function applySync(json) {
    var o; try { o = JSON.parse(json); } catch (e) { return { todos: 0, notes: 0 }; }
    return { todos: mergeTodos(o.todos), notes: mergeNotes(o.notes) };
  }

  /* ------------------------------------------------------ Pomodoro */
  var P = { phase: '', endAt: 0, work: 25, brk: 5, round: 0, timer: 0 };
  function pSave() { jset('lfpomo', { phase: P.phase, endAt: P.endAt, work: P.work, brk: P.brk, round: P.round }); }
  function pArm() {
    clearTimeout(P.timer);
    if (!P.phase) return;
    var ms = Math.max(500, P.endAt - Date.now());
    P.timer = setTimeout(pNext, Math.min(ms, 2147000000));
  }
  function pNext() {
    if (!P.phase) return;
    if (P.phase === 'work') {
      P.round++; P.phase = 'break'; P.endAt = Date.now() + P.brk * 60000;
      host.say('Focus round ' + P.round + ' complete. Take a ' + P.brk + ' minute break.');
    } else {
      P.phase = 'work'; P.endAt = Date.now() + P.work * 60000;
      host.say('Break over. Round ' + (P.round + 1) + ' begins, ' + P.work + ' minutes.');
    }
    pSave(); pArm(); if (host.onPhase) host.onPhase(pStatus());
  }
  function pStart(work, brk) {
    P.work = Math.min(120, Math.max(1, Math.round(work) || 25)); P.brk = Math.min(60, Math.max(1, Math.round(brk) || 5));
    P.phase = 'work'; P.round = 0; P.endAt = Date.now() + P.work * 60000; pSave(); pArm(); if (host.onPhase) host.onPhase(pStatus());
    return pStatus();
  }
  function pStop() { var r = P.round; clearTimeout(P.timer); P.phase = ''; P.endAt = 0; pSave(); if (host.onPhase) host.onPhase(pStatus()); return r; }
  function pStatus() { return { phase: P.phase, left: P.phase ? Math.max(0, P.endAt - Date.now()) : 0, round: P.round, work: P.work, brk: P.brk }; }
  function pRestore() { var s = jget('lfpomo', null); if (s && s.phase && s.endAt > Date.now()) { P.phase = s.phase; P.endAt = s.endAt; P.work = s.work || 25; P.brk = s.brk || 5; P.round = s.round || 0; pArm(); } }
  function fmt(ms) { var s = Math.ceil(ms / 1000), m = Math.floor(s / 60); return m + ':' + ('0' + (s % 60)).slice(-2); }

  window.JarvisLife = {
    init: function (h) { host = h; pRestore(); },
    parseSpend: parseSpend, addExpense: addExpense, undoExpense: undoExpense, expenseSummary: expenseSummary, expenseList: expenseList,
    todos: todos, addTodo: addTodo, doneTodo: doneTodo, delTodo: delTodo, clearDone: clearDone, syncPayload: syncPayload, applySync: applySync,
    pomoStart: pStart, pomoStop: pStop, pomo: pStatus, fmt: fmt
  };
})();
// CRB-MARK d60e6529d08f
