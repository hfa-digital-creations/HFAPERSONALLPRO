import { useEffect } from 'react';
import { useAiWidgetStore } from '@/store/aiWidget.store';

// Ctrl+Space toggles the widget from anywhere in the app. Known trade-off,
// not worked around here: this combo doubles as an IME-toggle shortcut on
// some OS/keyboard layouts, so it may occasionally fire both.
export function useAiWidgetShortcut() {
  const toggleOpen = useAiWidgetStore((s) => s.toggleOpen);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.code === 'Space' && e.ctrlKey && !e.repeat) {
        e.preventDefault();
        toggleOpen();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleOpen]);
}
