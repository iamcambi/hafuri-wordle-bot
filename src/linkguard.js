import { silentMessage } from './notifications.js';

// Domains that are blocked everywhere in the community: Twitter/X, its
// shorteners and CDN, embed-fixer mirrors (vxtwitter, fxtwitter, fixupx...),
// Nitter-style frontends, and Facebook. Subdomains are matched too.
export const BLOCKED_DOMAINS = [
  'twitter.com', 'x.com', 't.co', 'twimg.com', 'twitter.co',
  'vxtwitter.com', 'fxtwitter.com', 'fixvx.com', 'fixupx.com', 'twittpr.com',
  'girlcockx.com', 'stupidpenisx.com', 'xcancel.com', 'nitter.net', 'nitter.cz',
  'nitter.poast.org', 'nitter.privacydev.net', 'nitter.it', 'nitter.nl',
  'facebook.com', 'fb.com', 'fb.me', 'fb.watch', 'fb.gg', 'fbcdn.net',
];

const esc = (d) => d.replace(/\./g, '\\.');
// Optional scheme; host must not be preceded by a word char, dot, dash or @
// (so notx.com, a.b@x.com and example.com/x.com do not match); must end at a
// host boundary (so x.com.evil.org and x.community do not match).
const BLOCK_RE = new RegExp(
  `(?<![\\w.@/-])(?:https?:\\/\\/)?(?:[a-z0-9-]+\\.)*(?:${BLOCKED_DOMAINS.map(esc).join('|')})(?![\\w-]|\\.[a-z0-9])(?:[\\/?#:][^\\s<>()]*)?`,
  'gi',
);

export function findBlockedLinks(content = '') {
  return [...content.matchAll(BLOCK_RE)].map((m) => m[0]);
}

/** Returns details for a message that should be blocked, or null. */
export function buildReplacement(content) {
  const links = findBlockedLinks(content);
  return links.length ? { links, text: null } : null;
}

/**
 * Delete messages containing Twitter/X (in any form, including mirrors) or
 * Facebook links, and post a silent notice. Returns true if handled.
 */
export async function guardTwitterLinks(message) {
  if (!message.guildId) return false;
  if (!buildReplacement(message.content || '')) return false;
  const mention = `<@${message.author.id}>`;
  let deleted = true;
  try {
    await message.delete();
  } catch {
    deleted = false;
  }
  const body = deleted
    ? `${mention}, Twitter/X (including mirrors like vxtwitter and fxtwitter) and Facebook links aren't allowed in this server, so I removed your message.`
    : `${mention}, Twitter/X (including mirrors like vxtwitter and fxtwitter) and Facebook links aren't allowed in this server.`;
  const payload = silentMessage(body);
  try {
    const channel = message.channel || await message.resolveChannel?.();
    if (deleted && channel) await channel.send(payload);
    else await message.reply(payload);
  } catch (err) {
    console.error('Link guard reply failed:', err?.message || err);
  }
  return true;
}
