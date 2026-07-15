import { Server } from 'socket.io';
import { verifyAccessToken } from '../services/token.service.js';
import { env } from '../config/env.js';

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

    socket.on('disconnect', () => {
      console.log(`[socket] user ${socket.user.email} disconnected (${socket.id})`);
    });
  });

  ioInstance = io;
  return io;
}
