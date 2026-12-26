import { JwtService } from '@nestjs/jwt';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Role } from '../src/common/enums';
import { User } from '../src/users/user.entity';
import { PASSWORD, TestApi } from './support/test-api';

describe('Registration, login and tokens (e2e)', () => {
  let api: TestApi;
  const email = `auth-${Date.now()}@srtd.test`;

  beforeAll(async () => {
    api = await TestApi.start();
  });
  afterAll(() => api.stop());

  const users = () => api.db.getRepository(User);

  describe('registration', () => {
    it('creates a REPORTER, stores a bcrypt hash and returns no secret', async () => {
      const res = await api
        .post('/auth/register', undefined, { fullName: 'New Reporter', email, password: PASSWORD })
        .expect(201);
      expect(res.body.user).toMatchObject({ email, role: 'REPORTER', departments: [] });
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|tokenVersion/);

      const saved = await users()
        .createQueryBuilder('u')
        .addSelect('u.passwordHash')
        .where({ email })
        .getOneOrFail();
      const cost = Number(/^\$2[aby]\$(\d+)\$/.exec(saved.passwordHash)?.[1]);
      expect(cost).toBeGreaterThanOrEqual(10);
    });

    it('rejects an email that is already used, in any letter case', async () => {
      await api
        .post('/auth/register', undefined, {
          fullName: 'Copy',
          email: email.toUpperCase(),
          password: PASSWORD,
        })
        .expect(409);
    });

    it.each([
      ['shorter than 8 characters', 'abc1234'],
      ['without a digit', 'onlyletters'],
      ['without a letter', '1234567890'],
    ])('rejects a password %s', async (_name, password) => {
      const res = await api
        .post('/auth/register', undefined, { fullName: 'Weak', email: 'weak@srtd.test', password })
        .expect(400);
      expect(String(res.body.message)).toMatch(/password/);
    });

    it.each([
      [{ role: 'ADMIN' }],
      [{ role: 'HEAD' }],
      [{ role: 'OFFICER' }],
      [{ role: 'REPORTER' }],
      [{ isActive: true }],
      [{ tokenVersion: 9 }],
      [{ departmentIds: ['7f3c1a52-0b6e-4d1c-9a55-123456789012'] }],
      [{ memberships: [{ membershipRole: 'HEAD' }] }],
    ])('never accepts %j, so nobody can choose their own role', async (extra) => {
      const before = await users().count();
      await api
        .post('/auth/register', undefined, {
          fullName: 'Sneaky',
          email: 'sneaky@srtd.test',
          password: PASSWORD,
          ...extra,
        })
        .expect(400);
      expect(await users().count()).toBe(before);
    });
  });

  describe('login', () => {
    it('returns a 60-minute token that works', async () => {
      const res = await api
        .post('/auth/login', undefined, { email, password: PASSWORD })
        .expect(200);
      const claims = api.app.get(JwtService, { strict: false }).decode(res.body.accessToken);
      expect(claims.exp - claims.iat).toBe(3600);
      expect(res.body.expiresIn).toBe('60m');
      const me = await api.get('/auth/me', res.body.accessToken).expect(200);
      expect(me.body.email).toBe(email);
    });

    it('gives the same answer for a wrong password, an unknown email and a disabled account', async () => {
      const disabled = await api.user(Role.REPORTER);
      await users().update({ id: disabled.id }, { isActive: false });
      const answers = [];
      for (const body of [
        { email, password: 'Wrong-pass-1' },
        { email: 'nobody@srtd.test', password: PASSWORD },
        { email: disabled.email, password: PASSWORD },
      ]) {
        const res = await api.post('/auth/login', undefined, body).expect(401);
        answers.push(res.body.message);
      }
      expect(new Set(answers)).toEqual(new Set(['Invalid email or password']));
    });
  });

  describe('tokens', () => {
    it('rejects missing, broken, foreign, unsigned and expired tokens', async () => {
      const user = await api.user(Role.REPORTER);
      const jwt = api.app.get(JwtService, { strict: false });
      const claims = { sub: user.id, role: Role.REPORTER, tv: 0 };
      const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
      await api.get('/auth/me').expect(401);
      for (const token of [
        'not-a-token',
        new JwtService({ secret: 'another-secret-another-secret' }).sign(claims),
        `${part({ alg: 'none', typ: 'JWT' })}.${part(claims)}.`,
        jwt.sign(claims, { expiresIn: -10 }),
        user.token.slice(0, -4) + 'AAAA',
      ]) {
        await api.get('/auth/me', token).expect(401);
      }
      await api.get('/auth/me', user).expect(200);
    });

    it('takes the role from the database, not from the token', async () => {
      const reporter = await api.user(Role.REPORTER);
      const forged = api.sign({ id: reporter.id, role: Role.ADMIN });
      await api.get('/users', forged).expect(403);
      expect((await api.get('/auth/me', forged).expect(200)).body.role).toBe('REPORTER');
    });

    it('logout ends every token issued before it, and is written to the audit log', async () => {
      const user = await api.user(Role.REPORTER);
      await api.post('/auth/logout', user).expect(204);
      await api.get('/auth/me', user).expect(401);

      const login = await api
        .post('/auth/login', undefined, { email: user.email, password: PASSWORD })
        .expect(200);
      await api.get('/auth/me', login.body.accessToken).expect(200);
      expect((await api.auditOf(user.id)).map((a) => a.summary)).toEqual([
        `${user.fullName} logged out`,
      ]);
    });

    it('a password change ends earlier sessions', async () => {
      const user = await api.user(Role.REPORTER);
      const body = { currentPassword: PASSWORD, newPassword: 'Another-horse-7' };
      const res = await api.post('/auth/change-password', user, body).expect(200);
      await api.get('/auth/me', user).expect(401);
      await api.get('/auth/me', res.body.accessToken).expect(200);
    });
  });

  it('only registration, login and the health check work without a token', async () => {
    const doc = SwaggerModule.createDocument(api.app, new DocumentBuilder().build());
    const open: string[] = [];
    let checked = 0;
    for (const [path, methods] of Object.entries(doc.paths)) {
      const url = path
        .replace('/api', '')
        .replace(/\{\w+\}/g, '7f3c1a52-0b6e-4d1c-9a55-123456789012');
      for (const method of Object.keys(methods) as ('get' | 'post' | 'patch' | 'delete')[]) {
        const res = await api.send(method, url);
        checked += 1;
        if (res.status !== 401) open.push(`${method.toUpperCase()} ${path}`);
      }
    }
    expect(checked).toBeGreaterThan(35);
    expect(open.sort()).toEqual([
      'GET /api/health',
      'POST /api/auth/login',
      'POST /api/auth/register',
    ]);
  });

  it('limits login attempts (429 after 20 in a minute)', async () => {
    const body = { email: 'nobody@srtd.test', password: PASSWORD };
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++) {
      statuses.push((await api.post('/auth/login', undefined, body)).status);
    }
    expect(statuses.at(-1)).toBe(429);
  });
});
