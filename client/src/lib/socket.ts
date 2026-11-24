import { io, type Socket } from 'socket.io-client';
import { useAuthStore } from '@/store/auth.store';
import { refreshAccessToken } from '@/lib/api';

let socket: Socket | null = null;

export function connectSocket(accessToken: string): Socket {
  socket?.disconnect();
  socket = io(import.meta.env.VITE_SOCKET_URL || window.location.origin, {
    // Read the CURRENT token on every (re)connect. A fixed token went stale
    // after 15 minutes, so any reconnect after that (server restart, network
    // blip) was refused and live updates / voice stayed dead until a reload.
    auth: (cb) => cb({ token: useAuthStore.getState().accessToken || accessToken }),
    autoConnect: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });
  // Rejected as unauthorised (token expired while disconnected): refresh it, then retry.
  socket.on('connect_error', async (err) => {
    if (!/token|auth|unauthori[sz]ed|expired/i.test(err.message)) return;
    const fresh = await refreshAccessToken();
    if (fresh && socket && !socket.connected) socket.connect();
  });
  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}

export function getSocket(): Socket | null {
  return socket;
}
