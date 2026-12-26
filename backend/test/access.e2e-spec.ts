import { randomUUID } from 'crypto';
import { MembershipRole, Role } from '../src/common/enums';
import { DepartmentMembership } from '../src/departments/entities/department-membership.entity';
import { Department } from '../src/departments/entities/department.entity';
import { Report } from '../src/reports/entities/report.entity';
import { TestApi, TestUser, uniquePhone } from './support/test-api';

type Method = 'get' | 'post' | 'patch' | 'delete';

describe('Who may see and do what (e2e)', () => {
  let api: TestApi;
  let deptA: Department;
  let deptB: Department;
  const who = {} as Record<
    | 'reporter'
    | 'otherReporter'
    | 'officerA'
    | 'officerB'
    | 'officerBoth'
    | 'headA'
    | 'headBoth'
    | 'admin',
    TestUser
  >;
  /** Everything below belongs to department A. */
  const a = {} as {
    report: string;
    linked: string;
    case: string;
    action: string;
    evidence: string;
  };
  let reportB: string;
  let indicator: string;
  let caseB: string;

  beforeAll(async () => {
    api = await TestApi.start();
    [deptA, deptB] = [await api.department(), await api.department()];
    who.reporter = await api.user(Role.REPORTER);
    who.otherReporter = await api.user(Role.REPORTER);
    who.officerA = await api.user(Role.OFFICER, [deptA]);
    who.officerB = await api.user(Role.OFFICER, [deptB]);
    who.headA = await api.user(Role.HEAD, [deptA]);
    who.admin = await api.user(Role.ADMIN);

    const [typeA, typeB] = [await api.scamType(deptA), await api.scamType(deptB)];
    const phone = uniquePhone();
    const indicators = [{ type: 'PHONE', value: phone }];
    a.report = (await api.report(who.reporter, typeA, { indicators })).id;
    indicator = (
      await api.db.query(
        'SELECT "indicatorId" AS id FROM report_indicators WHERE "reportId" = $1',
        [a.report],
      )
    )[0].id;
    a.linked = (await api.report(who.reporter, typeA)).id;
    reportB = (await api.report(who.otherReporter, typeB, { indicators })).id;
    // Joins later, so none of the reports above was given to them.
    who.officerBoth = await api.user(Role.OFFICER, [deptA, deptB]);
    who.headBoth = await api.user(Role.HEAD, [deptA, deptB]);
    a.case = (await api.case(who.officerA, { fromReportId: a.linked })).id;
    caseB = (await api.case(who.officerB, { fromReportId: reportB })).id;
    const action = { type: 'VICTIM_CONTACTED', note: 'Called the victim' };
    a.action = (
      await api.post(`/cases/${a.case}/actions`, who.officerA, action).expect(201)
    ).body.id;
    a.evidence = (
      await api
        .send('post', `/reports/${a.report}/evidence`, who.reporter)
        .attach('file', PNG, { filename: 'proof.png', contentType: 'image/png' })
        .expect(201)
    ).body.id;
  });
  afterAll(() => api.stop());

  // ------------------------------------------------------------------ roles
  describe('roles', () => {
    const REPORTER = ['reporter'] as const;
    const STAFF = ['officerA', 'headA', 'admin'] as const;
    const WORKERS = ['officerA', 'headA'] as const;
    const everybody = ['reporter', 'officerA', 'headA', 'admin'] as const;

    it.each<[Method, string, readonly (keyof typeof who)[]]>([
      ['post', '/reports', REPORTER],
      ['get', '/cases', STAFF],
      ['post', '/cases', WORKERS],
      ['patch', '/cases/:case', WORKERS],
      ['delete', '/cases/:case', WORKERS],
      ['post', '/cases/:case/actions', WORKERS],
      ['patch', '/actions/:action', WORKERS],
      ['patch', '/reports/:report/status', WORKERS],
      ['get', '/reports/:report/matches', STAFF],
      ['get', '/reports/:report/assignments', STAFF],
      ['post', '/reports/:report/assignments', ['headA', 'admin']],
      ['patch', '/reports/:report/assign', ['headA', 'admin']],
      ['patch', '/reports/:report/escalate', ['headA']],
      ['get', '/reports/unassigned', ['headA', 'admin']],
      ['get', '/reports/:report/timeline', everybody],
      ['patch', '/reports/:report/department', ['headA', 'admin']],
      ['get', '/reports/:report/notes', STAFF],
      ['post', '/reports/:report/notes', WORKERS],
      ['post', '/reports/:report/head-review', WORKERS],
      ['patch', '/reports/:report/head-review', ['headA', 'admin']],
      ['get', '/cases/:case/notes', STAFF],
      ['post', '/cases/:case/notes', WORKERS],
      ['get', '/indicators', STAFF],
      ['get', '/indicators/repeated', STAFF],
      ['get', '/indicators/:indicator', STAFF],
      ['get', '/indicators/:indicator/reports', STAFF],
      ['get', '/indicators/:indicator/cases', STAFF],
      ['patch', '/indicators/:indicator', STAFF],
      ['post', '/scam-types', STAFF],
      ['get', '/audit-logs', STAFF],
      ['get', '/dashboard/hotspots', STAFF],
      ['get', '/departments', everybody],
      ['post', '/departments', ['admin']],
      ['patch', '/departments/:dept', ['admin']],
      ['delete', '/departments/:dept', ['admin']],
      ['post', '/departments/:dept/members', ['admin']],
      ['get', '/departments/:dept/officers', ['headA', 'admin']],
      ['get', '/departments/:dept/workload', ['headA', 'admin']],
      ['get', '/departments/:dept/reports', STAFF],
      ['get', '/officers', ['headA', 'admin']],
      ['post', '/officers', ['headA']],
      ['get', '/officers/:officer', ['headA', 'admin']],
      ['patch', '/officers/:officer', ['headA', 'admin']],
      ['patch', '/officers/:officer/status', ['headA', 'admin']],
      ['get', '/officers/:officer/performance', STAFF],
      ['get', '/heads', ['admin']],
      ['post', '/heads', ['admin']],
      ['get', '/heads/:head', ['admin']],
      ['patch', '/heads/:head', ['admin']],
      ['patch', '/heads/:head/status', ['admin']],
      ['get', '/analytics/reports', STAFF],
      ['get', '/analytics/cases', STAFF],
      ['get', '/analytics/departments', ['headA', 'admin']],
      ['get', '/analytics/officers', ['headA', 'admin']],
      ['get', '/analytics/indicators', STAFF],
      ['get', '/analytics/losses', STAFF],
      ['get', '/users', ['headA', 'admin']],
      ['get', '/users/officers', STAFF],
      ['post', '/users/officers', ['headA']],
      ['post', '/users/heads', ['admin']],
      ['patch', '/users/:user/status', ['admin']],
    ])('%s %s is open only to %j', async (method, path, allowed) => {
      const url = path
        .replace(':case', a.case)
        .replace(':action', a.action)
        .replace(':report', a.report)
        .replace(':dept', deptA.id)
        .replace(':indicator', indicator)
        .replace(':officer', who.officerA.id)
        .replace(':head', who.headA.id)
        .replace(':user', who.otherReporter.id);
      for (const name of everybody) {
        // An empty or invalid body never changes anything: allowed roles get 400/409 or a list.
        const { status } = await api.send(
          method,
          url,
          who[name],
          method === 'get' ? undefined : { x: 1 },
        );
        const passedRoleCheck = status !== 403;
        expect({ name, passedRoleCheck }).toEqual({
          name,
          passedRoleCheck: allowed.includes(name),
        });
      }
    });

    it('an admin can read reports and cases but not work on them', async () => {
      const report = (await api.get(`/reports/${a.report}`, who.admin).expect(200)).body;
      expect(report).toMatchObject({ canTriage: false, canDelete: false, canAssign: true });
      expect(report.allowedStatusTransitions).toEqual([]);
      const found = (await api.get(`/cases/${a.case}`, who.admin).expect(200)).body;
      expect(found).toMatchObject({ canEdit: false, canDelete: false, allowedTransitions: [] });
      await api.delete(`/reports/${a.report}`, who.admin).expect(403);
      await api.post(`/reports/${a.report}/evidence`, who.admin).expect(403);
    });
  });

  // ------------------------------------------------------------------ departments
  describe('departments', () => {
    // Objects, not arrays: with a missing third value Jest would pass its "done" callback instead.
    const routes: { method: Method; path: string; body?: object }[] = [
      { method: 'get', path: '/reports/:report' },
      { method: 'patch', path: '/reports/:report/status', body: { status: 'UNDER_REVIEW' } },
      { method: 'get', path: '/reports/:report/matches' },
      { method: 'get', path: '/reports/:report/assignments' },
      { method: 'get', path: '/reports/:report/timeline' },
      { method: 'post', path: '/reports/:report/evidence' },
      { method: 'get', path: '/reports/:report/evidence/:evidence' },
      { method: 'delete', path: '/reports/:report' },
      { method: 'get', path: '/cases/:case' },
      { method: 'patch', path: '/cases/:case', body: { title: 'Changed by a stranger' } },
      { method: 'post', path: '/cases/:case/reports', body: { reportId: randomUUID() } },
      { method: 'delete', path: '/cases/:case/reports/:linked' },
      {
        method: 'post',
        path: '/cases/:case/actions',
        body: { type: 'ADVISORY_ISSUED', note: 'stranger' },
      },
      { method: 'patch', path: '/actions/:action', body: { note: 'stranger' } },
      { method: 'delete', path: '/cases/:case' },
      { method: 'get', path: '/reports/:report/notes' },
      { method: 'post', path: '/reports/:report/notes', body: { body: 'stranger' } },
      { method: 'get', path: '/cases/:case/notes' },
      { method: 'post', path: '/cases/:case/notes', body: { body: 'stranger' } },
      { method: 'get', path: '/departments/:dept' },
    ];

    it.each(routes)('stranger: $method $path -> 403', async ({ method, path, body }) => {
      const url = path
        .replace(':report', a.report)
        .replace(':linked', a.linked)
        .replace(':evidence', a.evidence)
        .replace(':case', a.case)
        .replace(':action', a.action)
        .replace(':dept', deptA.id);
      const audits = await api.db.query('SELECT count(*)::int AS n FROM audit_logs');
      const res = await api.send(method, url, who.officerB, body).expect(403);
      expect(res.body.message).toMatch(/department/);
      expect(await api.db.query('SELECT count(*)::int AS n FROM audit_logs')).toEqual(audits);
    });

    it.each(routes)('unknown record: $method $path -> 404', async ({ method, path, body }) => {
      const url = path.replace(/:(report|linked|evidence|case|action|dept)/g, () => randomUUID());
      if (path.endsWith('/evidence')) return; // needs a file, covered by the reports tests
      await api.send(method, url, who.officerB, body).expect(404);
    });

    it.each(routes.filter((r) => r.path.startsWith('/reports')))(
      'colleague in the same department: $method $path -> 403',
      async ({ method, path, body }) => {
        const url = path.replace(':report', a.report).replace(':evidence', a.evidence);
        const res = await api.send(method, url, who.officerBoth, body).expect(403);
        expect(res.body.message).toBe('This report is not assigned to you');
      },
    );

    it.each(routes.filter((r) => /^\/(cases|actions)/.test(r.path) && r.method !== 'get'))(
      'colleague can read a case but not change it: $method $path',
      async ({ method, path, body }) => {
        const url = path
          .replace(':case', a.case)
          .replace(':linked', a.linked)
          .replace(':action', a.action);
        await api.get(`/cases/${a.case}`, who.officerBoth).expect(200);
        // Linking an own report is open to the department; this report does not exist.
        const expected = path.endsWith('/reports') ? 404 : 403;
        await api.send(method, url, who.officerBoth, body).expect(expected);
      },
    );

    it('lists contain only what the user may open', async () => {
      const ids = async (path: string, user: TestUser) => {
        const res = await api.get(`${path}?limit=50`, user).expect(200);
        return (res.body.data as { id: string }[]).map((r) => r.id);
      };
      expect(await ids('/reports', who.officerA)).toEqual(
        expect.arrayContaining([a.report, a.linked]),
      );
      expect(await ids('/reports', who.officerA)).not.toContain(reportB);
      expect(await ids('/reports', who.officerB)).toEqual([reportB]);
      expect(await ids('/cases', who.officerB)).toEqual([caseB]);
      for (const user of [who.headBoth, who.admin]) {
        expect(await ids('/reports', user)).toEqual(expect.arrayContaining([a.report, reportB]));
      }
      for (const user of [who.officerBoth, who.headBoth, who.admin]) {
        expect(await ids('/cases', user)).toEqual(expect.arrayContaining([a.case, caseB]));
      }
      expect(await ids('/reports', who.officerBoth)).toEqual([]); // a member, but no report is theirs
      // Asking for another department by id does not widen the result.
      const res = await api.get(`/reports?departmentId=${deptA.id}`, who.officerB).expect(200);
      expect(res.body.meta.total).toBe(0);
    });

    it('dashboard, hotspots and audit log are limited in the same way', async () => {
      const summary = (await api.get('/dashboard/summary', who.officerB).expect(200)).body;
      expect(summary).toMatchObject({ role: 'OFFICER', reports: { total: 1 } });
      expect(JSON.stringify(summary)).not.toContain(who.officerA.fullName);

      const hot = async (user: TestUser) =>
        (await api.get('/dashboard/hotspots?minReports=2', user).expect(200)).body
          .repeatedIndicators.length;
      expect(await hot(who.officerB)).toBe(0); // the shared phone appears once in department B
      expect(await hot(who.officerBoth)).toBe(1);

      const log = (await api.get('/audit-logs?limit=50', who.officerB).expect(200)).body.data;
      const departments = log.map((e: { department: { id: string } | null }) => e.department?.id);
      expect(new Set(departments)).toEqual(new Set([deptB.id]));
    });

    it('a match in another department shows only its number, department and shared details', async () => {
      const [match] = (await api.get(`/reports/${reportB}/matches`, who.officerB).expect(200)).body
        .matches;
      const { referenceNo } = await api.db.getRepository(Report).findOneByOrFail({ id: a.report });
      expect(match.restricted).toBe(true);
      expect(match.report).toEqual({ referenceNo, department: { id: deptA.id, name: deptA.name } });
      expect(match.sharedIndicators).toHaveLength(1);

      const full = (await api.get(`/reports/${reportB}/matches`, who.headBoth).expect(200)).body;
      expect(full.matches[0]).toMatchObject({
        restricted: false,
        canOpen: true,
        report: { id: a.report },
      });
      expect(full.suggestedCase).toBeNull(); // never a case of another department
    });

    it('a report and a case of different departments cannot be linked', async () => {
      await api.post(`/cases/${caseB}/reports`, who.headBoth, { reportId: a.report }).expect(409);
    });

    it('losing a membership takes effect on the next request', async () => {
      const leaver = await api.user(Role.OFFICER, [deptA]);
      const { id } = await api.report(who.reporter, await api.scamType(deptA));
      await api.giveTo(leaver, id);
      await api.get(`/reports/${id}`, leaver).expect(200);
      await api.db
        .getRepository(DepartmentMembership)
        .update({ userId: leaver.id }, { isActive: false });
      await api.get(`/reports/${id}`, leaver).expect(403);
      expect((await api.get('/reports', leaver).expect(200)).body.meta.total).toBe(0);
      await api.post('/cases', leaver, { title: 'No department', severity: 'LOW' }).expect(403);
    });

    it('a head of one department is only an officer in another', async () => {
      const mixed = await api.user(Role.HEAD, [deptA]);
      await api.join(mixed.id, deptB, MembershipRole.OFFICER);
      const body = { assignedOfficerId: who.officerB.id };
      await api.get(`/reports/${a.report}`, mixed).expect(200); // heads department A
      await api.get(`/reports/${reportB}`, mixed).expect(403);
      const { id } = await api.report(who.reporter, await api.scamType(deptB));
      await api.giveTo(mixed, id);
      await api.get(`/reports/${id}`, mixed).expect(200);
      await api.post(`/reports/${id}/assignments`, mixed, body).expect(403);
    });
  });

  // ------------------------------------------------------------------ ownership
  describe('reporters', () => {
    it('see only their own reports', async () => {
      await api.get(`/reports/${a.report}`, who.reporter).expect(200);
      await api.get(`/reports/${a.report}`, who.otherReporter).expect(403);
      await api.get(`/reports/${a.report}/timeline`, who.otherReporter).expect(403);
      await api.patch(`/reports/${a.report}`, who.otherReporter, { title: 'Not mine' }).expect(403);
      await api.delete(`/reports/${a.report}`, who.otherReporter).expect(403);
      await api.get(`/reports/${a.report}/evidence/${a.evidence}`, who.otherReporter).expect(403);
      const list = (await api.get('/reports', who.otherReporter).expect(200)).body;
      expect(list.data.map((r: { id: string }) => r.id)).toEqual([reportB]);
    });

    it('never receive internal fields or staff names', async () => {
      const body = (await api.get(`/reports/${a.linked}`, who.reporter).expect(200)).body;
      for (const field of [
        'officerNotes',
        'flagged',
        'matchScore',
        'assignedOfficer',
        'reporter',
      ]) {
        expect(body).not.toHaveProperty(field);
      }
      expect(JSON.stringify(body)).not.toContain(who.officerA.fullName);
    });
  });
});

/** Smallest valid PNG (1x1 pixel). */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
