export const conversationAgent = {
  key: 'conversation',
  name: 'Conversation Agent',
  description:
    'Holds live WhatsApp conversations with leads — answers questions using real CRM context, flags buying intent to advance the deal pipeline, and hands off to a human for pricing/legal/contract matters.',
  implementedIn: 'server/src/ai-engine/whatsappOrchestrator.js#runWhatsAppOrchestratorTurn',
  triggeredBy: ['Every inbound WhatsApp message, while the conversation is bot_active (whatsappWebInternal.controller.js)'],
  tools: ['get_client_context', 'flag_buying_intent', 'request_human_handoff'],
};
