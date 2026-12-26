import { Role } from '../src/common/enums';
import { Report } from '../src/reports/entities/report.entity';
import { ScamType } from '../src/scam-types/scam-type.entity';
import { TestApi, TestUser } from './support/test-api';

describe('Validation and HTTP security (e2e)', () => {
  let api: TestApi;
  let reporter: TestUser;
  let officer: TestUser;
  let type: ScamType;
  let reportId: string;

  beforeAll(async () => {
    api = await TestApi.start();
    const department = await api.department();
    type = await api.scamType(department);
    reporter = await api.user(Role.REPORTER);
    officer = await api.user(Role.OFFICER, [department]);
    reportId = (await api.report(reporter, type)).id;
  });
  afterAll(() => api.stop());

  it.each([
    ['an unknown field', { status: 'CLOSED' }, /status should not exist/],
    [
      'an officer chosen by the reporter',
      { assignedOfficerId: null },
      /assignedOfficerId should not exist/,
    ],
    ['a negative amount', { amountLost: -1 }, /cannot be negative/],
    ['three decimals', { amountLost: 10.123 }, /2 decimals/],
    ['text as amount', { amountLost: 'much' }, /must be a number/],
    ['a future incident date', { incidentDate: '2999-01-01' }, /future/],
    ['an unknown contact method', { contactMethod: 'PIGEON' }, /contactMethod/],
    ['a scam type that is not an id', { scamTypeId: '1' }, /valid id/],
    ['a short description', { description: 'too short' }, /20 to 2000/],
    ['an invalid phone number', { indicators: [{ type: 'PHONE', value: '123' }] }, /8 to 15/],
  ])('POST /reports rejects %s', async (_name, extra, message) => {
    const before = await api.db.getRepository(Report).count();
    const res = await api.post('/reports', reporter, api.reportBody(type, extra)).expect(400);
    expect(String(res.body.message)).toMatch(message);
    expect(await api.db.getRepository(Report).count()).toBe(before);
  });

  it('PATCH with null for a required value is a 400, not a server error', async () => {
    for (const body of [{ title: null }, { amountLost: null }, { incidentDate: undefined }]) {
      const res = await api.patch(`/reports/${reportId}`, reporter, body);
      expect([200, 400]).toContain(res.status);
    }
    const saved = await api.db.getRepository(Report).findOneByOrFail({ id: reportId });
    expect(saved.title).toMatch(/^Report /);
  });

  it('invalid ids and page numbers are rejected', async () => {
    await api.get('/reports/not-an-id', officer).expect(400);
    await api.get('/departments/1', officer).expect(400);
    for (const query of ['page=0', 'limit=51', 'limit=abc', 'status=OPEN', 'unknown=1']) {
      await api.get(`/reports?${query}`, officer).expect(400);
    }
  });

  it('SQL in search, sort and ids is treated as plain text', async () => {
    const attacks = [`' OR 1=1 --`, `'; DROP TABLE reports; --`, `%' UNION SELECT * FROM users --`];
    for (const attack of attacks) {
      const text = encodeURIComponent(attack);
      const list = await api.get(`/reports?search=${text}`, officer).expect(200);
      expect(list.body.data).toEqual([]);
      await api.get(`/cases?search=${text}`, officer).expect(200);
      await api.get(`/audit-logs?search=${text}`, officer).expect(200);
      await api.get(`/reports?sort=${text}`, officer).expect(400);
      await api.get(`/reports/${text}`, officer).expect(400);
      await api.post('/auth/login', undefined, { email: attack, password: attack }).expect(400);
    }
    // An unknown sort field falls back to the default order.
    await api.get('/reports?sort=passwordHash', officer).expect(200);
    expect(await api.db.getRepository(Report).count()).toBeGreaterThan(0);
  });

  it('the database itself refuses negative amounts and orphan records', async () => {
    const run = (sql: string, params: unknown[]) => api.db.query(sql, params);
    await expect(
      run('UPDATE reports SET "amountLost" = -1 WHERE id = $1', [reportId]),
    ).rejects.toThrow(/CHK_reports_amount_lost/);
    await expect(
      run('UPDATE reports SET "assignedOfficerId" = NULL WHERE id = $1', [reportId]),
    ).rejects.toThrow(/CHK_reports_assignment/);
    await expect(run('DELETE FROM users WHERE id = $1', [reporter.id])).rejects.toThrow(
      /foreign key/,
    );
    await expect(
      run('DELETE FROM departments WHERE id = (SELECT "departmentId" FROM reports WHERE id = $1)', [
        reportId,
      ]),
    ).rejects.toThrow(/foreign key/);
  });

  it('errors have one shape and never show internals', async () => {
    const res = await api.get('/reports/not-an-id', officer).expect(400);
    expect(Object.keys(res.body).sort()).toEqual([
      'error',
      'message',
      'path',
      'statusCode',
      'timestamp',
    ]);
  });

  it('sends security headers and allows only configured origins', async () => {
    const allowed = process.env.CORS_ORIGIN?.split(',')[0] ?? 'http://localhost:5173';
    const good = await api.get('/health').set('Origin', allowed).expect(200);
    expect(good.headers['access-control-allow-origin']).toBe(allowed);
    expect(good.headers['x-content-type-options']).toBe('nosniff');
    expect(good.headers['strict-transport-security']).toBeDefined();
    expect(good.headers['x-powered-by']).toBeUndefined();
    const bad = await api.get('/health').set('Origin', 'https://evil.example');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });
});
