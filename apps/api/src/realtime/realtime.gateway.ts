import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { RealtimeEnvelope, RealtimeEventName } from '@niramaya/shared';

@WebSocketGateway({
  namespace: '/realtime',
  cors: {
    origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
    credentials: true,
  },
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(RealtimeGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const token =
        (client.handshake.auth?.token as string | undefined) ||
        client.handshake.headers.authorization?.replace(/^Bearer\s+/i, '');

      // Allow anonymous read-only connections ONLY for the public token-only queue room
      if (!token) {
        client.data.isPublicOnly = true;
        client.join('public:queue');
        client.emit('connection.ready', { mode: 'PUBLIC_QUEUE_ONLY', serverTime: new Date().toISOString() });
        return;
      }

      const secret = this.configService.get<string>('JWT_ACCESS_SECRET') || 'dev-access-secret-change-me';
      const payload = await this.jwtService.verifyAsync(token, { secret });

      client.data.userId = payload.sub;
      client.data.role = payload.role;
      client.data.isPublicOnly = false;

      // Always join safe public queue & personal user room
      client.join('public:queue');
      client.join(`user:${payload.sub}`);
      client.join(`role:${payload.role}`);

      if (payload.patientId) client.join(`patient:${payload.patientId}`);
      if (payload.departmentId) client.join(`dept:${payload.departmentId}`);

      if (['CHIEF_DOCTOR_OWNER', 'DOCTOR', 'NURSE', 'RECEPTIONIST'].includes(payload.role)) {
        client.join('clinical');
      }
      if (
        ['CHIEF_DOCTOR_OWNER', 'HR_MANAGER', 'ACCOUNTANT', 'INVENTORY_MANAGER'].includes(payload.role)
      ) {
        client.join('management');
      }

      client.emit('connection.ready', {
        mode: 'AUTHENTICATED',
        role: payload.role,
        serverTime: new Date().toISOString(),
      });
    } catch {
      client.emit('connection.error', { message: 'Invalid socket authentication token' });
      client.disconnect(true);
    }
  }

  handleDisconnect(_client: Socket) {
    // Handled cleanly by Socket.IO room teardown
  }

  @SubscribeMessage('ping.sync')
  handlePing() {
    return { event: 'pong.sync', serverTime: new Date().toISOString() };
  }

  emitToRooms(
    rooms: string[],
    eventId: string,
    eventName: RealtimeEventName | string,
    payload: Record<string, unknown>,
  ) {
    if (!this.server) throw new Error('Realtime gateway unavailable');
    const envelope: RealtimeEnvelope = {
      eventId,
      eventName: eventName as RealtimeEventName,
      occurredAt: new Date().toISOString(),
      version: 1,
      payload,
    };

    const uniqueRooms = [...new Set(rooms)];
    const privateRooms = uniqueRooms.filter(room => room !== 'public:queue');
    if (privateRooms.length) this.server.to(privateRooms).emit(eventName, envelope);
    if (uniqueRooms.includes('public:queue') && payload.tokenCode) {
      const { tokenCode, status, doctorId, departmentName, estimatedWaitMinutes } = payload;
      this.server.to('public:queue').except(privateRooms).emit(eventName, {
        ...envelope,
        payload: { tokenCode, status, doctorId, departmentName, estimatedWaitMinutes },
      });
    }
    this.logger.debug(`Dispatched ${eventName} (${eventId}) -> [${uniqueRooms.join(', ')}]`);
  }
}
