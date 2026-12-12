'use strict';
// Phone as a game controller over the home network. The one-time address and token travel through the encrypted device link;
// the buttons then go straight over TCP (no cloud, no delay from the internet). Only a fixed list of keys can be pressed.
// Lines: "JPAD1 <proof>" first, then "d KEY" | "u KEY" | "bd l|r|m" | "bu l|r|m" | "m DX DY" | "w NOTCHES" | "p STAMP".
const net = require('net');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { lanIps } = require('./lan');

const proofOf = (t) => crypto.createHash('sha256').update('pad' + t).digest('hex');

// [hardware scan code, extended]; games read scan codes, not virtual keys
const KEYS = { esc: [0x01], 1: [0x02], 2: [0x03], 3: [0x04], 4: [0x05], 5: [0x06], 6: [0x07], 7: [0x08], 8: [0x09], 9: [0x0a], 0: [0x0b], tab: [0x0f],
  q: [0x10], w: [0x11], e: [0x12], r: [0x13], t: [0x14], y: [0x15], u: [0x16], i: [0x17], o: [0x18], p: [0x19], enter: [0x1c], ctrl: [0x1d],
  a: [0x1e], s: [0x1f], d: [0x20], f: [0x21], g: [0x22], h: [0x23], j: [0x24], k: [0x25], l: [0x26], shift: [0x2a],
  z: [0x2c], x: [0x2d], c: [0x2e], v: [0x2f], b: [0x30], n: [0x31], m: [0x32], space: [0x39], backspace: [0x0e],
  up: [0x48, 1], left: [0x4b, 1], right: [0x4d, 1], down: [0x50, 1] };
const BUTTONS = { l: [0x0002, 0x0004], r: [0x0008, 0x0010], m: [0x0020, 0x0040] };
const WHEEL = 0x0800;

const PS = "Add-Type -Name P -Namespace J -MemberDefinition '[DllImport(\"user32.dll\")] public static extern void mouse_event(uint f,int dx,int dy,int d,UIntPtr e); [DllImport(\"user32.dll\")] public static extern void keybd_event(byte b,byte s,uint f,UIntPtr e);'; " +
  "while (($l = [Console]::In.ReadLine()) -ne $null) { $p = $l.Split(' '); try { if ($p[0] -eq 'k') { [J.P]::keybd_event(0,[byte]$p[1],[uint32]$p[2],[UIntPtr]::Zero) } else { [J.P]::mouse_event([uint32]$p[1],[int]$p[2],[int]$p[3],[int]$p[4],[UIntPtr]::Zero) } } catch { } }";

function windowsInjector() {
  let ps = null;
  const write = (line) => {
    if (!ps || ps.exitCode !== null || ps.killed) {
      ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', PS], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
      ps.on('error', () => { ps = null; });
      ps.stdin.on('error', () => { /* it will be restarted */ });
    }
    ps.stdin.write(line + '\n');
  };
  return {
    warm: () => write('m 0 0 0 0'),
    key: (scan, ext, down) => write('k ' + scan + ' ' + (0x0008 | (ext ? 1 : 0) | (down ? 0 : 2))),
    mouse: (flags, dx, dy, data) => write('m ' + flags + ' ' + dx + ' ' + dy + ' ' + (data || 0)),
    stop: () => { try { if (ps) ps.stdin.end(); } catch (e) { /* ignore */ } ps = null; },
  };
}

