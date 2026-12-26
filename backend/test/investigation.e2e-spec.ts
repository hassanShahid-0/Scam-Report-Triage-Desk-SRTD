import { AuditLog } from '../src/audit/audit-log.entity';
import { Case } from '../src/cases/entities/case.entity';
import { CaseStatus, Role } from '../src/common/enums';
import { Department } from '../src/departments/entities/department.entity';
import { ReportStatusHistory } from '../src/reports/entities/report-status-history.entity';
import { Report } from '../src/reports/entities/report.entity';
import { ScamType } from '../src/scam-types/scam-type.entity';
import { TestApi, TestUser, uniquePhone } from './support/test-api';

const SECRET = 'The victim is a relative of a colleague';

describe('Investigation: matches, notes, cases and actions (e2e)', () => {
  let api: TestApi;
  let dept: Department;
  let elsewhere: Department;
  let type: ScamType;
  let otherType: ScamType;
  let head: TestUser;
  let officer: TestUser;
  let colleague: TestUser;
  let stranger: TestUser;
  let victims: TestUser[];

  beforeAll(async () => {
    api = await TestApi.start();
    [dept, elsewhere] = [await api.department(), await api.department()];
    [type, otherType] = [await api.scamType(dept), await api.scamType(elsewhere)];
    head = await api.user(Role.HEAD, [dept]);
    officer = await api.user(Role.OFFICER, [dept]);
    colleague = await api.user(Role.OFFICER, [dept]);
    stranger = await api.user(Role.OFFICER, [elsewhere]);
    victims = await Promise.all(Array.from({ length: 5 }, () => api.user(Role.REPORTER)));
  });
  beforeEach(() => api.resetRateLimits());
  afterAll(() => api.stop());

  const stored = (id: string) => api.db.getRepository(Report).findOneByOrFail({ id });
  const phone = (value: string) => ({ indicators: [{ type: 'PHONE', value }] });
  /** Submits a report and gives it to an officer (default: `officer`). */
  const reportFor = async (who = officer, victim = 0, extra: object = {}) => {
    const report = await api.report(victims[victim], type, extra);
    await api.giveTo(who, report.id);
    return report;
  };
  const status = (id: string, by: TestUser, value: string, statusReason?: string) =>
    api.patch(`/reports/${id}/status`, by, { status: value, statusReason });

  // ------------------------------------------------------------------ similarity
  describe('similarity', () => {
    it('finds the same number in every notation, scores it and stores the result', async () => {
      const local = uniquePhone(); // 03xxxxxxxxx
      const first = await reportFor(officer, 0, phone(`${local.slice(0, 4)}-${local.slice(4)}`));
      expect(await stored(first.id)).toMatchObject({ flagged: false, matchScore: 0 });

      const spaced = `+92 ${local.slice(1, 4)} ${local.slice(4)}`;
      const second = await reportFor(officer, 1, phone(spaced));
      const third = await reportFor(officer, 2, phone(`92${local.slice(1)}`));
      // Same phone 50, same scam type 10, dates within 14 days 5, similar description 10.
      const flagged = { flagged: true, matchScore: 75, matchLevel: 'HIGH', suggestedCaseId: null };
      expect(await stored(second.id)).toMatchObject(flagged);
      expect(await stored(third.id)).toMatchObject({ ...flagged, caseId: null }); // never linked by itself

      const panel = (await api.get(`/reports/${third.id}/matches`, officer).expect(200)).body;
      expect(panel).toMatchObject({ snapshotScore: 75, liveScore: 75, level: 'HIGH' });
      expect(panel.matches).toHaveLength(2);
      expect(panel.matches[0]).toMatchObject({
        score: 75,
        sameScamType: true,
        canOpen: true,
        restricted: false,
        report: { status: 'SUBMITTED', case: null, createdAt: expect.any(String) },
      });
      expect(panel.matches[0].reasons).toHaveLength(4);
      expect(panel.matches[0].sharedIndicators).toHaveLength(1);
    });

    it('ignores withdrawn, rejected and own reports, but not resolved ones', async () => {
      const shared = phone(uniquePhone());
      const withdrawn = await reportFor(officer, 0, shared);
      const rejected = await reportFor(officer, 1, shared);
      const closed = await reportFor(officer, 2, shared);
      const own = await reportFor(officer, 3, shared);
      await api.delete(`/reports/${withdrawn.id}`, victims[0]).expect(204);
      await status(rejected.id, officer, 'REJECTED', 'Not a scam').expect(200);
      await status(closed.id, officer, 'UNDER_REVIEW').expect(200);
      await status(closed.id, officer, 'CLOSED', 'Money returned').expect(200);

      const latest = await reportFor(officer, 3, shared);
      const { matches } = (await api.get(`/reports/${latest.id}/matches`, officer).expect(200))
        .body;
      expect(matches.map((m: { report: { id: string } }) => m.report.id)).toEqual([closed.id]);
      expect(own.id).not.toBe(latest.id);
    });

    it('live matches change with later reports; the score at submission is kept', async () => {
      const shared = phone(uniquePhone());
      const first = await reportFor(officer, 0, shared);
      const matches = async () =>
        (await api.get(`/reports/${first.id}/matches`, officer).expect(200)).body;
      expect(await matches()).toMatchObject({ snapshotScore: 0, liveScore: 0, matches: [] });
      const later = await reportFor(officer, 1, shared);
      expect((await matches()).liveScore).toBe(75);
      await status(later.id, officer, 'REJECTED', 'Not a scam').expect(200);
      expect((await matches()).liveScore).toBe(0);
    });

    it('a report of a colleague: limited look, only while it matches, without the victim', async () => {
      const shared = phone(uniquePhone());
      const theirs = await reportFor(colleague, 0, shared);
      const mine = await reportFor(officer, 1, shared);
      const unrelated = await reportFor(colleague, 2);
      await api.post(`/reports/${theirs.id}/notes`, colleague, { body: SECRET }).expect(201);
      await api.get(`/reports/${theirs.id}`, officer).expect(403);

      const [match] = (await api.get(`/reports/${mine.id}/matches`, officer).expect(200)).body
        .matches;
      expect(match).toMatchObject({ restricted: false, canOpen: false });
      expect(match.report.assignedOfficer.id).toBe(colleague.id);

      const look = (await api.get(`/reports/${mine.id}/matches/${theirs.id}`, officer).expect(200))
        .body;
      expect(look.report).toMatchObject({ id: theirs.id, description: expect.any(String) });
      expect(look.report.indicators[0]).toMatchObject({ shared: true, value: expect.any(String) });
      const text = JSON.stringify(look);
      for (const hidden of [victims[0].fullName, victims[0].email, SECRET, 'evidence']) {
        expect(text).not.toContain(hidden);
      }
      await api.get(`/reports/${mine.id}/matches/${unrelated.id}`, officer).expect(404);
      await api.get(`/reports/${theirs.id}/matches/${mine.id}`, officer).expect(403);
    });

    it('a report of another department stays closed; the officer can ask the head', async () => {
      const shared = phone(uniquePhone());
      const foreign = await api.report(victims[0], otherType, shared);
      const mine = await reportFor(officer, 1, shared);
      const path = `/reports/${mine.id}/head-review`;

      const [match] = (await api.get(`/reports/${mine.id}/matches`, officer).expect(200)).body
        .matches;
      expect(match).toMatchObject({ restricted: true, canOpen: false });
      expect(Object.keys(match.report).sort()).toEqual(['department', 'referenceNo']);
      await api.get(`/reports/${mine.id}/matches/${foreign.id}`, officer).expect(403);

      await api.post(path, officer, {}).expect(400); // needs a reason
      await api.patch(path, head, { answer: 'Too early' }).expect(409);
      const reason = 'Shares a number with the other unit';
      await api.post(path, officer, { reason }).expect(201);
      await api.post(path, officer, { reason }).expect(409);
      await api.post(path, head, { reason }).expect(409); // the head decides without asking
      await api.patch(path, officer, { answer: 'I decide' }).expect(403);

      const waiting = (await api.get('/reports?headReview=true&limit=50', head).expect(200)).body;
      expect(waiting.data.map((r: { id: string }) => r.id)).toContain(mine.id);
      const summary = (await api.get('/dashboard/summary', head).expect(200)).body;
      expect(summary.reports.headReviews).toBe(waiting.meta.total);
      expect((await api.get(`/reports/${mine.id}`, head).expect(200)).body).toMatchObject({
        headReview: { reason },
        canAnswerReview: true,
      });

      await api.patch(path, head, { answer: 'Keep it, I will call them' }).expect(200);
      const after = (await api.get(`/reports/${mine.id}`, officer).expect(200)).body;
      expect(after).toMatchObject({ headReview: null, canAskHead: true });
      expect(after.officerNotes).toContain('Keep it, I will call them');
      const reporterView = await api.get(`/reports/${mine.id}`, victims[1]).expect(200);
      expect(JSON.stringify(reporterView.body)).not.toMatch(
        /Shares a number|I will call them|headR/,
      );
    });

    it('a closed report no longer waits for the head', async () => {
      const { id } = await reportFor();
      await api.post(`/reports/${id}/head-review`, officer, { reason: 'Please look' }).expect(201);
      await status(id, officer, 'REJECTED', 'Not a scam').expect(200);
      expect(await stored(id)).toMatchObject({ headReviewAt: null, headReviewReason: null });
      await api.post(`/reports/${id}/head-review`, officer, { reason: 'Too late' }).expect(409);
    });
  });

  // ------------------------------------------------------------------ notes
  describe('internal notes', () => {
    it('are kept with author and time, and cannot be changed', async () => {
      const { id } = await reportFor();
      const path = `/reports/${id}/notes`;
      await api.post(path, officer, { body: '  First note  ' }).expect(201);
      await status(id, officer, 'UNDER_REVIEW').expect(200);
      // The field from Version 1 still works and adds a note.
      await api
        .patch(`/reports/${id}/status`, officer, { officerNotes: 'Second note' })
        .expect(200);
      await api.post(path, head, { body: 'Third note' }).expect(201);
      const notes = (await api.get(path, officer).expect(200)).body;
      expect(notes.map((n: { body: string }) => n.body)).toEqual([
        'Third note',
        'Second note',
        'First note',
      ]);
      expect(notes[0].author).toEqual({ id: head.id, fullName: head.fullName });
      await api.post(path, officer, { body: ' ' }).expect(400);
      await api.patch(`${path}/${notes[0].id}`, officer, { body: 'x y z' }).expect(404);
      await api.delete(`${path}/${notes[0].id}`, officer).expect(404);
    });

    it('never reach a reporter, a colleague or the activity log', async () => {
      const { id } = await reportFor();
      const found = await api.case(officer, { fromReportId: id });
      await api.post(`/reports/${id}/notes`, officer, { body: SECRET }).expect(201);
      await api.post(`/cases/${found.id}/notes`, officer, { body: SECRET }).expect(201);

      for (const path of [`/reports/${id}/notes`, `/cases/${found.id}/notes`]) {
        await api.get(path, victims[0]).expect(403);
        await api.post(path, victims[0], { body: 'Mine' }).expect(403);
      }
      await api.get(`/reports/${id}/notes`, colleague).expect(403);
      for (const path of [`/reports/${id}`, `/reports/${id}/timeline`, '/dashboard/summary']) {
        const { text } = await api.get(path, victims[0]).expect(200);
        expect(text).not.toContain(SECRET);
        expect(text).not.toMatch(/note/i);
      }
      const logs = await api.db.getRepository(AuditLog).find();
      expect(logs.some((l) => l.summary.includes('added an internal note'))).toBe(true);
      expect(JSON.stringify(logs)).not.toContain(SECRET);
    });
  });

  // ------------------------------------------------------------------ cases
  describe('creating a case', () => {
    it('blank, from one report and from several reports', async () => {
      const blank = await api.case(officer, { severity: 'CRITICAL', summary: 'Nothing yet' });
      expect(blank).toMatchObject({
        status: 'OPEN',
        severity: 'CRITICAL',
        department: { id: dept.id },
        assignedOfficer: { id: officer.id },
        createdBy: { id: officer.id },
        stats: { reportCount: 0, totalLoss: 0 },
      });
      expect(blank.caseNumber).toMatch(/^CASE-\d{4}-\d{4,}$/);

      const shared = phone(uniquePhone());
      const reports = [
        await reportFor(officer, 0, { ...shared, amountLost: 1000 }),
        await reportFor(officer, 1, { ...shared, amountLost: 250.5 }),
        await reportFor(officer, 2, { amountLost: 0 }),
      ];
      const found = await api.case(officer, { reportIds: reports.map((r) => r.id) });
      expect(found.stats).toMatchObject({ reportCount: 3, totalLoss: 1250.5 });
      expect(found.sharedIndicators).toHaveLength(1);
      expect(found.sharedIndicators[0]).toMatchObject({ type: 'PHONE', reportCount: 2 });
      expect(found.reports.every((r: { status: string }) => r.status === 'LINKED')).toBe(true);
      expect(found.caseNumber).not.toBe(blank.caseNumber);
    });

    it('all or nothing: one report that cannot be linked means no case', async () => {
      const free = await reportFor();
      const taken = await reportFor(officer, 1);
      await api.case(officer, { fromReportId: taken.id });
      const rejected = await reportFor(officer, 2);
      await status(rejected.id, officer, 'REJECTED', 'Not a scam').expect(200);
      const theirs = await reportFor(colleague, 3);
      const before = await api.db.getRepository(Case).count();

      const attempt = (reportId: string) =>
        api.post('/cases', officer, {
          title: 'Must not be created',
          severity: 'LOW',
          reportIds: [free.id, reportId],
        });
      await attempt(taken.id).expect(409);
      await attempt(rejected.id).expect(409);
      await attempt(theirs.id).expect(403);
      await attempt(free.id).expect(400); // the same report twice
      expect(await api.db.getRepository(Case).count()).toBe(before);
      expect(await stored(free.id)).toMatchObject({ status: 'SUBMITTED', caseId: null });
    });

    it('a report is in one case at a time, also when two cases want it at once', async () => {
      const [a, b] = [await reportFor(), await reportFor(officer, 1)];
      const create = (ids: string[]) =>
        api.post('/cases', officer, { title: 'At the same time', severity: 'LOW', reportIds: ids });
      const results = await Promise.all([create([a.id, b.id]), create([b.id, a.id])]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      const winner = results.find((r) => r.status === 201)?.body.id;
      expect((await stored(a.id)).caseId).toBe(winner);
      await api.post(`/cases/${winner}/reports`, officer, { reportId: a.id }).expect(409);
    });
  });

  describe('working on a case', () => {
    it('the department can read it, but numbers and victims stay hidden from colleagues', async () => {
      const { id } = await reportFor(officer, 0, phone(uniquePhone()));
      const found = await api.case(officer, { fromReportId: id });
      const seen = (await api.get(`/cases/${found.id}`, colleague).expect(200)).body;
      expect(seen).toMatchObject({ canEdit: false, canDelete: false, allowedTransitions: [] });
      expect(seen.reports[0]).toMatchObject({ canOpen: false, reporter: null });
      expect(seen.reports[0].indicators[0]).not.toHaveProperty('value');
      expect(found.reports[0]).toMatchObject({ canOpen: true, reporter: { id: victims[0].id } });
      expect(found.reports[0].indicators[0]).toHaveProperty('value');
      await api.get(`/cases/${found.id}`, stranger).expect(403);
      await api.get(`/cases/${found.id}`, victims[0]).expect(403);
    });

    it('a colleague joins by linking an own report, but cannot take the case over', async () => {
      const found = await api.case(officer, { fromReportId: (await reportFor()).id });
      const theirs = await reportFor(colleague, 1);
      const change = (body: object) => api.patch(`/cases/${found.id}`, colleague, body);
      await change({ title: 'Not yet allowed' }).expect(403);
      await api.post(`/cases/${found.id}/reports`, colleague, { reportId: theirs.id }).expect(200);
      await change({ title: 'Now it is allowed' }).expect(200);
      await change({ assignedOfficerId: colleague.id }).expect(403);
      // The officer in charge sees every report of the case; the colleague still only the own one.
      await api.get(`/reports/${theirs.id}`, officer).expect(200);
      const seen = (await api.get(`/cases/${found.id}`, colleague).expect(200)).body;
      expect(seen.reports.map((r: { canOpen: boolean }) => r.canOpen).sort()).toEqual([
        false,
        true,
      ]);

      await api
        .patch(`/cases/${found.id}`, officer, { assignedOfficerId: colleague.id })
        .expect(200);
      await api.get(`/reports/${theirs.id}`, officer).expect(403);
    });

    it('every status change that is not in the lifecycle gets 409', async () => {
      const allowed: Record<string, string[]> = {
        OPEN: ['INVESTIGATING'],
        INVESTIGATING: ['ESCALATED', 'RESOLVED'],
        ESCALATED: ['INVESTIGATING', 'RESOLVED'],
        RESOLVED: ['CLOSED', 'INVESTIGATING'],
        CLOSED: [],
      };
      const { id } = await api.case(officer);
      const repo = api.db.getRepository(Case);
      for (const from of Object.values(CaseStatus)) {
        for (const to of Object.values(CaseStatus)) {
          if (from === to) continue;
          await repo.update({ id }, { status: from });
          const res = await api.patch(`/cases/${id}`, officer, { status: to });
          const expected = allowed[from].includes(to) ? 200 : 409;
          expect({ from, to, status: res.status }).toEqual({ from, to, status: expected });
        }
      }
    });

    it('actions: pending, done, hidden from or visible to the reporter', async () => {
      const { id } = await reportFor();
      const found = await api.case(officer, { fromReportId: id });
      const path = `/cases/${found.id}/actions`;
      const add = async (body: object) => (await api.post(path, officer, body).expect(201)).body;
      const hidden = await add({ type: 'ESCALATED_TO_POLICE', note: 'Prepared the file' });
      expect(hidden).toMatchObject({
        status: 'PENDING',
        visibleToReporter: false,
        completedAt: null,
        performedBy: { id: officer.id },
        createdAt: expect.any(String),
      });
      const done = await add({
        type: 'ESCALATED_TO_BANK',
        note: 'Told the bank',
        status: 'DONE',
        visibleToReporter: true,
      });
      expect(done.completedAt).not.toBeNull();
      await api.post(path, officer, { type: 'CALL_THE_ARMY', note: 'No' }).expect(400);
      await api.post(path, officer, { type: 'ADVISORY_ISSUED' }).expect(400);

      const timeline = async () =>
        (await api.get(`/reports/${id}/timeline`, victims[0]).expect(200)).text;
      expect(await timeline()).toContain('Escalated to bank');
      expect(await timeline()).not.toContain('Escalated to police');
      const update = (body: object) => api.patch(`/actions/${hidden.id}`, officer, body);
      expect((await update({ status: 'DONE' }).expect(200)).body.completedAt).not.toBeNull();
      expect((await update({ status: 'PENDING' }).expect(200)).body.completedAt).toBeNull();
      await update({ visibleToReporter: true }).expect(200);
      expect(await timeline()).toContain('Escalated to police');
      await api.delete(`/cases/${found.id}`, officer).expect(409); // it has actions
    });

    it('all actions in one list, limited to the departments of the user', async () => {
      const [mine, theirs] = [await api.case(officer), await api.case(colleague)];
      const add = async (caseId: string, by: TestUser, body: object) =>
        (await api.post(`/cases/${caseId}/actions`, by, body).expect(201)).body.id as string;
      const pending = await add(mine.id, officer, {
        type: 'ADVISORY_ISSUED',
        note: 'Warning about 100% profit',
      });
      const done = await add(theirs.id, colleague, {
        type: 'VICTIM_CONTACTED',
        note: 'Called',
        status: 'DONE',
      });
      const list = async (query: string, by = officer) =>
        (await api.get(`/actions?limit=50&${query}`, by).expect(200)).body;
      const found = async (query: string, by = officer) =>
        (await list(query, by)).data.map((a: { id: string }) => a.id);

      const all = await list('sort=-createdAt');
      expect(all.data.slice(0, 2).map((a: { id: string }) => a.id)).toEqual([done, pending]);
      expect(all.data[1]).toMatchObject({
        type: 'ADVISORY_ISSUED',
        status: 'PENDING',
        completedAt: null,
        performedBy: { id: officer.id },
        case: { id: mine.id, caseNumber: mine.caseNumber, status: 'OPEN' },
        department: { id: dept.id },
        assignedOfficer: { id: officer.id },
      });

      expect(await found('status=PENDING')).toEqual(expect.arrayContaining([pending]));
      expect(await found('status=PENDING')).not.toContain(done);
      expect(await found('type=VICTIM_CONTACTED')).toEqual([done]);
      expect(await found(`assignedOfficerId=${colleague.id}`)).toEqual([done]);
      expect(await found(`search=${theirs.caseNumber}`)).toEqual([done]);
      expect(await found('search=100%25')).toEqual([pending]); // % is a character, not a wildcard

      expect(await found('', stranger)).toEqual([]);
      expect(await found(`departmentId=${dept.id}`, stranger)).toEqual([]);
      expect(await found(`departmentId=${dept.id}`, head)).toEqual(expect.arrayContaining([done]));
      await api.get('/actions', victims[0]).expect(403);
      await api.get('/actions?status=LATER', officer).expect(400);
    });

    it('closing a case closes its reports with date, history and audit entry', async () => {
      const reports = [await reportFor(), await reportFor(colleague, 1)];
      const found = await api.case(head, { reportIds: reports.map((r) => r.id) });
      const move = (to: string) => api.patch(`/cases/${found.id}`, head, { status: to });
      for (const to of ['INVESTIGATING', 'RESOLVED', 'CLOSED']) await move(to).expect(200);

      for (const { id } of reports) {
        const report = await stored(id);
        expect(report).toMatchObject({ status: 'CLOSED', resolvedAt: expect.any(Date) });
        const [last] = await api.db
          .getRepository(ReportStatusHistory)
          .find({ where: { reportId: id }, order: { createdAt: 'DESC' }, take: 1 });
        expect(last).toMatchObject({ previousStatus: 'LINKED', newStatus: 'CLOSED' });
        const audit = (await api.auditOf(id)).at(-1);
        expect(audit?.summary).toContain(`because ${found.caseNumber} was closed`);
      }
      // Closed is final: nothing can be added, changed or removed.
      await move('INVESTIGATING').expect(409);
      const extra = await reportFor();
      const base = `/cases/${found.id}`;
      await api.post(`${base}/reports`, head, { reportId: extra.id }).expect(409);
      await api.delete(`${base}/reports/${reports[0].id}`, head).expect(409);
      await api.post(`${base}/actions`, head, { type: 'ADVISORY_ISSUED', note: 'x y' }).expect(409);
      await api.post(`${base}/notes`, head, { body: 'Too late' }).expect(409);
      await api.delete(base, head).expect(409);
      // It can still be found by a similar report, for reference.
      const cases = await api.get('/cases?status=RESOLVED,CLOSED&limit=50', officer).expect(200);
      expect(cases.body.data.map((c: { id: string }) => c.id)).toContain(found.id);
    });

    it('unlinking and deleting an empty case return the reports to UNDER_REVIEW', async () => {
      const reports = [await reportFor(), await reportFor(officer, 1)];
      const found = await api.case(officer, { reportIds: reports.map((r) => r.id) });
      await api.post(`/cases/${found.id}/notes`, officer, { body: 'A note' }).expect(201);
      await api.delete(`/cases/${found.id}/reports/${reports[0].id}`, officer).expect(204);
      await api.delete(`/cases/${found.id}/reports/${reports[0].id}`, officer).expect(404);
      await api.delete(`/cases/${found.id}`, officer).expect(204);
      for (const { id } of reports) {
        expect(await stored(id)).toMatchObject({ status: 'UNDER_REVIEW', caseId: null });
      }
      await api.get(`/cases/${found.id}`, officer).expect(404);
      expect((await api.auditOf(found.id)).at(-1)).toMatchObject({ action: 'DELETE' });
    });

    it('the timeline shows who did what, in order', async () => {
      const first = await reportFor();
      const found = await api.case(officer, { fromReportId: first.id });
      const base = `/cases/${found.id}`;
      await api.patch(base, officer, { status: 'INVESTIGATING' }).expect(200);
      const action = { type: 'VICTIM_CONTACTED', note: 'Called the victim' };
      const { id } = (await api.post(`${base}/actions`, officer, action).expect(201)).body;
      await api.patch(`/actions/${id}`, head, { status: 'DONE' }).expect(200);
      await api.post(`${base}/notes`, officer, { body: SECRET }).expect(201);
      await api.patch(base, officer, { severity: 'HIGH' }).expect(200);
      await api.delete(`${base}/reports/${first.id}`, officer).expect(204);
      const { timeline } = (await api.get(base, officer).expect(200)).body;
      const seen = timeline.map((e: { title: string; actor: string }) => [e.title, e.actor]);
      expect(seen).toEqual([
        ['Case opened', officer.fullName],
        [`Report ${first.referenceNo} linked`, officer.fullName],
        ['Status changed to investigating', officer.fullName],
        ['Victim contacted', officer.fullName],
        ['Action completed', head.fullName],
        ['Internal note added', officer.fullName],
        ['Details updated', officer.fullName],
        [`Report ${first.referenceNo} unlinked`, officer.fullName],
      ]);
      expect(JSON.stringify(timeline)).not.toContain(SECRET);
    });
  });

  // ------------------------------------------------------------------ dashboard and list
  describe('dashboard and assigned reports', () => {
    it('counts exactly the work of this officer, and every number matches its list', async () => {
      const desk = await api.department();
      const deskType = await api.scamType(desk);
      const me = await api.user(Role.OFFICER, [desk]);
      const shared = phone(uniquePhone());
      const make = async (victim: number, extra: object = {}) =>
        (await api.report(victims[victim], deskType, extra)).id as string;
      const [fresh, flagged] = [await make(0, shared), await make(1, shared)];
      const [review, rejected, closed] = [await make(2), await make(3), await make(4)];
      const [linked, inResolvedCase] = [await make(0), await make(1)];
      await status(review, me, 'UNDER_REVIEW').expect(200);
      await status(rejected, me, 'REJECTED', 'Not a scam').expect(200);
      await status(closed, me, 'UNDER_REVIEW').expect(200);
      await status(closed, me, 'CLOSED', 'Money returned').expect(200);
      await api.case(me, { fromReportId: linked });
      const resolved = await api.case(me, { fromReportId: inResolvedCase });
      for (const to of ['INVESTIGATING', 'RESOLVED']) {
        await api.patch(`/cases/${resolved.id}`, me, { status: to }).expect(200);
      }
      const other = await api.user(Role.OFFICER, [desk]);
      await api.giveTo(other, await make(2)); // somebody else's work must not count

      const summary = (await api.get('/dashboard/summary', me).expect(200)).body;
      expect(summary.myWork.reports).toEqual({
        total: 7,
        open: 5,
        newlyAssigned: 2,
        inProgress: 3,
        resolved: 1,
        rejected: 1,
        flagged: 2,
        current: 4, // the report in the resolved case no longer counts as workload
      });
      expect(summary.myWork.cases).toEqual({ active: 1, resolved: 1 });
      const ids = summary.myWork.newlyAssignedReports.map((r: { id: string }) => r.id);
      expect(ids.sort()).toEqual([fresh, flagged].sort());
      expect(summary.reports.total).toBe(7);
      expect(JSON.stringify(summary.recentActivity)).not.toContain(other.fullName);

      const total = async (query: string) =>
        (await api.get(`/reports?assignedOfficerId=${me.id}&${query}`, me).expect(200)).body.meta
          .total;
      expect(await total('')).toBe(7);
      expect(await total('status=SUBMITTED,UNDER_REVIEW,LINKED')).toBe(5);
      expect(await total('status=UNDER_REVIEW,LINKED')).toBe(3);
      expect(await total('flagged=true&status=SUBMITTED,UNDER_REVIEW,LINKED')).toBe(2);
      expect(await total(`scamTypeId=${deskType.id}&from=2026-01-15&to=2026-01-15`)).toBe(7);
      expect(await total('from=2026-01-16')).toBe(0);

      const page = async (n: number) =>
        (await api.get(`/reports?limit=4&page=${n}&sort=referenceNo`, me).expect(200)).body;
      const pages = [await page(1), await page(2)];
      const numbers = pages.flatMap((p) =>
        p.data.map((r: { referenceNo: string }) => r.referenceNo),
      );
      expect(numbers).toHaveLength(7);
      expect(numbers).toEqual([...new Set(numbers)].sort());
      const found = await api.get(`/reports?search=${shared.indicators[0].value}`, me).expect(200);
      expect(found.body.meta.total).toBe(2);
    });

    it('the activity log shows an officer nothing about reports of colleagues', async () => {
      const theirs = await reportFor(colleague);
      const mine = await reportFor(officer, 1);
      const log = async (user: TestUser, id: string) =>
        (await api.get(`/audit-logs?entityId=${id}`, user).expect(200)).body.meta.total;
      expect(await log(officer, theirs.id)).toBe(0);
      expect(await log(officer, mine.id)).toBeGreaterThan(0);
      expect(await log(head, theirs.id)).toBeGreaterThan(0);
    });
  });
});
