import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type AiWidgetMode = 'compact' | 'fullscreen' | 'dock';
export type AiStatus = 'idle' | 'listening' | 'thinking' | 'speaking';

interface BubblePosition {
  bottom: number;
  right: number;
}

interface AiWidgetState {
  isOpen: boolean;
  mode: AiWidgetMode;
  position: BubblePosition;
  status: AiStatus;
  speakReplies: boolean;
  thinkingStatus: string | null;
  toggleOpen: () => void;
  open: () => void;
  close: () => void;
  setMode: (mode: AiWidgetMode) => void;
  setPosition: (position: BubblePosition) => void;
  setStatus: (status: AiStatus) => void;
  setSpeakReplies: (value: boolean) => void;
  setThinkingStatus: (status: string | null) => void;
}

// Position is stored as distance-from-bottom-right rather than absolute x/y
// so it stays sane across window resizes (a fixed bottom/right offset never
// drifts off-screen the way a stale top/left pair would after a resize).
const DEFAULT_POSITION: BubblePosition = { bottom: 24, right: 24 };

export const useAiWidgetStore = create<AiWidgetState>()(
  persist(
    (set) => ({
      isOpen: false,
      mode: 'compact',
      position: DEFAULT_POSITION,
      status: 'idle',
      speakReplies: true,
      thinkingStatus: null,
      toggleOpen: () => set((s) => ({ isOpen: !s.isOpen })),
      open: () => set({ isOpen: true }),
      close: () => set({ isOpen: false }),
      setMode: (mode) => set({ mode }),
      setPosition: (position) => set({ position }),
      setStatus: (status) => set({ status }),
      setSpeakReplies: (speakReplies) => set({ speakReplies }),
      setThinkingStatus: (thinkingStatus) => set({ thinkingStatus }),
    }),
    {
      name: 'ai-widget-ui',
      partialize: (s) => ({ mode: s.mode, position: s.position, speakReplies: s.speakReplies }),
    }
  )
);
