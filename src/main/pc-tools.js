// PC-only helpers: clipboard history (memory only, opt-in), big-file and duplicate finder (read-only scan, delete = Recycle Bin after
// confirmation in the app), startup list. Light on a weak PC: capped depth, file count and time; the scan yields to the event loop.
module.exports = function make(d) {
  const fs = d.fs, path = d.path, crypto = require('crypto');
  const exec = d.execFile, clipboard = d.clipboard, shell = d.shell, roots = d.roots;
  const win = (d.platform || process.platform) === 'win32';
  /* ---------------- clipboard history */
  let hist = [], timer = null, last = '', paused = false;
  const SECRETISH = /^[A-Za-z0-9+/_=.-]{32,}$/;           // long tokens / keys / passwords-like strings are never recorded
  function poll() {
    if (paused) return;
    let t = ''; try { t = clipboard.readText(); } catch (e) { return; }
    if (!t || t === last) return; last = t;
    t = t.trim(); if (!t || t.length > 2000 || SECRETISH.test(t) || /^\d[\d -]{12,22}\d$/.test(t)) return;
    hist = hist.filter((x) => x !== t); hist.unshift(t); if (hist.length > 20) hist.length = 20;
  }
  const clip = {
    start() { if (timer) return; try { last = clipboard.readText(); } catch (e) { last = ''; } timer = setInterval(poll, 1500); if (timer.unref) timer.unref(); },
    stop() { if (timer) clearInterval(timer); timer = null; },
    list: () => hist.map((t, i) => ({ i, t: t.length > 160 ? t.slice(0, 160) + '...' : t })),
    clear() { hist = []; return true; },
    copy(i) { i = +i; if (!(i >= 0 && i < hist.length)) return false; last = hist[i]; clipboard.writeText(hist[i]); return true; },
    on: () => !!timer
  };
  /* ---------------- scanning */
  let known = new Set();
  const tick = () => new Promise((r) => setImmediate(r));
  async function scan(minSize, maxFiles, ms) {
    const out = [], t0 = Date.now(); let seen = 0;
    async function walk(dir, depth) {
      if (depth > 5 || seen > maxFiles || Date.now() - t0 > ms) return;
      let list; try { list = await fs.promises.readdir(dir, { withFileTypes: true }); } catch (e) { return; }
      for (const e of list) {
        if (seen > maxFiles || Date.now() - t0 > ms) return;
        if (e.name[0] === '.' || e.name === 'node_modules' || e.name === '$RECYCLE.BIN' || e.isSymbolicLink()) continue;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) { await walk(full, depth + 1); continue; }
        if (!e.isFile()) continue;
        seen++; if (seen % 300 === 0) await tick();
        try { const st = await fs.promises.stat(full); if (st.size >= minSize) out.push({ path: full, name: e.name, dir: path.basename(dir), size: st.size }); } catch (x) { /* skip */ }
      }
    }
    for (const r of roots()) await walk(r, 0);
    return { files: out, seen, cut: seen > maxFiles || Date.now() - t0 > ms };
  }
  async function big() {
    const r = await scan(50 * 1048576, 40000, 9000), top = r.files.sort((a, b) => b.size - a.size).slice(0, 10);
    known = new Set(top.map((x) => x.path)); return { ok: true, cut: r.cut, files: top };
  }
  async function partial(f, size) {
    const fh = await fs.promises.open(f, 'r'), h = crypto.createHash('sha1'), n = Math.min(65536, size), b = Buffer.alloc(n);
    try { await fh.read(b, 0, n, 0); h.update(b); if (size > 131072) { await fh.read(b, 0, n, size - n); h.update(b); } } finally { await fh.close(); }
    return h.update(String(size)).digest('hex');
  }
  async function full(f) { return new Promise((res) => { const h = crypto.createHash('sha1'); const s = fs.createReadStream(f); s.on('data', (c) => h.update(c)); s.on('end', () => res(h.digest('hex'))); s.on('error', () => res('')); }); }
  async function dupes() {
    const r = await scan(1048576, 30000, 10000), bySize = {};
    r.files.forEach((f) => { (bySize[f.size] = bySize[f.size] || []).push(f); });
    const groups = []; let n = 0;
    for (const sz of Object.keys(bySize).sort((a, b) => b - a)) {
      const g = bySize[sz]; if (g.length < 2) continue;
      if (++n > 60) break;
      const q = {};
      for (const f of g) { try { const k = await partial(f.path, f.size); (q[k] = q[k] || []).push(f); } catch (e) { /* skip */ } }
      for (const k of Object.keys(q)) {
        let same = q[k]; if (same.length < 2) continue;
        if (+sz <= 200 * 1048576) { const fh = {}; for (const f of same) { const h = await full(f.path); if (h) (fh[h] = fh[h] || []).push(f); } same = Object.values(fh).filter((x) => x.length > 1).sort((a, b) => b.length - a.length)[0] || []; }
        if (same.length > 1) groups.push({ size: +sz, files: same.slice(0, 5) });
      }
      if (groups.length >= 8) break;
    }
    groups.sort((a, b) => b.size * (b.files.length - 1) - a.size * (a.files.length - 1));
    const top = groups.slice(0, 6); known = new Set(); top.forEach((g) => g.files.forEach((f) => known.add(f.path)));
    return { ok: true, cut: r.cut, groups: top, waste: top.reduce((s, g) => s + g.size * (g.files.length - 1), 0) };
  }
  function reveal(p) { if (!known.has(p)) return false; shell.showItemInFolder(p); return true; }
  async function trash(p) { if (!known.has(p)) return false; try { await shell.trashItem(p); known.delete(p); return true; } catch (e) { return false; } }
  /* ---------------- startup programs (read only) */
  function startup() {
    return new Promise((res) => {
      if (!win) return res({ ok: false, items: [], msg: 'The startup list needs Windows.' });
      exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-CimInstance Win32_StartupCommand | Select-Object Name,Command,Location | ConvertTo-Json -Compress'], { windowsHide: true, timeout: 12000, maxBuffer: 1048576 }, (err, out) => {
        if (err) return res({ ok: false, items: [], msg: 'I could not read the startup list.' });
        let a; try { a = JSON.parse(String(out || '[]').trim() || '[]'); } catch (e) { a = []; } if (!Array.isArray(a)) a = [a];
        const heavy = /onedrive|dropbox|teams|discord|steam|spotify|adobe|skype|zoom|update|helper|launcher|cloud|sync|agent|service|tray|manager|assistant|player/i;
        res({ ok: true, items: a.slice(0, 40).map((x) => ({ name: String(x.Name || '').slice(0, 60), cmd: String(x.Command || '').replace(/\s+/g, ' ').slice(0, 90), where: /HKLM|Common/i.test(String(x.Location)) ? 'all users' : 'this user', maybe: heavy.test(String(x.Name) + ' ' + String(x.Command)) })) });
      });
    });
  }
  return { clip, big, dupes, reveal, trash, startup, openStartupSettings: () => shell.openExternal('ms-settings:startupapps') };
};
