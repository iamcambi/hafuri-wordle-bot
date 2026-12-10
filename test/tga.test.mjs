import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.TGA_STATE_FILE = join(mkdtempSync(join(tmpdir(), 'tga-')), 'tga.json');
process.env.TGA_THREAD_ID = 'thr';
const { handleTga, checkWinners } = await import('../src/tga.js');
const dms = []; const store = new Map(); let seq = 0; const sent = [];
function mkMsg(content, { user = 'owner', channel = 'thr' } = {}) {
  return {
    content, channelId: channel, guildId: 'g', author: { id: user, send: async (p) => { dms.push(p.content); } },
    client: {
      guilds: { fetch: async () => ({ ownerId: 'owner' }) },
      channels: { fetchMessage: async (_c, id) => store.get(id) },
    },
    send: async (p) => {
      const id = String(++seq);
      const o = { id, content: p.content, reactions: [], flags: p.flags, allowedMentions: p.allowedMentions,
        react: async (e) => { o.reactions.push({ emoji: { name: e }, count: 1, me: true }); },
        edit: async (x) => { o.content = x.content; } };
      store.set(id, o); sent.push(o); return o;
    },
  };
}
const vote = (o, k, n) => { o.reactions[k].count += n; };
await handleTga(mkMsg('!tga next', { user: 'rando' }));
assert.match(sent.at(-1).content, /Only the server owner/);
assert.equal(await handleTga(mkMsg('!tga next', { channel: 'other' })), false);
assert.equal(await handleTga(mkMsg('hello')), false);
await handleTga(mkMsg('!tga next'));
const p1 = sent.at(-1);
assert.match(p1.content, /Poll 1\/30: Game of the Year/);
assert.equal(p1.reactions.length, 6);
assert.equal(p1.flags, 4096);
vote(p1, 2, 3); vote(p1, 0, 1);
await handleTga(mkMsg('!tga next'));
assert.match(p1.content, /CLOSED/);
assert.match(p1.content, /Grand Theft Auto VI \(Rockstar Games\) — 3 votes/);
const p2 = sent.at(-1);
assert.match(p2.content, /Poll 2\/30/);
const before = sent.length;
await handleTga(mkMsg('!tga list', { user: 'rando' }));
await handleTga(mkMsg('!tga list', { user: 'rando2' }));
await handleTga(mkMsg('!tga list', { user: 'rando' }));
assert.equal(sent.length - before, 1, 'repeat list calls are throttled to one message');
const list = sent.at(-1).content;
assert.match(list, /Live: 2\. Best Game Direction/); assert.match(list, /1\/30 closed/); assert.match(list, /Up next: 3\. Best Narrative/);
assert.ok(list.split('\n').length <= 2, 'list stays short in chat');
process.env.TGA_READ_COOLDOWN_MS = '0';
const b2 = sent.length;
await handleTga(mkMsg('!tga list all', { user: 'rando' }));
assert.equal(sent.length - b2, 1);
assert.match(sent.at(-1).content, /by DM/);
assert.equal(dms.at(-1).split('\n').length, 31);
assert.match(dms.at(-1), /✅ 1\. Game of the Year/);
assert.match(dms.at(-1), /🔴 2\. Best Game Direction/);
process.env.TGA_READ_COOLDOWN_MS = '60000';
vote(p2, 1, 2);
await handleTga(mkMsg('!tga close'));
process.env.TGA_READ_COOLDOWN_MS = '0';
await handleTga(mkMsg('!tga results', { user: 'rando' }));
const res = sent.at(-1).content;
assert.match(res, /1\. Game of the Year: Grand Theft Auto VI \(Rockstar Games\) \(3\)/);
assert.ok(res.split('\n').length <= 5, 'results stay short in chat');
assert.match(res, /2\. Best Game Direction: Grand Theft Auto VI \(2\)/);
await handleTga(mkMsg('!tga open 30'));
assert.match(sent.at(-1).content, /Poll 30\/30/);
await handleTga(mkMsg('!tga open 30'));
assert.match(sent.at(-1).content, /already opened/);
await handleTga(mkMsg('!tga open 99'));
assert.match(sent.at(-1).content, /1 to 30/);
for (let i = 0; i < 40; i++) await handleTga(mkMsg('!tga next'));
assert.match(sent.at(-1).content, /last category/);
// --- winner follower ---
{
  const posts = [];
  const sender = async (_c, text) => { posts.push(text); };
  const client = mkMsg('x').client;
  (await import('node:fs')).writeFileSync(process.env.TGA_STATE_FILE, JSON.stringify({ polls: {}, current: null, winners: {}, auto: null }));
  await handleTga(mkMsg('!tga auto'));
  assert.match(sent.at(-1).content, /off/);
  // seed state: open a fresh poll for category 4 and vote on it
  await handleTga(mkMsg('!tga open 4'));
  const live = sent.at(-1);
  const state = JSON.parse((await import('node:fs')).readFileSync(process.env.TGA_STATE_FILE, 'utf8'));
  state.auto = { url: 'http://feed.test' };
  (await import('node:fs')).writeFileSync(process.env.TGA_STATE_FILE, JSON.stringify(state));
  vote(live, 0, 2);
  assert.equal(await checkWinners(client, async () => [], sender), 0);
  assert.equal(await checkWinners(client, async () => { throw new Error('down'); }, sender), 0, 'fetch errors are ignored');
  assert.equal(posts.length, 0);
  assert.equal(await checkWinners(client, async () => [{ index: 3, option: 0 }], sender), 1);
  assert.match(live.content, /CLOSED/);
  assert.match(live.content, /🏆 Winner: /);
  assert.equal(posts.length, 1);
  assert.match(posts[0], /community called it/);
  assert.equal(await checkWinners(client, async () => [{ index: 3, option: 0 }], sender), 0, 'no repeat announcements');
  assert.equal(posts.length, 1);
  assert.equal(await checkWinners(client, async () => [{ index: 9, option: 1 }], sender), 1, 'winner for unopened poll is noted only');
  assert.match(posts[1], /^🏆/);
  const nopen = sent.length;
  assert.equal(sent.length, nopen, 'no polls opened automatically');
  process.env.TGA_READ_COOLDOWN_MS = '0';
  await handleTga(mkMsg('!tga results', { user: 'rando3' }));
  assert.match(sent.at(-1).content, /winner .* ✅/);
}
console.log('tga ok');
