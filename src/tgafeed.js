// Follows a public live-results page and extracts announced winners.
// Supports (a) table rows "Category | Winner | Nominees" and (b) prose such as
// "Best Narrative: the winner is X". Only ever matches nominees from our own list.
import { readFileSync } from 'node:fs';

const POLLS = JSON.parse(readFileSync(new URL('./tga-polls.json', import.meta.url), 'utf8'));
const norm = (s) => s.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
const NOT_YET = /^(not announced( yet)?|tbd|tba|n\/a|-+|—|pending|to be announced|coming soon)?$/i;

export function htmlToLines(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<\/(td|th)>/gi, ' | ')
    .replace(/<\/(tr|p|div|li|h[1-6]|section|article)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&#0?39;|&rsquo;|&lsquo;/g, "'").replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"')
    .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

function matchOption(i, text) {
  const t = ` ${norm(text)} `;
  const hits = POLLS[i][1].map((o, k) => [k, norm(o.replace(/\s*\(.*\)\s*$/, ''))]).filter(([, n]) => n && t.includes(` ${n} `));
  // a longer option name contained in another option's name wins; require a single distinct hit
  const best = hits.filter(([, n]) => !hits.some(([, m]) => m !== n && m.includes(n)));
  return best.length === 1 ? best[0][0] : -1;
}

/** Returns [{index, option}] for every category with a clearly announced winner. */
export function extractWinners(html) {
  const lines = htmlToLines(html);
  const out = new Map();
  const catIdx = POLLS.map(([title]) => norm(title));
  for (const line of lines) {
    // (a) table row: "<category> | <winner> | <nominees...>"
    const cells = line.split('|').map((c) => c.trim()).filter((c, n, a) => c || n < a.length);
    if (cells.length >= 3) {
      const ci = catIdx.indexOf(norm(cells[0]));
      if (ci >= 0 && !NOT_YET.test(cells[1])) {
        const k = matchOption(ci, cells[1]);
        if (k >= 0) out.set(ci, k);
      }
      continue;
    }
    // (b) prose: category title + winner cue + exactly one nominee in the same line
    const n = norm(line);
    if (!/\b(wins?|won|winner|goes to|takes? home|awarded)\b/.test(n)) continue;
    const mentioned = catIdx.map((c, i) => (n.includes(c) ? i : -1)).filter((i) => i >= 0);
    if (mentioned.length !== 1) continue;
    const k = matchOption(mentioned[0], line.replace(new RegExp(POLLS[mentioned[0]][0], 'i'), ' '));
    if (k >= 0) out.set(mentioned[0], k);
  }
  return [...out].map(([index, option]) => ({ index, option }));
}

export async function fetchWinners(url, fetchImpl = fetch) {
  const res = await fetchImpl(url, { headers: { 'user-agent': 'Mozilla/5.0 (Server_Bot winner follower)' }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return extractWinners(await res.text());
}
