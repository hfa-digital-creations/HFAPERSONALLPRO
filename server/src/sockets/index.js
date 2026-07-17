import { Server } from 'socket.io';
import { verifyAccessToken } from '../services/token.service.js';
import { env } from '../config/env.js';
import { CEO_AGENT_SYSTEM_PROMPT, buildSystemPrompt } from '../ai-engine/index.js';
import { createLiveVoiceSession } from '../ai-engine/liveVoice.service.js';

// The initSockets() return value was previously discarded by its only
// caller (server/src/index.js), so nothing outside this module could ever
// emit an event — the whole realtime layer was wired but structurally
// unreachable from REST controllers. Module-level singleton fixes that.
let ioInstance = null;

export function getIo() {
  return ioInstance;
}

export function initSockets(httpServer) {
  const allowedOrigins = [env.clientUrl];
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

    socket.on('voice:start', async (payload) => {
      if (liveVoiceSession) return; // already active — ignore a duplicate start
      try {
        liveVoiceSession = await createLiveVoiceSession({
          userId: socket.user.id,
          systemPrompt: buildSystemPrompt(payload?.context) || CEO_AGENT_SYSTEM_PROMPT,
          onAudioChunk: (base64Pcm24k) => socket.emit('voice:audio-out', base64Pcm24k),
          onTranscript: (turn) => socket.emit('voice:transcript', turn),
          onInterrupted: () => socket.emit('voice:interrupted'),
          onThinking: (toolName) => socket.emit('voice:thinking', toolName),
          onTurnComplete: () => socket.emit('voice:turn-complete'),
          onClose: () => {
            liveVoiceSession = null;
            socket.emit('voice:session-ended');
          },
          onError: (err) => {
            console.error('[voice] live session error:', err?.message || err);
            socket.emit('voice:error', err?.message || 'Voice session error.');
          },
        });
      } catch (err) {
        console.error('[voice] failed to start live session:', err.message);
        socket.emit('voice:error', err.message);
      }
    });

    socket.on('voice:audio-in', (base64Pcm16) => {
      liveVoiceSession?.sendAudioChunk(base64Pcm16);
    });

    socket.on('voice:stop', () => {
      liveVoiceSession?.close();
      liveVoiceSession = null;
    });

    socket.on('disconnect', () => {
      liveVoiceSession?.close();
      liveVoiceSession = null;
      console.log(`[socket] user ${socket.user.email} disconnected (${socket.id})`);
    });
  });

  ioInstance = io;
  return io;
}
