import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { MembershipRole, Role } from '../src/common/enums';
import { createAdmin } from '../src/database/seeds/seed-admin';
import { seedDemoAdmin } from '../src/database/seeds/seed-staff';
import { DepartmentMembership } from '../src/departments/entities/department-membership.entity';
import { Department } from '../src/departments/entities/department.entity';
import { User } from '../src/users/user.entity';
import { PASSWORD, TestApi, TestUser } from './support/test-api';

describe('Departments and staff accounts (e2e)', () => {
  let api: TestApi;
  let admin: TestUser;
  let head: TestUser;
  let headed: Department;
  let other: Department;
  let n = 0;

  beforeAll(async () => {
    api = await TestApi.start();
    [headed, other] = [await api.department(), await api.department()];
    admin = await api.user(Role.ADMIN);
    head = await api.user(Role.HEAD, [headed]);
  });
  afterAll(() => api.stop());

  const person = (departments: Department[], extra: object = {}) => ({
    fullName: 'New Colleague',
    email: `staff-${Date.now()}-${n++}@srtd.test`,
    password: PASSWORD,
    departmentIds: departments.map((d) => d.id),
    ...extra,
  });

  describe('creating accounts', () => {
    it('a head creates an officer who can log in and work in that department', async () => {
      const body = person([headed]);
      const res = await api.post('/users/officers', head, body).expect(201);
      expect(res.body).toMatchObject({
        role: 'OFFICER',
        departments: [{ id: headed.id, membershipRole: 'OFFICER' }],
      });
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash/);

      const login = await api
        .post('/auth/login', undefined, { email: body.email, password: PASSWORD })
        .expect(200);
      expect(login.body.user.departments).toEqual([
        {
          id: headed.id,
          name: headed.name,
          isDefault: false,
          isOther: false,
          membershipRole: 'OFFICER',
        },
      ]);
      await api.get(`/departments/${headed.id}`, login.body.accessToken).expect(200);

      const [entry] = await api.auditOf(res.body.id);
      expect(entry).toMatchObject({ actorId: head.id, actorRole: 'HEAD', action: 'CREATE' });
      expect(JSON.stringify(entry)).not.toContain(PASSWORD);
    });

    it('a head cannot create officers for a department they do not head', async () => {
      await api.post('/users/officers', head, person([other])).expect(403);
      await api.post('/users/officers', head, person([headed, other])).expect(403);
      // Being an officer there is not enough.
      const guest = await api.user(Role.HEAD, [headed]);
      await api.join(guest.id, other, MembershipRole.OFFICER);
      await api.post('/users/officers', guest, person([other])).expect(403);
    });

    it('only an admin creates heads, only heads create officers, and no API creates an admin', async () => {
      const officer = await api.user(Role.OFFICER, [headed]);
      const reporter = await api.user(Role.REPORTER);
      for (const user of [head, officer, reporter]) {
        await api.post('/users/heads', user, person([headed])).expect(403);
      }
      for (const user of [admin, officer, reporter]) {
        await api.post('/users/officers', user, person([headed])).expect(403);
      }
      const res = await api.post('/users/heads', admin, person([headed, other])).expect(201);
      expect(res.body.role).toBe('HEAD');
      expect(res.body.departments).toHaveLength(2);
      await api.post('/users/admins', admin, person([headed])).expect(404);
    });

    it('rejects a role in the body, weak passwords, used emails and unknown departments', async () => {
      const post = (extra: object) => api.post('/users/heads', admin, person([headed], extra));
      await post({ role: 'ADMIN' }).expect(400);
      await post({ password: 'short1' }).expect(400);
      await post({ departmentIds: [] }).expect(400);
      await post({ departmentIds: [randomUUID()] }).expect(400);
      await post({ email: head.email }).expect(409);
    });

    it('a failed creation leaves nothing behind', async () => {
      const body = person([headed], { departmentIds: [headed.id, randomUUID()] });
      await api.post('/users/heads', admin, body).expect(400);
      expect(await api.db.getRepository(User).existsBy({ email: body.email })).toBe(false);
    });
  });

  describe('members', () => {
    it('an admin adds an existing officer to a second department', async () => {
      const officer = await api.user(Role.OFFICER, [headed]);
      const path = `/departments/${other.id}/members`;
      await api.post(path, admin, { userId: officer.id }).expect(201);
      await api.post(path, admin, { userId: officer.id }).expect(409);
      const me = (await api.get('/auth/me', officer).expect(200)).body;
      expect(me.departments.map((d: { id: string }) => d.id).sort()).toEqual(
        [headed.id, other.id].sort(),
      );
    });

    it('reporters cannot become members, and officers cannot become heads', async () => {
      const path = `/departments/${other.id}/members`;
      const reporter = await api.user(Role.REPORTER);
      const officer = await api.user(Role.OFFICER, [headed]);
      await api.post(path, admin, { userId: reporter.id }).expect(400);
      await api.post(path, admin, { userId: officer.id, membershipRole: 'HEAD' }).expect(400);
      await api
        .patch(`/departments/${headed.id}/members/${officer.id}`, admin, { membershipRole: 'HEAD' })
        .expect(400);
    });

    it('a head can remove an officer only after their open work is handed over', async () => {
      const [leaver, colleague] = [
        await api.user(Role.OFFICER, [headed]),
        await api.user(Role.OFFICER, [headed]),
      ];
      const found = await api.case(leaver);
      const path = `/departments/${headed.id}/members/${leaver.id}`;
      const refused = await api.patch(path, head, { isActive: false }).expect(409);
      expect(refused.body.message).toMatch(/1 open case/);

      const handOver = { assignedOfficerId: colleague.id };
      await api.patch(`/cases/${found.id}`, colleague, handOver).expect(403); // nobody can take a case over
      await api.patch(`/cases/${found.id}`, head, handOver).expect(200);
      await api.patch(path, head, { isActive: false }).expect(200);
      await api.get(`/cases/${found.id}`, leaver).expect(403);
      await api.patch(path, head, { isActive: true }).expect(200);
      await api.get(`/cases/${found.id}`, leaver).expect(200);
    });

    it('a head cannot change heads or other departments', async () => {
      const second = await api.user(Role.HEAD, [headed]);
      const officer = await api.user(Role.OFFICER, [other]);
      const change = { isActive: false };
      await api.patch(`/departments/${headed.id}/members/${second.id}`, head, change).expect(403);
      await api.patch(`/departments/${headed.id}/members/${head.id}`, head, change).expect(403);
      await api.patch(`/departments/${other.id}/members/${officer.id}`, head, change).expect(403);
    });
  });

  describe('accounts', () => {
    it('heads see only the members of departments they head', async () => {
      await api.user(Role.OFFICER, [other]);
      const seen = (await api.get('/users?limit=50', head).expect(200)).body.data;
      expect(seen.length).toBeGreaterThan(0);
      for (const user of seen) {
        expect(user.departments.map((d: { id: string }) => d.id)).toContain(headed.id);
      }
      const roles = (await api.get('/users?role=REPORTER', admin).expect(200)).body.data;
      expect(roles.every((u: { role: string }) => u.role === 'REPORTER')).toBe(true);
    });

    it('disabling an account ends its sessions at once and for good', async () => {
      const officer = await api.user(Role.OFFICER, [headed]);
      await api.patch(`/users/${officer.id}/status`, admin, { isActive: false }).expect(200);
      await api.get('/auth/me', officer).expect(401);
      await api.patch(`/users/${officer.id}/status`, admin, { isActive: true }).expect(200);
      await api.get('/auth/me', officer).expect(401); // the old token stays dead
      await api
        .post('/auth/login', undefined, { email: officer.email, password: PASSWORD })
        .expect(200);
      await api.patch(`/users/${admin.id}/status`, admin, { isActive: false }).expect(409);
    });
  });

  describe('departments', () => {
    it('admins create and rename departments; names are unique in any letter case', async () => {
      const name = `Unit ${Date.now()}`;
      const { id } = (await api.post('/departments', admin, { name }).expect(201)).body;
      await api.post('/departments', admin, { name: name.toUpperCase() }).expect(409);
      const res = await api
        .patch(`/departments/${id}`, admin, { description: 'Test unit', isActive: false })
        .expect(200);
      expect(res.body).toMatchObject({ name, description: 'Test unit', isActive: false });
      expect((await api.auditOf(id)).map((a) => a.action)).toEqual(['CREATE', 'UPDATE']);
    });

    it('the default department and departments with open work stay active', async () => {
      const general = await api.defaultDepartment();
      await api.patch(`/departments/${general.id}`, admin, { isActive: false }).expect(409);

      const busy = await api.department();
      const reporter = await api.user(Role.REPORTER);
      await api.report(reporter, await api.scamType(busy));
      const res = await api
        .patch(`/departments/${busy.id}`, admin, { isActive: false })
        .expect(409);
      expect(res.body.message).toMatch(/1 open report/);
    });

    it('new reports of an inactive department go to the default department', async () => {
      const closed = await api.department();
      const type = await api.scamType(closed);
      await api.patch(`/departments/${closed.id}`, admin, { isActive: false }).expect(200);
      const report = await api.report(await api.user(Role.REPORTER), type);
      expect(report.department.name).toBe((await api.defaultDepartment()).name);
    });

    it('only an admin chooses the department of a scam type', async () => {
      const type = await api.scamType();
      const body = { departmentId: headed.id };
      await api.patch(`/scam-types/${type.id}`, head, body).expect(403);
      await api.patch(`/scam-types/${type.id}`, admin, body).expect(200);
      const report = await api.report(await api.user(Role.REPORTER), type);
      expect(report.department.name).toBe(headed.name);
    });

    it('the database refuses a second default department and duplicate memberships', async () => {
      const departments = api.db.getRepository(Department);
      await expect(departments.save({ name: 'Second default', isDefault: true })).rejects.toThrow(
        /UQ_departments_default/,
      );
      const member = { userId: head.id, departmentId: headed.id, membershipRole: 'HEAD' as never };
      await expect(api.db.getRepository(DepartmentMembership).insert(member)).rejects.toThrow(
        /UQ_department_memberships_user_department/,
      );
    });
  });

  describe('Super Admin script', () => {
    const input = (extra: object = {}) => ({
      fullName: 'Super Admin',
      email: `admin-${Date.now()}-${n++}@srtd.test`,
      password: PASSWORD,
      ...extra,
    });
    const run = (data: ReturnType<typeof input>, reset = false) =>
      createAdmin(api.db as DataSource, data, reset);
    const login = (email: string, password = PASSWORD) =>
      api.post('/auth/login', undefined, { email, password });

    it('creates an admin once and writes an audit entry without the password', async () => {
      const data = input();
      expect(await run(data)).toBe('created');
      const res = await login(data.email).expect(200);
      expect(res.body.user.role).toBe('ADMIN');
      expect(await run({ ...data, password: 'Different-pass-5' })).toBe('unchanged');
      await login(data.email).expect(200);

      const entries = await api.auditOf(res.body.user.id);
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({ actorId: null, actorRole: 'SYSTEM', action: 'CREATE' });
      expect(JSON.stringify(entries)).not.toContain(PASSWORD);
    });

    it('refuses weak and publicly known passwords and invalid emails', async () => {
      await expect(run(input({ password: 'short1' }))).rejects.toThrow(/at least 8/);
      await expect(run(input({ password: 'Demo@1234' }))).rejects.toThrow(/published/);
      await expect(run(input({ email: 'not-an-email' }))).rejects.toThrow(/valid email/);
    });

    it('the demo admin is created only without another admin, and never on a server by itself', async () => {
      const runner = api.db.createQueryRunner();
      /** Runs the seed twice in a database without admins, and rolls everything back. */
      const seedTwice = async (env: NodeJS.ProcessEnv) => {
        await runner.startTransaction();
        await runner.query(`UPDATE users SET role = 'REPORTER' WHERE role = 'ADMIN'`);
        const seed = () => seedDemoAdmin(runner.manager, 'hash', new Date(), env);
        const created = [await seed(), await seed()];
        await runner.rollbackTransaction();
        return created;
      };
      expect(await seedTwice({ NODE_ENV: 'development' })).toEqual([true, false]);
      expect(await seedTwice({ NODE_ENV: 'production' })).toEqual([false, false]);
      const demoServer = { NODE_ENV: 'production', SEED_DEMO_ADMIN: 'true' };
      expect(await seedTwice(demoServer)).toEqual([true, false]);
      await runner.release();
    });

    it('never promotes an existing account', async () => {
      const reporter = await api.user(Role.REPORTER);
      await expect(run(input({ email: reporter.email }), true)).rejects.toThrow(/never promoted/);
      const { role } = await api.db.getRepository(User).findOneByOrFail({ id: reporter.id });
      expect(role).toBe('REPORTER');
    });

    it('--reset-password sets a new password and ends old sessions', async () => {
      const data = input();
      await run(data);
      const { accessToken } = (await login(data.email).expect(200)).body;
      expect(await run({ ...data, password: 'Brand-new-pass-8' }, true)).toBe('password-reset');
      await api.get('/auth/me', accessToken).expect(401);
      await login(data.email).expect(401);
      await login(data.email, 'Brand-new-pass-8').expect(200);
    });
  });
});
