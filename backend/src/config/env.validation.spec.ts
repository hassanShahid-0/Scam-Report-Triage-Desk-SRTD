import { envValidationSchema } from './env.validation';

const valid = {
  DB_HOST: 'localhost',
  DB_USER: 'srtd',
  DB_PASSWORD: 'x',
  DB_NAME: 'srtd',
  JWT_SECRET: 'a-secret-that-has-more-than-32-characters',
};
const check = (env: Record<string, unknown>) => {
  const { error, value } = envValidationSchema.validate(
    { ...valid, ...env },
    { allowUnknown: true, abortEarly: false },
  );
  return { error: error?.message, value };
};

describe('environment validation', () => {
  it('fills in safe defaults', () => {
    const { error, value } = check({});
    expect(error).toBeUndefined();
    expect(value).toMatchObject({
      NODE_ENV: 'development',
      JWT_EXPIRES_IN: '60m',
      BCRYPT_ROUNDS: 10,
      CORS_ORIGIN: 'http://localhost:5173',
      SWAGGER_ENABLED: true,
    });
  });

  it.each(['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME', 'JWT_SECRET'])(
    'refuses to start without %s',
    (name) => {
      expect(check({ [name]: undefined }).error).toMatch(name);
    },
  );

  it('accepts DATABASE_URL instead of the separate database settings', () => {
    const none = { DB_HOST: undefined, DB_USER: undefined, DB_PASSWORD: undefined };
    const url = { ...none, DB_NAME: undefined, DATABASE_URL: 'postgres://u:p@host:5432/db' };
    expect(check(url).error).toBeUndefined();
    expect(check({ ...none, DATABASE_URL: '' }).error).toMatch('DB_HOST');
  });

  it('refuses fewer than 10 bcrypt rounds', () => {
    expect(check({ BCRYPT_ROUNDS: 9 }).error).toMatch('BCRYPT_ROUNDS');
  });

  describe('in production', () => {
    const NODE_ENV = 'production';

    it('needs a long secret that is not the example value', () => {
      expect(check({ NODE_ENV }).error).toBeUndefined();
      expect(check({ NODE_ENV, JWT_SECRET: 'only-20-characters--' }).error).toMatch('JWT_SECRET');
      const example = 'replace-with-a-long-random-string';
      expect(check({ NODE_ENV, JWT_SECRET: example }).error).toMatch('JWT_SECRET');
    });

    it('keeps the API documentation off unless it is switched on', () => {
      expect(check({ NODE_ENV }).value.SWAGGER_ENABLED).toBe(false);
      expect(check({ NODE_ENV, SWAGGER_ENABLED: 'true' }).value.SWAGGER_ENABLED).toBe(true);
    });
  });
});
