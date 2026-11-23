import { setFact, deleteFact, listFacts, normalizeKey } from '../../services/userMemory.service.js';

// Long-term personal memory for the assistant (chat + voice). Scoped to
// the calling user only — never another user's facts.

/** @type {import('./types.js').ToolDefinition[]} */
export const memoryTools = [
  {
    name: 'remember_about_user',
    module: 'memory',
    description:
      'Save a lasting fact or preference the user just told you about themselves, so you remember it in every future chat and voice session until they change it. Examples: "call me Ashik" → key "preferred_name", value "Ashik"; "reply in Tamil" → key "preferred_language"; "I am the CEO" → key "role". Saving the same key again replaces the old value.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        key: { type: 'string', description: 'Short snake_case label, e.g. preferred_name, preferred_language, role, wife_name, favourite_client' },
        value: { type: 'string', description: 'The fact, in the user’s words' },
      },
      required: ['key', 'value'],
    },
    handler: async (args, ctx) => {
      const fact = await setFact(ctx.userId, args.key, args.value);
      return {
        content: `Saved: ${fact.fact_key} = ${fact.fact_value}. Use it from now on.`,
        meta: { kind: 'memory_saved', key: fact.fact_key, value: fact.fact_value },
      };
    },
  },
  {
    name: 'forget_about_user',
    module: 'memory',
    description: 'Forget a fact you saved about the user, when they ask you to (e.g. "forget my nickname").',
    destructive: false,
    parameters: {
      type: 'object',
      properties: { key: { type: 'string', description: 'The key that was saved, e.g. preferred_name' } },
      required: ['key'],
    },
    handler: async (args, ctx) => {
      const removed = await deleteFact(ctx.userId, args.key);
      return { content: removed ? `Forgot ${normalizeKey(args.key)}.` : `Nothing was saved under ${normalizeKey(args.key)}.` };
    },
  },
  {
    name: 'list_user_memory',
    module: 'memory',
    description: 'List everything you remember about the user, when they ask "what do you know about me?".',
    destructive: false,
    parameters: { type: 'object', properties: {} },
    handler: async (_args, ctx) => {
      const facts = await listFacts(ctx.userId);
      return { content: facts.length ? facts.map((f) => `- ${f.fact_key}: ${f.fact_value}`).join('\n') : 'Nothing saved yet.' };
    },
  },
];
