'use client';

import { io, Socket } from 'socket.io-client';
import { WS_URL, getAccessToken } from './api';

let socketToken: string | null = null;
let sharedSocket: Socket | null = null;
const seenEventIds = new Set<string>();

export function getRealtimeSocket(forcePublic = false): Socket {
  const token = forcePublic ? null : getAccessToken();
  if (sharedSocket?.active && token === socketToken) return sharedSocket;
  disconnectRealtimeSocket();
  socketToken = token;
  sharedSocket = io(`${WS_URL}/realtime`, {
    transports: ['websocket', 'polling'],
    auth: token ? { token } : undefined,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1500,
  });

  return sharedSocket;
}

export function disconnectRealtimeSocket() {
  if (sharedSocket) {
    sharedSocket.disconnect();
    sharedSocket = null;
    socketToken = null;
    seenEventIds.clear();
  }
}

/**
 * Prevents duplicate event handling when sockets reconnect or multiple rooms overlap.
 */
export function isNewEvent(eventId?: string): boolean {
  if (!eventId) return true;
  if (seenEventIds.has(eventId)) return false;
  seenEventIds.add(eventId);
  if (seenEventIds.size > 500) {
    const first = seenEventIds.values().next().value;
    if (first) seenEventIds.delete(first);
  }
  return true;
}
