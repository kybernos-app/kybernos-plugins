// node --use-system-ca mcp.mjs — stdout is reserved for newline-delimited JSON-RPC.
import { createInterface } from 'node:readline';
import { load } from './feeds.mjs';
import { loadLocal } from './local.mjs';

const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const sources = [
  { id: 'fx', source: 'Kraken EUR/USD', simulated: false },
  { id: 'weather', source: 'Open-Meteo Paris', simulated: false },
  { id: 'stats', source: 'Frankfurter EUR/USD daily reference', simulated: false },
  { id: 'inventory', source: 'Simulated inventory', simulated: true },
  { id: 'sales', source: 'Simulated sales', simulated: true },
];
const tools = [
  {
    name: 'live_list',
    description: 'List available series and identify simulations without fetching data.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'live_read',
    description: 'Read one series. at and point timestamps t are epoch milliseconds; v is the value. Inventory and sales are simulations only. The daily reference is not an intraday quote.',
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['id'],
      properties: { id: { type: 'string', enum: sources.map(s => s.id) } },
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
];

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const error = (code, message) => ({ error: { code, message } });
const invalid = error(-32602, 'Invalid tool name or arguments');
const success = value => ({ result: { content: [{ type: 'text', text: JSON.stringify(value) }] } });

async function dispatch(method, params = {}) {
  if (!object(params)) return invalid;
  if (method === 'initialize') return { result: {
    protocolVersion: versions.includes(params.protocolVersion) ? params.protocolVersion : versions[0],
    capabilities: { tools: {} }, serverInfo: { name: 'kaby-live', version: '1.0.0' },
  } };
  if (method === 'ping') return { result: {} };
  if (method === 'tools/list') return { result: { tools } };
  if (method !== 'tools/call') return error(-32601, 'Method not found');

  const { name, arguments: args = {} } = params;
  if (!object(args)) return invalid;
  if (name === 'live_list') return Object.keys(args).length ? invalid : success({ sources });
  if (name !== 'live_read' || Object.keys(args).length !== 1) return invalid;
  const source = sources.find(s => s.id === args.id);
  if (!source) return invalid;
  try {
    const data = source.simulated ? await loadLocal(source.id) : await load(source.id, AbortSignal.timeout(15000));
    return success({ ...data, ...source });
  } catch {
    return { result: { isError: true, content: [{ type: 'text', text: `${source.source} unavailable` }] } };
  }
}

function send(id, response) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, ...response })}\n`);
}
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  let request;
  try { request = JSON.parse(line); } catch { send(null, error(-32700, 'Parse error')); continue; }
  if (!object(request) || request.jsonrpc !== '2.0' || typeof request.method !== 'string' ||
      ('id' in request && typeof request.id !== 'string' && !Number.isSafeInteger(request.id))) {
    send(null, error(-32600, 'Invalid request'));
    continue;
  }
  if ('id' in request) send(request.id, await dispatch(request.method, request.params));
}
