import { DataSource } from 'typeorm';
import { buildTypeOrmOptions } from '../src/config/typeorm.config';
import { MIGRATIONS } from '../src/database/migrations';
import { DepartmentsAndRoles1798020000000 } from '../src/database/migrations/1798020000000-DepartmentsAndRoles';
import { OtherDepartmentAndRouting1798120000000 } from '../src/database/migrations/1798120000000-OtherDepartmentAndRouting';
import { InvestigationAndIntelligence1798200000000 } from '../src/database/migrations/1798200000000-InvestigationAndIntelligence';
import { ManagementAndAnalytics1798300000000 } from '../src/database/migrations/1798300000000-ManagementAndAnalytics';
import { emptyDatabase } from './support/database';

const V1_TABLES = [
  'users',
  'scam_types',
  'reports',
  'indicators',
  'report_indicators',
  'evidence',
  'cases',
  'actions',
  'audit_logs',
];
type Row = Record<string, unknown>;

/** Upgrades a database that contains Version 1 records, and goes back again. */
describe('Migration from Version 1 to Version 2 (e2e)', () => {
  let db: DataSource;
  let columns: Record<string, string[]>;
  let original: Record<string, Row[]>;
  const id: Record<string, string> = {};

  const connect = (migrations: typeof MIGRATIONS) =>
    new DataSource({ ...buildTypeOrmOptions(process.env), migrations } as never).initialize();

  /** All rows of the Version 1 tables, limited to the Version 1 columns. */
  const read = async () => {
    const result: Record<string, Row[]> = {};
    // Phase 3 moved this column into its own table; the text must still be the same.
    const [{ moved }] = await db.query(`SELECT to_regclass('internal_notes') IS NOT NULL AS moved`);
    const notes = moved
      ? `(SELECT n.body FROM internal_notes n WHERE n."reportId" = "reports".id) AS "officerNotes"`
      : `"officerNotes"`;
    for (const table of V1_TABLES) {
      const list = columns[table]
        .map((c) => (c === 'officerNotes' ? notes : `"${c}"::text`))
        .join(', ');
      result[table] = await db.query(`SELECT ${list} FROM "${table}" ORDER BY 1, 2`);
    }
    return result;
  };

  const insert = async (name: string, table: string, values: Row) => {
    const keys = Object.keys(values);
    const [row] = await db.query(
      `INSERT INTO "${table}" (${keys.map((k) => `"${k}"`).join(', ')})
       VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
      Object.values(values),
    );
    id[name] = row.id;
  };
  const audit = (entityType: string, entity: string, actor: string, at: string, changes: Row) =>
    insert(`audit ${entity} ${at}`, 'audit_logs', {
      actorId: id[actor],
      actorRole: 'OFFICER',
      action:
        'old' in ((changes.status as Row) ?? {}) && !(changes.status as Row).old
          ? 'CREATE'
          : 'UPDATE',
      entityType,
      entityId: id[entity],
      summary: `${entity} changed`,
      changes: JSON.stringify(changes),
      createdAt: at,
    });
  const status = (from: string | null, to: string, reason?: string) => ({
    status: { old: from, new: to },
    ...(reason && { statusReason: { old: null, new: reason } }),
  });

  beforeAll(async () => {
    const v1 = await connect(MIGRATIONS.slice(0, 2));
    await emptyDatabase(v1);
    await v1.runMigrations();
    db = v1;

    for (const [name, role] of [
      ['reporter', 'REPORTER'],
      ['officer', 'OFFICER'],
      ['colleague', 'OFFICER'],
    ]) {
      const account = { fullName: name, email: `${name}@v1.test`, passwordHash: 'x', role };
      await insert(name, 'users', account);
    }
    await insert('type', 'scam_types', { name: 'Old type' });
    const caseRow = (title: string, state: string) => ({
      caseNumber: `CASE-2025-${title}`,
      title,
      status: state,
      assignedOfficerId: id.officer,
      createdById: id.officer,
      updatedAt: '2025-03-01T00:00:00Z',
    });
    await insert('closedCase', 'cases', caseRow('0001', 'CLOSED'));
    await insert('reopenedCase', 'cases', caseRow('0002', 'INVESTIGATING'));
    const report = (n: string, state: string, matchScore: number, extra: Row = {}) => ({
      referenceNo: `SRD-2025-00000${n}`,
      reporterId: id.reporter,
      scamTypeId: id.type,
      title: `Old report ${n}`,
      description: 'Written before the upgrade',
      incidentDate: '2025-01-01',
      contactMethod: 'CALL',
      amountLost: '1234.50',
      status: state,
      matchScore,
      updatedAt: '2025-03-01T00:00:00Z',
      ...extra,
    });
    await insert('open', 'reports', report('1', 'SUBMITTED', 0));
    const officerNotes = 'Called the victim.\nSame number as last week.';
    await insert('rejected', 'reports', report('2', 'REJECTED', 20, { officerNotes }));
    await insert('closed', 'reports', report('3', 'CLOSED', 50, { caseId: id.closedCase }));
    await insert(
      'noTrail',
      'reports',
      report('4', 'CLOSED', 19, { officerNotes: 'Nobody knows who wrote this' }),
    );
    await insert('withdrawn', 'reports', report('5', 'SUBMITTED', 0, { deletedAt: '2025-02-01' }));

    await audit('Report', 'open', 'reporter', '2025-01-02T00:00:00Z', status(null, 'SUBMITTED'));
    await audit(
      'Report',
      'rejected',
      'reporter',
      '2025-01-02T00:00:00Z',
      status(null, 'SUBMITTED'),
    );
    await audit(
      'Report',
      'rejected',
      'officer',
      '2025-01-05T10:00:00Z',
      status('SUBMITTED', 'REJECTED', 'Duplicate'),
    );
    await audit('Report', 'rejected', 'officer', '2025-01-06T00:00:00Z', {
      officerNotesUpdated: { old: false, new: true },
    });
    await audit('Report', 'closed', 'reporter', '2025-01-02T00:00:00Z', status(null, 'SUBMITTED'));
    await audit(
      'Report',
      'closed',
      'officer',
      '2025-01-03T00:00:00Z',
      status('SUBMITTED', 'LINKED'),
    );
    await audit(
      'Report',
      'closed',
      'officer',
      '2025-01-09T00:00:00Z',
      status('LINKED', 'CLOSED', 'Case closed'),
    );
    await audit('Case', 'closedCase', 'officer', '2025-01-03T00:00:00Z', status(null, 'OPEN'));
    await audit(
      'Case',
      'closedCase',
      'officer',
      '2025-01-04T00:00:00Z',
      status('OPEN', 'INVESTIGATING'),
    );
    await audit(
      'Case',
      'closedCase',
      'officer',
      '2025-01-08T00:00:00Z',
      status('INVESTIGATING', 'RESOLVED'),
    );
    await audit(
      'Case',
      'closedCase',
      'officer',
      '2025-01-09T00:00:00Z',
      status('RESOLVED', 'CLOSED'),
    );
    await audit('Case', 'reopenedCase', 'officer', '2025-01-03T00:00:00Z', status(null, 'OPEN'));
    await audit(
      'Case',
      'reopenedCase',
      'officer',
      '2025-01-05T00:00:00Z',
      status('OPEN', 'RESOLVED'),
    );
    await audit(
      'Case',
      'reopenedCase',
      'officer',
      '2025-01-07T00:00:00Z',
      status('RESOLVED', 'INVESTIGATING'),
    );

    columns = {};
    for (const table of V1_TABLES) {
      const rows: { name: string }[] = await db.query(
        `SELECT column_name AS name FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`,
        [table],
      );
      columns[table] = rows.map((r) => r.name);
    }
    original = await read();
    await db.destroy();
    db = await connect(MIGRATIONS);
    await db.runMigrations();
  });

  afterAll(async () => {
    // Leave a clean Version 2 schema for the other test files.
    await emptyDatabase(db);
    await db.runMigrations();
    await db.destroy();
  });

  /** Reverts this migration and all newer ones, however many there are by now. */
  const undoFrom = async (migration: (typeof MIGRATIONS)[number]) => {
    const steps = MIGRATIONS.length - MIGRATIONS.indexOf(migration);
    for (let i = 0; i < steps; i++) await db.undoLastMigration();
  };
  const one = async (sql: string, ...params: unknown[]) => (await db.query(sql, params))[0];
  const history = (table: string, column: string, name: string): Promise<Row[]> =>
    db.query(
      `SELECT "previousStatus"::text AS a, "newStatus"::text AS b, "createdAt" AS at
         FROM ${table} WHERE "${column}" = $1 ORDER BY "createdAt"`,
      [id[name]],
    );

  it('keeps every Version 1 row and value', async () => {
    expect(await read()).toEqual(original);
    expect(original.reports).toHaveLength(5);
  });

  it('puts officers, reports, cases and audit entries into one default department', async () => {
    const departments = await db.query('SELECT * FROM departments ORDER BY "isDefault" DESC');
    expect(departments).toHaveLength(2);
    expect(departments[0]).toMatchObject({ name: 'General Fraud Desk', isDefault: true });
    expect(departments[1]).toMatchObject({ isOther: true, isDefault: false, isActive: true });
    const members: Row[] = await db.query(
      'SELECT "userId", "membershipRole" FROM department_memberships',
    );
    expect(members.map((m) => m.userId).sort()).toEqual([id.officer, id.colleague].sort());
    expect(members.every((m) => m.membershipRole === 'OFFICER')).toBe(true);
    for (const table of ['reports', 'cases', 'audit_logs']) {
      const { n } = await one(
        `SELECT count(*)::int AS n FROM ${table} WHERE "departmentId" IS DISTINCT FROM $1`,
        departments[0].id,
      );
      expect({ table, n }).toEqual({ table, n: 0 });
    }
  });

  it('works out the match level from the score', async () => {
    const rows: Row[] = await db.query('SELECT "matchScore" AS s, "matchLevel" AS l FROM reports');
    const levels = Object.fromEntries(rows.map((r) => [r.s, r.l]));
    expect(levels).toEqual({ 0: 'NONE', 19: 'NONE', 20: 'MEDIUM', 50: 'HIGH' });
  });

  it('rebuilds status history and end dates from the audit log', async () => {
    const steps = async (table: string, column: string, name: string) =>
      (await history(table, column, name)).map((h) => `${h.a} > ${h.b}`);
    const report = (name: string) => steps('report_status_history', 'reportId', name);
    expect(await report('rejected')).toEqual(['null > SUBMITTED', 'SUBMITTED > REJECTED']);
    expect(await report('closed')).toEqual([
      'null > SUBMITTED',
      'SUBMITTED > LINKED',
      'LINKED > CLOSED',
    ]);
    expect(await steps('case_status_history', 'caseId', 'closedCase')).toEqual([
      'null > OPEN',
      'OPEN > INVESTIGATING',
      'INVESTIGATING > RESOLVED',
      'RESOLVED > CLOSED',
    ]);
    const reason = await one(
      `SELECT reason, "changedById" FROM report_status_history WHERE "reportId" = $1 AND "newStatus" = 'REJECTED'`,
      id.rejected,
    );
    expect(reason).toEqual({ reason: 'Duplicate', changedById: id.officer });

    const resolved = async (table: string, name: string) =>
      (await one(`SELECT "resolvedAt" AS at FROM ${table} WHERE id = $1`, id[name])).at;
    expect(await resolved('reports', 'open')).toBeNull();
    expect(await resolved('reports', 'rejected')).toEqual(new Date('2025-01-05T10:00:00Z'));
    expect(await resolved('reports', 'closed')).toEqual(new Date('2025-01-09T00:00:00Z'));
    expect(await resolved('cases', 'closedCase')).toEqual(new Date('2025-01-08T00:00:00Z'));
    expect(await resolved('cases', 'reopenedCase')).toBeNull();
    const { at } = await one('SELECT "closedAt" AS at FROM cases WHERE id = $1', id.closedCase);
    expect(at).toEqual(new Date('2025-01-09T00:00:00Z'));
  });

  it('a record without an audit trail still gets its current status and an end date', async () => {
    const [row, ...more] = await history('report_status_history', 'reportId', 'noTrail');
    expect(more).toHaveLength(0);
    expect(row).toEqual({ a: null, b: 'CLOSED', at: new Date('2025-03-01T00:00:00Z') });
    const { at } = await one('SELECT "resolvedAt" AS at FROM reports WHERE id = $1', id.noTrail);
    expect(at).toEqual(row.at);
  });

  it('the entities match the migrated schema exactly', async () => {
    const { upQueries } = await db.driver.createSchemaBuilder().log();
    expect(upQueries.map((q) => q.query)).toEqual([]);
  });

  it('Phase 3 turns the notes field into notes with author and time, and back again', async () => {
    const all = () =>
      db.query('SELECT "reportId", "authorId", "createdAt" AS at FROM internal_notes ORDER BY 3');
    const expected = [
      { reportId: id.rejected, authorId: id.officer, at: new Date('2025-01-06T00:00:00Z') },
      { reportId: id.noTrail, authorId: null, at: new Date('2025-03-01T00:00:00Z') },
    ];
    expect(await all()).toEqual(expected);

    // Two notes on one report: the old field gets both, oldest first. Notes on cases are lost.
    await db.query(
      `INSERT INTO internal_notes ("reportId", "authorId", body) VALUES ($1, $2, 'Second note')`,
      [id.noTrail, id.officer],
    );
    await db.query(
      `INSERT INTO internal_notes ("caseId", "authorId", body) VALUES ($1, $2, 'About the case')`,
      [id.closedCase, id.officer],
    );
    await undoFrom(InvestigationAndIntelligence1798200000000);
    const { text } = await one(
      'SELECT "officerNotes" AS text FROM reports WHERE id = $1',
      id.noTrail,
    );
    expect(text).toBe('Nobody knows who wrote this\n\nSecond note');
    const first = 'Nobody knows who wrote this';
    await db.query('UPDATE reports SET "officerNotes" = $1 WHERE id = $2', [first, id.noTrail]);
    await db.runMigrations();
    expect(await all()).toEqual(expected);
    await expect(
      db.query(`INSERT INTO internal_notes (body) VALUES ('belongs to nothing')`),
    ).rejects.toThrow(/CHK_internal_notes_owner/);
  });

  it('Phase 2 marks only the reports that a person assigned or moved, and can be reverted', async () => {
    const routed = async () =>
      (await db.query('SELECT id FROM reports WHERE "staffRouted" ORDER BY "referenceNo"')).map(
        (r: Row) => r.id,
      );
    expect(await routed()).toEqual([]);

    await undoFrom(OtherDepartmentAndRouting1798120000000);
    const [{ n }] = await db.query('SELECT count(*)::int AS n FROM departments');
    expect(n).toBe(1); // the unused OTHER department is gone
    await db.query(
      'UPDATE reports SET "assignedOfficerId" = $1, "assignedAt" = now() WHERE id = $2',
      [id.officer, id.open],
    );
    const move = { departmentId: { old: 'a', new: 'b' } };
    await audit('Report', 'withdrawn', 'officer', '2025-02-01T00:00:00Z', move);
    await audit('Report', 'noTrail', 'reporter', '2025-02-02T00:00:00Z', {
      ...move,
      scamTypeId: { old: 'a', new: 'b' }, // the reporter corrected the scam type
    });
    await db.runMigrations();
    expect(await routed()).toEqual([id.open, id.withdrawn]);

    // A used OTHER department survives a revert and is taken up again by the next upgrade.
    const other = 'SELECT id FROM departments WHERE "isOther"';
    const [before] = await db.query(other);
    await db.query('UPDATE reports SET "departmentId" = $1 WHERE id = $2', [before.id, id.noTrail]);
    await undoFrom(OtherDepartmentAndRouting1798120000000);
    await db.runMigrations();
    expect(await db.query(other)).toEqual([before]);
    original = await read();
  });

  it('Phase 4 lets a department go but keeps its log entries, and can be reverted', async () => {
    const [{ id: mistake }] = await db.query(
      `INSERT INTO departments (name) VALUES ('Created by mistake') RETURNING id`,
    );
    const entry = {
      actorId: id.officer,
      actorRole: 'ADMIN',
      action: 'CREATE',
      entityType: 'Department',
      entityId: mistake,
      departmentId: mistake,
      summary: 'created and deleted',
      changes: '{}',
    };
    await insert('mistake', 'audit_logs', entry);
    const log = (): Promise<Row[]> => db.query('SELECT * FROM audit_logs ORDER BY id');
    const before = await log();

    await db.query('DELETE FROM departments WHERE id = $1', [mistake]);
    expect(await log()).toEqual(before);

    // The old foreign key needs existing departments; everything else in the log stays as it was.
    await undoFrom(ManagementAndAnalytics1798300000000);
    expect(await log()).toEqual(
      before.map((row) => (row.id === id.mistake ? { ...row, departmentId: null } : row)),
    );
    await expect(
      db.query(`UPDATE audit_logs SET summary = 'changed' WHERE id = $1`, [id.mistake]),
    ).rejects.toThrow(/append-only/);

    await db.runMigrations();
    original = await read();
  });

  it('reverting restores Version 1 and gives nobody extra access', async () => {
    await insert('head', 'users', {
      fullName: 'H',
      email: 'h@v2.test',
      passwordHash: 'x',
      role: 'HEAD',
    });
    await insert('admin', 'users', {
      fullName: 'A',
      email: 'a@v2.test',
      passwordHash: 'x',
      role: 'ADMIN',
    });
    await undoFrom(DepartmentsAndRoles1798020000000);

    const rows: Row[] = await db.query(
      `SELECT role::text, "isActive", "tokenVersion" FROM users WHERE email LIKE '%@v2.test'`,
    );
    expect(rows).toEqual([
      { role: 'OFFICER', isActive: false, tokenVersion: 1 },
      { role: 'OFFICER', isActive: false, tokenVersion: 1 },
    ]);
    await db.query(`DELETE FROM users WHERE email LIKE '%@v2.test'`);
    expect(await read()).toEqual(original);

    // And forward again: the upgrade can be repeated.
    await db.runMigrations();
    expect(await read()).toEqual(original);
  });
});
