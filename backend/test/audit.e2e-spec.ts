import { AuditLog } from '../src/audit/audit-log.entity';
import { AuditService } from '../src/audit/audit.service';
import { Case } from '../src/cases/entities/case.entity';
import { Role } from '../src/common/enums';
import { Department } from '../src/departments/entities/department.entity';
import { Report } from '../src/reports/entities/report.entity';
import { User } from '../src/users/user.entity';
import { PASSWORD, TestApi, TestUser } from './support/test-api';

/**
 * The audit trail (Section 11.3 of the Version 1 specification) against a real database:
 *  1. authorized change   -> 201 and an audit entry
 *  2. unauthorized change -> 403, no data change and no audit entry
 *  3. audit review        -> staff 200, reporter 403
 * and for Version 2: entry and change are one transaction, the table is append-only, and no
 * password, token or full phone or account number is stored.
 */
describe('Audit trail (e2e)', () => {
  let api: TestApi;
  let department: Department;
  let reporter: TestUser;
  let officer: TestUser;
  let head: TestUser;
  const startedAt = new Date();

  beforeAll(async () => {
    api = await TestApi.start();
    department = await api.department();
    reporter = await api.user(Role.REPORTER);
    officer = await api.user(Role.OFFICER, [department]);
    head = await api.user(Role.HEAD, [department]);
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => api.stop());

  const count = async () => ({
    audit: await api.db.getRepository(AuditLog).count(),
    cases: await api.db.getRepository(Case).count(),
    reports: await api.db.getRepository(Report).count(),
    users: await api.db.getRepository(User).count(),
  });

  it('authorized change: 201 and an entry with actor, role, entity, department and time', async () => {
    const found = await api.case(officer);
    const [entry] = await api.auditOf(found.id);
    expect(entry).toMatchObject({
      actorId: officer.id,
      actorRole: 'OFFICER',
      action: 'CREATE',
      entityType: 'Case',
      departmentId: department.id,
      createdAt: expect.any(Date),
    });
    expect(entry.changes).toMatchObject({ status: { old: null, new: 'OPEN' } });
  });

  it('unauthorized change: 403, nothing changed, no entry', async () => {
    const before = await count();
    await api.post('/cases', reporter, { title: 'Not allowed', severity: 'LOW' }).expect(403);
    expect(await count()).toEqual(before);
  });

  it('every important operation is on record, a refused one is not', async () => {
    const admin = await api.user(Role.ADMIN);
    const own = await api.department(); // the automatic assignment of the other tests stays as it is
    const type = await api.scamType(own);
    const officer = await api.user(Role.OFFICER, [own]);
    const colleague = await api.user(Role.OFFICER, [own]);
    const head = await api.user(Role.HEAD, [own]);
    const person = (name: string) => ({
      fullName: `New ${name}`,
      email: `audit-${name}-${Date.now()}@srtd.test`,
      password: PASSWORD,
      departmentIds: [own.id],
    });
    let last: { id: string };
    let reportId = '';
    let caseId = '';
    /** Sends a request, checks it and returns the entries it wrote as "ACTION Entity". */
    const run = async (
      name: string,
      expected: string[],
      method: 'post' | 'patch' | 'delete',
      path: string,
      user: TestUser,
      body?: object,
    ) => {
      const known = await api.db.getRepository(AuditLog).count();
      const count = async () => (await api.db.getRepository(AuditLog).count()) - known;
      // First somebody without the right to do it: refused, and nothing on record.
      const stranger = user === reporter ? admin : reporter;
      const refused = await api.send(method, path, stranger, body);
      expect({ name, refused: refused.status, entries: await count() }).toEqual({
        name,
        refused: 403,
        entries: 0,
      });
      const res = await api.send(method, path, user, body);
      const written = await api.db
        .getRepository(AuditLog)
        .find({ order: { createdAt: 'DESC' }, take: await count() });
      expect({ name, ok: res.status < 300, entries: written.map(entryName).sort() }).toEqual({
        name,
        ok: true,
        entries: [...expected].sort(),
      });
      last = res.body;
    };
    const entryName = (e: AuditLog) => `${e.action} ${e.entityType}`;

    // Reports: creation with automatic assignment, editing, assignment, status, withdrawal
    await run('create report', ['CREATE Report', 'UPDATE Report'], 'post', '/reports', reporter, {
      ...api.reportBody(type),
      indicators: [{ type: 'PHONE', value: '0312-5550188' }],
    });
    reportId = last!.id;
    const [, assigned] = await api.auditOf(reportId);
    expect(assigned).toMatchObject({ actorId: null, summary: expect.stringMatching(/assigned/) });
    await run('edit report', ['UPDATE Report'], 'patch', `/reports/${reportId}`, reporter, {
      title: 'A better title for this report',
    });
    await api.giveTo(officer, reportId);
    await run('reassign report', ['UPDATE Report'], 'patch', `/reports/${reportId}/assign`, head, {
      assignedOfficerId: colleague.id,
      reason: 'Holiday',
    });
    await api.giveTo(officer, reportId);
    await run('review report', ['UPDATE Report'], 'patch', `/reports/${reportId}/status`, officer, {
      status: 'UNDER_REVIEW',
    });
    const withdrawn = await api.report(reporter, type);
    await run('withdraw report', ['DELETE Report'], 'delete', `/reports/${withdrawn.id}`, reporter);

    // Cases and investigation actions
    const newCase = { title: 'Case for the audit log', severity: 'HIGH' };
    await run('create case', ['CREATE Case'], 'post', '/cases', officer, newCase);
    caseId = last!.id;
    const path = `/cases/${caseId}`;
    await run('update case', ['UPDATE Case'], 'patch', path, officer, { severity: 'LOW' });
    const link = ['UPDATE Case', 'UPDATE Report'];
    await run('link report', link, 'post', `${path}/reports`, officer, { reportId });
    await run('unlink report', link, 'delete', `${path}/reports/${reportId}`, officer);
    await run('record action', ['CREATE CaseAction'], 'post', `${path}/actions`, officer, {
      type: 'VICTIM_CONTACTED',
      note: 'Called the victim',
    });
    await run('finish action', ['UPDATE CaseAction'], 'patch', `/actions/${last!.id}`, officer, {
      status: 'DONE',
    });
    await run('move case', ['UPDATE Case'], 'patch', path, officer, { status: 'INVESTIGATING' });

    // Accounts: an officer by the head, a head by the admin
    const account = ['CREATE User', 'CREATE DepartmentMembership'];
    for (const [kind, by] of [
      ['officers', head],
      ['heads', admin],
    ] as const) {
      await run(`create ${kind}`, account, 'post', `/${kind}`, by, person(kind));
      const one = `/${kind}/${last!.id}`;
      await run(`edit ${kind}`, ['UPDATE User'], 'patch', one, by, { fullName: 'Another Name' });
      for (const isActive of [false, true]) {
        await run(`${kind} active: ${isActive}`, ['UPDATE User'], 'patch', `${one}/status`, by, {
          isActive,
        });
      }
    }

    // Departments and scam types
    const departmentBody = { name: `Audit ${Date.now()}` };
    await run('create dept.', ['CREATE Department'], 'post', '/departments', admin, departmentBody);
    const one = `/departments/${last!.id}`;
    await run('edit dept.', ['UPDATE Department'], 'patch', one, admin, { description: 'New' });
    await run('disable dept.', ['UPDATE Department'], 'patch', one, admin, { isActive: false });
    await run('delete dept.', ['DELETE Department'], 'delete', one, admin);
    const newType = { name: `Audit ${Date.now()}`, riskLevel: 'LOW' };
    await run('create type', ['CREATE ScamType'], 'post', '/scam-types', officer, newType);
    const typePath = `/scam-types/${last!.id}`;
    await run('edit type', ['UPDATE ScamType'], 'patch', typePath, officer, { riskLevel: 'HIGH' });
    await run('delete type', ['DELETE ScamType'], 'delete', typePath, officer);
  });

  it('if the audit entry cannot be written, the change is rolled back as well', async () => {
    const type = await api.scamType(department);
    const report = await api.report(reporter, type);
    const colleague = await api.user(Role.OFFICER, [department]);
    const found = await api.case(officer);
    const before = await count();
    jest.spyOn(api.app.get(AuditService), 'record').mockRejectedValue(new Error('audit is down'));

    const requests: [string, () => ReturnType<TestApi['post']>][] = [
      ['open a case', () => api.post('/cases', officer, { title: 'Lost case', severity: 'LOW' })],
      ['submit a report', () => api.post('/reports', reporter, api.reportBody(type))],
      [
        'triage',
        () => api.patch(`/reports/${report.id}/status`, officer, { status: 'UNDER_REVIEW' }),
      ],
      ['link', () => api.post(`/cases/${found.id}/reports`, officer, { reportId: report.id })],
      [
        'assign',
        () =>
          api.patch(`/reports/${report.id}/assign`, head, {
            assignedOfficerId: colleague.id,
            reason: 'Holiday',
          }),
      ],
      [
        'register',
        () =>
          api.post('/auth/register', undefined, {
            fullName: 'Nobody',
            email: `rollback-${Date.now()}@srtd.test`,
            password: PASSWORD,
          }),
      ],
      [
        'create an officer',
        () =>
          api.post('/users/officers', head, {
            fullName: 'Nobody',
            email: `rollback-staff-${Date.now()}@srtd.test`,
            password: PASSWORD,
            departmentIds: [department.id],
          }),
      ],
      ['log out', () => api.post('/auth/logout', officer)],
    ];
    for (const [name, request] of requests) {
      expect({ name, status: (await request()).status }).toEqual({ name, status: 500 });
    }
    expect(await count()).toEqual(before);

    jest.restoreAllMocks();
    const after = (await api.get(`/reports/${report.id}`, officer).expect(200)).body; // still logged in
    expect(after).toMatchObject({
      status: 'SUBMITTED',
      caseId: null,
      assignedOfficer: { id: officer.id },
    });
    const [history] = await api.db.query(
      'SELECT count(*)::int AS n FROM report_status_history WHERE "reportId" = $1',
      [report.id],
    );
    expect(history.n).toBe(1);
  });

  it('entries cannot be changed or deleted, by the API or in SQL', async () => {
    const found = await api.case(officer);
    const [entry] = await api.auditOf(found.id);
    for (const method of ['patch', 'delete'] as const) {
      await api.send(method, `/audit-logs/${entry.id}`, officer).expect(404);
    }
    await api.post('/audit-logs', officer).expect(404);
    for (const sql of [
      `UPDATE audit_logs SET summary = 'x' WHERE id = $1`,
      `UPDATE audit_logs SET "departmentId" = NULL WHERE id = $1`,
      `UPDATE audit_logs SET "actorId" = NULL, "actorRole" = 'REPORTER' WHERE id = $1`,
      `DELETE FROM audit_logs WHERE id = $1`,
    ]) {
      await expect(api.db.query(sql, [entry.id])).rejects.toThrow(/append-only/);
    }
  });

  it('audit review: staff can read the log, reporters cannot', async () => {
    const res = await api.get('/audit-logs?entityType=Case&limit=5', officer).expect(200);
    expect(res.body.meta.total).toBeGreaterThan(0);
    expect(res.body.data[0]).toMatchObject({
      entityType: 'Case',
      department: { id: department.id },
    });
    await api.get('/audit-logs', reporter).expect(403);
  });

  it('full phone numbers, accounts and emails are masked, in summaries and in free text', async () => {
    const type = await api.scamType(department);
    const report = await api.report(reporter, type, {
      title: 'Call from 0311-5550101 today',
      description:
        'He asked me to pay into PK00SYNT0000000000000404 or write to boss@scam.example.',
      indicators: [
        { type: 'PHONE', value: '0311-5550101' },
        { type: 'BANK_ACCOUNT', value: 'PK00SYNT0000000000000404' },
      ],
    });
    await api.giveTo(officer, report.id);
    const found = await api.case(officer, { title: 'Ring behind 0311 555 0101' });
    const text = JSON.stringify([
      ...(await api.auditOf(report.id)),
      ...(await api.auditOf(found.id)),
    ]);
    expect(text).toContain('03•••••••01');
    expect(text).not.toMatch(/555.?0101|SYNT0000|boss@/);
    // The report itself keeps the full values for the officers who need them.
    const full = (await api.get(`/reports/${report.id}`, officer).expect(200)).body;
    expect(full.title).toContain('0311-5550101');
  });

  it('nothing written by this run contains a password or a token', async () => {
    await api
      .post('/auth/change-password', reporter, {
        currentPassword: PASSWORD,
        newPassword: 'Another-horse-7',
      })
      .expect(200);
    const rows: { text: string }[] = await api.db.query(
      `SELECT summary || ' ' || COALESCE(changes::text, '') AS text FROM audit_logs WHERE "createdAt" >= $1`,
      [startedAt],
    );
    expect(rows.length).toBeGreaterThan(5);
    const all = rows.map((r) => r.text).join('\n');
    expect(all).not.toContain(PASSWORD);
    expect(all).not.toContain('Another-horse-7');
    expect(all).not.toMatch(/\$2[aby]\$|eyJ|bearer|authorization/i);
  });
});
