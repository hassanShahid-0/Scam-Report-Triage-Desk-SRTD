import { Role } from '../src/common/enums';
import { CaseStatusHistory } from '../src/cases/entities/case-status-history.entity';
import { Case } from '../src/cases/entities/case.entity';
import { Department } from '../src/departments/entities/department.entity';
import { ReportAssignment } from '../src/reports/entities/report-assignment.entity';
import { ReportStatusHistory } from '../src/reports/entities/report-status-history.entity';
import { Report } from '../src/reports/entities/report.entity';
import { ScamType } from '../src/scam-types/scam-type.entity';
import { TestApi, TestUser, uniquePhone } from './support/test-api';

describe('Assignment, departments and status history of reports (e2e)', () => {
  let api: TestApi;
  let deptA: Department;
  let deptB: Department;
  let typeA: ScamType;
  let typeB: ScamType;
  let reporter: TestUser;
  let head: TestUser;
  let officer: TestUser;
  let colleague: TestUser;
  let officerB: TestUser;

  beforeAll(async () => {
    api = await TestApi.start();
    [deptA, deptB] = [await api.department(), await api.department()];
    [typeA, typeB] = [await api.scamType(deptA), await api.scamType(deptB)];
    reporter = await api.user(Role.REPORTER);
    head = await api.user(Role.HEAD, [deptA]);
    officer = await api.user(Role.OFFICER, [deptA]);
    colleague = await api.user(Role.OFFICER, [deptA]);
    officerB = await api.user(Role.OFFICER, [deptB]);
  });
  afterAll(() => api.stop());

  /** A report in department A that `officer` works on. */
  const myReport = async (extra: object = {}) => {
    const report = await api.report(reporter, typeA, extra);
    await api.giveTo(officer, report.id);
    return report;
  };
  const stored = (id: string) => api.db.getRepository(Report).findOneByOrFail({ id });
  const assign = (id: string, to: TestUser, reason?: string, by = head) =>
    api.patch(`/reports/${id}/assign`, by, { assignedOfficerId: to.id, reason });
  const reportHistory = async (reportId: string) =>
    (
      await api.db
        .getRepository(ReportStatusHistory)
        .find({ where: { reportId }, order: { createdAt: 'ASC' } })
    ).map((h) => [h.previousStatus, h.newStatus, h.changedById, h.reason]);

  describe('assignment', () => {
    it('first MANUAL, then REASSIGNMENT with a reason; earlier assignments are kept', async () => {
      const { id, head, officer, colleague, department } = await api.waitingReport(reporter);
      const first = (await assign(id, officer, undefined, head).expect(200)).body;
      expect(first).toMatchObject({
        assignmentType: 'MANUAL',
        assignedOfficer: { id: officer.id },
        assignedBy: { id: head.id },
        department: { id: department.id },
        endedAt: null,
      });
      await assign(id, officer, undefined, head).expect(409);
      const refused = await assign(id, colleague, undefined, head).expect(400);
      expect(refused.body.message[0]).toMatch(/reason/);
      // POST /assignments from Phase 1 still does the same.
      const body = { assignedOfficerId: colleague.id, reason: 'Officer is on leave' };
      await api.post(`/reports/${id}/assignments`, head, body).expect(201);

      await api.get(`/reports/${id}/assignments`, officer).expect(403); // no longer their report
      const history = (await api.get(`/reports/${id}/assignments`, colleague).expect(200)).body;
      expect(history).toHaveLength(2);
      expect(history[0]).toMatchObject({
        assignmentType: 'REASSIGNMENT',
        assignmentReason: 'Officer is on leave',
        endedAt: null,
      });
      expect(history[1].endedAt).not.toBeNull();

      const report = await stored(id);
      expect(report.assignedOfficerId).toBe(colleague.id);
      expect(report.assignedAt?.toISOString()).toBe(history[0].assignedAt);
      const [, , last] = await api.auditOf(id);
      expect(last).toMatchObject({ actorId: head.id, departmentId: department.id });
      expect(last.summary).toContain(`from ${officer.fullName} to ${colleague.fullName}`);
    });

    it('only active officers of the department can be chosen', async () => {
      const { id, head, department } = await api.waitingReport(reporter);
      const disabled = await api.user(Role.OFFICER, [department]);
      await api.db.query('UPDATE users SET "isActive" = false WHERE id = $1', [disabled.id]);
      for (const person of [officerB, reporter, disabled]) {
        const res = await assign(id, person, undefined, head).expect(400);
        expect(res.body.message).toEqual([
          'assignedOfficerId: Must be an active officer of this department',
        ]);
      }
      expect((await stored(id)).assignedOfficerId).toBeNull();
    });

    it('two heads assigning at the same moment leave exactly one open assignment', async () => {
      const { id, head, officer, colleague, department } = await api.waitingReport(reporter);
      const second = await api.user(Role.HEAD, [department]);
      const results = await Promise.all([
        assign(id, officer, 'Same moment', head),
        assign(id, colleague, 'Same moment', second),
      ]);
      expect(results.map((r) => r.status)).toEqual([200, 200]);
      const rows = await api.db.getRepository(ReportAssignment).findBy({ reportId: id });
      expect(rows.map((r) => r.assignmentType).sort()).toEqual(['MANUAL', 'REASSIGNMENT']);
      const open = rows.filter((r) => r.endedAt === null);
      expect(open).toHaveLength(1);
      expect((await stored(id)).assignedOfficerId).toBe(open[0].assignedOfficerId);
    });

    it('a finished report cannot be assigned or moved', async () => {
      const { id } = await myReport();
      const body = { status: 'REJECTED', statusReason: 'Not a scam' };
      await api.patch(`/reports/${id}/status`, officer, body).expect(200);
      await assign(id, colleague, 'Too late').expect(409);
      await assign(id, officer, 'Too late').expect(409);
      await api
        .patch(`/reports/${id}/department`, head, { departmentId: deptB.id, reason: 'Late' })
        .expect(409);
    });

    it('the list can be filtered by officer and by unassigned reports', async () => {
      const { id, head, officer } = await api.waitingReport(reporter);
      const ids = async (query: string) =>
        (await api.get(`/reports?limit=50&${query}`, head).expect(200)).body.data.map(
          (r: { id: string }) => r.id,
        );
      expect(await ids('unassigned=true')).toContain(id);
      await assign(id, officer, undefined, head).expect(200);
      expect(await ids('unassigned=true')).not.toContain(id);
      expect(await ids(`assignedOfficerId=${officer.id}`)).toContain(id);
    });

    it('unassigned means "waiting without officer": same number in list, dashboard and department', async () => {
      const dept = await api.department();
      const type = await api.scamType(dept);
      const boss = await api.user(Role.HEAD, [dept]);
      const [waiting, assigned, linked, rejected] = await Promise.all(
        Array.from({ length: 4 }, () => api.report(reporter, type)),
      );
      await assign(assigned.id, boss, undefined, boss).expect(200);
      await api.case(boss, { fromReportId: linked.id });
      const body = { status: 'REJECTED', statusReason: 'Not a scam' };
      await api.patch(`/reports/${rejected.id}/status`, boss, body).expect(200);

      const list = (
        await api.get(`/reports?unassigned=true&departmentId=${dept.id}`, boss).expect(200)
      ).body;
      const queue = (await api.get(`/reports/unassigned?departmentId=${dept.id}`, boss).expect(200))
        .body;
      const { stats } = (await api.get(`/departments/${dept.id}`, boss).expect(200)).body;
      expect(list.data.map((r: { id: string }) => r.id)).toEqual([waiting.id]);
      expect([list.meta.total, queue.meta.total, stats.unassignedReports]).toEqual([1, 1, 1]);
    });
  });

  describe('departments', () => {
    it('a new report goes to the department of its scam type, otherwise to the default one', async () => {
      const general = await api.defaultDepartment();
      expect((await stored((await api.report(reporter, typeB)).id)).departmentId).toBe(deptB.id);
      const plain = await api.report(reporter, await api.scamType());
      expect((await stored(plain.id)).departmentId).toBe(general.id);
    });

    it('correcting the scam type re-routes a report, unless a head already decided', async () => {
      const { id } = await api.report(reporter, typeA);
      await api.patch(`/reports/${id}`, reporter, { scamTypeId: typeB.id }).expect(200);
      expect((await stored(id)).departmentId).toBe(deptB.id);

      const assigned = await api.report(reporter, typeA);
      const { assignedOfficerId } = await stored(assigned.id);
      await assign(
        assigned.id,
        assignedOfficerId === officer.id ? colleague : officer,
        'Knows this scam',
      ).expect(200);
      await api.patch(`/reports/${assigned.id}`, reporter, { scamTypeId: typeB.id }).expect(200);
      expect((await stored(assigned.id)).departmentId).toBe(deptA.id);
    });

    it('a head moves a report: officer released, access changes, both steps on record', async () => {
      const { id, head, officer } = await api.waitingReport(reporter);
      await assign(id, officer, undefined, head).expect(200);
      const path = `/reports/${id}/department`;
      await api.patch(path, head, { departmentId: deptB.id }).expect(400); // reason is required
      await api.patch(path, officer, { departmentId: deptB.id, reason: 'x y z' }).expect(403);
      const res = await api
        .patch(path, head, { departmentId: deptB.id, reason: 'Belongs to the online unit' })
        .expect(200);
      expect(res.body.department).toEqual({ id: deptB.id, name: deptB.name });

      expect(await stored(id)).toMatchObject({
        departmentId: deptB.id,
        assignedOfficerId: null,
        assignedAt: null,
      });
      const rows = await api.db.getRepository(ReportAssignment).findBy({ reportId: id });
      expect(rows.every((r) => r.endedAt !== null)).toBe(true);
      await api.get(`/reports/${id}`, officer).expect(403);
      await api.get(`/reports/${id}`, officerB).expect(403); // waits for the head of department B
      const headB = await api.user(Role.HEAD, [deptB]);
      const seen = (await api.get(`/reports/${id}`, headB).expect(200)).body;
      const titles = seen.timeline.map((e: { title: string }) => e.title);
      expect(titles).toEqual([
        'Report submitted',
        `Assigned to ${officer.fullName}`,
        'Moved to another department',
      ]);
    });

    it('a linked report cannot be moved, and a suggested case never crosses departments', async () => {
      const indicators = [{ type: 'PHONE', value: uniquePhone() }];
      const first = await myReport({ indicators });
      const found = await api.case(officer, { fromReportId: first.id });
      await api
        .patch(`/reports/${first.id}/department`, head, { departmentId: deptB.id, reason: 'Move' })
        .expect(409);

      const victim = await api.user(Role.REPORTER);
      const same = await api.report(victim, typeA, { indicators });
      expect((await stored(same.id)).suggestedCaseId).toBe(found.id);
      const elsewhere = await stored((await api.report(victim, typeB, { indicators })).id);
      expect(elsewhere).toMatchObject({ suggestedCaseId: null, flagged: true, matchLevel: 'HIGH' });

      await api
        .patch(`/reports/${same.id}/department`, head, { departmentId: deptB.id, reason: 'Move' })
        .expect(200);
      expect((await stored(same.id)).suggestedCaseId).toBeNull();
    });

    it('a case takes the department of its first report', async () => {
      const both = await api.user(Role.OFFICER, [deptA, deptB]);
      const { id } = await api.report(reporter, typeB);
      await api.giveTo(both, id);
      const found = await api.case(both, { fromReportId: id });
      expect(found.department.id).toBe(deptB.id);
      const chosen = await api.case(both, { departmentId: deptB.id });
      expect(chosen.department.id).toBe(deptB.id);
      await api
        .post('/cases', officer, { title: 'Wrong place', severity: 'LOW', departmentId: deptB.id })
        .expect(403);
      await api.patch(`/cases/${found.id}`, both, { assignedOfficerId: officer.id }).expect(400); // officer works only in department A
    });
  });

  describe('status history', () => {
    it('records every step of a report with its reason and end date', async () => {
      const { id } = await myReport();
      const path = `/reports/${id}/status`;
      await api.patch(path, officer, { status: 'UNDER_REVIEW' }).expect(200);
      await api.patch(path, officer, { officerNotes: 'No status change here' }).expect(200);
      expect((await stored(id)).resolvedAt).toBeNull();
      await api.patch(path, officer, { status: 'CLOSED' }).expect(400); // reason is required
      await api
        .patch(path, officer, { status: 'CLOSED', statusReason: 'Money returned' })
        .expect(200);
      await api.patch(path, officer, { status: 'UNDER_REVIEW' }).expect(409);

      expect(await reportHistory(id)).toEqual([
        [null, 'SUBMITTED', reporter.id, null],
        ['SUBMITTED', 'UNDER_REVIEW', officer.id, null],
        ['UNDER_REVIEW', 'CLOSED', officer.id, 'Money returned'],
      ]);
      expect((await stored(id)).resolvedAt).toBeInstanceOf(Date);
    });

    it('follows a case from opening to closing, including reopening and its reports', async () => {
      const { id } = await myReport();
      const found = await api.case(officer, { fromReportId: id });
      const entity = () => api.db.getRepository(Case).findOneByOrFail({ id: found.id });
      const move = (status: string) =>
        api.patch(`/cases/${found.id}`, officer, { status }).expect(200);

      await move('INVESTIGATING');
      await move('RESOLVED');
      expect((await entity()).resolvedAt).toBeInstanceOf(Date);
      await move('INVESTIGATING');
      expect((await entity()).resolvedAt).toBeNull();
      await move('RESOLVED');
      await move('CLOSED');
      expect(await entity()).toMatchObject({
        resolvedAt: expect.any(Date),
        closedAt: expect.any(Date),
      });

      const rows = await api.db
        .getRepository(CaseStatusHistory)
        .find({ where: { caseId: found.id }, order: { createdAt: 'ASC' } });
      expect(rows.map((r) => r.newStatus)).toEqual([
        'OPEN',
        'INVESTIGATING',
        'RESOLVED',
        'INVESTIGATING',
        'RESOLVED',
        'CLOSED',
      ]);
      expect(rows.slice(1).map((r) => r.previousStatus)).toEqual(
        rows.slice(0, -1).map((r) => r.newStatus),
      );
      expect((await reportHistory(id)).map((r) => r[1])).toEqual(['SUBMITTED', 'LINKED', 'CLOSED']);
      expect((await stored(id)).resolvedAt).toBeInstanceOf(Date);
    });

    it('unlinking a report and deleting its case return it to review', async () => {
      const { id } = await myReport();
      const first = await api.case(officer, { fromReportId: id });
      await api.delete(`/cases/${first.id}/reports/${id}`, officer).expect(204);
      const second = await api.case(officer, { fromReportId: id });
      await api.delete(`/cases/${second.id}`, officer).expect(204);
      expect((await reportHistory(id)).map((r) => r[1])).toEqual([
        'SUBMITTED',
        'LINKED',
        'UNDER_REVIEW',
        'LINKED',
        'UNDER_REVIEW',
      ]);
      expect(await stored(id)).toMatchObject({ caseId: null, status: 'UNDER_REVIEW' });
    });

    it('two people linking the same report at once: one succeeds, one gets 409', async () => {
      const { id } = await myReport();
      const [one, two] = [await api.case(officer), await api.case(colleague)];
      const results = await Promise.all([
        api.post(`/cases/${one.id}/reports`, officer, { reportId: id }),
        api.post(`/cases/${two.id}/reports`, head, { reportId: id }),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await reportHistory(id)).toHaveLength(2);
    });
  });

  it('reference numbers stay unique when many reports arrive at once', async () => {
    const indicators = [
      { type: 'PHONE', value: uniquePhone() },
      { type: 'EMAIL', value: `same-${Date.now()}@scam.example` },
    ];
    const people = await Promise.all(Array.from({ length: 8 }, () => api.user(Role.REPORTER)));
    const created = await Promise.all(
      people.map((p, i) =>
        // The same new indicators in a different order: must neither fail nor deadlock.
        api.report(p, typeA, { indicators: i % 2 ? indicators : [...indicators].reverse() }),
      ),
    );
    expect(new Set(created.map((r) => r.referenceNo)).size).toBe(8);
  });
});
