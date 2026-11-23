const STORAGE_KEY = 'accentColor';
const DEFAULT_ACCENT = '#f97316';

function hexToRgbTriplet(hex: string): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `${r} ${g} ${b}`;
}

// A picked color has no "hover" shade of its own — this derives one by
// darkening ~15%, the same relationship the original hardcoded pair
// (#f97316 -> #ea580c) already had, so every existing hover/active state
// across the app keeps looking intentional instead of identical-to-rest.
function darken(hex: string, amount = 0.15): string {
  const clean = hex.replace('#', '');
  const r = Math.round(parseInt(clean.slice(0, 2), 16) * (1 - amount));
  const g = Math.round(parseInt(clean.slice(2, 4), 16) * (1 - amount));
  const b = Math.round(parseInt(clean.slice(4, 6), 16) * (1 - amount));
  return `${r} ${g} ${b}`;
}

/**
 * Applies an accent color app-wide by setting the two CSS custom
 * properties tailwind.config.js's `accent`/`accent-hover` colors are
 * defined against (rgb(var(...) / <alpha-value>)) — every bg-accent,
 * text-accent-hover, border-accent/30 etc. utility across the whole app
 * picks this up immediately, with no per-page wiring needed.
 */
export function applyAccentColor(hex: string) {
  const root = document.documentElement;
  root.style.setProperty('--color-accent-rgb', hexToRgbTriplet(hex));
  root.style.setProperty('--color-accent-hover-rgb', darken(hex));
}

export function getStoredAccentColor(): string {
  return localStorage.getItem(STORAGE_KEY) || DEFAULT_ACCENT;
}

export function setStoredAccentColor(hex: string) {
  localStorage.setItem(STORAGE_KEY, hex);
  applyAccentColor(hex);
}

export function resetAccentColor() {
  localStorage.removeItem(STORAGE_KEY);
  applyAccentColor(DEFAULT_ACCENT);
}

export { DEFAULT_ACCENT };

// Runs once on first import (main.tsx imports this before rendering) —
// same "apply before paint" intent as index.html hardcoding class="dark"
// for the pre-login pages, so a returning user with a custom color
// doesn't see a flash of default orange before React mounts.
applyAccentColor(getStoredAccentColor());
