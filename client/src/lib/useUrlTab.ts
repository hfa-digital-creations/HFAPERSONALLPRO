import { useSearchParams } from 'react-router-dom';

/**
 * A page's active tab, kept in the URL (?tab=… by default) instead of
 * component state. That makes every tab linkable and lets the AI
 * assistant's "go to CRM → WhatsApp" navigation switch tabs even when the
 * page is already open.
 */
export function useUrlTab<T extends string>(keys: readonly T[], fallback: T, param = 'tab'): [T, (next: T) => void] {
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = searchParams.get(param);
  const tab = raw && (keys as readonly string[]).includes(raw) ? (raw as T) : fallback;
  const setTab = (next: T) =>
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (next === fallback) p.delete(param);
        else p.set(param, next);
        // A new top-level tab starts on its default sub-tab.
        if (param === 'tab') p.delete('sub');
        return p;
      },
      { replace: false }
    );
  return [tab, setTab];
}
