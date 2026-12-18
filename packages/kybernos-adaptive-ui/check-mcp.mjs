// Needs the network: it reads the live public feeds (Kraken, Open-Meteo, Frankfurter). That is why it is a check-*
// script, run by hand, and not a test-* file that CI and run-all-tests run (it went red there on a slow network, 2026-12-18).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const child = spawn(process.execPath, ['--use-system-ca', fileURLToPath(new URL('./mcp.mjs', import.meta.url))], {
  stdio: ['pipe', 'pipe', 'inherit'], timeout: 60000,
});
const closed = once(child, 'close');
const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
let sequence = 0;
async function request(method, params) {
  const id = ++sequence;
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  const line = await lines.next();
  assert.ok(!line.done, `Server stopped before replying to ${method}`);
  const reply = JSON.parse(line.value);
  assert.equal(reply.jsonrpc, '2.0');
  assert.equal(reply.id, id);
  return reply;
}
const call = (name, args) => request('tools/call', { name, arguments: args });
function value({ result, error }) {
  assert.equal(error, undefined);
  assert.equal(result.content[0].type, 'text');
  assert.ok(!result.isError, result.content[0].text);
  return JSON.parse(result.content[0].text);
}

try {
  const init = await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  assert.equal(init.result.protocolVersion, '2025-06-18');
  child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  assert.deepEqual((await request('ping')).result, {});
  const { tools } = (await request('tools/list')).result;
  assert.deepEqual(tools.map(t => t.name), ['live_list', 'live_read']);
  assert.ok(tools.every(t => t.annotations.readOnlyHint && !t.inputSchema.additionalProperties));
  const { sources } = value(await call('live_list'));
  assert.deepEqual(sources.map(s => s.id), ['fx', 'weather', 'stats', 'inventory', 'sales']);
  assert.deepEqual(tools[1].inputSchema.properties.id.enum, sources.map(s => s.id));
  const url = 'https://example.invalid/';
  for (const args of [null, [], {}, { id: 'unknown' }, { id: url }, { id: ['fx'] }, { id: 'fx', url }]) {
    assert.equal((await call('live_read', args)).error.code, -32602);
  }
  assert.equal((await call('live_list', { url })).error.code, -32602);
  assert.equal((await call('live_write', {})).error.code, -32602);
  const unavailable = [];
  for (const { id, source, simulated } of sources) {
    assert.equal(simulated, ['inventory', 'sales'].includes(id));
    const reply = await call('live_read', { id });
    if (reply.result?.isError) {
      unavailable.push(id);
      continue;
    }
    const data = value(reply);
    assert.equal(data.id, id);
    assert.equal(data.source, source);
    assert.equal(data.simulated, simulated);
    assert.ok(Number.isSafeInteger(data.at) && data.at > 0);
    assert.ok(data.points.length > 0 && data.points.every(p => Number.isSafeInteger(p.t) && Number.isFinite(p.v)));
    process.stdout.write(`${source}: ${data.points.length} points\n`);
  }
  child.stdin.end();
  assert.deepEqual(await closed, [0, null]);
  assert.deepEqual(unavailable, [], 'Unavailable series');
} finally {
  if (child.exitCode === null && !child.signalCode) child.kill();
}
