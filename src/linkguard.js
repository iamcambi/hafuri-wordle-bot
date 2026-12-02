import { silentMessage } from './notifications.js';

// Matches twitter.com / x.com (and mobile./www. variants) status-style links.
const LINK_RE = /https?:\/\/(?:www\.|mobile\.)?(?:twitter\.com|x\.com)(?:\/[^\s<>()]*)?/gi;
const MODE = () => (process.env.TWITTER_LINK_MODE || 'reroute').toLowerCase();
const MIRROR = () => process.env.TWITTER_MIRROR_HOST || 'fxtwitter.com';

export function findTwitterLinks(content = '') {
  // Ignore links wrapped in <...> only if the user deliberately suppressed embeds? No: still handle them.
  return [...content.matchAll(LINK_RE)].map((m) => m[0]);
}

export function rerouteLink(url) {
  const u = new URL(url);
  u.hostname = MIRROR();
  return u.toString();
}

/** Returns the replacement text for a message, or null if nothing to do. */
export function buildReplacement(content, mode = MODE()) {
  const links = findTwitterLinks(content);
  if (!links.length) return null;
  if (mode === 'block') return { links, text: null };
  const text = content.replace(LINK_RE, (l) => rerouteLink(l));
  return { links, text };
}

/**
 * Block or reroute Twitter/X links in community channels.
 * Returns true if the message was handled.
 */
export async function guardTwitterLinks(message) {
  if (!message.guildId) return false;
  const result = buildReplacement(message.content || '');
  if (!result) return false;
  const mention = `<@${message.author.id}>`;
  let deleted = true;
  try {
    await message.delete();
  } catch {
    deleted = false;
  }
  let body;
  if (result.text === null) {
    body = deleted
      ? `${mention}, Twitter/X links aren't allowed in this server, so I removed your message.`
      : `${mention}, Twitter/X links aren't allowed in this server.`;
  } else {
    body = deleted
      ? `${mention} shared:\n${result.text}`
      : `Embed-friendly version:\n${result.text}`;
  }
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
