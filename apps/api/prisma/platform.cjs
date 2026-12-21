// Local database operator tool. Never mount these operations on the hospital HTTP API.
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
async function manage(command, id) {
  if (command === "list")
    return db.$queryRaw`SELECT id,name,status,expires,created FROM "Workspace" ORDER BY created DESC`;
  if (command === "history")
    return db.$queryRaw`SELECT workspace,action,created FROM "PlatformEvent" ORDER BY created DESC LIMIT 100`;
  if (
    !/^h[a-f0-9]{32}$/.test(id) ||
    !["activate", "suspend", "expire-demo"].includes(command)
  )
    throw Error(
      "Use list, history, activate <id>, suspend <id> or expire-demo <id>.",
    );
  return db.$transaction(async (tx) => {
    const changed =
      command === "expire-demo"
        ? await tx.$executeRaw`UPDATE "Workspace" SET expires=now() WHERE id=${id} AND expires IS NOT NULL AND expires>now()`
        : await tx.$executeRaw`UPDATE "Workspace" SET status=${command === "activate" ? "ACTIVE" : "SUSPENDED"} WHERE id=${id} AND expires IS NULL AND status=${command === "activate" ? "SUSPENDED" : "ACTIVE"}`;
    if (!changed) throw Error("Workspace not found or invalid transition.");
    await tx.$executeRaw`INSERT INTO "PlatformEvent"(workspace,action) VALUES (${id},${command})`;
    return { id, command };
  });
}
if (require.main === module)
  manage(...process.argv.slice(2))
    .then((result) => console.table(result))
    .catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
module.exports = { manage, db };
