import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../backend/src/app';
import { parseEnv } from '../../backend/src/config/env';

const testEnv = parseEnv({
  NODE_ENV: 'test',
  JWT_SECRET: 'test_secret_that_is_at_least_32_characters_long_12345',
  FRONTEND_URL: 'http://localhost:5173',
  CORS_ORIGINS: 'http://localhost:5173'
});

describe('GET /api/health', () => {
  it('returns exact mandated HTTP 200 {"status":"ok"} payload with security headers', async () => {
    const app = createApp({ env: testEnv, disableRateLimit: true });

    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('returns 404 JSON error for unknown routes', async () => {
    const app = createApp({ env: testEnv, disableRateLimit: true });

    const res = await request(app).get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
    expect(res.body.error).toContain('Route not found');
  });
});
