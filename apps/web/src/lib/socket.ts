'use client';

import { io, Socket } from 'socket.io-client';
import { WS_URL, getAccessToken,home,selected } from './api';

let socketToken: string | null = null;
let sharedSocket: Socket | null = null;
const seenEventIds = new Set<string>();

export function getRealtimeSocket(forcePublic = false): Socket {
  const token = forcePublic ? null : getAccessToken();
  if (sharedSocket?.active && token === socketToken) return sharedSocket;
  disconnectRealtimeSocket();
  socketToken = token;
  sharedSocket = io(`${WS_URL}/realtime`, {
    tryAllTransports: true,
    transports: ['websocket', 'polling'],
    auth: token ? { token,hospital:home() } : {hospital:selected()},
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1500,
  });

  return sharedSocket;
}

if(typeof window!=='undefined')window.addEventListener('nch-renewed',()=>{
  if(sharedSocket&&socketToken){
    socketToken=getAccessToken();
    sharedSocket.auth={token:socketToken,hospital:home()};
    sharedSocket.disconnect().connect();
  }
});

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
