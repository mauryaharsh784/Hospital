import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
} from "@nestjs/websockets";
import { PrismaService } from "../database/prisma.service";
import { Logger } from "@nestjs/common";
import { room, Workspaces } from "../database/workspaces";
import { Server, Socket } from "socket.io";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { RealtimeEnvelope, RealtimeEventName } from "@niramaya/shared";

@WebSocketGateway({
  namespace: "/realtime",
  cors: {
    origin: process.env.CORS_ORIGIN || "http://localhost:3000",
    credentials: true,
  },
})
export class RealtimeGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(RealtimeGateway.name);

  constructor(
    private readonly db: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly spaces: Workspaces,
  ) {}

  revokeSession(family: string) {
    this.server.in(room("session:" + family)).disconnectSockets(true);
  }
  revokeUser(id: string) {
    this.server.in(room("user:" + id)).disconnectSockets(true);
  }

  async handleConnection(client: Socket) {
    try {
      const space = await this.spaces.get(
        client.handshake.auth?.hospital ?? "legacy",
      );
      await this.spaces.run(space, async () => {
        const join = (name: string) => client.join(room(name));
        if (space.id !== "legacy") {
          const check = setInterval(
            () =>
              this.spaces.get(space.id).catch(() => client.disconnect(true)),
            10000,
          );
          client.once("disconnect", () => clearInterval(check));
        }
        if (space.expires) {
          const end = setTimeout(
            () => client.disconnect(true),
            space.expires.getTime() - Date.now(),
          );
          client.once("disconnect", () => clearTimeout(end));
        }
        const token =
          (client.handshake.auth?.token as string | undefined) ||
          client.handshake.headers.authorization?.replace(/^Bearer\s+/i, "");

        // Allow anonymous read-only connections ONLY for the public token-only queue room
        if (!token) {
          client.data.isPublicOnly = true;
          join("public:queue");
          client.emit("connection.ready", {
            mode: "PUBLIC_QUEUE_ONLY",
            serverTime: new Date().toISOString(),
          });
          return;
        }

        const secret =
          this.configService.getOrThrow<string>("JWT_ACCESS_SECRET");
        const payload = await this.jwtService.verifyAsync(token, { secret });

        if ((payload.hospital ?? "legacy") !== space.id)
          throw new Error("Wrong hospital");
        const user = await this.db.user.findUnique({
          where: { id: payload.sub },
          include: { role: true },
        });
        if (
          !user?.isActive ||
          user.authVersion !== (payload.ver ?? 0) ||
          user.role.code !== payload.role ||
          (payload.sid &&
            !(await this.db.refreshToken.count({
              where: {
                deviceInfo: payload.sid,
                userId: user.id,
                revokedAt: null,
              },
            })))
        )
          throw new Error("Session ended");
        const expiry = setTimeout(
          () => client.disconnect(true),
          Math.max(0, payload.exp * 1000 - Date.now()),
        );
        client.once("disconnect", () => clearTimeout(expiry));
        client.data.userId = payload.sub;
        client.data.role = payload.role;
        client.data.isPublicOnly = false;

        // Always join safe public queue & personal user room
        join("public:queue");
        join(`user:${payload.sub}`);
        join(`role:${payload.role}`);
        if (payload.sid) join("session:" + payload.sid);

        if (payload.patientId) join(`patient:${payload.patientId}`);
        if (payload.departmentId) join(`dept:${payload.departmentId}`);

        if (
          ["CHIEF_DOCTOR_OWNER", "DOCTOR", "NURSE", "RECEPTIONIST"].includes(
            payload.role,
          )
        ) {
          join("clinical");
        }
        if (
          [
            "CHIEF_DOCTOR_OWNER",
            "HR_MANAGER",
            "ACCOUNTANT",
            "INVENTORY_MANAGER",
          ].includes(payload.role)
        ) {
          join("management");
        }

        client.emit("connection.ready", {
          mode: "AUTHENTICATED",
          role: payload.role,
          serverTime: new Date().toISOString(),
        });
      });
    } catch {
      client.emit("connection.error", {
        message: "Invalid socket authentication token",
      });
      client.disconnect(true);
    }
  }

  handleDisconnect(_client: Socket) {
    // Handled cleanly by Socket.IO room teardown
  }

  @SubscribeMessage("ping.sync")
  handlePing() {
    return { event: "pong.sync", serverTime: new Date().toISOString() };
  }

  emitToRooms(
    rooms: string[],
    eventId: string,
    eventName: RealtimeEventName | string,
    payload: Record<string, unknown>,
  ) {
    if (!this.server) throw new Error("Realtime gateway unavailable");
    const envelope: RealtimeEnvelope = {
      eventId,
      eventName: eventName as RealtimeEventName,
      occurredAt: new Date().toISOString(),
      version: 1,
      payload,
    };

    const uniqueRooms = [...new Set(rooms)];
    const privateRooms = uniqueRooms.filter((room) => room !== "public:queue");
    if (privateRooms.length)
      this.server.to(privateRooms.map(room)).emit(eventName, envelope);
    if (uniqueRooms.includes("public:queue") && payload.tokenCode) {
      const {
        tokenCode,
        status,
        doctorId,
        departmentName,
        estimatedWaitMinutes,
      } = payload;
      this.server
        .to(room("public:queue"))
        .except(privateRooms.map(room))
        .emit(eventName, {
          ...envelope,
          payload: {
            tokenCode,
            status,
            doctorId,
            departmentName,
            estimatedWaitMinutes,
          },
        });
    }
    this.logger.debug(
      `Dispatched ${eventName} (${eventId}) -> [${uniqueRooms.join(", ")}]`,
    );
  }
}
