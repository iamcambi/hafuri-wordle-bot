import assert from 'node:assert/strict';
const { buildReplacement, guardTwitterLinks } = await import('../src/linkguard.js');
const bad = [
  'https://twitter.com/a/status/1', 'https://x.com/a/status/1?s=20', 'http://www.twitter.com/a', 'https://mobile.twitter.com/a',
  'https://vxtwitter.com/a/status/1', 'https://fxtwitter.com/a/status/1', 'https://c.vxtwitter.com/a', 'https://d.fxtwitter.com/a',
  'https://fixupx.com/a/status/1', 'https://fixvx.com/a', 'https://t.co/AbC123', 'https://pbs.twimg.com/media/x.jpg',
  'https://nitter.net/a', 'https://xcancel.com/a/status/1', 'https://girlcockx.com/a', 'https://twittpr.com/a',
  'twitter.com/a/status/1', 'x.com/a', 'check vxtwitter.com/a/status/1 out', 'HTTPS://X.COM/A',
  'https://facebook.com/a', 'https://www.facebook.com/share/p/1', 'https://m.facebook.com/a', 'https://fb.watch/abc', 'https://fb.me/x', 'https://l.facebook.com/l.php?u=1',
];
for (const u of bad) assert.ok(buildReplacement('see ' + u + ' ok'), u);
const good = ['https://example.com/x.com', 'https://notx.com/a', 'https://box.com/a', 'https://x.community/a', 'https://x.com.evil.org/a',
  'https://notfacebook.com/a', 'mail me at a@x.com', 'hello world', 'https://wikipedia.org/wiki/Twitter', 'https://t.company.org/a', 'about.com'];
for (const u of good) assert.equal(buildReplacement('see ' + u), null, u);
function msg(content, { guild = 'g', canDelete = true } = {}) {
  const o = { sent: [], replied: [], deleted: false, content, guildId: guild, author: { id: 'u1' },
    delete: async () => { if (!canDelete) throw Error('no perms'); o.deleted = true; },
    channel: { send: async (p) => o.sent.push(p) }, reply: async (p) => o.replied.push(p) };
  return o;
}
let m = msg('hi https://vxtwitter.com/a/status/1');
assert.ok(await guardTwitterLinks(m));
assert.ok(m.deleted && m.sent.length === 1);
assert.equal(m.sent[0].flags, 4096);
assert.deepEqual(m.sent[0].allowedMentions.users, []);
assert.deepEqual(m.sent[0].allowedMentions.parse, []);
m = msg('https://x.com/a/status/1', { canDelete: false });
assert.ok(await guardTwitterLinks(m));
assert.equal(m.replied.length, 1);
assert.equal(await guardTwitterLinks(msg('https://x.com/a', { guild: null })), false);
assert.equal(await guardTwitterLinks(msg('nothing here')), false);
console.log('linkguard ok');
