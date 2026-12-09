const test = require('node:test'); const assert = require('node:assert'); const { spawnSync } = require('child_process'); const path = require('path');
for (const f of ['../src/main/pc-run.test.js', '../src/main/pc-tools.test.js', 'life-logic.js']) {
  test('v1.46 ' + f, () => { const r = spawnSync(process.execPath, [path.join(__dirname, f)], { encoding: 'utf8', timeout: 60000 }); assert.strictEqual(r.status, 0, r.stdout + r.stderr); });
}
