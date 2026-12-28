#!/usr/bin/env node
/** One tool call as the owner, the way a colleague's Claude does it:  node admin/call.mjs <tool> '<json>' [folder for the pictures]
 *  The key is read from the owner's keys file and never printed. */
import fs from 'node:fs';
const [tool, args = '{}', dir] = process.argv.slice(2);
const who = process.env.MCP_PERSON || 'owner';
const line = fs.readFileSync(process.env.MCP_KEYS || 'D:/lucid-ops/migration/env/mcp-team-keys.txt', 'utf8').split(/\r?\n/).find((l) => new RegExp(`^\\s*${who}\\b`).test(l)) || '';
const key = /lk_[A-Za-z0-9_-]+/.exec(line)?.[0]; if (!key) throw new Error(`no key for ${who}`);
const URL_ = process.env.MCP_URL || 'https://mcp.159.195.252.107.nip.io/mcp';
const rpc = async (method, params) => { const r = await fetch(URL_, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }); const j = await r.json(); if (j.error) throw new Error(j.error.message); return j.result; };
if (tool === 'list') { console.log((await rpc('tools/list', {})).tools.map((t) => t.name).join(' ')); process.exit(0); }
const r = await rpc('tools/call', { name: tool, arguments: JSON.parse(args.startsWith('@') ? fs.readFileSync(args.slice(1), 'utf8') : args) });
let n = 0;
for (const c of r.content) if (c.type === 'text') console.log(c.text); else if (c.type === 'image') { const f = `${dir || '.'}/${tool}-${++n}.jpg`; if (dir) fs.writeFileSync(f, Buffer.from(c.data, 'base64')); console.log(`[picture ${n}: ${Math.round(c.data.length * .75 / 1024)} KB${dir ? ' → ' + f : ''}]`); }
if (r.isError) process.exitCode = 1;
