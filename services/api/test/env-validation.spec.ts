import { validateEnv } from '../src/config/env.schema';

describe('validateEnv', () => {
  it('fails fast when DATABASE_URL is missing', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
  });

  it('accepts valid minimal env and applies defaults', () => {
    const parsed = validateEnv({
      DATABASE_URL: 'postgresql://gvya:pass@localhost:5432/gvya_dev',
      SWAGGER_ENABLED: 'false',
      FIREBASE_CHECK_REVOKED_TOKENS: 'true',
    });
    expect(parsed.FIREBASE_PROJECT_ID).toBe('gvya-studio-prod');
    expect(parsed.ACADEMY_TIMEZONE).toBe('Asia/Kolkata');
    expect(parsed.SWAGGER_ENABLED).toBe(false);
    expect(parsed.FIREBASE_CHECK_REVOKED_TOKENS).toBe(true);
    expect(parsed.API_PORT).toBe(3000);
  });
});
