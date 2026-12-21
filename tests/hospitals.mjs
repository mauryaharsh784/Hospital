import assert from "node:assert/strict";
import { message } from "./onboarding.mjs";
import { io } from "socket.io-client";
export async function hospitals(api, sessions) {
  const password = "Evaluation1234";
  const register = async (n, status) => {
    const email = "hospital" + n + "@example.org";
    const profile = {
      name: "Hospital " + n,
      fullName: "Owner " + n,
      address: "Main Road " + n,
      phone: "988880000" + n,
      email,
      password,
      terms: true,
    };
    await api(null, "hospitals/verification", { email });
    const code = (await message(email)).match(/\d{8}/)[0];
    await api(null, "hospitals", { ...profile, code, role: "DOCTOR" }, 400);
    return api(
      null,
      "hospitals",
      {
        ...profile,
        code,
        ...(status ? { name: "Hospital 1", address: "Main Road 1" } : {}),
      },
      status,
    );
  };
  const a = await register(1),
    b = await register(2);
  await register(3, 409);
  const at = (s) => (role, path, body, status, method) =>
    api(role, path, body, status, method, { "x-hospital": s.id });
  const A = at(a),
    B = at(b);
  assert((await api(null, "hospitals")).some((x) => x.id === a.id));
  for (const [n, run] of [
    [1, A],
    [2, B],
  ]) {
    sessions["h" + n] = await run(null, "auth/login", {
      identifier: "hospital" + n + "@example.org",
      password,
    });
    assert.equal(sessions["h" + n].user.role, "CHIEF_DOCTOR_OWNER");
    assert(sessions["h" + n].user.onboarding);
  }
  await B("h1", "auth/me", undefined, 401);
  await A("h2", "auth/staff", undefined, 401);
  await A(
    null,
    "auth/login",
    { identifier: "hospital2@example.org", password },
    401,
  );
  await B(
    null,
    "auth/refresh",
    { refreshToken: sessions.h1.refreshToken },
    401,
  );
  const ws = io("http://127.0.0.1:4410/realtime", {
    auth: { hospital: b.id, token: sessions.h1.accessToken },
    transports: ["websocket"],
    reconnection: false,
  });
  try {
    await new Promise((ok, fail) => {
      const timer = setTimeout(() => fail(Error("socket isolation")), 4000);
      ws.once("connection.error", () => {
        clearTimeout(timer);
        ok();
      });
      ws.once("connection.ready", () => fail(Error("wrong room")));
    });
  } finally {
    ws.disconnect();
  }
  for (const data of [
    { step: 1, address: "Main Road 1", phone: "9888800001" },
    { step: 2, department: "Neonatal care" },
    {
      step: 3,
      specialty: "Family medicine",
      registrationNumber: "QA-001",
      fee: 200,
      start: "08:30",
      end: "15:00",
    },
    { step: 5, ward: "Primary ward", floor: "Ground", count: 6 },
    { step: 6, slot: 30, language: "en" },
    { step: 7 },
  ])
    await A("h1", "hospitals/settings", data);
  assert.equal((await A("h1", "hospitals/settings")).wards[0]._count.beds, 6);
  assert.equal((await B("h2", "hospitals/settings")).wards.length, 0);
  assert.equal((await B(null, "public/departments")).length, 1);
  const departmentId = (await A("h1", "auth/staff")).departments[0].id;
  for (const [i, role] of ["DOCTOR", "NURSE", "RECEPTIONIST"].entries()) {
    const email = role.toLowerCase() + "1@example.org";
    const { id } = await A("h1", "auth/invitations", {
      email,
      fullName: "Test " + role,
      role,
      departmentId,
      phone: "999123456" + i,
    });
    const link = await message(email);
    assert(link.includes(a.id));
    const app = {
      token: link.split("#")[1],
      password,
      qualification: "Test qualification",
      specialization: "Medicine",
      registrationNumber: "QA-020",
      document: Buffer.from("%PDF-1.4\nSynthetic\n%%EOF").toString("base64"),
    };
    if (i === 2) {
      await A("h1", "auth/applications/" + id, { decision: "REJECT" });
      await A(null, "auth/accept-invitation", app, 400);
      continue;
    }
    await A(null, "auth/accept-invitation", app);
    await A("h1", "auth/applications/" + id, { decision: "APPROVE" });
    await B("h2", "auth/documents/" + id, undefined, 400);
    assert.equal(
      (await A(null, "auth/login", { identifier: email, password })).user.role,
      role,
    );
  }
  const identifier = "privatepatient@example.org";
  await A(null, "auth/codes", { identifier, purpose: "REGISTER" });
  const code = (await message(identifier)).match(/\d{8}/)[0];
  const patient = await A(null, "auth/register", {
    identifier,
    email: identifier,
    code,
    phone: "9000088000",
    fullName: "Private Synthetic",
    password,
  });
  assert.equal(patient.user.role, "PATIENT");
  await B("h2", "patients/" + patient.user.patientId, undefined, 404);
  assert.equal(
    (await B("h2", "patients?search=Private&page=1")).items.length,
    0,
  );
  await A(null, "auth/codes", { identifier, purpose: "LOGIN_ID" });
  assert((await message(identifier)).includes(identifier));
  const demos = [];
  for (const role of ["DOCTOR", "CHIEF_DOCTOR_OWNER"]) {
    const result = await api(null, "hospitals/demo", { role });
    assert.equal(result.user.role, role);
    sessions[role] = result;
    demos.push(result.user.hospital);
  }
  assert.notEqual(demos[0].id, demos[1].id);
  await at(demos[1])("DOCTOR", "auth/me", undefined, 401);
  await at(demos[0])("DOCTOR", "public/feedback", { message: "blocked" }, 403);
  await at(demos[0])(
    "DOCTOR",
    "auth/codes",
    { identifier, purpose: "RESET" },
    403,
  );
  await at(demos[1])(
    "CHIEF_DOCTOR_OWNER",
    "queue/doctors/" + sessions.CHIEF_DOCTOR_OWNER.user.doctorId + "/break",
    { onBreak: true },
    200,
    "PATCH",
  );
  const tour = at(demos[1]);
  const visits = await tour("CHIEF_DOCTOR_OWNER", "queue/appointments");
  const token = visits.find((v) => v.queueToken?.status === "WAITING")
    .queueToken.id;
  await tour(
    "CHIEF_DOCTOR_OWNER",
    "queue/tokens/" + token + "/status",
    { status: "CALLED" },
    200,
    "PATCH",
  );
  await tour(
    "CHIEF_DOCTOR_OWNER",
    "queue/appointments/" +
      visits.find((v) => v.status === "BOOKED").id +
      "/check-in",
    { priority: "NORMAL" },
  );
  await tour(
    "CHIEF_DOCTOR_OWNER",
    "queue/tokens/" + token + "/status",
    { status: "MISSED", notes: "blocked" },
    403,
    "PATCH",
  );
  assert(
    (await at(demos[0])("DOCTOR", "queue/appointments")).some(
      (v) => v.status === "BOOKED",
    ),
  );
  const { default: ops } = await import("../apps/api/prisma/platform.cjs");
  try {
    await ops.manage("suspend", b.id);
    await B("h2", "auth/me", undefined, 404);
    await ops.manage("activate", b.id);
    await B("h2", "auth/me");
    assert(
      (await ops.manage("history")).some(
        (x) => x.action === "suspend" && x.workspace === b.id,
      ),
    );
    await ops.manage("expire-demo", demos[0].id);
  } finally {
    await ops.db.$disconnect();
  }
  await at(demos[0])("DOCTOR", "auth/me", undefined, 404);
  console.log(
    "PASS independent hospitals, owner setup, doctor and nurse approval, revoked invitation, patient, login ID, schema and socket isolation, demos and expiry",
  );
  return demos[0].id;
}
