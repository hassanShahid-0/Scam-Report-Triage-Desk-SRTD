import { randomUUID } from 'crypto';
import { MembershipRole, Role } from '../src/common/enums';
import { Department } from '../src/departments/entities/department.entity';
import { ScamType } from '../src/scam-types/scam-type.entity';
import { TestApi, TestUser, uniquePhone } from './support/test-api';

/** The statistics against a small set of records whose results can be worked out by hand. */
describe('Performance, analytics and dashboards (e2e)', () => {
  let api: TestApi;
  let admin: TestUser;
  let head: TestUser;
  let officer: TestUser;
  let colleague: TestUser;
  let reporter: TestUser;
  let otherHead: TestUser;
  let dept: Department;
  let otherDept: Department;
  let calls: ScamType;
  let shops: ScamType;
  const report = {} as Record<
    'fast' | 'slow' | 'rejected' | 'withdrawn' | 'open' | 'linked' | 'colleagues' | 'waiting',
    string
  >;
  let caseId: string;
  const phone = uniquePhone();

  /** Moves a report into the past. The API sets these dates itself, so tests change them directly. */
  const dates = (id: string, createdAt: string, assigned?: string, resolved?: string) =>
    api.db.query(
      `UPDATE reports SET "createdAt" = $2, "assignedAt" = COALESCE($3, "assignedAt"), "resolvedAt" = $4
        WHERE id = $1`,
      [id, createdAt, assigned ?? null, resolved ?? null],
    );
  const get = async (path: string, as: TestUser, status = 200) =>
    (await api.get(path, as).expect(status)).body;
  const decide = (id: string, by: TestUser, status: string) =>
    api
      .patch(`/reports/${id}/status`, by, { status, statusReason: 'Decided by a test' })
      .expect(200);

  beforeAll(async () => {
    api = await TestApi.start();
    api.resetRateLimits();
    [dept, otherDept] = [await api.department(), await api.department()];
    [calls, shops] = [await api.scamType(dept), await api.scamType(dept)];
    admin = await api.user(Role.ADMIN);
    head = await api.user(Role.HEAD, [dept]);
    otherHead = await api.user(Role.HEAD, [otherDept]);
    reporter = await api.user(Role.REPORTER);

    const submit = async (type: ScamType, amountLost: number, extra: object = {}, by = reporter) =>
      (await api.report(by, type, { amountLost, ...extra })).id;
    report.waiting = await submit(shops, 0); // nobody works in the department yet
    officer = await api.user(Role.OFFICER, [dept]);
    colleague = await api.user(Role.OFFICER, [dept]);

    const indicators = [{ type: 'PHONE', value: phone }];
    report.fast = await submit(calls, 1000, { indicators });
    report.slow = await submit(calls, 2500.5);
    report.rejected = await submit(calls, 400, { indicators });
    report.withdrawn = await submit(calls, 9999);
    // From somebody else: reports of the same person never match each other.
    report.open = await submit(shops, 100, { indicators }, await api.user(Role.REPORTER));
    report.linked = await submit(shops, 0);
    report.colleagues = await submit(shops, 0);
    for (const key of ['fast', 'slow', 'rejected', 'open', 'linked'] as const) {
      await api.giveTo(officer, report[key]);
    }
    await api.giveTo(colleague, report.colleagues);
    await api.delete(`/reports/${report.withdrawn}`, reporter).expect(204);
    caseId = (await api.case(officer, { fromReportId: report.linked, severity: 'HIGH' })).id;

    for (const key of ['fast', 'slow'] as const) {
      await decide(report[key], officer, 'UNDER_REVIEW');
      await decide(report[key], officer, 'CLOSED');
    }
    await decide(report.rejected, officer, 'REJECTED');
    // Submitted on Monday 2 March 2026; the officer got it 2 hours later and closed it after 10 hours.
    await dates(
      report.fast,
      '2026-03-02T06:00:00Z',
      '2026-03-02T08:00:00Z',
      '2026-03-02T18:00:00Z',
    );
    // Submitted two weeks later, closed in April: 24 days after the assignment.
    await dates(
      report.slow,
      '2026-03-16T06:00:00Z',
      '2026-03-16T06:00:00Z',
      '2026-04-09T06:00:00Z',
    );
    await dates(
      report.rejected,
      '2026-03-03T06:00:00Z',
      '2026-03-03T06:00:00Z',
      '2026-03-04T06:00:00Z',
    );
  });
  beforeEach(() => api.resetRateLimits());
  afterAll(() => api.stop());

  // ------------------------------------------------------------------ performance
  describe('officer performance', () => {
    const expected = {
      assigned: 5,
      active: 2, // open and linked
      resolved: 2,
      rejected: 1,
      resolutionRate: 40, // 2 of 5: a rejected report is not a success
      averageResolutionHours: 293, // (10 + 576) / 2, only the closed ones
      activeCases: 1,
      finishedCases: 0,
      workload: 2,
    };

    it('counts only closed reports as resolved, and withdrawn reports not at all', async () => {
      const path = `/officers/${officer.id}/performance`;
      for (const viewer of [officer, head, admin]) {
        const { officer: who, ...numbers } = await get(path, viewer);
        expect(who).toEqual({ id: officer.id, fullName: officer.fullName, isActive: true });
        expect(numbers).toEqual(expected);
      }
      const rows = (await get(`/departments/${dept.id}/workload`, head)).officers;
      expect(rows.find((o: TestUser) => o.id === officer.id)).toMatchObject(expected);
    });

    it('can be limited to a time and a department', async () => {
      const path = `/officers/${officer.id}/performance`;
      const march = await get(`${path}?from=2026-03-01&to=2026-03-15`, head);
      expect(march).toMatchObject({ assigned: 2, resolved: 1, rejected: 1, resolutionRate: 50 });
      expect(march.averageResolutionHours).toBe(10);
      expect(march.workload).toBe(2); // always the work of today
      expect(await get(`${path}?departmentId=${dept.id}`, admin)).toMatchObject(expected);
      const elsewhere = await get(`${path}?departmentId=${otherDept.id}`, admin);
      expect(elsewhere).toMatchObject({
        assigned: 0,
        resolutionRate: null,
        averageResolutionHours: null,
      });
      await get(`${path}?from=2026-03-15&to=2026-03-01`, head, 400);
      await get(`${path}?from=2026-02-30`, head, 400);
    });

    it('is private: officers see only their own, heads only their own officers', async () => {
      const path = `/officers/${officer.id}/performance`;
      await get(path, colleague, 403);
      await get(path, reporter, 403);
      await get(path, otherHead, 403);
      await api.get(path).expect(401);
      await get(`/officers/${head.id}/performance`, admin, 404);
      await get(`/officers/${randomUUID()}/performance`, admin, 404);
      await get(`${path}?departmentId=${otherDept.id}`, head, 403);
    });

    it('a reassigned report counts for its new officer', async () => {
      const numbers = async (user: TestUser) => {
        const { assigned, active, workload } = await get(`/officers/${user.id}/performance`, head);
        return [assigned, active, workload];
      };
      expect([await numbers(officer), await numbers(colleague)]).toEqual([
        [5, 2, 2],
        [1, 1, 1],
      ]);
      await api.giveTo(officer, report.colleagues);
      expect([await numbers(officer), await numbers(colleague)]).toEqual([
        [6, 3, 3],
        [0, 0, 0],
      ]);
      await api.giveTo(colleague, report.colleagues);
    });
  });

  // ------------------------------------------------------------------ analytics
  describe('department analytics', () => {
    it('gives a head the totals and breakdowns of the own departments', async () => {
      const { totals, byStatus, byDepartment, byScamType } = await get('/analytics/reports', head);
      expect(totals).toEqual({
        total: 7,
        open: 4,
        newReports: 3, // open, colleagues, waiting
        inProgress: 1,
        unassigned: 1,
        resolved: 2,
        rejected: 1,
        flagged: 3, // the open report, and the two earlier ones with the same phone number
        totalLoss: 4000.5,
        resolutionRate: 28.6,
        averageResolutionHours: 294, // from the submission: (12 + 576) / 2
      });
      expect(byStatus).toEqual({
        SUBMITTED: 3,
        UNDER_REVIEW: 0,
        LINKED: 1,
        CLOSED: 2,
        REJECTED: 1,
      });
      expect(byDepartment).toEqual([{ id: dept.id, name: dept.name, count: 7 }]);
      expect(byScamType).toEqual([
        { id: shops.id, name: shops.name, count: 4 },
        { id: calls.id, name: calls.name, count: 3 },
      ]);
    });

    it('counts reports by submission and by closing date, with empty weeks as 0', async () => {
      const range = 'from=2026-03-02&to=2026-04-12';
      const { series } = await get(`/analytics/reports?${range}`, head);
      expect(series).toEqual([
        { start: '2026-03-02', created: 2, resolved: 1 }, // the rejected one is not resolved
        { start: '2026-03-09', created: 0, resolved: 0 },
        { start: '2026-03-16', created: 1, resolved: 0 },
        { start: '2026-03-23', created: 0, resolved: 0 },
        { start: '2026-03-30', created: 0, resolved: 0 },
        { start: '2026-04-06', created: 0, resolved: 1 },
      ]);
      const months = await get(`/analytics/reports?${range}&period=MONTH`, head);
      expect(months.series).toEqual([
        { start: '2026-03-01', created: 3, resolved: 1 },
        { start: '2026-04-01', created: 0, resolved: 1 },
      ]);
    });

    it('starts at the first record when no date is chosen', async () => {
      const { series, period } = await get('/analytics/reports', head);
      expect(period).toBe('WEEK');
      expect(series[0]).toEqual({ start: '2026-03-02', created: 2, resolved: 1 });
      const sum = (key: 'created' | 'resolved') =>
        series.reduce((n: number, p: Record<typeof key, number>) => n + p[key], 0);
      expect([sum('created'), sum('resolved')]).toEqual([7, 2]);
      // The cases use the same weeks, so both charts can be compared.
      const cases = await get('/analytics/cases', head);
      expect(cases.series).toHaveLength(series.length);
      // A department without records still gets an empty chart.
      const empty = await get('/analytics/reports', otherHead);
      expect(empty.series.length).toBeGreaterThanOrEqual(8);
    });

    it('applies every filter to every number', async () => {
      const total = async (query: string) =>
        (await get(`/analytics/reports?${query}`, head)).totals.total;
      expect(await total(`scamTypeId=${calls.id}`)).toBe(3);
      expect(await total(`officerId=${colleague.id}`)).toBe(1);
      expect(await total('reportStatus=CLOSED,REJECTED')).toBe(3);
      expect(await total('caseStatus=OPEN')).toBe(1);
      expect(await total('severity=HIGH')).toBe(1);
      expect(await total('severity=LOW,CRITICAL')).toBe(0);
      expect(await total('from=2026-03-02&to=2026-03-02')).toBe(1);
      expect(await total(`departmentId=${dept.id}`)).toBe(7);

      const cases = async (query: string) =>
        (await get(`/analytics/cases?${query}`, head)).totals.total;
      expect(await cases('')).toBe(1);
      expect(await cases(`scamTypeId=${shops.id}`)).toBe(1); // through its report
      expect(await cases(`scamTypeId=${calls.id}`)).toBe(0);
      expect(await cases('reportStatus=LINKED')).toBe(1);
      expect(await cases('reportStatus=CLOSED')).toBe(0);
      expect(await cases(`officerId=${colleague.id}`)).toBe(0);
    });

    it('counts cases by severity and by the date they were resolved', async () => {
      const row = (body: { bySeverity: { severity: string }[] }) =>
        body.bySeverity.find((s) => s.severity === 'HIGH');
      const before = await get('/analytics/cases', head);
      expect(before.totals).toEqual({
        total: 1,
        active: 1,
        resolved: 0,
        averageResolutionHours: null,
      });
      expect(row(before)).toEqual({ severity: 'HIGH', active: 1, finished: 0, total: 1 });

      for (const status of ['INVESTIGATING', 'RESOLVED']) {
        await api.patch(`/cases/${caseId}`, officer, { status }).expect(200);
      }
      await api.db.query(
        `UPDATE cases SET "createdAt" = '2026-03-10T06:00:00Z', "resolvedAt" = '2026-03-24T06:00:00Z' WHERE id = $1`,
        [caseId],
      );
      const after = await get('/analytics/cases?from=2026-03-09&to=2026-03-29', head);
      expect(after.totals).toMatchObject({ active: 0, resolved: 1, averageResolutionHours: 336 });
      expect(row(after)).toMatchObject({ active: 0, finished: 1 });
      expect(after.series).toEqual([
        { start: '2026-03-09', created: 1, resolved: 0 },
        { start: '2026-03-16', created: 0, resolved: 0 },
        { start: '2026-03-23', created: 0, resolved: 1 },
      ]);
      expect(after.byStatus).toMatchObject({ OPEN: 0, RESOLVED: 1, CLOSED: 0 });
      // Work on a resolved case is done, so automatic assignment sees one report less.
      const { workload } = await get(`/officers/${officer.id}/performance`, head);
      expect(workload).toBe(1);
      // Reopened: not resolved any more, and not in the chart either.
      const reopen = { status: 'INVESTIGATING' };
      await api.patch(`/cases/${caseId}`, officer, reopen).expect(200);
      expect((await get('/analytics/cases', head)).totals).toMatchObject({ resolved: 0 });
    });

    it('shows repeated details masked, and the loss per scam type', async () => {
      const details = await get('/analytics/indicators', head);
      expect(details).toEqual([
        // Three reports have this number, but the rejected one does not count.
        expect.objectContaining({ type: 'PHONE', reportCount: 2, totalLoss: 1100 }),
      ]);
      expect(details[0].maskedValue).toMatch(/•/);
      expect(JSON.stringify(details)).not.toContain(phone.slice(4));

      expect(await get('/analytics/losses', head)).toEqual({
        totalLoss: 4000.5,
        reportsWithLoss: 4,
        averageLoss: 1000.13,
        byScamType: [
          { id: calls.id, name: calls.name, reportCount: 3, totalLoss: 3900.5 },
          { id: shops.id, name: shops.name, reportCount: 4, totalLoss: 100 },
        ],
      });
    });

    it('compares departments and lists the workload of the officers', async () => {
      const [row, ...more] = (await get('/analytics/departments', head)).filter(
        (d: Department) => !d.isOther,
      );
      expect(more).toEqual([]);
      expect(row).toMatchObject({
        id: dept.id,
        total: 7,
        resolved: 2,
        rejected: 1,
        resolutionRate: 28.6,
        officers: 2,
        unassigned: 1,
      });
      const { data, meta } = await get('/analytics/officers?sort=-assigned', head);
      expect(data.map((o: { id: string; assigned: number }) => [o.id, o.assigned])).toEqual([
        [officer.id, 5],
        [colleague.id, 1],
      ]);
      expect(meta.total).toBe(2);
    });

    it('a head who works on reports, and a disabled officer with open work, are in the workload', async () => {
      const team = await api.department();
      const type = await api.scamType(team);
      const boss = await api.user(Role.HEAD, [team]);
      const leaver = await api.user(Role.OFFICER, [team]);
      const [own, left] = [await api.report(reporter, type), await api.report(reporter, type)];
      await api.giveTo(boss, own.id);
      await api.giveTo(leaver, left.id);
      await api.patch(`/officers/${leaver.id}/status`, boss, { isActive: false }).expect(200);
      const { officers } = await get(`/departments/${team.id}/workload`, boss);
      const rows = officers.map((o: { id: string; role: string; isActive: boolean }) => [
        o.id,
        o.role,
        o.isActive,
      ]);
      expect(rows.sort()).toEqual(
        [
          [boss.id, 'HEAD', true],
          [leaver.id, 'OFFICER', false],
        ].sort(),
      );
    });

    it('checks the filters', async () => {
      const bad = [
        'from=01.03.2026',
        'from=2026-02-30',
        'to=tomorrow',
        'from=2026-04-01&to=2026-03-01',
        'departmentId=1',
        'reportStatus=DONE',
        'caseStatus=SUBMITTED',
        'severity=URGENT',
        'period=DAY',
        'unknown=1',
        'from=2000-01-01', // too many weeks for a chart
      ];
      for (const query of bad) {
        const { status } = await api.get(`/analytics/reports?${query}`, head);
        expect({ query, status }).toEqual({ query, status: 400 });
      }
      await get('/analytics/indicators?limit=26', head, 400);
      await get('/analytics/officers?limit=51', head, 400);
    });
  });

  // ------------------------------------------------------------------ who sees what
  describe('access', () => {
    const all = ['reports', 'cases', 'departments', 'officers', 'indicators', 'losses'];

    it('heads see only their departments, also when they name another one', async () => {
      for (const what of all) {
        await get(`/analytics/${what}?departmentId=${otherDept.id}`, head, 403);
        await get(`/analytics/${what}`, reporter, 403);
        await api.get(`/analytics/${what}`).expect(401);
      }
      const { totals } = await get('/analytics/reports', otherHead);
      expect(totals).toMatchObject({ total: 0, resolutionRate: null });
      expect((await get('/analytics/losses', otherHead)).byScamType).toEqual([]);

      // Working as an officer in a department does not show its statistics to a head.
      const guest = await api.user(Role.HEAD, [otherDept]);
      await api.join(guest.id, dept, MembershipRole.OFFICER);
      await get(`/analytics/reports?departmentId=${dept.id}`, guest, 403);
    });

    it('officers get the totals of their departments, but nothing about colleagues', async () => {
      const { totals } = await get('/analytics/reports', officer);
      expect(totals.total).toBe(7);
      await get('/analytics/departments', officer, 403);
      await get('/analytics/officers', officer, 403);
      await get(`/analytics/reports?officerId=${colleague.id}`, officer, 403);
      const own = await get(`/analytics/reports?officerId=${officer.id}`, officer);
      expect(own.totals.total).toBe(5);
    });

    it('an admin sees all departments together or one of them', async () => {
      const one = await get(`/analytics/reports?departmentId=${dept.id}`, admin);
      expect(one.totals.total).toBe(7);
      const global = await get('/analytics/reports', admin);
      const list = await get('/reports?limit=1', admin);
      expect(global.totals.total).toBe(list.meta.total);
      const sum = global.byDepartment.reduce((n: number, d: { count: number }) => n + d.count, 0);
      expect(sum).toBe(global.totals.total);
      const departments = await get('/analytics/departments', admin);
      expect(departments.map((d: Department) => d.id)).toEqual(
        expect.arrayContaining([dept.id, otherDept.id]),
      );
    });
  });

  // ------------------------------------------------------------------ dashboards
  describe('dashboards', () => {
    it('show heads their departments and admins the whole system', async () => {
      const { management: mine, role } = await get('/dashboard/summary', head);
      expect(role).toBe('HEAD');
      expect(mine).toMatchObject({
        reports: { total: 7, newReports: 3, unassigned: 1, resolved: 2, rejected: 1, flagged: 3 },
        cases: { total: 1, active: 1, resolved: 0 },
        officers: { total: 2, active: 2 },
        people: null,
        departments: null,
      });
      expect(mine.periods.thisWeek).toEqual({ created: 4, resolved: 0 }); // the others are from March
      const busiest = mine.workloads.map((o: TestUser) => o.id).slice(0, 2);
      expect(busiest).toEqual([officer.id, colleague.id]);

      const { management } = await get('/dashboard/summary', admin);
      const [counts] = await api.db.query(
        `SELECT (SELECT count(*)::int FROM users WHERE role = 'REPORTER') AS reporters,
                (SELECT count(*)::int FROM users WHERE role = 'OFFICER') AS officers,
                (SELECT count(*)::int FROM users WHERE role = 'HEAD' AND "isActive") AS "activeHeads",
                (SELECT count(*)::int FROM departments) AS departments`,
      );
      expect(management.people.REPORTER.total).toBe(counts.reporters);
      expect(management.people.OFFICER.total).toBe(counts.officers);
      expect(management.people.HEAD.active).toBe(counts.activeHeads);
      expect(management.departments.total).toBe(counts.departments);
      const reports = await get('/reports?limit=1', admin);
      expect(management.reports.total).toBe(reports.meta.total);
    });

    it('officers and reporters get no management numbers', async () => {
      expect((await get('/dashboard/summary', officer)).management).toBeNull();
      expect(await get('/dashboard/summary', reporter)).not.toHaveProperty('management');
    });

    it('the trend of the dashboard ends with the current week of the database', async () => {
      const { weeklyTrend } = await get('/dashboard/hotspots', head);
      const [{ week }] = await api.db.query(
        `SELECT to_char(date_trunc('week', now()), 'YYYY-MM-DD') AS week`,
      );
      expect(weeklyTrend.weeks.at(-1)).toBe(week);
    });
  });

  // ------------------------------------------------------------------ activity log
  describe('activity log', () => {
    it('heads see what others changed in the accounts of their officers', async () => {
      const person = await api.user(Role.OFFICER, [dept]);
      await api.patch(`/officers/${person.id}`, admin, { fullName: 'New Name' }).expect(200);
      const entries = async (user: TestUser) =>
        (await get(`/audit-logs?entityId=${person.id}`, user)).data;
      expect(await entries(head)).toHaveLength(1);
      expect(await entries(admin)).toHaveLength(1);
      expect(await entries(otherHead)).toEqual([]);
      expect(await entries(officer)).toEqual([]);
      // What officers do in their own account is not the business of the head.
      await api.post('/auth/logout', person).expect(204);
      expect(await entries(head)).toHaveLength(1);
      expect(await entries(admin)).toHaveLength(2);
    });

    it('can be filtered by every kind of record', async () => {
      const kinds = ['Report', 'Case', 'CaseAction', 'Indicator', 'ScamType', 'Department', 'User'];
      for (const kind of kinds) await get(`/audit-logs?entityType=${kind}`, head);
      await get('/audit-logs?entityType=Nothing', head, 400);
    });

    it('cannot be changed by anybody, not even through the database', async () => {
      for (const method of ['post', 'patch', 'delete'] as const) {
        await api.send(method, '/audit-logs', admin).expect(404);
      }
      await expect(
        api.db.query(`UPDATE audit_logs SET summary = 'x' WHERE "entityId" = $1`, [caseId]),
      ).rejects.toThrow(/append-only/);
      await expect(
        api.db.query(`DELETE FROM audit_logs WHERE "entityId" = $1`, [caseId]),
      ).rejects.toThrow(/append-only/);
    });
  });
});
