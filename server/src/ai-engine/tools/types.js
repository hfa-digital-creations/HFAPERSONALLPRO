/**
 * @typedef {Object} ToolDefinition
 * @property {string} name - unique snake_case name, exactly what the LLM calls (Gemini function-calling)
 * @property {string} module - which module this belongs to (used for the Phase 31 "thinking…" label lookup)
 * @property {string} description - shown to the LLM verbatim; be precise about what it does and when to use it
 * @property {boolean} destructive - if true, the orchestrator pauses for user confirmation instead of executing
 * @property {object} parameters - JSON Schema object ({type:'object', properties, required})
 * @property {(args: object, ctx: {userId: string}) => Promise<{content: string, meta?: object}>} handler - executes the tool
 * @property {((args: object, ctx: {userId: string}) => Promise<string>)} [summarize] - required when destructive:true;
 *   read-only preview that builds the human-readable confirmation message shown before handler() ever runs
 */
export {};
