import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { silentMessage } from './notifications.js';

const POLLS = JSON.parse(readFileSync(new URL('./tga-polls.json', import.meta.url), 'utf8'));
const KEYS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣'];
const stateFile = () => process.env.TGA_STATE_FILE || fileURLToPath(new URL('../data/tga.json', import.meta.url));
const threadId = () => process.env.TGA_THREAD_ID;

function load() {
  try { return JSON.parse(readFileSync(stateFile(), 'utf8')); } catch { return { polls: {}, current: null }; }
}
function save(state) {
  const f = stateFile();
  mkdirSync(dirname(f), { recursive: true });
  const tmp = `${f}.tmp`;
  writeFileSync(tmp, JSON.stringify(state));
  renameSync(tmp, f);
}

function pollText(i, { closed = false, tally = null } = {}) {
  const [title, opts] = POLLS[i];
  const head = `**Poll ${i + 1}/${POLLS.length}: ${title}**${closed ? ' - CLOSED' : ''}`;
  const lines = opts.map((o, k) => `${KEYS[k]} ${o}${tally ? ` — ${tally[k]} vote${tally[k] === 1 ? '' : 's'}` : ''}`);
  if (closed) return `${head}\n${lines.join('\n')}`;
  return `${head}\n${lines.join('\n')}\nReact with the number of your pick. Votes lock when this poll closes.`;
}

async function tallyFor(message, entry) {
  const m = await message.client.channels.fetchMessage(message.channelId, entry.messageId);
  const counts = POLLS[entry.index][1].map(() => 0);
  for (const r of m.reactions || []) {
    const k = KEYS.indexOf(r.emoji?.name);
    if (k >= 0 && k < counts.length) counts[k] = Math.max(0, (r.count || 0) - (r.me ? 1 : 0));
  }
  return { counts, m };
}

async function isHost(message) {
  const extra = (process.env.TGA_HOST_IDS || '').split(',').filter(Boolean);
  if (extra.includes(message.author.id)) return true;
  try {
    const guild = await message.client.guilds.fetch(message.guildId);
    return guild.ownerId === message.author.id;
  } catch { return false; }
}

async function closeCurrent(message, state) {
  if (state.current === null) return null;
  const entry = state.polls[state.current];
  const { counts, m } = await tallyFor(message, entry);
  await m.edit({ content: pollText(entry.index, { closed: true, tally: counts }), allowedMentions: { parse: [] } });
  entry.closed = true; entry.counts = counts;
  state.current = null;
  save(state);
  return entry;
}

async function openPoll(message, state, i) {
  await closeCurrent(message, state);
  const sent = await message.send(silentMessage(pollText(i)));
  for (let k = 0; k < POLLS[i][1].length; k++) await sent.react(KEYS[k]);
  state.polls[i] = { index: i, messageId: sent.id, closed: false };
  state.current = i;
  save(state);
}

function winnerLine(entry) {
  const [title, opts] = POLLS[entry.index];
  const max = Math.max(...entry.counts);
  if (max === 0) return `${entry.index + 1}. ${title}: no votes`;
  const top = opts.filter((_, k) => entry.counts[k] === max);
  return `${entry.index + 1}. ${title}: ${top.join(' / ')} (${max})`;
}

// Read-only commands (list/results/help) share a per-thread cooldown so they
// cannot flood the chat. While cooling down the bot stays silent.
const lastRead = new Map();
const cooldownMs = () => Number(process.env.TGA_READ_COOLDOWN_MS ?? 60000);

const send = (message, text) => message.send(silentMessage(text));

export async function handleTga(message) {
  if (!threadId() || message.channelId !== threadId()) return false;
  const content = (message.content || '').trim();
  const m = content.match(/^!tga(?:\s+(\S+))?(?:\s+(.+))?$/i);
  if (!m) return false;
  const cmd = (m[1] || 'help').toLowerCase();
  const arg = (m[2] || '').trim();
  const state = load();
  const hostOnly = ['next', 'open', 'close'];
  if (hostOnly.includes(cmd) && !(await isHost(message))) {
    await send(message, 'Only the server owner can open or close polls. Use `!tga list` or `!tga results` to follow along.');
    return true;
  }
  if (['help', 'list', 'results'].includes(cmd) && !(await isHost(message))) {
    const key = `${message.channelId}:${cmd}`;
    const now = Date.now();
    if (now - (lastRead.get(key) || 0) < cooldownMs()) return true;
    lastRead.set(key, now);
  }
  if (cmd === 'help') {
    await send(message, [
      '**Game Awards polls** - one live poll at a time, so nothing to scroll through.',
      '`!tga list` - every category in one compact list',
      '`!tga results` - winners of the community votes so far, in one message',
      'Host only: `!tga next` opens the next category (and closes the current one), `!tga open <number>` jumps to a category, `!tga close` closes the live one.',
    ].join('\n'));
  } else if (cmd === 'list') {
    const lines = POLLS.map(([title], i) => {
      const e = state.polls[i];
      const mark = state.current === i ? '🔴 LIVE' : e?.closed ? '✅' : '▫️';
      return `${mark} ${i + 1}. ${title}`;
    });
    await send(message, `**All categories** (🔴 live, ✅ closed)\n${lines.join('\n')}`);
  } else if (cmd === 'results') {
    const closed = Object.values(state.polls).filter((e) => e.closed).sort((a, b) => a.index - b.index);
    let live = '';
    if (state.current !== null) {
      const { counts } = await tallyFor(message, state.polls[state.current]);
      live = `\n🔴 Live now: ${POLLS[state.current][0]} (${counts.reduce((a, b) => a + b, 0)} votes so far)`;
    }
    await send(message, closed.length
      ? `**Community picks so far**\n${closed.map(winnerLine).join('\n')}${live}`
      : `No polls have closed yet.${live}`);
  } else if (cmd === 'next') {
    let i = 0;
    while (i < POLLS.length && state.polls[i]) i++;
    if (i >= POLLS.length) {
      await closeCurrent(message, state);
      await send(message, 'That was the last category. Use `!tga results` for the full community picks.');
    } else await openPoll(message, state, i);
  } else if (cmd === 'open') {
    const n = parseInt(arg, 10);
    if (!(n >= 1 && n <= POLLS.length)) await send(message, `Pick a category number from 1 to ${POLLS.length} (see \`!tga list\`).`);
    else if (state.polls[n - 1]) await send(message, `Poll ${n} was already opened.`);
    else await openPoll(message, state, n - 1);
  } else if (cmd === 'close') {
    if (state.current === null) await send(message, 'No poll is live right now.');
    else await closeCurrent(message, state);
  } else {
    await send(message, 'Unknown command. Try `!tga help`.');
  }
  return true;
}
