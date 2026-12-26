import { MembershipRole, Role } from '../src/common/enums';
import { DepartmentMembership } from '../src/departments/entities/department-membership.entity';
import { Department } from '../src/departments/entities/department.entity';
import { ReportAssignment } from '../src/reports/entities/report-assignment.entity';
import { Report } from '../src/reports/entities/report.entity';
import { ScamType } from '../src/scam-types/scam-type.entity';
import { User } from '../src/users/user.entity';
import { TestApi, TestUser } from './support/test-api';

describe('Automatic assignment and the OTHER department (e2e)', () => {
  let api: TestApi;
  let reporter: TestUser;
  let admin: TestUser;
  let other: Department;

  beforeAll(async () => {
    api = await TestApi.start();
    reporter = await api.user(Role.REPORTER);
    admin = await api.user(Role.ADMIN);
    other = await api.otherDepartment();
  });
  beforeEach(() => api.resetRateLimits());
  afterAll(() => api.stop());

  const stored = (id: string) => api.db.getRepository(Report).findOneByOrFail({ id });
  const officerOf = async (id: string) => (await stored(id)).assignedOfficerId;
  /** A department with a head, a scam type and some officers. */
  const team = async (officers: number) => {
    const department = await api.department();
    const type = await api.scamType(department);
    const head = await api.user(Role.HEAD, [department]);
    const people: TestUser[] = [];
    for (let i = 0; i < officers; i++) people.push(await api.user(Role.OFFICER, [department]));
    return { department, type, head, officers: people };
  };
  const submit = async (type: ScamType, extra: object = {}) =>
    (await api.report(reporter, type, extra)).id as string;
  /** Existing work: reports given to an officer directly in the database. */
  const giveWork = async (officer: TestUser, type: ScamType, count: number) => {
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
      const id = await submit(type, { departmentId: other.id });
      await api.db
        .getRepository(Report)
        .update({ id }, { assignedOfficerId: officer.id, assignedAt: new Date() });
      ids.push(id);
    }
    return ids;
  };

  // ------------------------------------------------------------------ workload
  describe('workload', () => {
    it('gives the report to the officer with the fewest active reports (8, 3, 5)', async () => {
      const { type, officers } = await team(3);
      await giveWork(officers[0], type, 8);
      await giveWork(officers[1], type, 3);
      await giveWork(officers[2], type, 5);
      expect(await officerOf(await submit(type))).toBe(officers[1].id);
    }, 60_000);

    it('saves history and audit entry, and the officer sees the report', async () => {
      const { department, type, officers } = await team(1);
      const id = await submit(type);
      const [row, ...more] = await api.db.getRepository(ReportAssignment).findBy({ reportId: id });
      expect(more).toEqual([]);
      expect(row).toMatchObject({
        assignmentType: 'AUTOMATIC',
        assignedOfficerId: officers[0].id,
        assignedById: null,
        departmentId: department.id,
        endedAt: null,
      });
      expect((await stored(id)).assignedAt).toEqual(row.assignedAt);

      const [created, assigned] = await api.auditOf(id);
      expect(created).toMatchObject({ action: 'CREATE', actorId: reporter.id });
      expect(assigned).toMatchObject({
        action: 'UPDATE',
        actorId: null,
        actorRole: 'SYSTEM',
        departmentId: department.id,
        changes: {
          assignedOfficerId: { old: null, new: officers[0].id },
          assignmentType: { old: null, new: 'AUTOMATIC' },
        },
      });
      const mine = await api.get(`/reports?assignedOfficerId=${officers[0].id}`, officers[0]);
      expect(mine.body.data.map((r: { id: string }) => r.id)).toEqual([id]);
    });

    it('counts SUBMITTED, UNDER_REVIEW and LINKED with an active case, and nothing else', async () => {
      const { type, officers } = await team(2);
      const [busy, free] = officers;
      const status = (id: string, body: object) =>
        api.patch(`/reports/${id}/status`, busy, body).expect(200);
      // Three finished or withdrawn reports of the same officer do not count ...
      const reports = await giveWork(busy, type, 3);
      await api.db.query(`UPDATE reports SET "departmentId" = $1 WHERE id = ANY($2::uuid[])`, [
        type.departmentId,
        reports,
      ]);
      await status(reports[0], { status: 'REJECTED', statusReason: 'Not a scam' });
      await status(reports[1], { status: 'UNDER_REVIEW' });
      await status(reports[1], { status: 'CLOSED', statusReason: 'Solved' });
      await api.delete(`/reports/${reports[2]}`, reporter).expect(204);
      // ... so one waiting report is enough to make the colleague the busier one.
      await giveWork(free, type, 1);
      const linked = await submit(type);
      expect(await officerOf(linked)).toBe(busy.id);

      // Linked to an open case: still work. 1 : 1, and the colleague has never had an assignment.
      const found = await api.case(busy, { fromReportId: linked });
      const next = await submit(type);
      expect(await officerOf(next)).toBe(free.id);

      // The case is solved: 0 : 2.
      for (const step of ['INVESTIGATING', 'RESOLVED']) {
        await api.patch(`/cases/${found.id}`, busy, { status: step }).expect(200);
      }
      expect(await officerOf(await submit(type))).toBe(busy.id);
    });

    it('counts the work an officer has in other departments', async () => {
      const [one, two] = [await team(1), await team(1)];
      await api.join(one.officers[0].id, two.department);
      await giveWork(one.officers[0], one.type, 2);
      expect(await officerOf(await submit(two.type))).toBe(two.officers[0].id);
    });

    it('equal workload: the officer who has waited longest, so work goes round', async () => {
      const { type, officers } = await team(3);
      const order: (string | null)[] = [];
      for (let i = 0; i < 6; i++) order.push(await officerOf(await submit(type)));
      expect(new Set(order.slice(0, 3))).toEqual(new Set(officers.map((o) => o.id)));
      expect(order.slice(3)).toEqual(order.slice(0, 3));
      expect(order.slice(0, 3)).toEqual([...order.slice(0, 3)].sort()); // first round: by id
    });
  });

  // ------------------------------------------------------------------ nobody available
  describe('nobody available', () => {
    it('heads, former members and disabled accounts get nothing: the report waits for the head', async () => {
      const { department, type, head, officers } = await team(2);
      await api.db.getRepository(User).update({ id: officers[0].id }, { isActive: false });
      await api.db
        .getRepository(DepartmentMembership)
        .update({ userId: officers[1].id }, { isActive: false });
      const id = await submit(type);
      expect(await stored(id)).toMatchObject({ assignedOfficerId: null, status: 'SUBMITTED' });

      const queue = (await api.get('/reports/unassigned', head).expect(200)).body;
      expect(queue.data.map((r: { id: string }) => r.id)).toContain(id);
      const newcomer = await api.user(Role.OFFICER, [department]);
      const body = { assignedOfficerId: newcomer.id };
      await api.patch(`/reports/${id}/assign`, head, body).expect(200);
      expect(await officerOf(id)).toBe(newcomer.id);
    });

    it('the queue is paginated, oldest first, and only for departments the user heads', async () => {
      const { type, head } = await team(0);
      const ids = [await submit(type), await submit(type), await submit(type)];
      const mixed = await api.user(Role.HEAD, [await api.department()]);
      await api.join(mixed.id, { id: type.departmentId } as Department, MembershipRole.OFFICER);

      const filter = `departmentId=${type.departmentId}`;
      const read = async (user: TestUser, query: string) =>
        (await api.get(`/reports/unassigned?${filter}&${query}`, user).expect(200)).body;
      const page = await read(head, 'limit=2');
      expect(page.data.map((r: { id: string }) => r.id)).toEqual(ids.slice(0, 2));
      expect(page.meta).toMatchObject({ total: 3, page: 1, limit: 2 });
      expect((await read(head, 'limit=2&page=2')).data).toHaveLength(1);
      expect((await read(head, 'sort=-createdAt')).data[0].id).toBe(ids[2]);
      expect((await read(head, 'status=UNDER_REVIEW')).meta.total).toBe(0);
      expect((await read(admin, '')).meta.total).toBe(3);
      expect((await read(mixed, '')).meta.total).toBe(0); // reads the department, does not head it
      await api.get('/reports/unassigned?page=0', head).expect(400);
    });
  });

  // ------------------------------------------------------------------ concurrency
  describe('reports that arrive at the same moment', () => {
    it('are spread evenly over the officers', async () => {
      const { type, officers } = await team(4);
      const ids = await Promise.all(Array.from({ length: 12 }, () => submit(type)));
      const chosen = await Promise.all(ids.map(officerOf));
      expect(officers.map((o) => chosen.filter((id) => id === o.id).length)).toEqual([3, 3, 3, 3]);
    });

    it('also when officers are shared by two departments', async () => {
      const [one, two] = [await team(2), await team(0)];
      for (const officer of one.officers) await api.join(officer.id, two.department);
      const ids = await Promise.all(
        Array.from({ length: 10 }, (_, i) => submit(i % 2 ? one.type : two.type)),
      );
      const chosen = await Promise.all(ids.map(officerOf));
      expect(one.officers.map((o) => chosen.filter((id) => id === o.id).length)).toEqual([5, 5]);
    });

    it('are never given to an officer who is being removed at that moment', async () => {
      const { department, type, head, officers } = await team(2);
      const [removal, ...created] = await Promise.all([
        api.patch(`/departments/${department.id}/members/${officers[0].id}`, head, {
          isActive: false,
        }),
        ...Array.from({ length: 6 }, () => submit(type)),
      ]);
      const chosen = await Promise.all(created.map(officerOf));
      const got = chosen.filter((id) => id === officers[0].id).length;
      // Either the removal came first (no report), or it was refused because of the open reports.
      expect(removal.status === 200 ? got === 0 : removal.status === 409 && got > 0).toBe(true);
      expect(chosen).not.toContain(null);
    });
  });

  // ------------------------------------------------------------------ department of a report
  describe('department chosen by the reporter', () => {
    it('wins over the department of the scam type; unknown or inactive ones are refused', async () => {
      const [one, two] = [await team(1), await team(1)];
      const id = await submit(one.type, { departmentId: two.department.id });
      expect(await stored(id)).toMatchObject({
        departmentId: two.department.id,
        assignedOfficerId: two.officers[0].id,
      });
      await api.db.getRepository(Department).update({ id: one.department.id }, { isActive: false });
      const body = api.reportBody(two.type, { departmentId: one.department.id });
      const res = await api.post('/reports', reporter, body).expect(400);
      expect(res.body.message).toEqual(['departmentId: Choose an active department']);
    });

    it('can be corrected: the officer is released and the new department assigns its own', async () => {
      const [one, two] = [await team(1), await team(1)];
      const id = await submit(one.type);
      const edit = { departmentId: two.department.id };
      await api.patch(`/reports/${id}`, reporter, edit).expect(200);
      expect(await officerOf(id)).toBe(two.officers[0].id);
      const rows = await api.db
        .getRepository(ReportAssignment)
        .find({ where: { reportId: id }, order: { assignedAt: 'ASC' } });
      expect(rows.map((r) => [r.assignedOfficerId, r.endedAt !== null])).toEqual([
        [one.officers[0].id, true],
        [two.officers[0].id, false],
      ]);
      await api.get(`/reports/${id}`, one.officers[0]).expect(403);

      const seen = (await api.get(`/reports/${id}/timeline`, reporter).expect(200)).body;
      expect(seen.map((e: { title: string }) => e.title)).toEqual([
        'Report submitted',
        'Assigned to a case officer',
        'Report details updated',
        'Assigned to a case officer',
      ]);
    });

    it('is fixed once a head has decided', async () => {
      const [one, two] = [await team(2), await team(1)];
      const id = await submit(one.type);
      const detail = async () => (await api.get(`/reports/${id}`, reporter).expect(200)).body;
      expect((await detail()).canChangeDepartment).toBe(true);
      const current = await officerOf(id);
      const colleague = one.officers.find((o) => o.id !== current) as TestUser;
      const body = { assignedOfficerId: colleague.id, reason: 'Knows this scam' };
      await api.patch(`/reports/${id}/assign`, one.head, body).expect(200);

      expect((await detail()).canChangeDepartment).toBe(false);
      const edit = { departmentId: two.department.id };
      await api.patch(`/reports/${id}`, reporter, edit).expect(409);
      // Other fields can still be edited, also when the form sends the unchanged department.
      const same = { departmentId: one.department.id, title: 'A better title' };
      await api.patch(`/reports/${id}`, reporter, same).expect(200);
      expect(await officerOf(id)).toBe(colleague.id);
    });
  });

  // ------------------------------------------------------------------ OTHER
  describe('OTHER department', () => {
    it('is never assigned automatically and waits in the queue of every head and admin', async () => {
      const one = await team(1);
      const id = await submit(one.type, { departmentId: other.id });
      expect(await stored(id)).toMatchObject({ departmentId: other.id, assignedOfficerId: null });
      expect(await api.auditOf(id)).toHaveLength(1); // submitted, nothing else

      for (const user of [one.head, (await team(0)).head, admin]) {
        const queue = await api.get('/reports/unassigned?sort=-createdAt&limit=50', user);
        const row = queue.body.data.find((r: { id: string }) => r.id === id);
        expect(row).toMatchObject({ department: { isOther: true }, escalated: false });
        await api.get(`/reports/${id}`, user).expect(200);
      }
      await api.get(`/reports/${id}`, one.officers[0]).expect(403);
      const [cases, status] = await Promise.all([
        api.post('/cases', one.head, { title: 'Too early', severity: 'LOW', fromReportId: id }),
        api.patch(`/reports/${id}/status`, one.officers[0], { status: 'UNDER_REVIEW' }),
      ]);
      expect([cases.status, status.status]).toEqual([409, 403]);
    });

    it('somebody who heads no department does not see it', async () => {
      const id = await submit((await team(0)).type, { departmentId: other.id });
      const former = await api.user(Role.HEAD);
      const mixed = await api.user(Role.HEAD, [await api.department()], MembershipRole.OFFICER);
      for (const user of [former, mixed]) await api.get(`/reports/${id}`, user).expect(403);
    });

    it('a head routes it to an eligible officer of a department they head', async () => {
      const [one, two] = [await team(1), await team(1)];
      const id = await submit(one.type, { departmentId: other.id });
      const assign = (assignedOfficerId: string, departmentId?: string) =>
        api.patch(`/reports/${id}/assign`, one.head, { assignedOfficerId, departmentId });

      const missing = await assign(one.officers[0].id).expect(400);
      expect(missing.body.message[0]).toMatch(/^departmentId/);
      await assign(two.officers[0].id, one.department.id).expect(400); // not an officer there
      const refused = await assign(two.officers[0].id, two.department.id).expect(403);
      expect(refused.body.message).toMatch(/escalate/);
      expect((await stored(id)).departmentId).toBe(other.id);

      const res = await assign(one.officers[0].id, one.department.id).expect(200);
      expect(res.body).toMatchObject({
        assignmentType: 'MANUAL',
        department: { id: one.department.id },
      });
      await api.get(`/reports/${id}`, one.officers[0]).expect(200);
      await api.get(`/reports/${id}`, two.head).expect(403); // no longer in the shared queue
      expect((await api.auditOf(id)).map((a) => a.departmentId)).toEqual([
        other.id,
        other.id,
        one.department.id,
      ]);
    });

    it('escalation: only an admin can route the report afterwards', async () => {
      const [one, two] = [await team(1), await team(1)];
      const id = await submit(one.type, { departmentId: other.id });
      const path = `/reports/${id}`;
      const reason = 'Needs a department that I do not head';
      await api.patch(`${path}/escalate`, one.head).expect(400);
      await api.patch(`${path}/escalate`, one.head, { reason }).expect(200);
      await api.patch(`${path}/escalate`, one.head, { reason }).expect(409);

      const toOne = { assignedOfficerId: one.officers[0].id, departmentId: one.department.id };
      await api.patch(`${path}/assign`, one.head, toOne).expect(403);
      const move = { departmentId: one.department.id, reason };
      await api.patch(`${path}/department`, one.head, move).expect(403);

      const queue = (await api.get('/reports/unassigned?escalated=true&limit=50', admin)).body;
      expect(queue.data.find((r: { id: string }) => r.id === id)).toMatchObject({
        escalated: true,
      });
      const detail = (await api.get(path, admin).expect(200)).body;
      expect(detail).toMatchObject({ canAssign: true, escalation: { reason } });

      const seen = (await api.get(path, reporter).expect(200)).body;
      expect(JSON.stringify(seen)).not.toMatch(/escalat|do not head/i);

      const toTwo = { assignedOfficerId: two.officers[0].id, departmentId: two.department.id };
      await api.patch(`${path}/assign`, admin, toTwo).expect(200);
      expect(await stored(id)).toMatchObject({
        assignedOfficerId: two.officers[0].id,
        escalatedAt: null,
        escalationReason: null,
      });
      const entries = await api.auditOf(id);
      expect(entries.map((e) => e.actorId)).toEqual([reporter.id, one.head.id, admin.id, admin.id]);
    });

    it('a report that already has an officer cannot be escalated', async () => {
      const { type, head } = await team(1);
      const id = await submit(type);
      const reason = 'Too difficult';
      await api.patch(`/reports/${id}/escalate`, head, { reason }).expect(409);
    });

    it('has no members, cannot be deactivated and is offered to reporters', async () => {
      const { head, officers } = await team(1);
      const member = { userId: officers[0].id };
      await api.post(`/departments/${other.id}/members`, admin, member).expect(409);
      await api.patch(`/departments/${other.id}`, admin, { isActive: false }).expect(409);
      const account = {
        fullName: 'Nobody',
        email: `other-${Date.now()}@srtd.test`,
        password: 'Correct-horse-9',
        departmentIds: [other.id],
      };
      await api.post('/users/officers', head, account).expect(400);

      const options = (await api.get('/departments', reporter).expect(200)).body;
      const last = options[options.length - 1];
      expect(last).toMatchObject({ id: other.id, isOther: true });
      for (const option of options) {
        expect(Object.keys(option).sort()).toEqual([
          'description',
          'id',
          'isDefault',
          'isOther',
          'name',
        ]);
      }
    });
  });
});
