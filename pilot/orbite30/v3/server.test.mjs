// Offline loopback acceptance for the Pico V3 server. No browser or external host.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import net from 'node:net';

const here = dirname(fileURLToPath(import.meta.url));
const serverFile = join(here, 'server.mjs');
const PASSWORD = 'dummy-passphrase-42';

function reserveLoopbackPort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

function startServer(env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [serverFile], {
      cwd: here,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      reject(new Error(`Pico V3 did not start in 10 s: ${stderr || stdout}`));
    }, 10000);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
      if (!settled && stdout.includes('Pico V3')) {
        settled = true;
        clearTimeout(timer);
        resolve(child);
      }
    });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.once('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    child.once('exit', (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`Pico V3 exited (${code ?? signal}): ${stderr || stdout}`));
    });
  });
}

async function stopServer(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      resolve();
    }, 3000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill('SIGTERM');
  });
}

test('Pico V3 loopback server', { timeout: 30000 }, async (t) => {
  const port = await reserveLoopbackPort();
  const origin = `http://127.0.0.1:${port}`;
  const host = `127.0.0.1:${port}`;
  const cookieName = `pico${port}demo`;
  const dataDir = mkdtempSync(join(tmpdir(), 'pico-v3-test-'));

  // Allowlist the child environment: no STRIPE_* variable, key, or other parent
  // secret can enter the demo server, and HOME also points at the temporary data.
  const env = {
    PATH: process.env.PATH ?? '',
    HOME: dataDir,
    TMPDIR: process.env.TMPDIR ?? tmpdir(),
    NODE_ENV: 'test',
    NODE_NO_WARNINGS: '1',
    PICO_PORT: String(port),
    PICO_DATA: dataDir,
  };
  assert.equal(Object.keys(env).some((key) => /^STRIPE_/i.test(key)), false);

  const child = await startServer(env);

  function api(path, body, options = {}) {
    const {
      cookie,
      origin: requestOrigin = origin,
      contentType = 'application/json',
      host: requestHost = host,
    } = options;
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const headers = {};
    if (requestHost !== null) headers.Host = requestHost;
    if (requestOrigin !== null) headers.Origin = requestOrigin;
    if (contentType !== null) headers['Content-Type'] = contentType;
    if (cookie) headers.Cookie = cookie;
    if (payload !== undefined) headers['Content-Length'] = Buffer.byteLength(payload);

    return new Promise((resolve, reject) => {
      const req = http.request({
        host: '127.0.0.1',
        port,
        path,
        method: 'POST',
        headers,
        agent: false,
        timeout: 5000,
      }, (res) => {
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { raw += chunk; });
        res.on('end', () => {
          let parsed = null;
          try { parsed = raw ? JSON.parse(raw) : null; } catch { parsed = raw; }
          resolve({ status: res.statusCode, headers: res.headers, body: parsed });
        });
      });
      req.on('timeout', () => req.destroy(new Error(`timeout on loopback ${path}`)));
      req.on('error', reject);
      if (payload !== undefined) req.write(payload);
      req.end();
    });
  }

  function expectStatus(res, status, label) {
    assert.equal(res.status, status, `${label}: ${JSON.stringify(res.body)}`);
    return res;
  }

  function sessionCookie(res, label) {
    const raw = res.headers['set-cookie'];
    assert.ok(Array.isArray(raw) && raw.length === 1, `${label}: missing Set-Cookie`);
    assert.match(raw[0], new RegExp(`^${cookieName}=[a-f0-9]{64};`), `${label}: bad cookie format`);
    return raw[0].split(';', 1)[0];
  }

  const me = (cookie) => api('/api/me', {}, { cookie });

  try {
    let alice;
    let bob;

    await t.test('register, duplicate e-mail, and one welcome grant', async () => {
      const res = await api('/api/register', {
        email: 'alice@example.test',
        password: PASSWORD,
        name: 'Alice',
      });
      expectStatus(res, 200, 'register Alice');
      assert.equal(res.body.mode, 'demo');
      assert.equal(typeof res.body.uid, 'string');
      assert.equal(res.body.balance, 100);
      assert.equal(res.body.skin, 0);
      assert.deepEqual(res.body.owned, [true, false, false, false]);
      assert.deepEqual(res.body.progress, { open: 0, coins: [], won: [], items: [], bank: 100 });
      assert.equal(res.body.history.length, 1);
      assert.equal(res.body.history[0].delta, 100);
      alice = { uid: res.body.uid, cookie: sessionCookie(res, 'register Alice') };

      const duplicate = await api('/api/register', {
        email: '  ALICE@EXAMPLE.TEST ',
        password: PASSWORD,
        name: 'Alice Again',
      });
      expectStatus(duplicate, 409, 'duplicate e-mail');
      assert.ok(duplicate.body.error);
      assert.equal(duplicate.headers['set-cookie'], undefined);
      const unchanged = expectStatus(await me(alice.cookie), 200, 'me after duplicate');
      assert.equal(unchanged.body.uid, alice.uid);
      assert.equal(unchanged.body.balance, 100);
      assert.equal(unchanged.body.history.length, 1);

      const other = await api('/api/register', {
        email: 'bob@example.test',
        password: PASSWORD,
        name: 'Bob',
      });
      expectStatus(other, 200, 'register Bob');
      assert.notEqual(other.body.uid, alice.uid);
      bob = { uid: other.body.uid, cookie: sessionCookie(other, 'register Bob') };
    });

    await t.test('bad Host, Origin, and Content-Type cannot write state', async () => {
      const attempt = { uid: alice.uid, skin: 1 };
      expectStatus(await api('/api/skin', attempt, {
        cookie: alice.cookie,
        host: `localhost:${port}`,
      }), 403, 'bad Host');
      expectStatus(await api('/api/skin', attempt, {
        cookie: alice.cookie,
        origin: 'https://evil.example',
      }), 403, 'bad Origin');
      expectStatus(await api('/api/skin', attempt, {
        cookie: alice.cookie,
        origin: null,
      }), 403, 'missing Origin');
      expectStatus(await api('/api/skin', attempt, {
        cookie: alice.cookie,
        contentType: 'text/plain',
      }), 403, 'bad Content-Type');
      const unchanged = expectStatus(await me(alice.cookie), 200, 'me after rejected origins');
      assert.equal(unchanged.body.skin, 0);
      assert.equal(unchanged.body.balance, 100);
      assert.equal(unchanged.body.owned[1], false);
    });

    await t.test('login rejects a bad password, logout revokes only that session', async () => {
      const wrong = await api('/api/login', {
        email: 'alice@example.test',
        password: 'not-the-right-passphrase',
      });
      expectStatus(wrong, 401, 'wrong password');
      assert.equal(wrong.headers['set-cookie'], undefined);

      const login = await api('/api/login', {
        email: ' ALICE@EXAMPLE.TEST ',
        password: PASSWORD,
      });
      expectStatus(login, 200, 'login Alice');
      assert.equal(login.body.uid, alice.uid);
      assert.equal(login.body.balance, 100);
      assert.equal(login.body.history.length, 1);
      const loginCookie = sessionCookie(login, 'login Alice');
      assert.notEqual(loginCookie, alice.cookie);

      const logout = await api('/api/logout', { uid: alice.uid }, { cookie: loginCookie });
      expectStatus(logout, 200, 'logout');
      assert.deepEqual(logout.body, { ok: true });
      const cleared = logout.headers['set-cookie'];
      assert.ok(Array.isArray(cleared) && cleared.length === 1);
      assert.match(cleared[0], new RegExp(`^${cookieName}=;.*Max-Age=0`));

      const afterLogout = expectStatus(await me(loginCookie), 200, 'me after logout');
      assert.equal(afterLogout.body.uid, null);
      const refused = await api('/api/progress', {
        uid: alice.uid,
        won: [0],
        coins: [],
        items: [],
      }, { cookie: loginCookie });
      expectStatus(refused, 401, 'logged-out cookie cannot mutate progress');
      const original = expectStatus(await me(alice.cookie), 200, 'other session after logout');
      assert.equal(original.body.uid, alice.uid);
    });

    await t.test('accounts, cookies, and requested uid are isolated', async () => {
      const bobMe = expectStatus(await me(bob.cookie), 200, 'Bob me');
      assert.equal(bobMe.body.uid, bob.uid);
      assert.equal(bobMe.body.balance, 100);
      assert.equal(bobMe.body.skin, 0);
      assert.deepEqual(bobMe.body.history.map((row) => row.delta), [100]);

      expectStatus(await api('/api/progress', {
        uid: alice.uid,
        won: [],
        coins: [],
        items: [],
      }, { cookie: bob.cookie }), 401, 'Bob cookie claiming Alice uid');
      expectStatus(await api('/api/progress', {
        uid: bob.uid,
        won: [],
        coins: [],
        items: [],
      }, { cookie: alice.cookie }), 401, 'Alice cookie claiming Bob uid');
      expectStatus(await api('/api/progress', {
        uid: alice.uid,
        won: [],
        coins: [],
        items: [],
      }), 401, 'anonymous mutation');
      expectStatus(await api('/api/progress', {
        uid: alice.uid,
        won: [],
        coins: [],
        items: [],
      }, { cookie: `${cookieName}=${'0'.repeat(64)}` }), 401, 'forged cookie');

      const bobAgain = expectStatus(await me(bob.cookie), 200, 'Bob me after rejected writes');
      assert.deepEqual(bobAgain.body.progress, { open: 0, coins: [], won: [], items: [], bank: 100 });
      const aliceAgain = expectStatus(await me(alice.cookie), 200, 'Alice me after rejected writes');
      assert.deepEqual(aliceAgain.body.progress, { open: 0, coins: [], won: [], items: [], bank: 100 });
    });

    await t.test('progress deduplicates rewards and free money never mints KyCoins', async () => {
      const coins = [];
      for (let level = 0; level <= 4; level++) {
        const tiles = 9 + level + (level === 4 ? 1 : 0);
        for (let tile = 0; tile < tiles; tile++) {
          for (let kind = 0; kind < 3; kind++) coins.push(`${level}:${tile}:${kind}`);
        }
      }
      assert.equal(coins.length, 168);
      const payload = {
        uid: alice.uid,
        won: [0, 0, 1, 2, 3, 4, 4],
        coins: [...coins, coins[0], coins[1]],
        items: [],
      };
      const expectedProgress = {
        open: 4,
        coins,
        won: [0, 1, 2, 3, 4],
        items: [],
        bank: 100 + 25 * 5 + 2 * coins.length,
      };
      assert.equal(expectedProgress.bank, 561);

      const first = await api('/api/progress', payload, { cookie: alice.cookie });
      expectStatus(first, 200, 'first progress sync');
      assert.deepEqual(first.body.progress, expectedProgress);

      const replay = await api('/api/progress', payload, { cookie: alice.cookie });
      expectStatus(replay, 200, 'replayed progress sync');
      assert.deepEqual(replay.body.progress, expectedProgress);

      const wallet = expectStatus(await me(alice.cookie), 200, 'wallet after free rewards');
      assert.equal(wallet.body.balance, 100);
      assert.equal(wallet.body.progress.bank, 561);
      assert.equal(wallet.body.history.length, 1);
      assert.equal(wallet.body.history[0].delta, 100);
      assert.deepEqual(wallet.body.progress.coins, coins);
      assert.deepEqual(wallet.body.progress.won, [0, 1, 2, 3, 4]);
    });

    await t.test('skins charge once and reject an insufficient KyCoin balance', async () => {
      const buy = await api('/api/skin', { uid: alice.uid, skin: 1 }, { cookie: alice.cookie });
      expectStatus(buy, 200, 'buy Moki');
      assert.equal(buy.body.skin, 1);
      assert.equal(buy.body.balance, 40);
      assert.deepEqual(buy.body.owned, [true, true, false, false]);
      assert.equal(buy.body.progress.bank, 561);
      const charges = buy.body.history.filter((row) => row.label === 'Moki');
      assert.equal(charges.length, 1);
      assert.equal(charges[0].delta, -60);

      const repeat = await api('/api/skin', { uid: alice.uid, skin: 1 }, { cookie: alice.cookie });
      expectStatus(repeat, 200, 'equip owned skin again');
      assert.equal(repeat.body.skin, 1);
      assert.equal(repeat.body.balance, 40);
      assert.equal(repeat.body.history.filter((row) => row.label === 'Moki').length, 1);

      const insufficient = await api('/api/skin', { uid: alice.uid, skin: 2 }, { cookie: alice.cookie });
      expectStatus(insufficient, 409, 'insufficient skin balance');
      assert.ok(insufficient.body.error);
      const unchanged = expectStatus(await me(alice.cookie), 200, 'state after refused skin');
      assert.equal(unchanged.body.skin, 1);
      assert.equal(unchanged.body.balance, 40);
      assert.equal(unchanged.body.owned[2], false);
      assert.equal(unchanged.body.history.length, 2);
      assert.equal(unchanged.body.progress.bank, 561);

      const invalid = await api('/api/skin', { uid: alice.uid, skin: 4 }, { cookie: alice.cookie });
      expectStatus(invalid, 400, 'unknown skin index');
    });

    await t.test('simulated order credits once and its replay cannot mint KyCoins', async () => {
      const invalidPack = await api('/api/checkout', { uid: alice.uid, coins: 1 }, { cookie: alice.cookie });
      expectStatus(invalidPack, 400, 'unknown coin pack');

      const checkout = await api('/api/checkout', { uid: alice.uid, coins: 500 }, { cookie: alice.cookie });
      expectStatus(checkout, 200, 'demo checkout');
      assert.equal(typeof checkout.body.demo, 'string');
      assert.ok(checkout.body.demo.length > 0);
      const orderId = checkout.body.demo;

      const stolen = await api('/api/simulate', { uid: bob.uid, order: orderId }, { cookie: bob.cookie });
      expectStatus(stolen, 400, 'Bob cannot simulate Alice order');
      const bobWallet = expectStatus(await me(bob.cookie), 200, 'Bob wallet after attempted theft');
      assert.equal(bobWallet.body.balance, 100);
      assert.equal(bobWallet.body.history.length, 1);

      const paid = await api('/api/simulate', { uid: alice.uid, order: orderId }, { cookie: alice.cookie });
      expectStatus(paid, 200, 'simulate order');
      assert.equal(paid.body.balance, 540);
      assert.equal(paid.body.history.filter((row) => row.label === 'Recharge simulée').length, 1);

      const replay = await api('/api/simulate', { uid: alice.uid, order: orderId }, { cookie: alice.cookie });
      expectStatus(replay, 200, 'replay simulated order');
      assert.equal(replay.body.balance, 540);
      assert.equal(replay.body.history.filter((row) => row.label === 'Recharge simulée').length, 1);

      const finalWallet = expectStatus(await me(alice.cookie), 200, 'final Alice wallet');
      assert.equal(finalWallet.body.balance, 540);
      assert.equal(finalWallet.body.history.length, 3);
      assert.equal(finalWallet.body.history.filter((row) => row.label === 'Recharge simulée').length, 1);
      assert.equal(finalWallet.body.progress.bank, 561);
      assert.equal(finalWallet.body.skin, 1);
      const finalBob = expectStatus(await me(bob.cookie), 200, 'final Bob wallet');
      assert.equal(finalBob.body.balance, 100);
      assert.equal(finalBob.body.history.length, 1);
    });
  } finally {
    await stopServer(child);
    rmSync(dataDir, { recursive: true, force: true });
  }
});
