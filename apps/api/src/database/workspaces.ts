import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import {
  Injectable,
  ConflictException,
  NotFoundException,
  Logger,
} from "@nestjs/common";
import { Request, Response, NextFunction } from "express";

export type Space = { id: string; name: string; expires: Date | null };
const scope = new AsyncLocalStorage<Space>();
export const current = () =>
  scope.getStore() ?? {
    id: "legacy",
    name: "Niramaya Care Hospital",
    expires: null,
  };
export const room = (name: string) =>
  current().id === "legacy" ? name : current().id + ":" + name;
const safe = (id: string) => /^h[0-9a-f]{32}$/.test(id);
const migrations = ["20261220160042_init", "20261221020000_onboarding"];

@Injectable()
export class Workspaces {
  readonly catalog = new PrismaClient();
  private pool = new Map<string, { client: PrismaClient; last: number }>();
  private timer?: NodeJS.Timeout;
  private retiring = false;
  onModuleInit() {
    this.timer = setInterval(
      () =>
        this.cleanup().catch(() => Logger.error("Workspace cleanup failed")),
      30000,
    );
  }
  async onModuleDestroy() {
    clearInterval(this.timer);
    await Promise.all(
      [this.catalog, ...Array.from(this.pool.values(), (p) => p.client)].map(
        (c) => c.$disconnect(),
      ),
    );
  }
  client(id = current().id) {
    if (id === "legacy") return this.catalog;
    if (!safe(id)) throw new NotFoundException();
    const cached = this.pool.get(id);
    if (cached) {
      cached.last = Date.now();
      return cached.client;
    }
    const url = new URL(process.env.DATABASE_URL!);
    url.searchParams.set("schema", id);
    url.searchParams.set("connection_limit", "2");
    const client = new PrismaClient({ datasourceUrl: url.href });
    this.pool.set(id, { client, last: Date.now() });
    return client;
  }
  async get(id: string) {
    if (id !== "legacy" && !safe(id)) throw new NotFoundException();
    const [s] = await this.catalog.$queryRaw<
      Space[]
    >`SELECT id,name,expires FROM "Workspace" WHERE id=${id} AND status='ACTIVE' AND (expires IS NULL OR expires>now())`;
    if (!s)
      throw new NotFoundException("Hospital unavailable or demo expired.");
    return s;
  }
  run<T>(s: Space, fn: () => T) {
    return scope.run(s, fn);
  }
  async http(req: Request, res: Response, next: NextFunction) {
    try {
      const s = await this.get(req.get("x-hospital") ?? "legacy");
      res.setHeader("Cache-Control", "private, no-store");
      this.run(s, next);
    } catch (e) {
      res
        .status(e instanceof NotFoundException ? 404 : 503)
        .json({
          message: "Hospital unavailable or demo expired. Select a hospital.",
        });
    }
  }
  list() {
    return this.catalog.$queryRaw<
      Space[]
    >`SELECT id,name,expires FROM "Workspace" WHERE status='ACTIVE' AND expires IS NULL ORDER BY name,id`;
  }
  async create(
    name: string,
    registration: string | null,
    initialize: (db: PrismaClient) => Promise<void>,
  ) {
    const id = "h" + randomUUID().replaceAll("-", "");
    const expires = registration ? null : new Date(Date.now() + 30 * 60000);
    const s = { id, name, expires };
    await this.catalog.$transaction(
      async (tx) => {
        const inserted =
          await tx.$executeRaw`INSERT INTO "Workspace"(id,name,registration,expires) VALUES (${id},${name},${registration},${expires}) ON CONFLICT DO NOTHING`;
        if (!inserted)
          throw new ConflictException(
            "Hospital already registered. Select it when signing in.",
          );
        // Only generated identifiers and repository migration SQL enter DDL.
        await tx.$executeRawUnsafe('CREATE SCHEMA "' + id + '"');
        await tx.$executeRawUnsafe('SET LOCAL search_path TO "' + id + '"');
        for (const version of migrations) {
          const sql = readFileSync(
            resolve(
              __dirname,
              "../../prisma/migrations",
              version,
              "migration.sql",
            ),
            "utf8",
          );
          for (const statement of sql.replace(/^--.*$/gm, "").split(";"))
            if (statement.trim()) await tx.$executeRawUnsafe(statement);
        }
      },
      { timeout: 30000 },
    );
    try {
      await this.run(s, () => initialize(this.client(id)));
      await this.catalog.$transaction([
        this.catalog
          .$executeRaw`UPDATE "Workspace" SET status='ACTIVE' WHERE id=${id}`,
        this.catalog
          .$executeRaw`INSERT INTO "PlatformEvent"(workspace,action) VALUES (${id},${expires ? "DEMO_STARTED" : "REGISTERED"})`,
      ]);
      return s;
    } catch (e) {
      await this.catalog
        .$executeRaw`UPDATE "Workspace" SET status='FAILED',registration=NULL WHERE id=${id} AND status='PROVISIONING'`;
      throw e;
    }
  }
  async cleanup() {
    if (this.retiring) return;
    this.retiring = true;
    try {
      for (const [id, p] of this.pool)
        if (p.last < Date.now() - 120000) {
          this.pool.delete(id);
          await p.client.$disconnect();
        }
      const expired = await this.catalog.$queryRaw<
        { id: string }[]
      >`SELECT id FROM "Workspace" WHERE expires<=now() AND registration IS NULL`;
      for (const { id } of expired)
        if (safe(id)) {
          await this.catalog.$transaction(async (tx) => {
            const n =
              await tx.$executeRaw`DELETE FROM "Workspace" WHERE id=${id} AND expires<=now() AND registration IS NULL`;
            if (n) {
              await tx.$executeRawUnsafe('DROP SCHEMA "' + id + '" CASCADE');
              await tx.$executeRaw`INSERT INTO "PlatformEvent"(workspace,action) VALUES (${id},'DEMO_EXPIRED')`;
            }
          });
        }
    } finally {
      this.retiring = false;
    }
  }
}

// Resolve at property access so singleton services and interactive transactions use the active schema.
export function scopedClient(registry: Workspaces) {
  return new Proxy({} as PrismaClient, {
    get(_, key) {
      if (typeof key !== "string" || key === "then" || key.startsWith("on"))
        return undefined;
      if (!scope.getStore()) {
        if (
          key.startsWith("$") ||
          (key in registry.catalog &&
            key !== "constructor" &&
            !key.startsWith("_"))
        )
          throw new Error("Missing hospital scope");
        return undefined;
      }
      const db = registry.client();
      const value = Reflect.get(db, key);
      return typeof value === "function" ? value.bind(db) : value;
    },
  });
}
