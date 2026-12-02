import assert from 'node:assert/strict';
process.env.TWITTER_LINK_MODE = 'reroute';
const { buildReplacement, guardTwitterLinks } = await import('../src/linkguard.js');
const r = buildReplacement('look https://x.com/a/status/1?s=20 and https://twitter.com/b/status/2 ok', 'reroute');
assert.equal(r.text, 'look https://fxtwitter.com/a/status/1?s=20 and https://fxtwitter.com/b/status/2 ok');
assert.equal(buildReplacement('https://example.com/x.com', 'reroute'), null);
assert.equal(buildReplacement('https://notx.com/a', 'reroute'), null);
assert.equal(buildReplacement('https://x.com/a', 'block').text, null);
for (const u of ['https://facebook.com/a','https://www.facebook.com/share/p/1','https://m.facebook.com/a','https://fb.watch/abc','https://fb.me/x','https://l.facebook.com/l.php?u=1'])
  assert.equal(buildReplacement('see '+u, 'reroute').text, null, u);
assert.equal(buildReplacement('https://notfacebook.com/a','reroute'), null);
assert.equal(buildReplacement('https://facebook.com.evil.org/a','reroute'), null);
assert.equal(buildReplacement('https://example.com/facebook.com','reroute'), null);
function msg(content, { guild = 'g', canDelete = true } = {}) {
  const o = { sent: [], replied: [], deleted: false, content, guildId: guild, author: { id: 'u1' },
    delete: async () => { if (!canDelete) throw Error('no perms'); o.deleted = true; },
    channel: { send: async (p) => o.sent.push(p) }, reply: async (p) => o.replied.push(p) };
  return o;
}
let m = msg('hi https://x.com/a/status/1');
assert.ok(await guardTwitterLinks(m));
assert.ok(m.deleted && m.sent.length === 1);
assert.ok(m.sent[0].content.includes('fxtwitter.com/a/status/1'));
assert.equal(m.sent[0].flags, 4096);
assert.deepEqual(m.sent[0].allowedMentions.users, []);
m = msg('https://x.com/a/status/1', { canDelete: false });
assert.ok(await guardTwitterLinks(m));
assert.equal(m.replied.length, 1);
m = msg('https://x.com/a', { guild: null });
assert.equal(await guardTwitterLinks(m), false);
m = msg('nothing here');
assert.equal(await guardTwitterLinks(m), false);
process.env.TWITTER_LINK_MODE = 'block';
m = msg('https://twitter.com/a/status/1');
await guardTwitterLinks(m);
assert.ok(m.deleted && m.sent[0].content.includes("aren't allowed"));
process.env.TWITTER_LINK_MODE = 'reroute';
m = msg('https://www.facebook.com/someone/posts/1');
assert.ok(await guardTwitterLinks(m));
assert.ok(m.deleted && m.sent[0].content.includes('Facebook'));
assert.equal(m.sent[0].flags, 4096);
console.log('linkguard ok');
