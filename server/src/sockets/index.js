import { Server } from 'socket.io';
import { verifyAccessToken } from '../services/token.service.js';
import { env } from '../config/env.js';
import { publicBaseUrl } from '../services/publicMedia.service.js';
import { CEO_AGENT_SYSTEM_PROMPT, buildSystemPrompt } from '../ai-engine/index.js';
import { createLiveVoiceSession, buildLiveSystemPrompt } from '../ai-engine/liveVoice.service.js';
import { query } from '../config/db.js';
import { buildVoiceSnapshot } from '../services/voiceSnapshot.service.js';
import { buildMemoryPromptBlock, getPreferredName } from '../services/userMemory.service.js';
import { takeUnannouncedErrors } from '../services/appErrors.service.js';
import {
  MAX_CALL_SECONDS,
  getCallByToken,
  getSalesCallerSettings,
  buildSalesCallerPrompt,
  buildOpeningInstruction,
  buildSalesToolset,
  markCallStarted,
  appendCallTranscript,
  finishSalesCall,
  saveCallRecording,
  checkpointRecording,
  recoverInterruptedCalls,
} from '../services/salesCaller.service.js';
import { createCallRecorder } from '../services/callRecorder.service.js';

// The initSockets() return value was previously discarded by its only
// caller (server/src/index.js), so nothing outside this module could ever
// emit an event — the whole realtime layer was wired but structurally
// unreachable from REST controllers. Module-level singleton fixes that.
let ioInstance = null;

// Live voice sessions per user, so server-side events (e.g. "the AI code
// fix finished") can be spoken to someone mid-conversation.
const voiceSessionsByUser = new Map();
function registerVoice(userId, session) {
  if (!session) return;
  if (!voiceSessionsByUser.has(userId)) voiceSessionsByUser.set(userId, new Set());
  voiceSessionsByUser.get(userId).add(session);
}
function unregisterVoice(userId, session) {
  if (!session) return;
  voiceSessionsByUser.get(userId)?.delete(session);
}
/** Says `text` in the user's active voice session(s); returns whether anyone heard it. */
export function speakToUser(userId, text) {
  const sessions = voiceSessionsByUser.get(userId);
  if (!sessions?.size) return false;
  for (const s of sessions) s.say?.(text);
  return true;
}

export function getIo() {
  return ioInstance;
}

