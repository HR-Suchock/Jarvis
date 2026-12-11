'use strict';
// Direct Wi-Fi file transfer (same network only). The address and a one-time token travel through the encrypted Firebase link;
// the file itself goes straight over TCP, encrypted with AES-256-CTR keyed from that token, and checked with a SHA-256 trailer.
// Protocol: "JLAN1 <proof> <size> <name-b64url> <mime-b64url>\n" + ciphertext(file) + ciphertext(64 hex chars sha256); reply "OK <msg>\n" or "ERR <msg>\n".
const net = require('net');
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const sha = (s) => crypto.createHash('sha256').update(s).digest();
const keyOf = (t) => sha(String(t));
const ivOf = (t) => sha('iv' + t).subarray(0, 16);
const proofOf = (t) => sha('auth' + t).toString('hex');
const b64u = (s) => Buffer.from(String(s), 'utf8').toString('base64url');
const unb64u = (s) => Buffer.from(String(s), 'base64url').toString('utf8');

function lanIps() {
  const out = [];
  try {
    const ifs = os.networkInterfaces();
    for (const k of Object.keys(ifs)) for (const a of ifs[k] || []) {
      if (a.family === 'IPv4' && !a.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)) out.push(a.address);
    }
  } catch (e) { /* ignore */ }
  // phone hotspot (192.168.43.x, 172.20.10.x) and Windows hotspot (192.168.137.x) first, then the rest
  const hot = (x) => /^(192\.168\.(43|137)\.|172\.20\.10\.)/.test(x) ? 0 : 1;
  out.sort((x, y) => hot(x) - hot(y));
  return out.slice(0, 6);
}

// receiving side: opens a one-shot server; onFile(name, mime, buffer) -> Promise<{ok,msg}>. Returns the offer text "LAN ip,ip port token".
function offer(onFile, opts) {
  opts = opts || {};
  const maxSize = opts.maxSize || 2 ** 50;                    // no fixed limit: the file streams to disk, only free space matters
  return new Promise((resolve) => {
    const ips = lanIps();
    if (!ips.length) { resolve(null); return; }
    const token = crypto.randomBytes(12).toString('hex');
    let done = false, srv = null;
    const close = () => { if (done) return; done = true; try { srv.close(); } catch (e) { /* ignore */ } };
    srv = net.createServer((sock) => {
      // the file is written to a temporary file with a normal (non-blocking) write stream, so a big transfer never freezes the app;
      // onFile(name, mime, tempFilePath) is then asked to move it into place.
      let head = Buffer.alloc(0), hdr = null, dec = null, got = 0, tail = Buffer.alloc(0), file = '', ws = null, finished = false;
      const hash = crypto.createHash('sha256');
      sock.setTimeout(30000, () => sock.destroy());
      const cleanup = () => { try { if (ws) ws.destroy(); } catch (e) { /* ignore */ } ws = null; try { if (file) fs.unlinkSync(file); } catch (e) { /* ignore */ } file = ''; close(); };
      const fail = (m) => { if (finished) return; finished = true; try { sock.end('ERR ' + m + '\n'); } catch (e) { /* ignore */ } cleanup(); };
      sock.on('error', () => { finished = true; cleanup(); });
      sock.on('close', () => { if (!finished) { finished = true; cleanup(); } });
      const complete = () => {
        if (tail.subarray(0, 64).toString('utf8') !== hash.digest('hex')) { finished = false; fail('the file was damaged on the way'); return; }
        const f = file; file = '';
        ws.end(() => {
          Promise.resolve().then(() => onFile(hdr.name, hdr.mime, f, true)).then(
            (r) => { try { sock.end((r && r.ok ? 'OK ' : 'ERR ') + String((r && r.msg) || '').slice(0, 200) + '\n'); } catch (e) { /* ignore */ } try { fs.unlinkSync(f); } catch (e) { /* moved or gone */ } close(); },
            () => { try { sock.end('ERR could not save\n'); } catch (e) { /* ignore */ } try { fs.unlinkSync(f); } catch (e) { /* ignore */ } close(); });
        });
      };
      sock.on('data', (chunk) => {
        if (finished) return;
        try {
          if (!hdr) {
            head = Buffer.concat([head, chunk]);
            const nl = head.indexOf(10);
            if (nl < 0) { if (head.length > 2048) fail('bad header'); return; }
            const p = head.subarray(0, nl).toString('utf8').split(' ');
            chunk = head.subarray(nl + 1);
            if (p[0] !== 'JLAN1' || p[1] !== proofOf(token)) { fail('not allowed'); return; }
            const size = +p[2];
            if (!(size > 0) || size > maxSize) { fail('bad size'); return; }
            try { const st = fs.statfsSync(os.tmpdir()); if (st && st.bavail * st.bsize < size + 200 * 1048576) { fail('the PC does not have enough free disk space'); return; } } catch (e) { /* cannot tell: carry on */ }
            hdr = { size, name: unb64u(p[3] || ''), mime: unb64u(p[4] || '') };
            dec = crypto.createDecipheriv('aes-256-ctr', keyOf(token), ivOf(token));
            file = path.join(os.tmpdir(), 'jarvis-lan-' + token.slice(0, 8) + '.part');
            ws = fs.createWriteStream(file);
            ws.on('error', () => fail('the PC could not write the file (disk full?)'));
            if (!chunk.length) return;
          }
          const plain = dec.update(chunk);
          let body = plain;
          if (got + plain.length > hdr.size) { body = plain.subarray(0, hdr.size - got); tail = Buffer.concat([tail, plain.subarray(hdr.size - got)]); }
          if (body.length) {
            hash.update(body); got += body.length;
            if (!ws.write(body)) { sock.pause(); ws.once('drain', () => { try { sock.resume(); } catch (e) { /* ignore */ } }); }
          }
          if (got === hdr.size && tail.length >= 64) { finished = true; complete(); }
        } catch (e) { fail('receive failed'); }
      });
    });
    srv.on('error', () => { done = true; resolve(null); });
    srv.listen(0, '0.0.0.0', () => {
      const t = setTimeout(close, 90000); if (t.unref) t.unref();
      resolve('LAN ' + ips.join(',') + ' ' + srv.address().port + ' ' + token);
    });
  });
}

