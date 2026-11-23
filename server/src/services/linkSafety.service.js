import { env } from '../config/env.js';

const URL_REGEX = /https?:\/\/[^\s<>"')]+/gi;

export function extractUrls(text) {
  if (!text) return [];
  return [...new Set(text.match(URL_REGEX) || [])];
}

// Google Safe Browsing Lookup API — real threat-intelligence check
// (malware/social engineering/unwanted software), not a guessed
// heuristic. Returns null (not false) when unconfigured so the caller
// can tell "checked, found safe" apart from "never checked at all" and
// never claims a link is safe without actually having verified it.
export async function checkUrlSafety(urls) {
  if (!env.safeBrowsing.apiKey || urls.length === 0) return null;

  const res = await fetch(`https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${env.safeBrowsing.apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client: { clientId: 'hfa-os', clientVersion: '1.0.0' },
      threatInfo: {
        threatTypes: ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE', 'POTENTIALLY_HARMFUL_APPLICATION'],
        platformTypes: ['ANY_PLATFORM'],
        threatEntryTypes: ['URL'],
        threatEntries: urls.map((url) => ({ url })),
      },
    }),
  });
  if (!res.ok) {
    throw new Error(`Safe Browsing check failed: ${res.status} ${await res.text()}`);
  }
  const data = await res.json();
  const matches = data.matches || [];
  return {
    unsafe: matches.length > 0,
    unsafeUrls: [...new Set(matches.map((m) => m.threat?.url).filter(Boolean))],
    threatTypes: [...new Set(matches.map((m) => m.threatType))],
  };
}
