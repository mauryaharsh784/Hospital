import {
  Body,
  Controller,
  Get,
  Post,
  Res,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { RoleCode } from "@prisma/client";
import { ROLE_PERMISSION_DEFAULTS } from "@niramaya/shared";
import { randomBytes, createHash } from "node:crypto";
import { hash } from "bcryptjs";
import { z } from "zod";
import { Response } from "express";
import { current, Workspaces } from "../../database/workspaces";
import { synthetic } from "../../database/synthetic";
import {
  Public,
  CurrentUser,
  AuthenticatedUser,
} from "../../common/decorators/auth.decorators";
import {
  SecurityService,
  parse,
  code,
  email,
  phone,
  password,
  audit,
} from "./security.service";
import { AuthService } from "./auth.service";
import { session } from "./auth.controller";

const text = z
  .string()
  .trim()
  .min(2)
  .max(120)
  .regex(/^[^<>\r\n]+$/);
const address = z.string().trim().min(5).max(300);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const registration = z
  .object({
    name: text,
    fullName: text,
    email,
    phone,
    address,
    password,
    code,
    terms: z.literal(true),
  })
  .strict();
const config = z.discriminatedUnion("step", [
  z.object({ step: z.literal(1), address, phone }),
  z.object({ step: z.literal(2), department: text }),
  z.object({
    step: z.literal(3),
    specialty: text,
    registrationNumber: text,
    start: clock,
    end: clock,
    fee: z.number().int().min(0).max(100000),
  }),
  z.object({
    step: z.literal(5),
    ward: text,
    count: z.number().int().min(1).max(100),
    floor: text,
  }),
  z.object({
    step: z.literal(6),
    language: z.enum(["en", "hi"]),
    slot: z.union([z.literal(10), z.literal(15), z.literal(30)]),
  }),
  z.object({ step: z.literal(7) }),
]);
const owner = "CHIEF_DOCTOR_OWNER";
const key = () => randomBytes(6).toString("hex");
const limit = Throttle({ default: { ttl: 60000, limit: 6 } });

@Controller("hospitals")
export class HospitalController {
  constructor(
    private spaces: Workspaces,
    private security: SecurityService,
    private auth: AuthService,
  ) {}
  @Public()
  @Get()
  list() {
    return this.spaces.list();
  }
  @Public()
  @Post("verification")
  @limit
  verify(@Body() body: unknown) {
    if (current().id !== "legacy") throw new ForbiddenException();
    return this.security.request(
      parse(z.object({ email }).strict(), body).email,
      "HOSPITAL",
    );
  }
  @Public()
  @Post()
  @limit
  async register(@Body() body: unknown) {
    if (current().id !== "legacy") throw new ForbiddenException();
    const data = parse(registration, body);
    await this.security.consume(data.email, "HOSPITAL", data.code);
    const passwordHash = await hash(data.password, 12);
    const fingerprint = createHash("sha256")
      .update(
        [data.name, data.address]
          .map((v) => v.normalize("NFKC").toLowerCase().replace(/\s+/g, " "))
          .join("\n"),
      )
      .digest("hex");
    return this.spaces.create(data.name, fingerprint, async (db) => {
      await db.$transaction(
        async (tx) => {
          const permissions = [
            ...new Set(Object.values(ROLE_PERMISSION_DEFAULTS).flat()),
          ];
          await tx.permission.createMany({
            data: permissions.map((key) => ({ key, description: key })),
          });
          const all = await tx.permission.findMany();
          for (const role of Object.values(RoleCode)) {
            const r = await tx.role.create({
              data: { code: role, name: role.replaceAll("_", " ") },
            });
            await tx.rolePermission.createMany({
              data: all
                .filter((p) =>
                  (
                    ROLE_PERMISSION_DEFAULTS[role] as readonly string[]
                  ).includes(p.key),
                )
                .map((p) => ({ roleId: r.id, permissionId: p.id })),
            });
          }
          const user = await tx.user.create({
            data: {
              fullName: data.fullName,
              phone: data.phone,
              email: data.email,
              verifiedContact: data.email,
              passwordHash,
              role: { connect: { code: owner } },
            },
          });
          const dept = await tx.department.create({
            data: {
              code: "MED",
              name: "General Medicine",
              nameHi: "सामान्य चिकित्सा",
            },
          });
          await tx.employee.create({
            data: {
              userId: user.id,
              designation: "Chief Doctor / Owner",
              employeeCode: "EMP-001",
              departmentId: dept.id,
            },
          });
          await tx.shift.create({
            data: { name: "Day shift", startTime: "09:00", endTime: "17:00" },
          });
          await tx.hospitalSetting.createMany({
            data: [
              {
                key: "profile",
                value: { address: data.address, phone: data.phone },
              },
              { key: "onboarding", value: true },
            ],
          });
          await audit(
            tx,
            "OWNER_EMAIL_VERIFIED_TERMS_V1_ACCEPTED",
            user.id,
            user.id,
          );
        },
        { timeout: 15000 },
      );
    });
  }
  @Public()
  @Post("demo")
  @limit
  async demo(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const { role } = parse(
      z.object({ role: z.nativeEnum(RoleCode) }).strict(),
      body,
    );
    const secret = randomBytes(32).toString("hex");
    const s = await this.spaces.create(
      "Niramaya • Training hospital",
      null,
      (db) => synthetic(db, secret),
    );
    return this.spaces.run(s, async () => {
      const user = await this.spaces
        .client()
        .user.findFirstOrThrow({
          where: { role: { code: role }, isActive: true },
          orderBy: {phone:'asc'},
        });
      return session(
        await this.auth.login(user.phone, secret, undefined, true),
        res,
        false,
      );
    });
  }
  @Get("settings")
  async settings(@CurrentUser() user: AuthenticatedUser) {
    if (user.role !== owner) throw new ForbiddenException();
    const db = this.spaces.client();
    const [values, departments, wards, doctor] = await Promise.all([
      db.hospitalSetting.findMany({
        where: { key: { in: ["profile", "preferences", "service"] } },
      }),
      db.department.findMany(),
      db.ward.findMany({ include: { _count: { select: { beds: true } } } }),
      db.doctor.findFirst({ where: { employeeId: user.employeeId ?? "" } }),
    ]);
    return {
      hospital: current(),
      ...Object.fromEntries(values.map((v) => [v.key, v.value])),
      departments,
      wards,
      doctor,
    };
  }
  @Post("settings")
  async update(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    if (user.role !== owner || !user.employeeId) throw new ForbiddenException();
    const employeeId = user.employeeId;
    const d = parse(config, body);
    await this.spaces.client().$transaction(async (tx) => {
      const save = (key: string, value: object | boolean) =>
        tx.hospitalSetting.upsert({
          where: { key },
          create: { key, value },
          update: { value },
        });
      if (d.step === 1)
        await save("profile", { address: d.address, phone: d.phone });
      if (d.step === 2) {
        if (await tx.department.count({ where: { name: d.department } }))
          throw new BadRequestException("Department already exists.");
        await tx.department.create({
          data: { code: key(), name: d.department, nameHi: d.department },
        });
      }
      if (d.step === 3) {
        if (d.end <= d.start)
          throw new BadRequestException("Choose an end time after opening.");
        const emp = await tx.employee.findUniqueOrThrow({
          where: { id: employeeId },
        });
        if (!emp.departmentId)
          throw new BadRequestException("Assign a department first.");
        const profile = {
          specialization: d.specialty,
          specializationHi: d.specialty,
          registrationNumber: d.registrationNumber,
          consultationFee: d.fee * 100,
          isAvailable: true,
        };
        const doc = await tx.doctor.upsert({
          where: { employeeId },
          create: {
            ...profile,
            employeeId,
            departmentId: emp.departmentId,
            experienceYears: 0,
          },
          update: profile,
        });
        const old = await tx.hospitalSetting.findUnique({
          where: { key: "service" },
        });
        const previous = (old?.value as { start?: string })?.start;
        if (previous && previous !== d.start)
          await tx.doctorSchedule.updateMany({
            where: { doctorId: doc.id, startTime: previous },
            data: { isActive: false },
          });
        const prefs = await tx.hospitalSetting.findUnique({
          where: { key: "preferences" },
        });
        for (let dayOfWeek = 1; dayOfWeek <= 6; dayOfWeek++) {
          const schedule = { dayOfWeek, startTime: d.start, doctorId: doc.id };
          const hours = {
            endTime: d.end,
            isActive: true,
            slotMins: (prefs?.value as { slot?: number })?.slot || 15,
          };
          await tx.doctorSchedule.upsert({
            where: { doctorId_dayOfWeek_startTime: schedule },
            create: { ...schedule, ...hours },
            update: hours,
          });
        }
        await save("service", d);
      }
      if (d.step === 5) {
        const code = key();
        await tx.ward.create({
          data: {
            code,
            name: d.ward,
            wardType: "GENERAL",
            floor: d.floor,
            beds: {
              create: Array.from({ length: d.count }, (_, i) => ({
                bedCode: code + "-" + (i + 1),
              })),
            },
          },
        });
      }
      if (d.step === 6) {
        await save("preferences", d);
        await tx.user.update({
          where: { id: user.userId },
          data: { preferredLanguage: d.language },
        });
        await tx.doctorSchedule.updateMany({
          where: { doctor: { employeeId } },
          data: { slotMins: d.slot },
        });
      }
      if (d.step === 7) await save("onboarding", false);
      await audit(tx, "HOSPITAL_SETUP_" + d.step, current().id, user.userId);
    });
    return { ok: true };
  }
}
