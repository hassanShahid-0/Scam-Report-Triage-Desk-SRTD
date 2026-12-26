import { randomUUID } from 'crypto';
import { MembershipRole, Role } from '../src/common/enums';
import { DepartmentMembership } from '../src/departments/entities/department-membership.entity';
import { Department } from '../src/departments/entities/department.entity';
import { User } from '../src/users/user.entity';
import { PASSWORD, TestApi, TestUser } from './support/test-api';

const ids = (rows: { id: string }[]) => rows.map((r) => r.id).sort();

/** Department heads manage officers; the Super Admin manages heads and departments. */
describe('Officers, heads and departments (e2e)', () => {
  let api: TestApi;
  let admin: TestUser;
  let head: TestUser;
  let otherHead: TestUser;
  let mine: Department;
  let second: Department;
  let foreign: Department;
  let n = 0;

  beforeAll(async () => {
    api = await TestApi.start();
    [mine, second, foreign] = [
      await api.department(),
      await api.department(),
      await api.department(),
    ];
    admin = await api.user(Role.ADMIN);
    head = await api.user(Role.HEAD, [mine, second]);
    otherHead = await api.user(Role.HEAD, [foreign]);
  });
  beforeEach(() => api.resetRateLimits());
  afterAll(() => api.stop());

  const person = (departments: Department[], extra: object = {}) => ({
    fullName: 'New Colleague',
    email: `management-${Date.now()}-${n++}@srtd.test`,
    password: PASSWORD,
    departmentIds: departments.map((d) => d.id),
    ...extra,
  });
  const login = (email: string, password = PASSWORD) =>
    api.post('/auth/login', undefined, { email, password });

  // ------------------------------------------------------------------ officers
  describe('officers', () => {
    it('a head creates an officer, whose password is stored only as a hash', async () => {
      const body = person([mine]);
      const { body: officer } = await api.post('/officers', head, body).expect(201);
      expect(officer).toMatchObject({
        fullName: body.fullName,
        email: body.email,
        role: 'OFFICER',
        isActive: true,
        departments: [{ id: mine.id, name: mine.name, membershipRole: 'OFFICER' }],
      });
      expect(Date.parse(officer.createdAt)).toBeGreaterThan(Date.now() - 60_000);
      expect(JSON.stringify(officer)).not.toMatch(/password/i);

      const [{ hash }] = await api.db.query(
        'SELECT "passwordHash" AS hash FROM users WHERE id = $1',
        [officer.id],
      );
      expect(hash).toMatch(/^\$2[aby]\$/);
      expect(hash).not.toContain(PASSWORD);
      await login(body.email).expect(200);
    });

    it('heads create officers only for departments they head, and never another role', async () => {
      await api.post('/officers', head, person([foreign])).expect(403);
      await api.post('/officers', head, person([mine, foreign])).expect(403);
      for (const role of ['HEAD', 'ADMIN']) {
        await api.post('/officers', head, person([mine], { role })).expect(400);
      }
      await api.post('/officers', admin, person([mine])).expect(403); // oversight, but heads hire
      await api.post('/heads', head, person([mine])).expect(403);
    });

    it('the list contains the officers of the own departments with workload and results', async () => {
      const [officer, stranger] = [
        await api.user(Role.OFFICER, [mine]),
        await api.user(Role.OFFICER, [foreign]),
      ];
      const type = await api.scamType(mine);
      const report = await api.report(await api.user(Role.REPORTER), type);
      await api.giveTo(officer, report.id);

      const list = async (user: TestUser, query = '') =>
        (await api.get(`/officers?limit=50${query}`, user).expect(200)).body;
      const seen = await list(head);
      const row = seen.data.find((o: TestUser) => o.id === officer.id);
      expect(row).toMatchObject({
        email: officer.email,
        isActive: true,
        workload: 1,
        assigned: 1,
        active: 1,
        resolved: 0,
        departments: [{ id: mine.id }],
      });
      expect(ids(seen.data)).not.toContain(stranger.id);
      expect(ids(seen.data)).not.toContain(head.id);
      expect(ids((await list(admin, `&search=${stranger.email}`)).data)).toEqual([stranger.id]);

      // Searching, filtering, sorting and pages.
      expect(ids((await list(head, `&search=${officer.email.toUpperCase()}`)).data)).toEqual([
        officer.id,
      ]);
      expect(ids((await list(head, `&departmentId=${second.id}`)).data)).not.toContain(officer.id);
      await api.get(`/officers?departmentId=${foreign.id}`, head).expect(403);
      expect((await list(head, '&isActive=false')).data.every((o: User) => !o.isActive)).toBe(true);
      const loads = (await list(head, '&sort=-workload')).data.map(
        (o: { workload: number }) => o.workload,
      );
      expect(loads).toEqual([...loads].sort((a: number, b: number) => b - a));
      // Unknown fields are ignored, also the ones that every JavaScript object has.
      for (const field of ['passwordHash', 'constructor']) {
        expect((await list(head, `&sort=${field}`)).data).toEqual(seen.data);
      }
      const { data, meta } = (await api.get('/officers?limit=1&page=2', head).expect(200)).body;
      expect(data).toHaveLength(1);
      expect(meta).toMatchObject({ page: 2, limit: 1, total: seen.meta.total });
      const behind = (await api.get('/officers?limit=5&page=99', head).expect(200)).body;
      expect(behind).toMatchObject({ data: [], meta: { total: seen.meta.total } });
    });

    it('whoever assigns a report sees how busy each person is; colleagues do not', async () => {
      const [busy, idle] = [
        await api.user(Role.OFFICER, [mine, foreign]),
        await api.user(Role.OFFICER, [mine]),
      ];
      const type = await api.scamType(foreign);
      for (let i = 0; i < 2; i++) {
        const report = await api.report(await api.user(Role.REPORTER), type);
        await api.giveTo(busy, report.id);
      }
      const workloads = async (user: TestUser, department: Department) => {
        const people = await api
          .get(`/users/officers?departmentId=${department.id}`, user)
          .expect(200);
        const of = (id: string) => people.body.find((p: { id: string }) => p.id === id)?.workload;
        return [of(busy.id), of(idle.id)];
      };
      // The work in other departments counts as well.
      expect(await workloads(head, mine)).toEqual([2, 0]);
      expect(await workloads(admin, mine)).toEqual([2, 0]);
      expect(await workloads(otherHead, foreign)).toEqual([2, undefined]);
      expect(await workloads(idle, mine)).toEqual([undefined, undefined]);
      // A head who works in another department as an officer is a colleague there.
      const guest = await api.user(Role.HEAD, [second]);
      await api.db.getRepository(DepartmentMembership).save({
        userId: guest.id,
        departmentId: mine.id,
        membershipRole: MembershipRole.OFFICER,
      });
      expect(await workloads(guest, mine)).toEqual([undefined, undefined]);
    });

    it('a head edits name, email and password; a new password ends all sessions', async () => {
      const { body: officer } = await api.post('/officers', head, person([mine])).expect(201);
      const session = (await login(officer.email).expect(200)).body.accessToken;
      const email = `renamed-${Date.now()}@srtd.test`;
      const password = 'Another-pass-7';
      const res = await api
        .patch(`/officers/${officer.id}`, head, { fullName: 'Changed Name', email, password })
        .expect(200);
      expect(res.body).toMatchObject({ fullName: 'Changed Name', email, canEditAccount: true });

      await api.get('/auth/me', session).expect(401);
      await login(officer.email).expect(401);
      await login(email, password).expect(200);

      const entry = (await api.auditOf(officer.id)).at(-1);
      expect(entry).toMatchObject({
        actorId: head.id,
        action: 'UPDATE',
        changes: {
          fullName: { old: officer.fullName, new: 'Changed Name' },
          passwordChanged: { old: null, new: true },
        },
      });
      expect(JSON.stringify(entry)).not.toContain(password);

      // Nothing changed: no entry either.
      await api.patch(`/officers/${officer.id}`, head, { fullName: 'Changed Name' }).expect(200);
      expect((await api.auditOf(officer.id)).at(-1)?.id).toBe(entry?.id);
    });

    it('checks the new details like a registration', async () => {
      const officer = await api.user(Role.OFFICER, [mine]);
      const patch = (body: object) => api.patch(`/officers/${officer.id}`, head, body);
      await patch({ password: 'short1' }).expect(400);
      await patch({ email: 'not-an-email' }).expect(400);
      await patch({ email: otherHead.email }).expect(409);
      await patch({ departmentIds: [] }).expect(400);
      await patch({ departmentIds: [randomUUID()] }).expect(403);
      await patch({ role: 'HEAD' }).expect(400);
      await patch({ isActive: false }).expect(400); // has its own route
    });

    it('officers, reporters and heads of other departments cannot manage an officer', async () => {
      const officer = await api.user(Role.OFFICER, [mine]);
      const reporter = await api.user(Role.REPORTER);
      const colleague = await api.user(Role.OFFICER, [mine]);
      for (const user of [otherHead, colleague, officer, reporter]) {
        await api.get(`/officers/${officer.id}`, user).expect(403);
        await api.patch(`/officers/${officer.id}`, user, { fullName: 'Stranger' }).expect(403);
        await api.patch(`/officers/${officer.id}/status`, user, { isActive: false }).expect(403);
      }
      await api.get(`/officers/${officer.id}`).expect(401);
      await api.get(`/officers/${officer.id}`, admin).expect(200);
      // Heads, admins and reporters are not officers.
      for (const user of [head, admin, reporter]) {
        await api.get(`/officers/${user.id}`, admin).expect(404);
        await api.patch(`/officers/${user.id}`, admin, { fullName: 'Not here' }).expect(404);
        await api.patch(`/officers/${user.id}/status`, head, { isActive: false }).expect(
          user === head ? 409 : 404, // the own account comes first
        );
      }
      await api.get(`/officers/${randomUUID()}`, head).expect(404);
      await api.get('/officers/not-an-id', head).expect(400);
    });

    it('an account shared with a department of another head is changed only by an admin', async () => {
      const shared = await api.user(Role.OFFICER, [mine, foreign]);
      const { body: seen } = await api.get(`/officers/${shared.id}`, head).expect(200);
      expect(seen.canEditAccount).toBe(false);
      // Whoever sets the password could log in and read the reports of the other department.
      const refused = await api
        .patch(`/officers/${shared.id}`, head, { password: 'Another-pass-7' })
        .expect(403);
      expect(refused.body.message).toMatch(/Ask an admin/);
      await api.patch(`/officers/${shared.id}/status`, head, { isActive: false }).expect(403);
      await login(shared.email).expect(200);

      // Their own department is still theirs to decide about.
      await api.patch(`/officers/${shared.id}`, head, { departmentIds: [second.id] }).expect(200);
      const { body: after } = await api.get(`/officers/${shared.id}`, admin).expect(200);
      expect(ids(after.departments)).toEqual([second.id, foreign.id].sort());
      await api.patch(`/officers/${shared.id}/status`, admin, { isActive: false }).expect(200);
      await login(shared.email).expect(401);
    });

    it('assigns officers to departments, but never takes them away from open work', async () => {
      const officer = await api.user(Role.OFFICER, [mine]);
      const path = `/officers/${officer.id}`;
      const departments = async (list: Department[], status = 200) =>
        (await api.patch(path, head, { departmentIds: list.map((d) => d.id) }).expect(status)).body;

      expect(ids((await departments([mine, second])).departments)).toEqual(
        [mine.id, second.id].sort(),
      );
      await departments([mine, foreign], 403);
      const found = await api.case(officer, { departmentId: mine.id });
      expect((await departments([second], 409)).message).toMatch(/1 open case\(s\)/);
      // The refused change left nothing half done.
      expect((await api.get(path, head)).body.departments).toHaveLength(2);

      const colleague = await api.user(Role.OFFICER, [mine]);
      await api.patch(`/cases/${found.id}`, head, { assignedOfficerId: colleague.id }).expect(200);
      expect(ids((await departments([second])).departments)).toEqual([second.id]);
      await api.get(`/cases/${found.id}`, officer).expect(403);

      const memberships = await api.db
        .getRepository(DepartmentMembership)
        .findOneByOrFail({ userId: officer.id, departmentId: mine.id });
      expect(memberships.isActive).toBe(false); // kept, so the history stays readable
      const [entry] = (await api.auditOf(memberships.id)).slice(-1);
      expect(entry).toMatchObject({ actorId: head.id, departmentId: mine.id, action: 'UPDATE' });
      expect(entry.changes).toEqual({ isActive: { old: true, new: false } });
    });

    it('deactivating an officer ends their access at once; their reports wait for a reassignment', async () => {
      const {
        head: boss,
        officer,
        colleague,
        id,
      } = await api.waitingReport(await api.user(Role.REPORTER));
      await api.patch(`/reports/${id}/assign`, boss, { assignedOfficerId: officer.id }).expect(200);
      const status = (isActive: boolean) =>
        api.patch(`/officers/${officer.id}/status`, boss, { isActive });
      expect((await status(false).expect(200)).body.isActive).toBe(false);
      await api.get('/auth/me', officer).expect(401);
      await login(officer.email).expect(401);
      const { body: report } = await api.get(`/reports/${id}`, boss).expect(200);
      expect(report.assignedOfficer.id).toBe(officer.id);

      const reason = 'The officer left';
      await api
        .patch(`/reports/${id}/assign`, boss, { assignedOfficerId: colleague.id, reason })
        .expect(200);
      await api
        .patch(`/reports/${id}/assign`, boss, { assignedOfficerId: officer.id, reason })
        .expect(400);
      await status(true).expect(200);
      await login(officer.email).expect(200);
      const changes = (await api.auditOf(officer.id)).map((e) => e.changes);
      expect(changes).toEqual([
        { isActive: { old: true, new: false } },
        { isActive: { old: false, new: true } },
      ]);
    });
  });

  // ------------------------------------------------------------------ heads
  describe('department heads', () => {
    it('an admin creates a head, who can manage these departments at once', async () => {
      const body = person([mine, second]);
      const { body: created } = await api.post('/heads', admin, body).expect(201);
      expect(created).toMatchObject({ role: 'HEAD', isActive: true });
      const session = (await login(body.email).expect(200)).body.accessToken;
      await api.post('/officers', session, person([second])).expect(201);

      const { body: details } = await api.get(`/heads/${created.id}`, admin).expect(200);
      expect(ids(details.responsibilities)).toEqual([mine.id, second.id].sort());
      const row = details.responsibilities.find((d: Department) => d.id === mine.id);
      expect(row).toMatchObject({ name: mine.name, otherHeads: [{ id: head.id }] });
      expect(row.officers).toBeGreaterThan(0);
      expect(row).toHaveProperty('openReports');
    });

    it('only admins see or manage heads', async () => {
      const officer = await api.user(Role.OFFICER, [mine]);
      for (const user of [head, officer, await api.user(Role.REPORTER)]) {
        await api.get('/heads', user).expect(403);
        await api.get(`/heads/${otherHead.id}`, user).expect(403);
        await api.patch(`/heads/${otherHead.id}`, user, { fullName: 'Changed' }).expect(403);
        await api.patch(`/heads/${otherHead.id}/status`, user, { isActive: false }).expect(403);
      }
      await api.get('/heads').expect(401);
      await api.get(`/heads/${officer.id}`, admin).expect(404);
      await api.patch(`/heads/${admin.id}`, admin, { fullName: 'Changed' }).expect(404);
    });

    it('lists heads with search, department, status and sorting', async () => {
      const list = async (query: string) =>
        (await api.get(`/heads?limit=50&${query}`, admin).expect(200)).body.data;
      const all = await list('sort=fullName');
      expect(all.every((h: User) => h.role === 'HEAD')).toBe(true);
      expect(ids(await list(`search=${otherHead.email}`))).toEqual([otherHead.id]);
      expect(ids(await list(`departmentId=${foreign.id}`))).toEqual([otherHead.id]);
      expect(await list('isActive=false')).toEqual([]);
      await api.get('/heads?role=ADMIN', admin).expect(400);
    });

    it('an admin edits a head and decides which departments they head', async () => {
      const boss = await api.user(Role.HEAD, [mine]);
      const path = `/heads/${boss.id}`;
      await api.get(`/departments/${foreign.id}/workload`, boss).expect(403);
      const res = await api
        .patch(path, admin, { fullName: 'Promoted Head', departmentIds: [foreign.id] })
        .expect(200);
      expect(res.body.fullName).toBe('Promoted Head');
      expect(res.body.departments).toMatchObject([{ id: foreign.id, membershipRole: 'HEAD' }]);
      await api.get(`/departments/${foreign.id}/workload`, boss).expect(200);
      await api.get(`/departments/${mine.id}/workload`, boss).expect(403);

      // Somebody who works there as an officer becomes its head; other officer jobs stay.
      await api.join(boss.id, second, MembershipRole.OFFICER);
      const { body } = await api.patch(path, admin, { departmentIds: [mine.id] }).expect(200);
      const roles = body.departments.map((d: { id: string; membershipRole: string }) => [
        d.id,
        d.membershipRole,
      ]);
      expect(roles.sort()).toEqual(
        [
          [mine.id, 'HEAD'],
          [second.id, 'OFFICER'],
        ].sort(),
      );
      const upgraded = await api.patch(path, admin, { departmentIds: [second.id] }).expect(200);
      expect(upgraded.body.departments).toMatchObject([{ id: second.id, membershipRole: 'HEAD' }]);

      const other = await api.otherDepartment();
      await api.patch(path, admin, { departmentIds: [other.id] }).expect(400);
    });

    it('activates and deactivates heads, but nobody their own account', async () => {
      const boss = await api.user(Role.HEAD, [mine]);
      await api.patch(`/heads/${boss.id}/status`, admin, { isActive: false }).expect(200);
      await api.get('/officers', boss).expect(401);
      await api.patch(`/heads/${boss.id}/status`, admin, { isActive: true }).expect(200);
      await login(boss.email).expect(200);
      await api.patch(`/heads/${admin.id}/status`, admin, { isActive: false }).expect(409);
      await api.patch(`/heads/${boss.id}/status`, admin, { isActive: 'no' }).expect(400);
    });
  });

  // ------------------------------------------------------------------ departments
  describe('departments', () => {
    it('shows the officers, the reports and the workload of one department', async () => {
      const reporter = await api.user(Role.REPORTER);
      const {
        department,
        type,
        head: boss,
        officer,
        colleague,
        id,
      } = await api.waitingReport(reporter);
      await api.patch(`/reports/${id}/assign`, boss, { assignedOfficerId: officer.id }).expect(200);
      const extra = (await api.report(reporter, type)).id;
      await api.giveTo(officer, extra);
      const path = `/departments/${department.id}`;

      const officers = (await api.get(`${path}/officers?sort=-workload`, boss).expect(200)).body;
      expect(
        officers.data.map((o: { id: string; workload: number }) => [o.id, o.workload]),
      ).toEqual([
        [officer.id, 2],
        [colleague.id, 0],
      ]);
      const { body: workload } = await api.get(`${path}/workload`, admin).expect(200);
      expect(workload).toMatchObject({
        department: { id: department.id, name: department.name },
        totals: { total: 2, open: 2, unassigned: 0, officers: 2, workload: 2 },
      });
      expect(ids(workload.officers)).toEqual([officer.id, colleague.id].sort());

      const reports = async (user: TestUser, query = '') =>
        ids((await api.get(`${path}/reports?${query}`, user).expect(200)).body.data);
      expect(await reports(boss)).toEqual([id, extra].sort());
      expect(await reports(officer)).toEqual([id, extra].sort());
      expect(await reports(colleague)).toEqual([]); // restricted to the own reports
      expect(await reports(boss, `assignedOfficerId=${colleague.id}`)).toEqual([]);
      expect(await reports(boss, 'unassigned=true')).toEqual([]);

      for (const what of ['officers', 'workload', 'reports']) {
        await api.get(`${path}/${what}`, otherHead).expect(403);
        await api.get(`${path}/${what}`, reporter).expect(403);
        await api.get(`/departments/${randomUUID()}/${what}`, admin).expect(404);
      }
      await api.get(`${path}/officers`, officer).expect(403);
      await api.get(`${path}/workload`, officer).expect(403);
      await api.get(`${path}/reports?departmentId=${foreign.id}`, boss).expect(400);
    });

    it('deletes a department that was never used and keeps its log entries', async () => {
      const name = `Mistake ${Date.now()}`;
      const { id } = (await api.post('/departments', admin, { name }).expect(201)).body;
      for (const user of [head, await api.user(Role.OFFICER, [mine])]) {
        await api.delete(`/departments/${id}`, user).expect(403);
      }
      await api.delete(`/departments/${id}`).expect(401);
      await api.delete(`/departments/${id}`, admin).expect(204);
      await api.get(`/departments/${id}`, admin).expect(404);
      await api.delete(`/departments/${id}`, admin).expect(404);

      const entries = await api.auditOf(id);
      expect(entries.map((e) => [e.action, e.departmentId])).toEqual([
        ['CREATE', id],
        ['DELETE', id],
      ]);
      expect(entries[1].changes).toEqual({ name: { old: name, new: null } });
      const log = await api.get(`/audit-logs?entityId=${id}`, admin).expect(200);
      expect(log.body.data).toHaveLength(2);
      await api.post('/departments', admin, { name }).expect(201); // the name is free again
    });

    it('never deletes a department that something refers to', async () => {
      const refused = async (department: Department, message: RegExp) => {
        const res = await api.delete(`/departments/${department.id}`, admin).expect(409);
        expect(res.body.message).toMatch(message);
        await api.get(`/departments/${department.id}`, admin).expect(200);
      };
      await refused(await api.defaultDepartment(), /default department cannot be deleted/);
      await refused(await api.otherDepartment(), /OTHER department cannot be deleted/);

      const used = await api.department();
      const type = await api.scamType(used);
      await refused(used, /1 scam type\(s\)/);
      const reporter = await api.user(Role.REPORTER);
      const { id } = await api.report(reporter, type);
      await api.delete(`/reports/${id}`, reporter).expect(204);
      // Withdrawn, but it is still in the records.
      await refused(used, /1 report\(s\), 1 scam type\(s\).*Deactivate it instead/);

      const staffed = await api.department();
      const officer = await api.user(Role.OFFICER, [staffed]);
      await api
        .patch(`/departments/${staffed.id}/members/${officer.id}`, admin, { isActive: false })
        .expect(200);
      await refused(staffed, /1 current or former member\(s\)/);
    });
  });
});
