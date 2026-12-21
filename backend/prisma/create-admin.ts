import 'dotenv/config';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import bcrypt from 'bcryptjs';
import { PrismaClient, Role } from '@prisma/client';
import { z } from 'zod';

const prisma = new PrismaClient();

const BCRYPT_ROUNDS = 12;

const adminSchema = z.object({
  email: z.string().trim().toLowerCase().email('Provide a valid admin email address'),
  password: z.string().min(10, 'Admin password must be at least 10 characters long'),
  name: z.string().trim().min(2, 'Admin name must be at least 2 characters').max(80)
});

async function promptForMissingCredentials() {
  const envEmail = process.env.ADMIN_EMAIL?.trim();
  const envPassword = process.env.ADMIN_PASSWORD;
  const envName = process.env.ADMIN_NAME?.trim();

  if (envEmail && envPassword) {
    return {
      email: envEmail,
      password: envPassword,
      name: envName || 'Krikbuzz Admin'
    };
  }

  if (!input.isTTY) {
    throw new Error(
      'ADMIN_EMAIL and ADMIN_PASSWORD environment variables are required when running non-interactively.'
    );
  }

  const rl = readline.createInterface({ input, output });
  try {
    const email = envEmail || (await rl.question('Admin email: ')).trim();
    const name = envName || (await rl.question('Admin name [Krikbuzz Admin]: ')).trim() || 'Krikbuzz Admin';
    const password = envPassword || (await rl.question('Admin password (min 10 chars, input visible): '));
    return { email, password, name };
  } finally {
    rl.close();
  }
}

async function main() {
  const raw = await promptForMissingCredentials();
  const parsed = adminSchema.safeParse(raw);

  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `- ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid admin input:\n${issues}`);
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, BCRYPT_ROUNDS);

  const admin = await prisma.user.upsert({
    where: { email: parsed.data.email },
    update: {
      name: parsed.data.name,
      passwordHash,
      role: Role.admin
    },
    create: {
      email: parsed.data.email,
      name: parsed.data.name,
      passwordHash,
      role: Role.admin
    },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      updatedAt: true
    }
  });

  console.log('[create-admin] Admin account provisioned safely:', admin);
}

main()
  .catch((error: unknown) => {
    console.error('[create-admin] Failed:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