// One controller at a time. start() resolves "PAD ip,ip port token" (or null without a home network).
function createPad(opts) {
  opts = opts || {};
  const inject = opts.injector || windowsInjector();
  const allowed = opts.allowed || (() => true);
  const ips = opts.ips || lanIps;
  let srv = null, sock = null, expiry = null, fixed = false, fails = [];
  const heldKeys = new Set(), heldButtons = new Set();

  function releaseAll() {
    for (const k of heldKeys) inject.key(KEYS[k][0], KEYS[k][1], false);
    for (const b of heldButtons) inject.mouse(BUTTONS[b][1], 0, 0);
    heldKeys.clear(); heldButtons.clear();
  }
  function handle(line, reply) {
    const p = line.split(' ');
    if (p[0] === 'p') { if (/^\d{1,16}$/.test(p[1] || '')) reply('p ' + p[1]); return; }
    if (!fixed && !allowed()) { stop(); return; }                 // the PC owner switched keyboard control off while playing
    if ((p[0] === 'd' || p[0] === 'u') && Object.prototype.hasOwnProperty.call(KEYS, p[1])) {
      const down = p[0] === 'd';
      if (down) heldKeys.add(p[1]); else heldKeys.delete(p[1]);
      inject.key(KEYS[p[1]][0], KEYS[p[1]][1], down);
    } else if ((p[0] === 'bd' || p[0] === 'bu') && Object.prototype.hasOwnProperty.call(BUTTONS, p[1])) {
      const down = p[0] === 'bd';
      if (down) heldButtons.add(p[1]); else heldButtons.delete(p[1]);
      inject.mouse(BUTTONS[p[1]][down ? 0 : 1], 0, 0);
    } else if (p[0] === 'm') {
      const dx = Math.trunc(+p[1]), dy = Math.trunc(+p[2]);
      if (Math.abs(dx) <= 200 && Math.abs(dy) <= 200 && (dx || dy)) inject.mouse(0x0001, dx, dy);
    } else if (p[0] === 'w') {                          // mouse wheel: 1 to 5 notches, up or down
      const n = Math.trunc(+p[1]);
      if (n && Math.abs(n) <= 5) inject.mouse(WHEEL, 0, 0, n * 120);
    }
  }
  function stop() {
    clearTimeout(expiry);
    releaseAll();
    if (sock) { sock.destroy(); sock = null; }
    if (srv) { try { srv.close(); } catch (e) { /* ignore */ } srv = null; }
    if (inject.stop) inject.stop();
  }
  // fixedOpt = { port, pin }: stays open (no internet, no device link) until stop(); the owner switched "direct controller" on and shows the code
  function start(fixedOpt) {
    stop();
    fixed = !!fixedOpt; fails = [];
    const list = ips();
    if (!list.length && !fixed) return Promise.resolve(null);
    const token = fixed ? String(fixedOpt.pin) : crypto.randomBytes(16).toString('hex');
    return new Promise((resolve) => {
      srv = net.createServer((c) => {
        let buf = '', authed = false;
        const now = Date.now(); fails = fails.filter((t) => now - t < 60000);
        if (fixed && fails.length >= 5) { c.destroy(); return; }          // five wrong codes in a minute: wait
        c.setNoDelay(true);
        c.setTimeout(10000, () => c.destroy());        // the phone pings every second
        c.on('error', () => { /* close follows */ });
        c.on('close', () => { if (sock === c) { sock = null; if (fixed) releaseAll(); else stop(); if (opts.onState) opts.onState(false); } });
        c.on('data', (d) => {
          buf += d.toString('utf8');
          let i;
          while ((i = buf.indexOf('\n')) >= 0 && !c.destroyed) {
            const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
            if (!authed) {
              if (sock || line !== 'JPAD1 ' + proofOf(token)) { if (fixed && !sock) fails.push(Date.now()); c.destroy(); return; }
              authed = true; sock = c; clearTimeout(expiry); c.write('OK\n');
              if (inject.warm) inject.warm();
              if (opts.onState) opts.onState(true);
            } else handle(line, (r) => c.write(r + '\n'));
          }
          if (buf.length > 256) c.destroy();
        });
      });
      srv.on('error', () => { srv = null; resolve(null); });
      srv.listen(fixed ? fixedOpt.port : 0, '0.0.0.0', () => {
        if (!fixed) { expiry = setTimeout(stop, 60000); if (expiry.unref) expiry.unref(); }
        resolve('PAD ' + list.join(',') + ' ' + srv.address().port + ' ' + token);
      });
    });
  }
  return { start, stop, isOpen: () => !!srv };
}

module.exports = { createPad, proofOf, KEYS };
