import type { Response } from 'express';

interface SseClient {
  id: string;
  roomCode: string;
  sessionId: string;
  res: Response;
}

const clients = new Map<string, SseClient>();

export function registerSseClient(
  id: string,
  roomCode: string,
  sessionId: string,
  res: Response
): void {
  clients.set(id, { id, roomCode, sessionId, res });
}

export function unregisterSseClient(id: string): void {
  clients.delete(id);
}

export function disconnectSessionStreams(sessionId: string): void {
  for (const [id, client] of clients.entries()) {
    if (client.sessionId === sessionId) {
      try {
        client.res.end();
      } catch {
        // ignore stream close errors
      }
      clients.delete(id);
    }
  }
}

export function broadcastRoomUpdate(roomCode: string): void {
  const payload = `event: room_updated\ndata: ${JSON.stringify({
    room_code: roomCode,
    ts: Date.now(),
  })}\n\n`;

  for (const [id, client] of clients.entries()) {
    if (client.roomCode !== roomCode) continue;
    try {
      client.res.write(payload);
    } catch {
      clients.delete(id);
    }
  }
}
