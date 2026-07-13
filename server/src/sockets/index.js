import { Server } from 'socket.io';
import { verifyAccessToken } from '../services/token.service.js';
import { env } from '../config/env.js';

export function initSockets(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: env.clientUrl,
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

    socket.on('disconnect', () => {
      console.log(`[socket] user ${socket.user.email} disconnected (${socket.id})`);
    });
  });

  return io;
}