// sending side: try each address from the offer; resolves {ok,msg} or null when the other device cannot be reached directly (use the slow route then).
// src is a Buffer or { path, size } (a file on disk is streamed, so even a huge file never sits in memory).
async function* pieces(src) {
  const CH = 256 * 1024;
  if (Buffer.isBuffer(src)) { for (let o = 0; o < src.length; o += CH) yield src.subarray(o, o + CH); return; }
  for await (const c of fs.createReadStream(src.path, { highWaterMark: CH })) yield c;
}
function send(offerText, src, name, mime) {
  const m = /^LAN ([0-9.,]+) (\d{2,5}) ([0-9a-f]{16,64})$/.exec(String(offerText || ''));
  if (!m) return Promise.resolve(null);
  const ips = m[1].split(','), port = +m[2], token = m[3];
  const size = Buffer.isBuffer(src) ? src.length : src.size;
  const tryIp = (ip) => new Promise((resolve) => {
    let settled = false; const fin = (v) => { if (!settled) { settled = true; try { sock.destroy(); } catch (e) { /* ignore */ } resolve(v); } };
    const sock = net.connect({ host: ip, port });
    sock.setTimeout(2000, () => fin(null));
    sock.on('error', () => fin(null));
    sock.on('connect', () => {
      sock.setTimeout(60000, () => fin({ ok: false, msg: 'Wi-Fi transfer timed out', partial: true }));
      const enc = crypto.createCipheriv('aes-256-ctr', keyOf(token), ivOf(token)), hash = crypto.createHash('sha256');
      sock.write('JLAN1 ' + proofOf(token) + ' ' + size + ' ' + b64u(name) + ' ' + b64u(mime) + '\n');
      const drain = () => new Promise((r) => { const d = () => { sock.removeListener('drain', d); sock.removeListener('close', d); r(); }; sock.on('drain', d); sock.on('close', d); });
      (async () => {
        try {
          let sent = 0;
          for await (const c of pieces(src)) {
            if (settled) return;
            sent += c.length; hash.update(c);
            if (!sock.write(enc.update(c))) await drain();
          }
          if (settled) return;
          if (sent !== size) { fin({ ok: false, msg: 'the file changed while it was being sent', partial: true }); return; }
          sock.write(enc.update(Buffer.from(hash.digest('hex'))));
          sock.write(enc.final());
        } catch (e) { fin({ ok: false, msg: 'could not read the file', partial: true }); }
      })();
    });
    let reply = '';
    sock.on('data', (d) => { reply += d.toString('utf8'); if (reply.indexOf('\n') >= 0) { const ok = /^OK/.test(reply); fin({ ok, msg: reply.replace(/^(OK|ERR) ?/, '').trim() || (ok ? 'Sent over Wi-Fi.' : 'failed'), partial: !ok }); } });
    sock.on('close', () => fin({ ok: false, msg: 'connection closed', partial: true }));
  });
  return (async () => { for (const ip of ips) { const r = await tryIp(ip); if (r) return r; } return null; })();
}

module.exports = { offer, send, lanIps };
