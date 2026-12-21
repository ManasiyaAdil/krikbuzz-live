import { describe, expect, it } from 'vitest';

const hasLiveDb = Boolean(process.env.DATABASE_URL && process.env.RUN_DB_TESTS === 'true');

describe.skipIf(!hasLiveDb)('PostgreSQL integration tests (requires RUN_DB_TESTS=true + live DATABASE_URL)', () => {
  it('connects to PostgreSQL and finds the seeded "demo" match', async () => {
    const { PrismaClient } = await import('@prisma/client');
    const prisma = new PrismaClient();
    try {
      const demo = await prisma.match.findUnique({ where: { id: 'demo' } });
      expect(demo).not.toBeNull();
      expect(demo?.id).toBe('demo');
      expect(demo?.isSimulated).toBe(true);
    } finally {
      await prisma.$disconnect();
    }
  });
});
