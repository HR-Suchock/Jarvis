// "Run mode": a FIXED allowlist of PC commands. Nothing here accepts free text from the AI or the user as a command.
// Only the key is chosen by the caller; the program and arguments are constants below.
module.exports = function make(d) {
  const os = d.os, fs = d.fs, path = d.path, exec = d.execFile, plat = d.platform || process.platform;
  const win = plat === 'win32';
  const run = (file, args, ms) => new Promise((res) => exec(file, args, { windowsHide: true, timeout: ms || 8000, maxBuffer: 1024 * 1024 }, (err, out, se) => res({ err, out: String(out || '') + (err && !out ? String(se || '') : '') })));
  const clip = (t, n) => { t = String(t || '').replace(/\r/g, '').trim(); return t.length > n ? t.slice(0, n) + '\n...' : t; };
  const CMDS = {
    ip: { label: 'Show my IP address', danger: false, fn: async () => {
      const l = []; const n = os.networkInterfaces();
      Object.keys(n).forEach((k) => (n[k] || []).forEach((a) => { if (a.family === 'IPv4' && !a.internal) l.push(k + ': ' + a.address); }));
      return l.length ? l.join('\n') : 'No network address found.'; } },
    ping: { label: 'Check the internet (ping)', danger: false, fn: async () => {
      if (!win) return 'Ping check needs Windows.';
      const r = await run('ping', ['-n', '3', '-w', '1500', '1.1.1.1'], 9000);
      const m = /Average = (\d+)ms/.exec(r.out), lost = /\((\d+)% loss\)/.exec(r.out);
      return m ? 'Internet reachable. Average ' + m[1] + ' ms, ' + (lost ? lost[1] : '0') + '% lost.' : 'No reply. The internet looks down.'; } },
    topmem: { label: 'Programs using the most memory', danger: false, fn: async () => {
      if (!win) return 'This needs Windows.';
      const r = await run('tasklist', ['/FO', 'CSV', '/NH'], 8000), by = {};
      r.out.split('\n').forEach((ln) => { const m = /^"([^"]+)","\d+","[^"]*","\d+","([\d,]+) K"/.exec(ln.trim()); if (m) by[m[1]] = (by[m[1]] || 0) + (+m[2].replace(/,/g, '')); });
      const top = Object.keys(by).sort((a, b) => by[b] - by[a]).slice(0, 5);
      return top.length ? top.map((k) => k + ': ' + Math.round(by[k] / 1024) + ' MB').join('\n') : 'Could not read the process list.'; } },
    wifi: { label: 'Show the Wi-Fi I am on', danger: false, fn: async () => {
      if (!win) return 'This needs Windows.';
      const r = await run('netsh', ['wlan', 'show', 'interfaces'], 6000), s = /^\s*SSID\s*:\s*(.+)$/m.exec(r.out), q = /^\s*Signal\s*:\s*(.+)$/m.exec(r.out);
      return s ? 'Wi-Fi: ' + s[1].trim() + (q ? ', signal ' + q[1].trim() : '') : 'Not on Wi-Fi.'; } },
    dns: { label: 'Flush the DNS cache', danger: true, fn: async () => { if (!win) return 'This needs Windows.'; const r = await run('ipconfig', ['/flushdns'], 6000); return r.err ? 'That did not work.' : 'DNS cache cleared.'; } },
    cleantemp: { label: 'Clean old temporary files', danger: true, fn: async () => {
      const dir = os.tmpdir(), cut = Date.now() - 2 * 86400000; let n = 0, bytes = 0;
      let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return 'I cannot read the temp folder.'; }
      for (const f of list.slice(0, 3000)) {
        if (f.isSymbolicLink()) continue;
        const p = path.join(dir, f.name);
        try { const st = fs.statSync(p); if (st.mtimeMs > cut) continue; if (f.isDirectory()) fs.rmSync(p, { recursive: true, force: true }); else fs.unlinkSync(p); n++; bytes += st.size || 0; } catch (e) { /* in use: skip */ }
      }
      return 'Removed ' + n + ' old item' + (n === 1 ? '' : 's') + ' from temp' + (bytes ? ' (about ' + Math.round(bytes / 1048576) + ' MB)' : '') + '. Files in use were skipped.'; } },
    shutdown: { label: 'Shut down in 60 seconds', danger: true, fn: async () => { if (!win) return 'This needs Windows.'; const r = await run('shutdown', ['/s', '/t', '60'], 5000); return r.err ? 'That did not work.' : 'The PC will shut down in 60 seconds. Say run cancel to stop it.'; } },
    restart: { label: 'Restart in 60 seconds', danger: true, fn: async () => { if (!win) return 'This needs Windows.'; const r = await run('shutdown', ['/r', '/t', '60'], 5000); return r.err ? 'That did not work.' : 'The PC will restart in 60 seconds. Say run cancel to stop it.'; } },
    cancel: { label: 'Cancel a pending shutdown', danger: false, fn: async () => { if (!win) return 'This needs Windows.'; const r = await run('shutdown', ['/a'], 5000); return r.err ? 'No shutdown was pending.' : 'Shutdown cancelled.'; } }
  };
  return {
    list: () => Object.keys(CMDS).map((k) => ({ key: k, label: CMDS[k].label, danger: CMDS[k].danger })),
    has: (k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(CMDS, k),
    async exec(k) { if (!this.has(k)) return { ok: false, text: 'That command is not allowed.' }; try { return { ok: true, text: clip(await CMDS[k].fn(), 900) }; } catch (e) { return { ok: false, text: 'That did not work.' }; } }
  };
};
