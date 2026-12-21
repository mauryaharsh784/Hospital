import {synthetic} from '../src/database/synthetic';
import { PrismaClient, RoleCode, Gender, BedStatus, AppointmentStatus, TokenStatus, TokenPriority } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { PERMISSIONS, ROLE_PERMISSION_DEFAULTS, RoleName } from '@niramaya/shared';

// Load apps/api/.env if DATABASE_URL isn't already provided in process.env
if (!process.env.DATABASE_URL) {
  const envPath = path.join(__dirname, '..', '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^([^#=]+)=(.*)$/);
      if (m && !process.env[m[1].trim()]) {
        process.env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, '');
      }
    }
  }
}

const prisma = new PrismaClient();

synthetic(prisma,process.env.DEMO_SEED_PASSWORD || 'Demo@12345')
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
