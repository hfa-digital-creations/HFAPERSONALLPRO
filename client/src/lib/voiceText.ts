// Pure text helpers for the hands-free voice agent: wake-name matching,
// turning a markdown reply into something speakable, and reading yes/no or
// "that's all" intent out of a transcript.

export const DEFAULT_WAKE_WORD = 'Hey HFA';

const GREETING_WORDS = new Set(['hey', 'hi', 'hello', 'ok', 'okay', 'hay', 'he', 'a', 'yo']);

function tokenize(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[.,!?;:'"()\-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  // Recognizers often spell initialisms out ("h f a") — glue runs of single
  // letters back together so "hey h f a" matches "hey hfa". Only glues
  // letters that were spoken one at a time.
  const out: string[] = [];
  let prevIsLetterRun = false;
  for (const w of words) {
    const isLetter = w.length === 1 && /[a-z]/.test(w);
    if (isLetter && prevIsLetterRun) {
      out[out.length - 1] += w;
    } else {
      out.push(w);
      prevIsLetterRun = isLetter && !GREETING_WORDS.has(w);
    }
  }
  return out;
}

function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

export interface WakeMatch {
  /** Whatever was said after the wake name ("Hey HFA, show me today's leads" -> "show me todays leads"). */
  remainder: string;
}

/**
 * Detects the wake name in a transcript. If the configured wake word starts
 * with a greeting ("Hey HFA"), a greeting word must precede the name so the
 * assistant doesn't wake every time someone says "the HFA invoice"; the
 * name itself tolerates one character of mis-hearing ("hey hefa").
 */
export function matchWakeWord(transcript: string, wakeWord: string): WakeMatch | null {
  const wakeTokens = tokenize(wakeWord);
  const requiresGreeting = wakeTokens.length > 1 && GREETING_WORDS.has(wakeTokens[0]);
  const nameJoined = (requiresGreeting ? wakeTokens.slice(1) : wakeTokens).join('');
  if (!nameJoined) return null;
  const tolerance = nameJoined.length >= 3 ? 1 : 0;
  const tokens = tokenize(transcript);

  for (let i = 0; i < tokens.length; i++) {
    const nameStart = requiresGreeting ? i + 1 : i;
    if (requiresGreeting && !GREETING_WORDS.has(tokens[i])) continue;
    // The name may come back split across up to 3 tokens ("hf a") — take
    // the closest join (longest on ties) so no stray letter is left over.
    const allowed = requiresGreeting ? tolerance : nameJoined.length >= 5 ? 1 : 0;
    let joined = '';
    let best: { len: number; dist: number } | null = null;
    for (let len = 1; len <= 3 && nameStart + len <= tokens.length; len++) {
      joined += tokens[nameStart + len - 1];
      const dist = levenshtein(joined, nameJoined);
      if (dist <= allowed && (!best || dist <= best.dist)) best = { len, dist };
    }
    if (best) return { remainder: tokens.slice(nameStart + best.len).join(' ') };
  }
  return null;
}

const END_PHRASES =
  /^(thanks|thank you|thank you so much|that'?s all|that is all|that'?s it|stop|bye|bye bye|goodbye|good bye|nothing|nothing else|no thanks|no thank you|i'?m done|i am done|never mind|go to sleep|exit|podhum|pothum|seri bye|ok bye|nandri)\b/;
// Tamil script has no ASCII word boundaries, so these are prefix checks.
const TAMIL_END_PREFIXES = ['போதும்', 'நன்றி', 'சரி bye', 'பை பை', 'வேற ஒன்னும் இல்ல', 'ஒன்னும் வேணாம்'];

/** "Thanks, that's all" / "போதும்" ends the conversation; "thanks, now show me leads" doesn't. */
export function isEndOfConversation(transcript: string): boolean {
  const t = transcript.toLowerCase().replace(/[.,!?]/g, '').trim();
  if (t.split(/\s+/).length > 6) return false;
  return END_PHRASES.test(t) || t === 'பை' || TAMIL_END_PREFIXES.some((p) => t.startsWith(p));
}
