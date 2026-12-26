import { existsSync, readdirSync } from 'fs';
import { resolve } from 'path';
import { ConfigService } from '@nestjs/config';
import { Role } from '../src/common/enums';
import { Department } from '../src/departments/entities/department.entity';
import { Evidence } from '../src/reports/entities/evidence.entity';
import { Report } from '../src/reports/entities/report.entity';
import { ScamType } from '../src/scam-types/scam-type.entity';
import { TestApi, TestUser } from './support/test-api';

const file = (head: number[], size = 64) => {
  const bytes = Buffer.alloc(size);
  Buffer.from(head).copy(bytes);
  return bytes;
};
const PNG = file([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPG = file([0xff, 0xd8, 0xff, 0xe0]);
const PDF = Buffer.from('%PDF-1.4 synthetic');

describe('What a reporter can do (e2e)', () => {
  let api: TestApi;
  let department: Department;
  let type: ScamType;
  let officer: TestUser;
  let reporter: TestUser;
  let stranger: TestUser;

  beforeAll(async () => {
    api = await TestApi.start();
    department = await api.department();
    type = await api.scamType(department);
    officer = await api.user(Role.OFFICER, [department]);
    reporter = await api.user(Role.REPORTER);
    stranger = await api.user(Role.REPORTER);
  });
  beforeEach(() => api.resetRateLimits());
  afterAll(() => api.stop());

  const status = (id: string, body: object, by = officer) =>
    api.patch(`/reports/${id}/status`, by, body);

  describe('creating and editing', () => {
    it('a complete report gets a reference number and is returned with its indicators', async () => {
      const report = await api.report(reporter, type, {
        amountLost: 1500.5,
        contactMethod: 'OTHER',
        indicators: [
          { type: 'PHONE', value: '0300-555 1234' },
          { type: 'BANK_ACCOUNT', value: 'PK00SYNT0000000000000777' },
          { type: 'WALLET', value: '0345-5557777' },
          { type: 'URL', value: 'fake-store.example/pay' },
          { type: 'EMAIL', value: 'someone@fake-store.example' },
          { type: 'SOCIAL_HANDLE', value: '@fake_store_page' },
        ],
      });
      expect(report.referenceNo).toMatch(/^SRD-\d{4}-\d{6}$/);
      expect(report).toMatchObject({ status: 'SUBMITTED', amountLost: 1500.5, canEdit: true });
      expect(report.indicators).toHaveLength(6);
      expect(report.department).toEqual({ id: department.id, name: department.name });
    });

    it('only while SUBMITTED, and only by the owner', async () => {
      const { id } = await api.report(reporter, type);
      const edit = { title: 'A corrected title', amountLost: 20, indicators: [] };
      const res = await api.patch(`/reports/${id}`, reporter, edit).expect(200);
      expect(res.body).toMatchObject({ title: 'A corrected title', amountLost: 20 });
      await api.patch(`/reports/${id}`, stranger, edit).expect(403);

      await status(id, { status: 'UNDER_REVIEW' }).expect(200);
      await api.patch(`/reports/${id}`, reporter, { title: 'Too late now' }).expect(409);
      await api.delete(`/reports/${id}`, reporter).expect(409);
    });

    it('null is refused for a required field and clears an optional one', async () => {
      const { id } = await api.report(reporter, type, { amountLost: 99 });
      for (const field of ['title', 'description', 'scamTypeId', 'incidentDate', 'contactMethod']) {
        const res = await api.patch(`/reports/${id}`, reporter, { [field]: null }).expect(400);
        expect(String(res.body.message)).toContain(field);
      }
      const empty = { amountLost: null, indicators: null };
      const res = await api.patch(`/reports/${id}`, reporter, empty).expect(200);
      expect(res.body).toMatchObject({ amountLost: 0, indicators: [] });
    });

    it('withdrawing hides the report everywhere but keeps the row', async () => {
      const { id } = await api.report(reporter, type);
      await api.delete(`/reports/${id}`, stranger).expect(403);
      await api.delete(`/reports/${id}`, reporter).expect(204);
      await api.get(`/reports/${id}`, reporter).expect(404);
      await api.get(`/reports/${id}/timeline`, reporter).expect(404);
      await api.get(`/reports/${id}`, officer).expect(404);
      const row = await api.db
        .getRepository(Report)
        .findOneOrFail({ where: { id }, withDeleted: true });
      expect(row.deletedAt).toBeInstanceOf(Date);
      const last = (await api.auditOf(id)).pop();
      expect(last).toMatchObject({ action: 'DELETE', actorId: reporter.id });
    });
  });

  // ------------------------------------------------------------------ lifecycle
  describe('lifecycle', () => {
    const reason = { statusReason: 'A clear reason' };

    it.each([
      ['SUBMITTED', 'CLOSED'],
      ['SUBMITTED', 'LINKED'],
      ['UNDER_REVIEW', 'SUBMITTED'],
      ['UNDER_REVIEW', 'LINKED'],
      ['REJECTED', 'UNDER_REVIEW'],
      ['REJECTED', 'CLOSED'],
      ['CLOSED', 'UNDER_REVIEW'],
      ['CLOSED', 'REJECTED'],
      ['LINKED', 'CLOSED'],
      ['LINKED', 'UNDER_REVIEW'],
      ['LINKED', 'REJECTED'],
    ])('%s -> %s is refused with 409', async (from, to) => {
      const { id } = await api.report(reporter, type);
      if (from === 'LINKED') await api.case(officer, { fromReportId: id });
      if (['UNDER_REVIEW', 'CLOSED'].includes(from)) {
        await status(id, { status: 'UNDER_REVIEW' }).expect(200);
      }
      if (['CLOSED', 'REJECTED'].includes(from)) {
        await status(id, { status: from, ...reason }).expect(200);
      }
      await status(id, { status: to, ...reason }).expect(409);
      expect((await api.db.getRepository(Report).findOneByOrFail({ id })).status).toBe(from);
    });

    it.each([
      ['SUBMITTED', 'REJECTED'],
      ['UNDER_REVIEW', 'REJECTED'],
      ['UNDER_REVIEW', 'CLOSED'],
    ])('%s -> %s needs a reason', async (from, to) => {
      const { id } = await api.report(reporter, type);
      if (from !== 'SUBMITTED') await status(id, { status: from }).expect(200);
      const res = await status(id, { status: to }).expect(400);
      expect(res.body.message[0]).toMatch(/^statusReason/);
      await status(id, { status: to, ...reason }).expect(200);
      const seen = (await api.get(`/reports/${id}`, reporter).expect(200)).body;
      expect(seen).toMatchObject({ status: to, statusReason: 'A clear reason' });
    });
  });

  // ------------------------------------------------------------------ evidence
  describe('evidence', () => {
    const attach = (id: string, content: Buffer, filename: string, mime: string, by = reporter) =>
      api
        .send('post', `/reports/${id}/evidence`, by)
        .attach('file', content, { filename, contentType: mime });

    it('accepts PNG, JPG and PDF under a random name, and only authorized people can open it', async () => {
      const { id } = await api.report(reporter, type);
      const uploads = [
        await attach(id, PNG, '../../proof.png', 'image/png').expect(201),
        await attach(id, JPG, 'photo.jpeg', 'image/jpeg').expect(201),
        await attach(id, PDF, 'receipt.pdf', 'application/pdf').expect(201),
      ];
      const rows = await api.db.getRepository(Evidence).findBy({ reportId: id });
      const dir = resolve(api.app.get(ConfigService).get('UPLOAD_DIR', 'uploads'));
      for (const row of rows) {
        expect(row.storedName).toMatch(/^[0-9a-f-]{36}\.(png|jpg|pdf)$/);
        expect(existsSync(resolve(dir, row.storedName))).toBe(true);
      }
      expect(uploads.every((u) => !('storedName' in u.body))).toBe(true);

      const path = `/reports/${id}/evidence/${uploads[2].body.id}`;
      const opened = await api.get(path, reporter).expect(200);
      expect(opened.headers['content-type']).toBe('application/pdf');
      await api.get(path, officer).expect(200);
      await api.get(path, stranger).expect(403);
      await api.get(path).expect(401);
      const elsewhere = await api.user(Role.OFFICER, [await api.department()]);
      await api.get(path, elsewhere).expect(403);
      // Not through another report, and not directly from the upload folder.
      const own = await api.report(stranger, type);
      await api.get(`/reports/${own.id}/evidence/${uploads[2].body.id}`, stranger).expect(404);
      for (const direct of [`/uploads/${rows[0].storedName}`, `/${rows[0].storedName}`]) {
        await api.get(direct, reporter).expect(404);
      }
    });

    it('refuses other types, disguised files and files over 5 MB, and stores nothing', async () => {
      const { id } = await api.report(reporter, type);
      const dir = resolve(api.app.get(ConfigService).get('UPLOAD_DIR', 'uploads'));
      const before = readdirSync(dir).length;
      const tooBig = file([0x89, 0x50, 0x4e, 0x47], 5 * 1024 * 1024 + 1);
      for (const [content, name, mime, message] of [
        [Buffer.from('MZ program'), 'invoice.png', 'image/png', /content does not match/],
        [PNG, 'page.html', 'text/html', /Only PNG, JPG and PDF/],
        [PNG, 'program.exe', 'image/png', /Only PNG, JPG and PDF/],
        [PDF, 'photo.jpg', 'image/jpeg', /content does not match/],
        [tooBig, 'big.png', 'image/png', /5 MB or smaller/],
      ] as [Buffer, string, string, RegExp][]) {
        const res = await attach(id, content, name, mime).expect(400);
        expect(res.body.message[0]).toMatch(message);
      }
      const exact = file([0x89, 0x50, 0x4e, 0x47], 5 * 1024 * 1024);
      await attach(id, exact, 'exactly-5-mb.png', 'image/png').expect(201);
      expect(readdirSync(dir).length).toBe(before + 1);
      await attach(id, PNG, 'x.png', 'image/png', stranger).expect(403);
    });
  });

  // ------------------------------------------------------------------ lists and dashboard
  it('search, filters and pages show only the own reports', async () => {
    const me = await api.user(Role.REPORTER);
    const first = await api.report(me, type, {
      title: 'Parcel fee message',
      incidentDate: '2025-11-01',
    });
    const second = await api.report(me, type, { title: 'Prize call' });
    await api.report(stranger, type, { title: 'Parcel fee from somebody else' });
    await status(second.id, { status: 'UNDER_REVIEW' }).expect(200);

    const ids = async (query: string) =>
      (await api.get(`/reports?${query}`, me).expect(200)).body.data.map((r: Report) => r.id);
    expect(await ids('search=parcel')).toEqual([first.id]);
    expect(await ids(`search=${second.referenceNo}`)).toEqual([second.id]);
    expect(await ids('status=UNDER_REVIEW')).toEqual([second.id]);
    expect(await ids('status=SUBMITTED,UNDER_REVIEW&sort=title')).toEqual([first.id, second.id]);
    expect(await ids('to=2025-12-01')).toEqual([first.id]);
    expect(await ids(`scamTypeId=${type.id}&limit=1&page=2&sort=createdAt`)).toEqual([second.id]);
    await api.get('/reports?status=SUBMITTED,NONSENSE', me).expect(400);
    // Staff filters do nothing for a reporter: they cannot be used to learn internal facts.
    expect(await ids('unassigned=true')).toHaveLength(2);
    expect(await ids('flagged=true')).toHaveLength(2);
  });

  it('dashboard numbers come from the own reports only', async () => {
    const me = await api.user(Role.REPORTER);
    const empty = (await api.get('/dashboard/summary', me).expect(200)).body;
    expect(empty).toMatchObject({ reports: { total: 0, open: 0 }, recentReports: [] });

    const reports = await Promise.all(Array.from({ length: 6 }, () => api.report(me, type)));
    const [, review, linked, closed, rejected, withdrawn] = reports.map((r) => r.id);
    await status(review, { status: 'UNDER_REVIEW', officerNotes: 'Private note' }).expect(200);
    const found = await api.case(officer, { fromReportId: linked });
    for (const visibleToReporter of [true, false]) {
      await api
        .post(`/cases/${found.id}/actions`, officer, {
          type: visibleToReporter ? 'ADVISORY_ISSUED' : 'ESCALATED_TO_BANK',
          note: visibleToReporter ? 'Public step' : 'Private step',
          visibleToReporter,
        })
        .expect(201);
    }
    await status(closed, { status: 'UNDER_REVIEW' }).expect(200);
    await status(closed, { status: 'CLOSED', statusReason: 'Solved' }).expect(200);
    await status(rejected, { status: 'REJECTED', statusReason: 'Not a scam' }).expect(200);
    await api.delete(`/reports/${withdrawn}`, me).expect(204);

    const res = (await api.get('/dashboard/summary', me).expect(200)).body;
    expect(res.reports).toMatchObject({
      total: 5,
      open: 3,
      underInvestigation: 2,
      resolved: 1,
      rejected: 1,
    });
    expect(res.recentReports).toHaveLength(5);
    expect(res.recentReports.map((r: { id: string }) => r.id)).not.toContain(withdrawn);
    expect(res.latestUpdates.length).toBeGreaterThan(0);

    const timeline = (await api.get(`/reports/${linked}/timeline`, me).expect(200)).body;
    const all = JSON.stringify([res, timeline]);
    expect(all).toContain('Public step');
    for (const secret of ['Private', 'Escalated to bank', officer.fullName, 'workload', 'match']) {
      expect(all).not.toContain(secret);
    }
  });
});
