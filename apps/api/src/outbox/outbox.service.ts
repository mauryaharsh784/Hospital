import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import {Workspaces} from '../database/workspaces';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import * as crypto from 'crypto';

export interface OutboxRecordInput {
  dedupeKey?: string;
  eventName: string;
  targetRooms: string[];
  payload: Record<string, unknown>;
  isPublic?: boolean;
}

@Injectable()
export class OutboxService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: RealtimeGateway,
    private readonly spaces:Workspaces,
  ) {}

  onModuleInit() {
    // Periodic fallback dispatcher ensures committed outbox rows eventually publish
    this.timer = setInterval(() => {
      this.dispatchAll().catch(() => {
        /* logged quietly if DB temporarily offline */
      });
    }, 3000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /**
   * Write an event inside an existing Prisma transaction so DB state & event stay atomic.
   */
  async enqueue(tx: Prisma.TransactionClient, input: OutboxRecordInput) {
    const dedupeKey = input.dedupeKey || `${input.eventName}:${crypto.randomUUID()}`;
    return tx.outboxEvent.upsert({
      where: { dedupeKey },
      update: {},
      create: {
        dedupeKey,
        eventName: input.eventName,
        targetRooms: input.targetRooms,
        payload: input.payload as Prisma.InputJsonValue,
        isPublic: Boolean(input.isPublic),
      },
    });
  }

  /**
   * Immediate best-effort emit after commit + mark published.
   */
  async publishImmediate(eventId: string) {
    return this.prisma.$transaction(async tx => {
      // Exclude the fallback poller while this event is already being published.
      const claimed = await tx.$queryRaw<{id:string}[]>`SELECT id FROM "OutboxEvent" WHERE id = ${eventId} AND "publishedAt" IS NULL FOR UPDATE SKIP LOCKED`;
      if (!claimed.length) return;
      await this.dispatch(tx,eventId);
    });
  }

  private async dispatch(tx: Prisma.TransactionClient, eventId:string) {
    const evt = await tx.outboxEvent.findUnique({ where: { id: eventId } });
    if (!evt || evt.publishedAt) return;
    try {
      this.gateway.emitToRooms(
        evt.targetRooms,
        evt.id,
        evt.eventName,
        evt.payload as Record<string, unknown>,
      );
      await tx.outboxEvent.update({
        where: { id: evt.id },
        data: { publishedAt: new Date(), attempts: { increment: 1 } },
      });
    } catch (err) {
      await tx.outboxEvent.update({
        where: { id: evt.id },
        data: { attempts: { increment: 1 }, lastError: (err as Error).message },
      });
      this.logger.warn(`Outbox publish retry queued for ${evt.id}`);
    }
  }

  private flushing=false;
  private async dispatchAll(){
    if(this.flushing)return; this.flushing=true;
    try{for(const s of await this.spaces.list())await this.spaces.run(s,()=>this.flushPending().catch(()=>this.logger.warn('Outbox deferred '+s.id)))}finally{this.flushing=false}
  }
  async flushPending(limit = 50) {
    const pending = await this.prisma.outboxEvent.findMany({
      where: { publishedAt: null, attempts: { lt: 10 } },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });
    for (const evt of pending) {
      await this.publishImmediate(evt.id);
    }
  }
}
