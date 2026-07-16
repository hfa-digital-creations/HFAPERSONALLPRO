import { create } from 'zustand';

export interface ToolResult {
  tool: string | null;
  meta?: Record<string, unknown>;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  // Only ever set on the live turn that just arrived — reloaded history
  // (getRecentMessages returns role/content only, Phase 28's deliberate
  // choice not to persist tool turns) has no toolResults, so old messages
  // degrade to plain markdown on reload rather than erroring.
  toolResults?: ToolResult[];
}

export interface ConversationSummary {
  id: string;
  title: string;
  updated_at: string;
}

export const WELCOME_MESSAGE: ChatMessage = {
  role: 'assistant',
  content: "I'm the HFA OS CEO Agent. Ask me about clients, projects, or say things like \"Show pending quotations.\"",
};

interface AiChatState {
  messages: ChatMessage[];
  conversationId: string | null;
  conversations: ConversationSummary[];
  sending: boolean;
  transcribing: boolean;
  loadingHistory: boolean;
  // The in-progress assistant reply, built up token-by-token from
  // `ai:token` socket events while a request is in flight — shown as a
  // live-updating bubble, then discarded once the REST response lands and
  // the authoritative final message (with toolResults) is appended.
  // Stays empty for tool-selection turns (nothing streams) and for the
  // stub provider (no streaming support) — those just show the final
  // reply appearing all at once, same as before this phase.
  streamingDraft: string;
  setMessages: (messages: ChatMessage[]) => void;
  appendMessage: (message: ChatMessage) => void;
  setConversationId: (id: string | null) => void;
  setConversations: (conversations: ConversationSummary[]) => void;
  setSending: (sending: boolean) => void;
  setTranscribing: (transcribing: boolean) => void;
  setLoadingHistory: (loading: boolean) => void;
  appendStreamingDraft: (delta: string) => void;
  clearStreamingDraft: () => void;
  resetToNewChat: () => void;
}

// Lives outside AiAssistantPage (deleted in this phase) so the conversation
// survives navigating between routes — the floating widget mounts once in
// AppShell and reads/writes this store instead of route-scoped useState.
export const useAiChatStore = create<AiChatState>((set) => ({
  messages: [WELCOME_MESSAGE],
  conversationId: null,
  conversations: [],
  sending: false,
  transcribing: false,
  loadingHistory: true,
  streamingDraft: '',
  setMessages: (messages) => set({ messages }),
  appendMessage: (message) => set((s) => ({ messages: [...s.messages, message] })),
  setConversationId: (conversationId) => set({ conversationId }),
  setConversations: (conversations) => set({ conversations }),
  setSending: (sending) => set({ sending }),
  setTranscribing: (transcribing) => set({ transcribing }),
  setLoadingHistory: (loadingHistory) => set({ loadingHistory }),
  appendStreamingDraft: (delta) => set((s) => ({ streamingDraft: s.streamingDraft + delta })),
  clearStreamingDraft: () => set({ streamingDraft: '' }),
  resetToNewChat: () => set({ conversationId: null, messages: [WELCOME_MESSAGE], streamingDraft: '' }),
}));
