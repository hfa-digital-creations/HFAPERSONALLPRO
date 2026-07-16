import { create } from 'zustand';

export interface AiContextEntity {
  type: string;
  id: string;
  label: string;
}

interface AiContextState {
  route: string;
  routeLabel: string;
  entity: AiContextEntity | null;
  setRouteContext: (route: string, routeLabel: string) => void;
  setEntityContext: (entity: AiContextEntity) => void;
  clearEntityContext: () => void;
}

// Read (never mutated directly) by AiWidget's sendMessage so every /ai/chat
// turn carries "what is the user looking at right now" without the user
// having to say it — see ai-engine/index.js's buildSystemPrompt for how the
// server turns this into a system-prompt line.
export const useAiContextStore = create<AiContextState>((set) => ({
  route: '/',
  routeLabel: 'Dashboard',
  entity: null,
  setRouteContext: (route, routeLabel) => set({ route, routeLabel }),
  setEntityContext: (entity) => set({ entity }),
  clearEntityContext: () => set({ entity: null }),
}));
