/* Jarvis Agents: research, skills, watch and insights. Shared by the phone and the PC.
   Ideas adapted from OpenJarvis (deep research agent, agent skills, monitor agent, local traces), rebuilt small for Jarvis.
   host = { PC, makePanel, toast, copy, store, ask(system,textOrMessages,cb), search(q,cb), online(), style(), name(), speak(t), stopSpeak(), openLink(u) } */
(function () {
  'use strict';
  var tabHist = [], host = null, panel = null, tab = 'research', body = null, tabsEl = null, busy = false, abort = false;

  function h(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function btn(label, fn, cls) { var b = h('button', 'btn' + (cls ? ' ' + cls : ''), label); b.addEventListener('click', fn); return b; }
  function fld(label, input) { var l = h('label', 'fld'); l.appendChild(h('span', '', label)); l.appendChild(input); return l; }
  function jget(k, d) { try { var v = host.store.get(k); if (!v) return d; v = JSON.parse(v); return (Array.isArray(d) && !Array.isArray(v)) ? d : v; } catch (e) { return d; } }
  function jset(k, v) { try { host.store.set(k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function clip(s, n) { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function ago(ts) {
    if (!ts) return 'never'; var m = Math.round((Date.now() - ts) / 60000);
    return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago';
  }
  function note(txt, cls) { return h('p', 'ag-note' + (cls ? ' ' + cls : ''), txt); }

  /* ------------------------------------------------ traces (local, no network): what the AI calls cost in time and reliability */
  var traces = null, traceTimer = 0;
  function loadTraces() { if (!traces) traces = host ? jget('agtrace', []) : []; return traces; }
  function trace(rec) {
    try {
      if (!host) return;
      loadTraces().push({ t: Date.now(), p: String(rec.p || 'ai').slice(0, 24), ms: Math.round(rec.ms || 0), ok: !!rec.ok, c: Math.round(rec.c || 0), e: rec.e ? clip(rec.e, 60) : '' });
      if (traces.length > 300) traces.splice(0, traces.length - 300);
      clearTimeout(traceTimer); traceTimer = setTimeout(function () { jset('agtrace', traces); }, 2500);
    } catch (e) { /* tracing must never break chat */ }
  }

  /* ------------------------------------------------ run helpers */
  function askP(system, text) { return new Promise(function (res) { host.ask(system, text, function (r) { res(r || { ok: false, error: 'failed' }); }); }); }
  function searchP(q) { return new Promise(function (res) { try { host.search(q, function (r) { res(r || { ok: false }); }); } catch (e) { res({ ok: false, error: String(e && e.message || e) }); } }); }
  function aiReady() { return host.online() !== false; }
  function sys(extra) { return 'You are Jarvis.\n' + (host.style() || '') + '\n' + extra; }

  /* ------------------------------------------------ RESEARCH */
  var report = null;
  function parseQueries(text, n, topic) {
    var out = [];
    try { var m = /\[[\s\S]*\]/.exec(text || ''); if (m) JSON.parse(m[0]).forEach(function (q) { q = clip(q, 90); if (q && out.indexOf(q) < 0) out.push(q); }); } catch (e) { /* use fallback */ }
    if (!out.length) out = [topic, topic + ' explained', topic + ' latest news', topic + ' pros and cons', topic + ' facts'];
    return out.slice(0, n);
  }
  function buildResearch(wrap) {
    var past = jget('agreports', []);
    var inp = h('input'); inp.type = 'text'; inp.placeholder = 'Ask anything worth researching'; inp.autocomplete = 'off';
    var depth = h('select'); [['1', 'Quick: 1 search'], ['3', 'Standard: 3 searches'], ['5', 'Deep: 5 searches']].forEach(function (o) { var op = h('option', '', o[1]); op.value = o[0]; depth.appendChild(op); }); depth.value = '3';
    var steps = h('ol', 'ag-steps'), out = h('div', 'ag-out');
    var go = btn('START RESEARCH', function () { run(inp.value, +depth.value); }, 'primary');
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') go.click(); });
    wrap.appendChild(note('Jarvis plans the questions, searches the web, reads the results and writes a short brief with numbered sources. It uses 2 AI calls and a few web searches.'));
    var card = h('div', 'card ag-card'); card.appendChild(fld('TOPIC', inp)); card.appendChild(fld('DEPTH', depth));
    var row = h('div', 'ag-row'); row.appendChild(go); row.appendChild(btn('STOP', function () { abort = true; }, 'ghost')); card.appendChild(row);
    wrap.appendChild(card); wrap.appendChild(steps); wrap.appendChild(out);
    if (report) show(report);
    else if (past.length) {
      wrap.appendChild(h('h4', 'ag-h', 'PAST REPORTS'));
      past.slice().reverse().forEach(function (r) {
        var b = h('button', 'sitem ag-past'); b.appendChild(h('b', '', clip(r.topic, 60))); b.appendChild(h('small', '', ago(r.at) + ' · ' + r.sources.length + ' sources')); b.appendChild(h('i', 'ag-chev'));
        b.addEventListener('click', function () { report = r; renderTab(); }); wrap.appendChild(b);
      });
    }
    function step(txt) { var li = h('li', '', txt); steps.appendChild(li); return li; }
    function done(li, okk, txt) { li.className = okk ? 'ok' : 'bad'; if (txt) li.textContent = txt; }
    function fillCited(box, text, r) {
      String(text || '').split(/\n{1,}/).forEach(function (para) {
        if (!para.trim()) return; var p = h('p', 'ag-p'), re = /\[(\d{1,2})\]/g, last = 0, m;
        while ((m = re.exec(para))) {
          p.appendChild(document.createTextNode(para.slice(last, m.index)));
          (function (n) { var c = h('button', 'ag-cite', String(n)); c.setAttribute('aria-label', 'Source ' + n); c.addEventListener('click', function () { var s = r.sources[n - 1]; if (s && s.link) host.openLink(s.link); }); p.appendChild(c); })(+m[1]);
          last = re.lastIndex;
        }
        p.appendChild(document.createTextNode(para.slice(last))); box.appendChild(p);
      });
    }
    function show(r) {
      out.innerHTML = '';
      var card2 = h('div', 'card ag-report');
      card2.appendChild(h('h4', 'ag-h', 'BRIEF: ' + clip(r.topic, 70).toUpperCase()));
      fillCited(card2, r.text, r);
      var act = h('div', 'ag-row');
      act.appendChild(btn('COPY', function () { host.copy(r.text + '\n\nSources:\n' + r.sources.map(function (s, i) { return (i + 1) + '. ' + s.title + (s.link ? ' ' + s.link : ''); }).join('\n')); host.toast('Copied', 1200); }));
      var ra = btn('READ ALOUD', function () {
        if (host.speaking && host.speaking()) { host.stopSpeak(); ra.textContent = 'READ ALOUD'; clearInterval(ra._w); return; }
        host.speak(r.text.replace(/\[\d+\]/g, '')); ra.textContent = 'STOP READING'; clearInterval(ra._w);
        var n0 = 0; ra._w = setInterval(function () { n0++; if (!ra.isConnected || (n0 > 3 && !(host.speaking && host.speaking()))) { clearInterval(ra._w); ra.textContent = 'READ ALOUD'; } }, 500);
      });
      act.appendChild(ra);
      act.appendChild(btn('NEW', function () { report = null; renderTab(); }, 'ghost'));
      card2.appendChild(act); out.appendChild(card2);
      var sc = h('div', 'card ag-sources'); sc.appendChild(h('h4', 'ag-h', 'SOURCES'));
      r.sources.forEach(function (s, i) {
        var a = h('button', 'ag-src'); a.appendChild(h('i', '', String(i + 1))); var t = h('span'); t.appendChild(h('b', '', clip(s.title, 80))); t.appendChild(h('small', '', clip(s.link ? s.link.replace(/^https?:\/\/(www\.)?/, '') : s.snippet, 70))); a.appendChild(t);
        a.addEventListener('click', function () { if (s.link) host.openLink(s.link); }); sc.appendChild(a);
      });
      out.appendChild(sc);
      var fq = h('input'); fq.type = 'text'; fq.placeholder = 'Ask a follow-up about this brief'; fq.autocomplete = 'off';
      var fa = h('div', 'ag-fa'), fc = h('div', 'card ag-card'), fgo = btn('ASK', function () {
        var q = clip(fq.value, 200); if (!q) return; if (!aiReady()) { host.toast('Follow-ups need an internet connection and an AI key.', 2600); return; }
        fgo.disabled = true; fa.textContent = 'Thinking\u2026';
        var list = r.sources.map(function (s2, i2) { return '[' + (i2 + 1) + '] ' + s2.title + ': ' + s2.snippet; }).join('\n');
        askP(sys('Answer the follow-up question using ONLY the numbered sources and the earlier brief. Cite like [1]. If the sources do not say, answer that they do not. Under 120 words.'), 'Topic: ' + r.topic + '\nEarlier brief: ' + r.text + '\n\nSources:\n' + list + '\n\nQuestion: ' + q).then(function (a) {
          fgo.disabled = false; fa.innerHTML = ''; if (!a.ok) { fa.appendChild(note('That did not work: ' + clip(a.error, 60), 'bad')); return; } fillCited(fa, a.text, r);
        });
      }, 'primary');
      fq.addEventListener('keydown', function (e) { if (e.key === 'Enter') fgo.click(); });
      fc.appendChild(h('h4', 'ag-h', 'FOLLOW-UP')); fc.appendChild(fld('QUESTION', fq)); var fr = h('div', 'ag-row'); fr.appendChild(fgo); fc.appendChild(fr); fc.appendChild(fa); out.appendChild(fc);
    }
    function run(topic, n) {
      topic = clip(topic, 160); if (!topic) { host.toast('Type a topic first.', 1800); return; }
      if (busy) { host.toast('Jarvis is already researching.', 1800); return; }
      busy = true; abort = false; report = null; steps.innerHTML = ''; out.innerHTML = ''; go.disabled = true;
      var li = step('Planning the questions…'), src = [], seen = {};
      (n > 1 && aiReady() ? askP(sys('Return ONLY a JSON array of ' + n + ' short, different web search queries that together research the topic. No other text.'), topic) : Promise.resolve({ ok: false }))
        .then(function (r) {
          var qs = n > 1 ? parseQueries(r.ok ? r.text : '', n, topic) : [topic];
          done(li, true, 'Planned ' + qs.length + ' search' + (qs.length > 1 ? 'es' : ''));
          var chain = Promise.resolve();
          qs.forEach(function (q, i) {
            chain = chain.then(function () {
              if (abort) return;
              var s = step('Searching: ' + clip(q, 50) + '…');
              return searchP(q).then(function (d) {
                var items = d.ok && d.data ? d.data : [];
                items.slice(0, 6).forEach(function (it) {
                  var k = it.link || it.title; if (!k || seen[k]) return; seen[k] = 1;
                  src.push({ title: clip(it.title, 120), snippet: clip(it.snippet, 260), link: it.link || '' });
                });
                done(s, !!items.length, items.length ? 'Found ' + items.length + ' results: ' + clip(q, 40) : 'No results: ' + clip(q, 40) + (d.error ? ' (' + clip(d.error, 40) + ')' : ''));
              });
            });
          });
          return chain;
        }).then(function () {
          if (abort) { step('Stopped.'); return; }
          if (!src.length) { done(step('Reading'), false, 'No sources found. Check your internet and the web search settings in Services.'); return; }
          src = src.slice(0, 14);
          var wr = step('Writing the brief…');
          var list = src.map(function (s, i) { return '[' + (i + 1) + '] ' + s.title + ': ' + s.snippet; }).join('\n');
          var system = sys('Write a research brief on the topic using ONLY the numbered sources. Rules: 120 to 220 words, short paragraphs, cite sources inline like [1] or [2][3], say plainly what is uncertain or conflicting, never invent facts or numbers, no preamble, no source list at the end. Today is ' + new Date().toDateString() + '.');
          return (aiReady() ? askP(system, 'Topic: ' + topic + '\n\nSources:\n' + list) : Promise.resolve({ ok: false, error: 'offline' })).then(function (a) {
            var text = a.ok && a.text ? a.text : 'The AI could not write the brief' + (a.error ? ' (' + clip(a.error, 50) + ')' : '') + '. Here are the sources it found: ' + src.map(function (s, i) { return s.title + ' [' + (i + 1) + ']'; }).join('; ') + '.';
            done(wr, !!(a.ok), a.ok ? 'Brief ready' : 'AI unavailable: sources only');
            report = { topic: topic, text: text, sources: src, at: Date.now() };
            if (a.ok) { var p2 = jget('agreports', []); p2.push(report); jset('agreports', p2.slice(-10)); }
            show(report);
          });
        }).catch(function (e) { step('Something went wrong: ' + clip(e && e.message || e, 60)).className = 'bad'; })
        .then(function () { busy = false; go.disabled = false; });
    }
    wrap._run = function (t, n) { inp.value = t; run(t, n || 3); };
  }

  /* headless research for the chat: same steps as the page, no UI. cb({ok, report, error}) */
  function researchQuick(topic, n, cb) {
    topic = clip(topic, 160);
    if (!host) { cb({ ok: false, error: 'Agents are not available.' }); return; }
    if (!topic) { cb({ ok: false, error: 'No topic.' }); return; }
    if (busy) { cb({ ok: false, error: 'Jarvis is already researching.' }); return; }
    busy = true; abort = false; n = n || 3;
    var src = [], seen = {};
    (n > 1 && aiReady() ? askP(sys('Return ONLY a JSON array of ' + n + ' short, different web search queries that together research the topic. No other text.'), topic) : Promise.resolve({ ok: false }))
      .then(function (r) {
        var qs = n > 1 ? parseQueries(r.ok ? r.text : '', n, topic) : [topic], chain = Promise.resolve();
        qs.forEach(function (q) {
          chain = chain.then(function () {
            return searchP(q).then(function (d) {
              (d.ok && d.data ? d.data : []).slice(0, 6).forEach(function (it) {
                var k = it.link || it.title; if (!k || seen[k]) return; seen[k] = 1;
                src.push({ title: clip(it.title, 120), snippet: clip(it.snippet, 260), link: it.link || '' });
              });
            });
          });
        });
        return chain;
      }).then(function () {
        if (!src.length) { busy = false; cb({ ok: false, error: 'No sources found. Check your internet and the web search settings in Services.' }); return; }
        src = src.slice(0, 14);
        var list = src.map(function (s, i) { return '[' + (i + 1) + '] ' + s.title + ': ' + s.snippet; }).join('\n');
        var system = sys('Write a research brief on the topic using ONLY the numbered sources. Rules: 90 to 160 words, short paragraphs, cite sources inline like [1] or [2][3], say plainly what is uncertain or conflicting, never invent facts or numbers, no preamble, no source list at the end. Today is ' + new Date().toDateString() + '.');
        return (aiReady() ? askP(system, 'Topic: ' + topic + '\n\nSources:\n' + list) : Promise.resolve({ ok: false, error: 'offline' })).then(function (a) {
          busy = false;
          if (!a.ok || !a.text) { cb({ ok: false, error: 'The AI could not write the brief' + (a.error ? ' (' + clip(a.error, 50) + ')' : '') + '.' }); return; }
          var rep = { topic: topic, text: a.text, sources: src, at: Date.now() };
          var p2 = jget('agreports', []); p2.push(rep); jset('agreports', p2.slice(-10));
          cb({ ok: true, report: rep });
        });
      }).catch(function (e) { busy = false; cb({ ok: false, error: clip(e && e.message || e, 80) }); });
  }
  /* plain-text answers for the chat (no page) */
  function summary(which) {
    if (!host) return 'Agents are not available.';
    if (which === 'skills') { var l = allSkills(); return 'You have ' + l.length + ' skills: ' + l.map(function (k) { return k.name; }).join(', ') + '. Say hash and a skill name, then your text, to use one.'; }
    if (which === 'watch') {
      var w = jget('agwatch', []); if (!w.length) return 'You are not watching anything yet. Say hash watch and a topic to start.';
      return 'You are watching ' + w.length + ' topic' + (w.length === 1 ? '' : 's') + ': ' + w.map(function (x) { return x.q + (x.fresh ? ' (' + x.fresh + ' new)' : ''); }).join(', ') + '.';
    }
    if (which === 'insights') return health() || 'No AI calls recorded yet.';
    var p = jget('agreports', []); return p.length ? 'Your last research was ' + p[p.length - 1].topic + '. Ask me to research anything else.' : 'Say hash research and a topic and I will brief you with sources.';
  }
  function openReport(r) {
    if (!host) return; report = r || null; tab = 'research'; skillView = null; tabHist = [];
    renderTab(); panel.open();
  }

  /* ------------------------------------------------ SKILLS */
  var BUILT = [
    { id: 'b-sum', name: 'Summarize', prompt: 'Summarize the text in at most five short bullet points. Keep every key fact and number.' },
    { id: 'b-eli', name: 'Explain simply', prompt: 'Explain the text in plain words a twelve-year-old would understand. Use a short example if it helps.' },
    { id: 'b-pol', name: 'Polish my writing', prompt: 'Rewrite the text so it is clear, correct and natural. Keep the meaning and the language. Return only the rewritten text.' },
    { id: 'b-act', name: 'Find the to-dos', prompt: 'Extract every task, deadline and decision from the text as a short checklist. If there are none, say so.' },
    { id: 'b-mail', name: 'Draft an email', prompt: 'Turn the notes into a short, polite email with a subject line. Return only the email.' },
    { id: 'b-bn', name: 'Translate to Bangla', prompt: 'Translate the text into natural Bangla. Return only the translation.' }
  ];
  function allSkills() { return BUILT.concat(jget('agskills', []).filter(function (k) { return k && typeof k.name === 'string'; })); }
  function findSkill(name) {
    var n = String(name || '').toLowerCase().replace(/[^a-z0-9ঀ-৿ ]/g, '').trim(), list = allSkills(), i;
    for (i = 0; i < list.length; i++) if (list[i].name.toLowerCase().replace(/[^a-z0-9ঀ-৿ ]/g, '').trim() === n) return list[i];
    for (i = 0; i < list.length; i++) if (n.length > 2 && list[i].name.toLowerCase().indexOf(n) >= 0) return list[i];
    return null;
  }
  var SKILL_ALIAS = { summarize: 'b-sum', summarise: 'b-sum', summary: 'b-sum', sum: 'b-sum', tldr: 'b-sum', simple: 'b-eli', simplify: 'b-eli', explain: 'b-eli', eli5: 'b-eli',
    polish: 'b-pol', rewrite: 'b-pol', fix: 'b-pol', improve: 'b-pol', todo: 'b-act', todos: 'b-act', tasks: 'b-act', actions: 'b-act', email: 'b-mail', mail: 'b-mail', draft: 'b-mail',
    bangla: 'b-bn', bengali: 'b-bn', bn: 'b-bn', translate: 'b-bn' };
  function resolveSkill(word) {
    var w = String(word || '').toLowerCase().replace(/[^a-z0-9\u0980-\u09ff]/g, ''), id = SKILL_ALIAS[w], list = allSkills(), i;
    if (id) for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return w ? findSkill(w) : null;
  }
  function addWatch(q) {
    q = clip(q, 90); if (!q) return { ok: false, msg: 'Tell me what to watch.' };
    var list = jget('agwatch', []);
    if (list.some(function (w) { return w.q.toLowerCase() === q.toLowerCase(); })) return { ok: true, msg: 'I am already watching ' + q + '.' };
    if (list.length >= 8) return { ok: false, msg: 'My watch list is full. Remove one first.' };
    var w = { id: uid(), q: q, at: 0, seen: [], last: [] }; list.push(w); jset('agwatch', list);
    checkWatch(w).then(function () { jset('agwatch', list); }); return { ok: true, msg: 'I am now watching ' + q + '. I will flag anything new when you open Agents.' };
  }
  function runSkill(skill, text, cb) {
    var t0 = Date.now();
    host.ask(sys('SKILL "' + skill.name + '": ' + skill.prompt + ' Do exactly this to the user\'s text and nothing else.'), String(text).slice(0, 6000), function (r) { cb(r, Date.now() - t0); });
  }
  var skillView = null;
  function buildSkills(wrap) {
    var custom = jget('agskills', []);
    if (skillView) { buildSkillRun(wrap, skillView); return; }
    wrap.appendChild(note('A skill is a saved instruction. Pick one, paste your text and Jarvis applies it. In chat you can also say “skill summarize: your text”.'));
    allSkills().forEach(function (s) {
      var b = h('button', 'sitem'); b.appendChild(h('span', 'st')); var st = b.firstChild; st.appendChild(h('b', '', s.name)); st.appendChild(h('small', '', clip(s.prompt, 80)));
      b.appendChild(h('span', 'chev', '›')); b.addEventListener('click', function () { skillView = s; renderTab(); }); wrap.appendChild(b);
    });
    wrap.appendChild(h('h4', 'ag-h', 'MAKE YOUR OWN'));
    var nm = h('input'); nm.type = 'text'; nm.placeholder = 'Name, for example Study notes'; nm.maxLength = 40;
    var pr = h('textarea'); pr.placeholder = 'What should Jarvis do with the text you give it?'; pr.style.minHeight = '90px';
    var card = h('div', 'card ag-card'); card.appendChild(fld('NAME', nm)); card.appendChild(fld('INSTRUCTION', pr));
    var row = h('div', 'ag-row');
    row.appendChild(btn('SAVE SKILL', function () {
      var n = nm.value.trim(), p = pr.value.trim(); if (!n || !p) { host.toast('Give it a name and an instruction.', 2000); return; }
      if (custom.length >= 30) { host.toast('Limit reached: delete a skill first.', 2200); return; }
      var cs = jget('agskills', []).filter(function (x) { return x.name.toLowerCase() !== n.toLowerCase(); }); cs.push({ id: uid(), name: clip(n, 40), prompt: clip(p, 600) }); jset('agskills', cs); renderTab();
    }, 'primary'));
    row.appendChild(btn('COPY ALL', function () { host.copy(JSON.stringify(jget('agskills', []))); host.toast('Skills copied', 1400); }, 'ghost'));
    row.appendChild(btn('IMPORT', function () {
      var t = ''; try { if (navigator.clipboard && navigator.clipboard.readText) { navigator.clipboard.readText().then(imp, function () { host.toast('Allow clipboard access to import.', 2400); }); return; } } catch (e) { /* fallthrough */ }
      imp(t);
      function imp(txt) {
        var fm = /^\s*---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/.exec(String(txt || ''));
        if (fm) { /* agentskills.io style SKILL.md: name + description in the header, instructions below */
          var nm2 = /^name:\s*(.+)$/mi.exec(fm[1]), ds = /^description:\s*(.+)$/mi.exec(fm[1]), cs2 = jget('agskills', []);
          if (nm2 && cs2.length < 30) { cs2.push({ id: uid(), name: clip(nm2[1].replace(/["']/g, '').trim(), 40), prompt: clip(((ds ? ds[1].trim() + '. ' : '') + fm[2].trim()).replace(/\s+/g, ' '), 600) }); jset('agskills', cs2); host.toast('1 skill imported from SKILL.md', 2200); renderTab(); return; }
        }
        try { var arr = JSON.parse(txt), cs = jget('agskills', []), n = 0;
          arr.forEach(function (x) { if (x && x.name && x.prompt && cs.length < 30 && !cs.some(function (c) { return c.name.toLowerCase() === String(x.name).toLowerCase(); })) { cs.push({ id: uid(), name: clip(x.name, 40), prompt: clip(x.prompt, 600) }); n++; } });
          jset('agskills', cs); host.toast(n + ' skill' + (n === 1 ? '' : 's') + ' imported', 2000); renderTab();
        } catch (e) { host.toast('Copy your skills or a SKILL.md first, then tap Import.', 2800); }
      }
    }, 'ghost'));
    card.appendChild(row); wrap.appendChild(card);
  }
  function buildSkillRun(wrap, s) {
    var inp = h('textarea'); inp.placeholder = 'Paste or type your text here'; inp.style.minHeight = '130px';
    var out = h('div', 'card ag-report'); out.style.display = 'none';
    var top = h('div', 'ag-row'); top.appendChild(btn('‹ ALL SKILLS', function () { skillView = null; renderTab(); }, 'ghost'));
    wrap.appendChild(top); wrap.appendChild(h('h4', 'ag-h', s.name.toUpperCase())); wrap.appendChild(note(s.prompt));
    var card = h('div', 'card ag-card'); card.appendChild(fld('YOUR TEXT', inp));
    var row = h('div', 'ag-row'), go = btn('RUN SKILL', function () {
      if (!inp.value.trim()) { host.toast('Add some text first.', 1800); return; }
      if (!aiReady()) { host.toast('Skills need an internet connection and an AI key.', 2600); return; }
      go.disabled = true; out.style.display = ''; out.textContent = 'Working…';
      runSkill(s, inp.value, function (r) {
        go.disabled = false; out.innerHTML = '';
        if (!r.ok) { out.appendChild(note('That did not work: ' + clip(r.error, 80) + '. Check your AI key in AI CORE.', 'bad')); return; }
        var p = h('p', 'ag-p'); p.style.whiteSpace = 'pre-wrap'; p.textContent = r.text; out.appendChild(p);
        var a = h('div', 'ag-row'); a.appendChild(btn('COPY', function () { host.copy(r.text); host.toast('Copied', 1200); })); a.appendChild(btn('READ ALOUD', function () { host.speak(r.text); })); out.appendChild(a);
      });
    }, 'primary');
    row.appendChild(go); card.appendChild(row); wrap.appendChild(card); wrap.appendChild(out);
    if (!s.id || s.id.indexOf('b-') !== 0) wrap.appendChild(btn('DELETE THIS SKILL', function () { jset('agskills', jget('agskills', []).filter(function (x) { return x.id !== s.id; })); skillView = null; renderTab(); }, 'danger'));
  }

  /* ------------------------------------------------ WATCH (no AI tokens: only web search and a comparison) */
  function keyOf(it) { return String(it.link || it.title || '').toLowerCase().slice(0, 200); }
  function checkWatch(w) {
    return searchP(w.q).then(function (d) {
      if (!d.ok || !d.data) { w.err = clip(d.error || 'No answer from the web search', 60); return w; }
      w.err = ''; var items = d.data.slice(0, 8), first = !w.seen || !w.seen.length, seen = w.seen || [], fresh = 0;
      w.last = items.map(function (it) { var k = keyOf(it), isNew = !first && seen.indexOf(k) < 0; if (isNew) fresh++; return { t: clip(it.title, 110), l: it.link || '', n: isNew }; });
      w.seen = seen.concat(items.map(keyOf).filter(function (k) { return seen.indexOf(k) < 0; })).slice(-120);
      w.at = Date.now(); w.fresh = fresh; return w;
    });
  }
  function buildWatch(wrap) {
    var list = jget('agwatch', []);
    wrap.appendChild(note('Jarvis re-checks your topics and flags results you have not seen before. It uses no AI tokens. Checks run while Jarvis is open and when you open this page.'));
    var inp = h('input'); inp.type = 'text'; inp.placeholder = 'A topic to keep an eye on'; inp.autocomplete = 'off'; inp.maxLength = 90;
    var card = h('div', 'card ag-card'); card.appendChild(fld('TOPIC', inp));
    var row = h('div', 'ag-row');
    row.appendChild(btn('ADD TO WATCH', function () {
      var q = inp.value.trim(); if (!q) { host.toast('Type a topic first.', 1800); return; }
      if (list.length >= 8) { host.toast('Limit reached: remove one first.', 2200); return; }
      list.push({ id: uid(), q: q, at: 0, seen: [], last: [] }); jset('agwatch', list); renderTab(); checkAll(true);
    }, 'primary'));
    row.appendChild(btn('CHECK ALL', function () { checkAll(false); }, 'ghost')); card.appendChild(row); wrap.appendChild(card);
    if (!list.length) wrap.appendChild(note('Nothing is being watched yet. Try “AI news” or a team, product or place you follow.'));
    list.forEach(function (w) {
      var c = h('div', 'card ag-watch'), head = h('div', 'ag-wh'); head.appendChild(h('b', '', w.q));
      var tag = h('span', 'ag-tag' + (w.fresh ? ' hot' : ''), w.err ? 'ERROR' : w.fresh ? w.fresh + ' NEW' : w.at ? 'UP TO DATE' : 'NOT CHECKED'); head.appendChild(tag); c.appendChild(head);
      c.appendChild(h('small', 'ag-sub', w.err ? w.err : 'Checked ' + ago(w.at)));
      (w.last || []).slice(0, 4).forEach(function (it) { var a = h('button', 'ag-item' + (it.n ? ' new' : ''), it.t); a.addEventListener('click', function () { if (it.l) host.openLink(it.l); }); c.appendChild(a); });
      var r = h('div', 'ag-row');
      r.appendChild(btn('CHECK', function () { w.fresh = 0; checkWatch(w).then(function () { jset('agwatch', list); renderTab(); }); }, 'ghost'));
      r.appendChild(btn('REMOVE', function () { list = list.filter(function (x) { return x.id !== w.id; }); jset('agwatch', list); renderTab(); }, 'danger'));
      c.appendChild(r); wrap.appendChild(c);
    });
    function checkAll(onlyStale) {
      var todo = list.filter(function (w) { return !onlyStale || !w.at; }); if (!todo.length) return;
      var p = Promise.resolve(); todo.forEach(function (w) { p = p.then(function () { return checkWatch(w); }); });
      p.then(function () { jset('agwatch', list); if (tab === 'watch' && panel.isOpen) renderTab(); });
    }
    wrap._auto = function () { if (list.some(function (w) { return Date.now() - (w.at || 0) > 3 * 3600000; })) { var p = Promise.resolve(); list.forEach(function (w) { if (Date.now() - (w.at || 0) > 3 * 3600000) p = p.then(function () { return checkWatch(w); }); }); p.then(function () { jset('agwatch', list); if (tab === 'watch' && panel.isOpen) renderTab(); }); } };
  }
  function checkStale(cb) {
    var list = jget('agwatch', []), todo = list.filter(function (w) { return Date.now() - (w.at || 0) > 3 * 3600000 && w.at; });
    if (!todo.length) { cb([]); return; }
    var p = Promise.resolve(); todo.forEach(function (w) { p = p.then(function () { return checkWatch(w); }); });
    p.then(function () { jset('agwatch', list); cb(todo.filter(function (w) { return w.fresh > 0; }).map(function (w) { return { q: w.q, n: w.fresh }; })); }, function () { cb([]); });
  }
  function health() {
    var t = loadTraces(), ok = t.filter(function (x) { return x.ok; }), recent = t.slice(-20), rok = recent.filter(function (x) { return x.ok; }).length;
    var avg = ok.length ? Math.round(ok.reduce(function (a, x) { return a + x.ms; }, 0) / ok.length) / 1000 : 0, w = jget('agwatch', []), fresh = watchBadge();
    var parts = [];
    parts.push(recent.length ? 'My AI core has answered ' + rok + ' of the last ' + recent.length + ' requests' + (avg ? ', about ' + avg.toFixed(1) + ' seconds each' : '') : 'I have no AI requests on record yet');
    parts.push(w.length ? 'I am watching ' + w.length + ' topic' + (w.length === 1 ? '' : 's') + (fresh ? ', with ' + fresh + ' new result' + (fresh === 1 ? '' : 's') : ', nothing new') : 'no topics are being watched');
    parts.push(jget('agskills', []).length + ' custom skills are loaded');
    return parts.join('. ') + '.';
  }
  function watchBadge() { var n = 0; jget('agwatch', []).forEach(function (w) { n += w.fresh || 0; }); return n; }

  /* ------------------------------------------------ INSIGHTS */
  function buildInsights(wrap) {
    var t = loadTraces(), day = Date.now() - 86400000, today = t.filter(function (x) { return x.t > day; });
    function stat(set) { var ok = set.filter(function (x) { return x.ok; }); return { n: set.length, ok: ok.length, ms: ok.length ? Math.round(ok.reduce(function (a, x) { return a + x.ms; }, 0) / ok.length) : 0, tok: Math.round(set.reduce(function (a, x) { return a + x.c; }, 0) / 4) }; }
    var all = stat(t), td = stat(today);
    wrap.appendChild(note('Kept on this device only. Jarvis counts each AI call, how long it took and whether it worked, so you can see which provider is fast and which is failing. Token counts are estimates.'));
    var grid = h('div', 'ag-grid');
    [['CALLS TODAY', td.n], ['SUCCESS', all.n ? Math.round(all.ok * 100 / all.n) + '%' : '--'], ['AVG REPLY', all.ms ? (all.ms / 1000).toFixed(1) + ' s' : '--'], ['TOKENS (EST.)', all.tok >= 1000 ? (all.tok / 1000).toFixed(1) + 'k' : all.tok]].forEach(function (k) {
      var c = h('div', 'card ag-k'); c.appendChild(h('small', '', k[0])); c.appendChild(h('b', '', String(k[1]))); grid.appendChild(c);
    });
    wrap.appendChild(grid);
    var by = {}; t.forEach(function (x) { (by[x.p] = by[x.p] || []).push(x); });
    var names = Object.keys(by).sort(function (a, b) { return by[b].length - by[a].length; });
    var card = h('div', 'card ag-card'); card.appendChild(h('h4', 'ag-h', 'BY PROVIDER'));
    if (!names.length) card.appendChild(note('No AI calls recorded yet. Chat with Jarvis and come back.'));
    var mx = names.length ? by[names[0]].length : 1;
    names.forEach(function (n) {
      var s = stat(by[n]), r = h('div', 'ag-bar'), lab = h('span'); lab.appendChild(h('b', '', n)); lab.appendChild(h('small', '', s.n + ' calls · ' + (s.ms ? (s.ms / 1000).toFixed(1) + ' s avg' : 'no replies') + ' · ' + Math.round(s.ok * 100 / s.n) + '% ok'));
      var tr = h('i'), fill = h('u'); fill.style.width = Math.max(4, Math.round(s.n * 100 / mx)) + '%'; tr.appendChild(fill); r.appendChild(lab); r.appendChild(tr); card.appendChild(r);
    });
    wrap.appendChild(card);
    var bad = t.filter(function (x) { return !x.ok; }).slice(-5).reverse();
    if (bad.length) { var fc = h('div', 'card ag-card'); fc.appendChild(h('h4', 'ag-h', 'RECENT FAILURES')); bad.forEach(function (x) { fc.appendChild(note(x.p + ' · ' + ago(x.t) + ' · ' + (x.e || 'failed'))); }); wrap.appendChild(fc); }
    wrap.appendChild(btn('CLEAR INSIGHTS', function () { traces = []; jset('agtrace', []); renderTab(); }, 'danger'));
  }

  /* ------------------------------------------------ panel shell */
  var TABS = [['research', 'RESEARCH'], ['skills', 'SKILLS'], ['watch', 'WATCH'], ['insights', 'INSIGHTS']];
  function renderTab() {
    if (!panel) return; body.innerHTML = '';
    tabsEl.innerHTML = '';
    TABS.forEach(function (t) {
      var b = h('button', 'ag-tab' + (t[0] === tab ? ' on' : ''), t[1]); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', t[0] === tab ? 'true' : 'false');
      if (t[0] === 'watch' && watchBadge()) b.appendChild(h('em', '', String(watchBadge())));
      b.addEventListener('click', function () { if (tab !== t[0]) { tabHist.push(tab); tab = t[0]; skillView = null; renderTab(); } }); tabsEl.appendChild(b);
    });
    var wrap = h('div', 'ag-wrap'); body.appendChild(wrap);
    if (tab === 'research') buildResearch(wrap); else if (tab === 'skills') buildSkills(wrap); else if (tab === 'watch') { buildWatch(wrap); if (wrap._auto) setTimeout(wrap._auto, 400); } else buildInsights(wrap);
    body.scrollTop = 0; return wrap;
  }
  function init(hst) {
    if (host) return; host = hst;
    panel = host.makePanel('agents', 'AGENTS'); panel.root.classList.add('ag-panel');
    panel.back = function () {
      if (tab === 'skills' && skillView) { skillView = null; renderTab(); return true; }
      if (tab === 'research' && report) { report = null; renderTab(); return true; }
      if (tabHist.length) { tab = tabHist.pop(); skillView = null; renderTab(); return true; }
      return false;
    };
    tabsEl = h('div', 'ag-tabs'); tabsEl.setAttribute('role', 'tablist');
    panel.root.insertBefore(tabsEl, panel.body); body = panel.body;
  }
  function open(which, topic) {
    if (!host) return; if (which) tab = which; skillView = null; tabHist = [];
    var wrap = renderTab(); panel.open();
    if (topic && tab === 'research' && wrap && wrap._run) wrap._run(topic, 3);
  }
  /* chat hook: "skill summarize: text" or "run skill summarize on text" */
  function matchSkill(raw) {
    var m = /^(?:use |run )?skill\s+([^:]{2,40}?)\s*(?::|,| on | for )\s*([\s\S]{3,})$/i.exec(String(raw || '').trim());
    if (!m) return null; var s = findSkill(m[1]); return s ? { skill: s, text: m[2] } : { missing: m[1] };
  }
  window.JarvisAgents = { checkStale: checkStale, health: function () { return host ? health() : ''; }, resolveSkill: resolveSkill, addWatch: addWatch, listSkills: function () { return host ? allSkills() : BUILT; }, init: init, open: open, research: researchQuick, summary: summary, openReport: openReport, trace: trace, runSkill: runSkill, matchSkill: matchSkill, watchBadge: function () { return host ? watchBadge() : 0; }, tick: function () { /* reserved */ } };
})();
// CRB-MARK ceba12393cf1
