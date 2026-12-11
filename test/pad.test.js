'use strict';
const test = require('node:test');
const assert = require('node:assert');
const net = require('net');
const { createPad, proofOf } = require('../src/main/pad');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function fake() {
  const log = [];
  return { log, key: (s, e, d) => log.push('k ' + s + ' ' + (d ? 1 : 0)), mouse: (f, x, y, dt) => log.push('m ' + f + ' ' + x + ' ' + y + (dt ? ' ' + dt : '')) };
}
function dial(offer, proof) {
  const [, , port, token] = offer.split(' ');
  return new Promise((resolve) => {
    const c = net.connect({ host: '127.0.0.1', port: +port }, () => c.write('JPAD1 ' + (proof || proofOf(token)) + '\n'));
    let got = '';
    c.on('data', (d) => { got += d; });
    c.on('error', () => {});
    setTimeout(() => resolve({ c, got: () => got }), 120);
  });
}

test('controller presses only listed keys and releases them when the phone drops', async () => {
  const inj = fake();
  const pad = createPad({ injector: inj, ips: () => ['127.0.0.1'] });
  const p = await dial(await pad.start());
  assert.match(p.got(), /OK/);
  p.c.write('d w\nd win\nbd l\nm 5 -3\nm 9999 0\np 12345\n');
  await wait(150);
  assert.deepStrictEqual(inj.log, ['k 17 1', 'm 2 0 0', 'm 1 5 -3']);
  assert.match(p.got(), /p 12345/);
  p.c.destroy();
  await wait(150);
  assert.deepStrictEqual(inj.log.slice(3), ['k 17 0', 'm 4 0 0']);
  pad.stop();
});

test('a wrong token gets nothing', async () => {
  const inj = fake();
  const pad = createPad({ injector: inj, ips: () => ['127.0.0.1'] });
  const p = await dial(await pad.start(), 'nope');
  p.c.write('d w\n');
  await wait(100);
  assert.strictEqual(inj.log.length, 0);
  assert.doesNotMatch(p.got(), /OK/);
  pad.stop();
});

test('switching keyboard control off ends the session', async () => {
  const inj = fake();
  let on = true;
  const pad = createPad({ injector: inj, ips: () => ['127.0.0.1'], allowed: () => on });
  const p = await dial(await pad.start());
  p.c.write('d a\n');
  await wait(100);
  on = false;
  p.c.write('d d\n');
  await wait(150);
  assert.deepStrictEqual(inj.log, ['k 30 1', 'k 30 0']);
  assert.ok(p.c.destroyed || p.c.readableEnded);
});

test('wheel, middle button and extra keys are allowed; Windows key and big wheel jumps are not', async () => {
  const inj = fake();
  const pad = createPad({ injector: inj, ips: () => ['127.0.0.1'] });
  const p = await dial(await pad.start());
  p.c.write('w 2\nw 99\nbd m\nbu m\nd g\nd f4\nd alt\nd win\n');
  await wait(150);
  assert.deepStrictEqual(inj.log, ['m 2048 0 0 240', 'm 32 0 0', 'm 64 0 0', 'k 34 1']);
  pad.stop();
});