export function initSockets(httpServer) {
  const allowedOrigins = [env.clientUrl];
  // The app served on the public address (call links opened on clients'
  // phones) connects from that origin — without it every live call from a
  // phone was refused at the WebSocket handshake.
  const publicOrigin = publicBaseUrl();
  if (publicOrigin) allowedOrigins.push(publicOrigin);
  // Extra hosted front ends (e.g. the Cloudflare Pages site), comma-separated.
  for (const o of (process.env.CORS_ORIGINS || '').split(',')) {
    if (o.trim()) allowedOrigins.push(o.trim().replace(/\/$/, ''));
  }
  if (env.nodeEnv === 'development') {
    allowedOrigins.push('http://localhost:5173', 'http://localhost:5174', 'http://localhost:5175');
  }

  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(new Error('Not allowed by CORS'));
        }
      },
      credentials: true,
    },
  });

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Missing auth token'));
    try {
      const payload = verifyAccessToken(token);
      socket.user = { id: payload.sub, role: payload.role, email: payload.email };
      next();
    } catch {
      next(new Error('Invalid or expired token'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.user.id}`);
    console.log(`[socket] user ${socket.user.email} connected (${socket.id})`);

    // Project chat rooms — a socket only receives a project's messages
    // while it has explicitly joined that project's page, not for every
    // project it has access to, keeping fan-out proportional to who's
    // actually looking at a given project right now.
    socket.on('project:join', (projectId) => {
      if (typeof projectId === 'string') socket.join(`project:${projectId}`);
    });
    socket.on('project:leave', (projectId) => {
      if (typeof projectId === 'string') socket.leave(`project:${projectId}`);
    });

    // Gemini Live voice session (Phase 45). One live session per socket at
    // most — the server holds the actual Live API connection (not the
    // browser) because tool handlers need server-side DB/auth access. This
    // socket is purely a duplex audio pipe between the browser and that
    // session; emitted events are scoped to this one connection
    // (socket.emit, not room-broadcast), since a voice session is
    // inherently single-connection.
    let liveVoiceSession = null;

    let voiceStarting = false;

    socket.on('voice:start', async (payload) => {
      if (liveVoiceSession || voiceStarting) return; // already active — ignore a duplicate start
      voiceStarting = true;
      const startedAt = Date.now();
      try {
        const { rows } = await query('SELECT name, role, organization_id FROM users WHERE id = $1', [socket.user.id]);
        const me = rows[0];
        // The name they asked to be called (saved memory) wins over the account name.
        const userName = await getPreferredName(socket.user.id, me?.name);
        const memoryBlock = await buildMemoryPromptBlock(socket.user.id).catch(() => '');
        const snapshot = await buildVoiceSnapshot({ organizationId: me?.organization_id, role: me?.role }).catch((err) => {
          console.error('[voice] snapshot failed:', err.message);
          return '';
        });
        const language = ['ta', 'en', 'auto'].includes(payload?.language) ? payload.language : 'ta';
        const initialCommand = typeof payload?.initialCommand === 'string' ? payload.initialCommand.slice(0, 500) : null;
        // Admins hear about new app errors right in the greeting.
        let errorNote = '';
        if (['super_admin', 'owner', 'admin'].includes(me?.role)) {
          const fresh = await takeUnannouncedErrors().catch(() => []);
          if (fresh.length) {
            errorNote = ` After the greeting, mention in one short sentence that the app has logged ${fresh.length} new error${fresh.length === 1 ? '' : 's'} (latest: "${String(fresh[0].message).slice(0, 80)}") and ask if they want you to check it and get it fixed.`;
          }
        }
        liveVoiceSession = await createLiveVoiceSession({
          userId: socket.user.id,
          systemPrompt:
            buildLiveSystemPrompt(buildSystemPrompt(payload?.context) || CEO_AGENT_SYSTEM_PROMPT, {
              userName,
              language,
            }) + memoryBlock + snapshot,
          initialCommand,
          greetingInstruction:
            (language === 'en'
              ? `${userName || 'The user'} just called you by name. Greet them in one short, warm, natural line and ask what they need.`
              : `${userName || 'The user'} just called you by name. Greet them in one short, warm line in colloquial Tamil (e.g. "சொல்லுங்க ${userName || ''}, என்ன பண்ணணும்?") and ask what they need.`) + errorNote,
          onAudioChunk: (base64Pcm24k) => socket.emit('voice:audio-out', base64Pcm24k),
          onTranscript: (turn) => socket.emit('voice:transcript', turn),
          onInterrupted: () => socket.emit('voice:interrupted'),
          onThinking: (toolName) => socket.emit('voice:thinking', toolName),
          onTurnComplete: () => socket.emit('voice:turn-complete'),
          onToolResult: (result) => socket.emit('voice:tool-result', result),
          onConfirmRequest: (req) => socket.emit('voice:confirm-request', req),
          onConfirmResolved: (res) => socket.emit('voice:confirm-resolved', res),
          onConversation: (conversationId) => socket.emit('voice:conversation', { conversationId }),
          onClose: () => {
            unregisterVoice(socket.user.id, liveVoiceSession);
            liveVoiceSession = null;
            socket.emit('voice:session-ended');
          },
          onError: (err) => {
            console.error('[voice] live session error:', err?.message || err);
            socket.emit('voice:error', err?.message || 'Voice session error.');
          },
        });
        registerVoice(socket.user.id, liveVoiceSession);
        socket.emit('voice:ready');
        console.log(`[voice] session ready for ${socket.user.email} in ${Date.now() - startedAt}ms`);
      } catch (err) {
        console.error('[voice] failed to start live session:', err.message);
        socket.emit('voice:error', err.message);
      } finally {
        voiceStarting = false;
      }
    });

    socket.on('voice:audio-in', (base64Pcm16) => {
      liveVoiceSession?.sendAudioChunk(base64Pcm16);
    });

    socket.on('voice:confirm', (payload) => {
      liveVoiceSession?.resolveFromScreen(Boolean(payload?.approved)).catch((err) => {
        socket.emit('voice:error', err.message);
      });
    });

    socket.on('voice:stop', () => {
      unregisterVoice(socket.user.id, liveVoiceSession);
      liveVoiceSession?.close();
      liveVoiceSession = null;
    });

    socket.on('disconnect', () => {
      unregisterVoice(socket.user.id, liveVoiceSession);
      liveVoiceSession?.close();
      liveVoiceSession = null;
      console.log(`[socket] user ${socket.user.email} disconnected (${socket.id})`);
    });
  });

  initSalesCallNamespace(io);

  ioInstance = io;
  return io;
}

// AI Sales Caller (admin > Sales Caller). A separate namespace because the
// other end is usually an outside client with no login: the unguessable
// call-link token is the credential, and it only ever unlocks a session
// with the small client-facing sales tool set — never the internal tools.
// Same voice:* event protocol as the CEO assistant, so the browser reuses
// one audio hook for both.
const activeCallTokens = new Set();

function initSalesCallNamespace(io) {
  const nsp = io.of('/sales-call');
  // Calls cut off by a restart: save their recording + close them properly.
  setTimeout(() => recoverInterruptedCalls().catch((err) => console.error('[sales-call] recovery failed:', err.message)), 5000);

  nsp.use(async (socket, next) => {
    try {
      const call = await getCallByToken(socket.handshake.auth?.callToken);
      if (!call) return next(new Error('This call link has expired or is invalid.'));
      socket.salesCall = call;
      next();
    } catch (err) {
      next(err);
    }
  });

  nsp.on('connection', (socket) => {
    const call = socket.salesCall;
    let session = null;
    let starting = false;
    let finished = false;
    let maxTimer = null;
    const toolsUsed = [];
    // Both voices in one stereo recording — client left, AI agent right (see callRecorder.service.js).
    let recorder = null;
    let checkpointTimer = null;

    async function end() {
      if (maxTimer) clearTimeout(maxTimer);
      maxTimer = null;
      if (checkpointTimer) clearInterval(checkpointTimer);
      checkpointTimer = null;
      session?.close();
      session = null;
      activeCallTokens.delete(call.link_token);
      if (!finished && socket.data.started) {
        finished = true;
        // Give the last transcript turn a moment to save first.
        const rec = recorder;
        recorder = null;
        // Give the last transcript turn a moment to save, store the
        // recording, then build the summary + call document.
        setTimeout(async () => {
          try {
            if (rec) await saveCallRecording(call.id, rec);
          } catch (err) {
            console.error('[sales-call] recording save failed:', err.message);
          }
          await finishSalesCall(call.id, { toolsUsed }).catch((err) => console.error('[sales-call] finish failed:', err.message));
        }, 800);
      }
    }

    socket.on('voice:start', async () => {
      if (session || starting) return;
      if (activeCallTokens.has(call.link_token)) {
        socket.emit('voice:error', 'This call is already in progress on another device.');
        return;
      }
      starting = true;
      activeCallTokens.add(call.link_token);
      const startedAt = Date.now();
      try {
        // Lazy: these modules import sockets/index.js back (getIo).
        const [{ WHATSAPP_SYSTEM_PROMPT }, { getClientContextText }] = await Promise.all([
          import('../ai-engine/whatsappOrchestrator.js'),
          import('../ai-engine/tools/whatsappTools.js'),
        ]);
        const settings = await getSalesCallerSettings(call.organization_id);
        const practice = call.mode === 'practice';
        const toolset = await buildSalesToolset({
          call,
          organizationId: call.organization_id,
          onEvent: (name) => toolsUsed.push(name),
        });
        const clientContext = call.client_id
          ? await getClientContextText(call.client_id)
          : 'Nothing yet — this is a new prospect. Find out their name, business, city and need.';
        // Created BEFORE connecting: the agent starts its greeting the moment the
        // session opens, and those first words must be in the recording too.
        recorder = createCallRecorder();
        session = await createLiveVoiceSession({
          userId: call.created_by,
          systemPrompt: buildSalesCallerPrompt({
            basePrompt: WHATSAPP_SYSTEM_PROMPT,
            settings,
            organizationName: call.organization_name,
            clientContext,
            objective: call.objective,
            hasWhatsApp: toolset.hasWhatsApp,
            practice,
          }),
          greetingInstruction: buildOpeningInstruction({
            settings,
            organizationName: call.organization_name,
            clientName: call.client_name,
            practice,
          }),
          toolset,
          voiceName: settings.voice,
          saveTurn: (turn) => appendCallTranscript(call.id, turn),
          onAudioChunk: (b64) => {
            recorder?.addAgentAudio(b64);
            socket.emit('voice:audio-out', b64);
          },
          onTranscript: (turn) => socket.emit('voice:transcript', turn),
          onInterrupted: () => {
            recorder?.interrupt();
            socket.emit('voice:interrupted');
          },
          onThinking: () => socket.emit('voice:thinking'),
          onTurnComplete: () => socket.emit('voice:turn-complete'),
          onClose: () => {
            socket.emit('voice:session-ended');
            void end();
          },
          onError: (err) => {
            console.error('[sales-call] live session error:', err?.message || err);
            socket.emit('voice:error', 'The call dropped. Please try again.');
          },
        });
        socket.data.started = true;
        await markCallStarted(call.id);
        // Safety net: the recording so far is written to disk every 15 s (recovered on restart).
        checkpointTimer = setInterval(() => recorder && checkpointRecording(call.id, recorder), 15000);
        maxTimer = setTimeout(() => {
          socket.emit('voice:session-ended');
          void end();
        }, MAX_CALL_SECONDS * 1000);
        socket.emit('voice:ready');
        console.log(`[sales-call] ${call.mode} call ${call.id} ready in ${Date.now() - startedAt}ms`);
      } catch (err) {
        activeCallTokens.delete(call.link_token);
        recorder = null;
        console.error('[sales-call] failed to start:', err.message);
        socket.emit('voice:error', 'Could not start the call. Please try again.');
      } finally {
        starting = false;
      }
    });

    socket.on('voice:audio-in', (b64) => {
      if (!session) return;
      recorder?.addClientAudio(b64);
      session.sendAudioChunk(b64);
    });
    socket.on('voice:stop', () => void end());
    socket.on('disconnect', () => void end());
  });
}
