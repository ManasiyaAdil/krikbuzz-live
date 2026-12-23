import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../backend/src/config/env';

describe('Environment validation', () => {
  it('succeeds in development/test without GEMINI_API_KEY or REDIS_URL', () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      JWT_SECRET: 'a_strong_test_secret_of_more_than_32_characters'
    });

    expect(env.PORT).toBe(4000);
    expect(env.GEMINI_API_KEY).toBeUndefined();
    expect(env.REDIS_URL).toBeUndefined();
    expect(env.DEMO_MATCH_ID).toBe('demo');
    expect(env.BALL_INTERVAL_MS).toBe(3000);
  });

  it('fails if JWT_SECRET is missing or too short', () => {
    expect(() => parseEnv({ NODE_ENV: 'development', JWT_SECRET: 'short' })).toThrow(
      /JWT_SECRET/
    );
  });

  it('requires DATABASE_URL and non-placeholder JWT_SECRET in production', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        JWT_SECRET: 'prod_secret_that_is_strong_and_not_placeholder_123456'
      })
    ).toThrow(/DATABASE_URL/);

    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://u:p@db:5432/krikbuzz',
        JWT_SECRET: 'CHANGE_ME_TO_A_STRONG_RANDOM_SECRET_AT_LEAST_32_CHARS'
      })
    ).toThrow(/placeholder/i);
  });

  it('includes RENDER_EXTERNAL_URL automatically in corsOriginsList for single-origin Render deploys', () => {
    const env = parseEnv({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://u:p@db:5432/krikbuzz',
      JWT_SECRET: 'f89a7c3d2e1b40596877aabbccddeeff0011223344556677',
      FRONTEND_URL: '',
      CORS_ORIGINS: '',
      REDIS_URL: '',
      RENDER_EXTERNAL_URL: 'https://krikbuzz-live.onrender.com'
    });

    expect(env.FRONTEND_URL).toBe('https://krikbuzz-live.onrender.com');
    expect(env.REDIS_URL).toBeUndefined();
    expect(env.corsOriginsList).toContain('https://krikbuzz-live.onrender.com');
  });
});
