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
  /** Live voice caption that is still being spoken (grows as words arrive). */
  voice?: boolean;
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
  loadingHistory: boolean;
  // The in-progress assistant reply, built up token-by-token from
  // `ai:token` socket events while a request is in flight — shown as a
  // live-updating bubble, then discarded once the REST response lands and
  // the authoritative final message (with toolResults) is appended.
  // Stays empty for tool-selection turns (nothing streams) and for the
  // stub provider (no streaming support) — those just show the final
  // reply appearing all at once, same as before this phase.
  streamingDraft: string;
  // Bumped by resetToNewChat() and switchConversation() — anything async
  // (sendMessage's in-flight POST /ai/chat, most notably) that captured
  // the generation value before the switch must re-check it before
  // mutating messages/conversationId, or a reply to a question asked in
  // the *old* conversation ends up appended to whatever's on screen now.
  // Confirmed live before this fix: clicking "New" mid-request let the
  // stale reply silently leak into the fresh, supposedly-empty chat.
  chatGeneration: number;
  setMessages: (messages: ChatMessage[]) => void;
  appendMessage: (message: ChatMessage) => void;
  /** Adds words to the current voice caption for this speaker, or starts a new one. */
  appendVoiceText: (role: ChatMessage['role'], text: string) => void;
  /** Attaches a tool result to the latest assistant voice message (or a new one). */
  attachVoiceToolResult: (result: ToolResult) => void;
  setConversationId: (id: string | null) => void;
  setConversations: (conversations: ConversationSummary[]) => void;
  setSending: (sending: boolean) => void;
  setLoadingHistory: (loading: boolean) => void;
  appendStreamingDraft: (delta: string) => void;
  clearStreamingDraft: () => void;
  resetToNewChat: () => void;
  /** Call before switching to a different conversation's messages (e.g.
   * loading past history) — same staleness problem resetToNewChat solves,
   * for the same reason. */
  bumpGeneration: () => void;
}

// Lives outside AiAssistantPage (deleted in this phase) so the conversation
// survives navigating between routes — the floating widget mounts once in
// AppShell and reads/writes this store instead of route-scoped useState.
export const useAiChatStore = create<AiChatState>((set) => ({
  messages: [WELCOME_MESSAGE],
  conversationId: null,
  conversations: [],
  sending: false,
  loadingHistory: true,
  streamingDraft: '',
  chatGeneration: 0,
  setMessages: (messages) => set({ messages }),
  appendMessage: (message) => set((s) => ({ messages: [...s.messages, message] })),
  appendVoiceText: (role, text) =>
    set((s) => {
      const last = s.messages[s.messages.length - 1];
      if (last?.voice && last.role === role) {
        return { messages: [...s.messages.slice(0, -1), { ...last, content: last.content + text }] };
      }
      return { messages: [...s.messages, { role, content: text.trimStart(), voice: true }] };
    }),
  attachVoiceToolResult: (result) =>
    set((s) => {
      const last = s.messages[s.messages.length - 1];
      if (last?.voice && last.role === 'assistant') {
        return { messages: [...s.messages.slice(0, -1), { ...last, toolResults: [...(last.toolResults || []), result] }] };
      }
      return { messages: [...s.messages, { role: 'assistant', content: '', voice: true, toolResults: [result] }] };
    }),
  setConversationId: (conversationId) => set({ conversationId }),
  setConversations: (conversations) => set({ conversations }),
  setSending: (sending) => set({ sending }),
  setLoadingHistory: (loadingHistory) => set({ loadingHistory }),
  appendStreamingDraft: (delta) => set((s) => ({ streamingDraft: s.streamingDraft + delta })),
  clearStreamingDraft: () => set({ streamingDraft: '' }),
  resetToNewChat: () =>
    set((s) => ({
      conversationId: null,
      messages: [WELCOME_MESSAGE],
      streamingDraft: '',
      sending: false,
      chatGeneration: s.chatGeneration + 1,
    })),
  bumpGeneration: () => set((s) => ({ chatGeneration: s.chatGeneration + 1 })),
}));
