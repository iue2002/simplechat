'use client';

import { io, Socket } from 'socket.io-client';

let socket: Socket | null = null;
let lastToken: string | null = null;

export function getSocket(): Socket {
  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;

  if (!socket) {
    lastToken = token;
    // Use window.location.origin if available, or just empty for same-origin
    const socketUrl = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    socket = io(socketUrl, {
      auth: { token },
      // 如果 token 为空，先不自动连接，等登录后再 connect()
      autoConnect: !!token,
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
    });

    socket.on('connect', () => {
      console.log('Socket connected');
    });

    socket.on('disconnect', () => {
      console.log('Socket disconnected');
    });

    socket.on('connect_error', (error) => {
      console.log('Socket connection error:', error.message);
    });

    socket.on('reconnect', (attemptNumber) => {
      console.log('Socket reconnected after', attemptNumber, 'attempts');
    });

    socket.on('reconnect_failed', () => {
      console.log('Socket reconnection failed');
    });
  }

  // Always refresh token: token might be written after first socket creation (login flow)
  if (socket && token !== lastToken) {
    lastToken = token;
    socket.auth = { token };
    // If token was updated, force a reconnect so the server sees new auth
    if (socket.connected) {
      socket.disconnect();
    }
    if (token) {
      socket.connect();
    }
  }

  // If we have a token but aren't connected, try connecting
  if (socket && token && !socket.connected) {
    socket.auth = { token };
    socket.connect();
  }

  // If token is missing, keep socket disconnected to avoid auth errors
  if (socket && !token && socket.connected) {
    socket.disconnect();
  }

  return socket!;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
    lastToken = null;
  }
}
