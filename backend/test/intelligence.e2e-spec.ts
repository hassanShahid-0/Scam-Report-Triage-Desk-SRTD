import { Role } from '../src/common/enums';
import { Report } from '../src/reports/entities/report.entity';
import { ScamType } from '../src/scam-types/scam-type.entity';
import { TestApi, TestUser, uniquePhone } from './support/test-api';

interface Listed {
  id: string;
  type: string;
  maskedValue: string;
  reportCount: number;
}

describe('Scam intelligence (e2e)', () => {
  let api: TestApi;
  let victims: TestUser[];

  beforeAll(async () => {
    api = await TestApi.start();
    victims = await Promise.all(Array.from({ length: 5 }, () => api.user(Role.REPORTER)));
  });
  beforeEach(() => api.resetRateLimits());
  afterAll(() => api.stop());

  /** A department of its own, so the lists in one test contain nothing from another. */
  const desk = async () => {
    const department = await api.department();
    return {
      department,
      type: await api.scamType(department),
      head: await api.user(Role.HEAD, [department]),
      officer: await api.user(Role.OFFICER, [department]),
    };
  };
  const submit = async (type: ScamType, victim: number, ...indicators: [string, string][]) =>
    api.report(victims[victim], type, {
      amountLost: 100,
      indicators: indicators.map(([t, value]) => ({ type: t, value })),
    });
  const list = async (user: TestUser, query = '') =>
    (await api.get(`/indicators?limit=50&${query}`, user).expect(200)).body as {
      data: Listed[];
      meta: { total: number };
    };

  it('counts distinct reports whatever the notation, and highlights three or more', async () => {
    const { type, head } = await desk();
    const local = uniquePhone();
    await submit(type, 0, ['PHONE', `${local.slice(0, 4)}-${local.slice(4)}`]);
    await submit(type, 1, ['PHONE', `+92 ${local.slice(1, 4)} ${local.slice(4)}`]);
    const before = await list(head);
    expect(before.data).toHaveLength(1);
    expect(before.data[0]).toMatchObject({ reportCount: 2, repeated: false, riskLevel: 'MEDIUM' });
    expect((await api.get('/indicators/repeated', head).expect(200)).body.meta.total).toBe(0);

    await submit(type, 2, ['PHONE', `92${local.slice(1)}`], ['EMAIL', 'once@scam.example']);
    const repeated = (await api.get('/indicators/repeated', head).expect(200)).body;
    expect(repeated.data).toHaveLength(1);
    expect(repeated.data[0]).toMatchObject({
      type: 'PHONE',
      reportCount: 3,
      reporterCount: 3,
      repeated: true,
      riskLevel: 'HIGH',
      riskSource: 'AUTOMATIC',
      totalLoss: 300,
    });
  });

  it('separates active, resolved and ignored reports, with cases and dates', async () => {
    const { type, head } = await desk();
    const number: [string, string] = ['BANK_ACCOUNT', `PK00 SYNT ${Date.now()}000`];
    const [open, linked, closed, rejected, withdrawn] = [
      await submit(type, 0, number),
      await submit(type, 1, number),
      await submit(type, 2, number),
      await submit(type, 3, number),
      await submit(type, 4, number),
    ];
    const move = (id: string, status: string, statusReason?: string) =>
      api.patch(`/reports/${id}/status`, head, { status, statusReason }).expect(200);
    const found = await api.case(head, { fromReportId: linked.id });
    await move(closed.id, 'UNDER_REVIEW');
    await move(closed.id, 'CLOSED', 'Money returned');
    await move(rejected.id, 'REJECTED', 'Not a scam');
    await api.delete(`/reports/${withdrawn.id}`, victims[4]).expect(204);
    await api.db
      .getRepository(Report)
      .update({ id: open.id }, { createdAt: new Date('2026-02-01T00:00:00Z') });

    const [row] = (await list(head)).data;
    expect(row).toMatchObject({
      reportCount: 3,
      caseCount: 1,
      activeReportCount: 2,
      resolvedReportCount: 1,
      firstReportedAt: '2026-02-01T00:00:00.000Z',
    });
    const reports = (await api.get(`/indicators/${row.id}/reports`, head).expect(200)).body;
    expect(reports.meta.total).toBe(3);
    expect(reports.data.map((r: { report: { id: string } }) => r.report.id)).toEqual([
      closed.id,
      linked.id,
      open.id,
    ]);
    const cases = (await api.get(`/indicators/${row.id}/cases`, head).expect(200)).body;
    expect(cases.data).toEqual([
      expect.objectContaining({
        restricted: false,
        case: expect.objectContaining({ caseNumber: found.caseNumber, status: 'OPEN' }),
      }),
    ]);
  });

  describe('who sees what', () => {
    let own: Awaited<ReturnType<typeof desk>>;
    let foreign: Awaited<ReturnType<typeof desk>>;
    let colleague: TestUser;
    let number: string;
    let id: string;

    beforeAll(async () => {
      [own, foreign] = [await desk(), await desk()];
      number = uniquePhone();
      await submit(own.type, 0, ['PHONE', number]);
      const elsewhere = await submit(foreign.type, 1, ['PHONE', number]);
      await api.case(foreign.officer, { fromReportId: elsewhere.id });
      colleague = await api.user(Role.OFFICER, [own.department]);
      [{ id }] = (await list(own.head)).data;
    });

    it('the list is masked for everybody; the full value only for people who work with it', async () => {
      const admin = await api.user(Role.ADMIN);
      const full = `92${number.slice(1)}`;
      for (const user of [own.officer, own.head, foreign.officer, admin]) {
        expect(JSON.stringify(await list(user, `search=${number}`))).not.toContain(full);
        const detail = (await api.get(`/indicators/${id}`, user).expect(200)).body;
        expect(detail).toMatchObject({ value: full, canSetRisk: true });
      }
      const limited = (await api.get(`/indicators/${id}`, colleague).expect(200)).body;
      expect(limited).not.toHaveProperty('value');
      expect(limited).toMatchObject({ canSetRisk: false, reportCount: 2 });
      await api.patch(`/indicators/${id}`, colleague, { riskLevel: 'LOW' }).expect(403);
    });

    it('a masked number cannot be guessed digit by digit through the search', async () => {
      const middle = number.slice(3, 8);
      expect((await list(own.officer, `search=${middle}`)).meta.total).toBe(1);
      expect((await list(colleague, `search=${middle}`)).meta.total).toBe(0);
      expect((await list(colleague, `search=${number}`)).meta.total).toBe(1); // knows it already
      expect((await list(colleague, `search=${encodeURIComponent('%')}`)).meta.total).toBe(0);
    });

    it('reports and cases of another department show only number and department', async () => {
      const reports = (await api.get(`/indicators/${id}/reports`, own.officer).expect(200)).body;
      const byAccess = (r: { restricted: boolean }) => r.restricted;
      expect(reports.meta.total).toBe(2);
      const closed = reports.data.find(byAccess);
      expect(Object.keys(closed.report).sort()).toEqual(['department', 'referenceNo']);
      expect(reports.data.find((r: { restricted: boolean }) => !r.restricted).canOpen).toBe(true);
      const { data } = (await api.get(`/indicators/${id}/cases`, own.officer).expect(200)).body;
      expect(data).toHaveLength(1);
      expect(Object.keys(data[0].case).sort()).toEqual(['caseNumber', 'department']);
    });

    it('a detail that never occurred in the own department is closed: 403, unknown: 404', async () => {
      const outsider = await desk();
      expect((await list(outsider.head)).meta.total).toBe(0);
      for (const path of ['', '/reports', '/cases']) {
        await api.get(`/indicators/${id}${path}`, outsider.head).expect(403);
        await api
          .get(`/indicators/00000000-0000-4000-8000-000000000000${path}`, own.head)
          .expect(404);
        await api.get(`/indicators/${id}${path}`, victims[0]).expect(403);
      }
      await api.get('/indicators/not-an-id', own.head).expect(400);
    });
  });

  it('risk level: automatic, chosen by staff, and automatic again, on record without the number', async () => {
    const { type, officer } = await desk();
    const number = uniquePhone();
    await submit(type, 0, ['PHONE', number]);
    const [{ id }] = (await list(officer)).data;
    const set = (riskLevel: unknown) => api.patch(`/indicators/${id}`, officer, { riskLevel });
    expect((await set('HIGH').expect(200)).body).toMatchObject({
      riskLevel: 'HIGH',
      riskSource: 'MANUAL',
    });
    expect((await list(officer, 'riskLevel=HIGH')).meta.total).toBe(1);
    expect((await list(officer, 'riskLevel=LOW')).meta.total).toBe(0);
    await set('EXTREME').expect(400);
    await api.patch(`/indicators/${id}`, officer, {}).expect(400);
    expect((await set(null).expect(200)).body).toMatchObject({
      riskLevel: 'LOW',
      riskSource: 'AUTOMATIC',
    });
    const log = await api.auditOf(id);
    expect(log.map((l) => l.changes)).toEqual([
      { riskLevel: { old: null, new: 'HIGH' } },
      { riskLevel: { old: 'HIGH', new: null } },
    ]);
    expect(JSON.stringify(log)).not.toContain(number.slice(1));
  });

  it('search, filters, sorting and pages', async () => {
    const { type, head } = await desk();
    const tag = `x${Date.now()}`;
    const phone = uniquePhone();
    await submit(type, 0, ['PHONE', phone], ['URL', `https://www.${tag}.example/pay?ref=1`]);
    await submit(type, 1, ['PHONE', phone], ['EMAIL', `Boss@${tag}.example`]);
    await submit(type, 2, ['SOCIAL_HANDLE', `@${tag}_shop`], ['WALLET', uniquePhone()]);

    const types = async (query: string) => (await list(head, query)).data.map((i) => i.type).sort();
    expect((await list(head)).meta.total).toBe(5);
    expect(await types('type=EMAIL')).toEqual(['EMAIL']);
    expect(await types('minReports=2')).toEqual(['PHONE']);
    expect(await types('active=false')).toEqual([]);
    expect(await types(`search=${tag}`)).toEqual(['EMAIL', 'SOCIAL_HANDLE', 'URL']);
    expect(await types(`search=${encodeURIComponent(`https://www.${tag}.example/pay`)}`)).toEqual([
      'URL',
    ]);
    expect((await list(head, 'sort=-reportCount')).data[0].type).toBe('PHONE');
    expect((await list(head, 'sort=reportCount')).data[4].type).toBe('PHONE');

    const pages = await Promise.all(
      [1, 2, 3].map(
        async (n) => (await api.get(`/indicators?limit=2&page=${n}&sort=type`, head)).body,
      ),
    );
    expect(pages.map((p) => p.data.length)).toEqual([2, 2, 1]);
    expect(pages[0].meta).toEqual({ page: 1, limit: 2, total: 5, totalPages: 3 });
    const ids = pages.flatMap((p) => p.data.map((i: Listed) => i.id));
    expect(new Set(ids).size).toBe(5);
    await api.get('/indicators?type=FAX', head).expect(400);
    await api.get(`/indicators?sort=${encodeURIComponent('id;drop')}`, head).expect(400);
  });
});
