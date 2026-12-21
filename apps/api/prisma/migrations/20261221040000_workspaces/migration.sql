CREATE TABLE "Workspace" (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  registration TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'PROVISIONING',
  expires TIMESTAMPTZ,
  created TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (id='legacy' OR id ~ '^h[0-9a-f]{32}$')
);
INSERT INTO "Workspace" (id,name,status) VALUES ('legacy','Niramaya Care Hospital','ACTIVE');
CREATE TABLE "PlatformEvent" (
  id BIGSERIAL PRIMARY KEY,
  workspace TEXT NOT NULL,
  action TEXT NOT NULL,
  created TIMESTAMPTZ NOT NULL DEFAULT now()
);
