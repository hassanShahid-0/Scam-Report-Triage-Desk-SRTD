/* eslint-disable no-console */
import 'reflect-metadata';
import * as dotenv from 'dotenv';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import { DataSource, EntityManager } from 'typeorm';
import { CaseAction } from '../../actions/action.entity';
import { AuditLog } from '../../audit/audit-log.entity';
import { sanitizeChanges, snapshotChanges } from '../../audit/audit.util';
import { maskIndicators } from '../../audit/mask-text';
import { CaseStatusHistory } from '../../cases/entities/case-status-history.entity';
import { Case } from '../../cases/entities/case.entity';
import {
  ActionStatus,
  AssignmentType,
  AuditAction,
  CaseStatus,
  ReportStatus,
  Role,
} from '../../common/enums';
import { FINAL_REPORT_STATUSES } from '../../common/lifecycle';
import { buildTypeOrmOptions } from '../../config/typeorm.config';
import { IndicatorsService } from '../../indicators/indicators.service';
import { Indicator } from '../../indicators/indicator.entity';
import { levelFor } from '../../indicators/match-scorer';
import { MatchingService } from '../../indicators/matching.service';
import { InternalNote } from '../../notes/internal-note.entity';
import { OfficerLoad, chooseOfficer } from '../../reports/officer-choice';
import { ReportAssignment } from '../../reports/entities/report-assignment.entity';
import { ReportStatusHistory } from '../../reports/entities/report-status-history.entity';
import { Report } from '../../reports/entities/report.entity';
import { ScamType } from '../../scam-types/scam-type.entity';
import { User } from '../../users/user.entity';
import {
  ADMIN,
  CASES,
  HEADS,
  OFFICERS,
  REPORTERS,
  REPORTS,
  RISK_LEVELS,
  SCAM_TYPES,
  SeedCase,
} from './seed-data';
import { seedDemoAdmin, seedStaff } from './seed-staff';

dotenv.config();

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/**
 * Demo data (synthetic).
 *   npm run seed          -> seeds an empty database; if the demo data is already there, only adds
 *                            missing demo departments and staff and changes nothing else
 *   npm run seed:reset    -> wipes ALL data first (admins too), then seeds
 * In production, demo accounts are created only when SEED_DEMO_PASSWORD is set, and a reset is refused.
 * The demo Super Admin has a rule of its own, see seedDemoAdmin().
 */
async function main(): Promise<void> {
  const reset = process.argv.includes('--reset');
  if (process.env.NODE_ENV === 'production') {
    if (reset) throw new Error('A production database is never reset');
    if (!process.env.SEED_DEMO_PASSWORD) {
      console.log('SEED_DEMO_PASSWORD is not set - no demo data is loaded in production.');
      return;
    }
  }
  const dataSource = new DataSource(buildTypeOrmOptions(process.env));
  await dataSource.initialize();
  const password = process.env.SEED_DEMO_PASSWORD || 'Demo@1234';
  const hashDemoPassword = () => bcrypt.hash(password, Number(process.env.BCRYPT_ROUNDS ?? 10));

  try {
    // Skip only when the demo data is already loaded (other users, e.g. from the e2e test, are fine).
    const alreadySeeded = await dataSource
      .getRepository(User)
      .exists({ where: { email: OFFICERS[0].email } });
    if (alreadySeeded && !reset) {
      const hash = await hashDemoPassword();
      const added = await dataSource.transaction(async (m) => {
        const { added: staff } = await seedStaff(m, hash, new Date());
        return (await seedDemoAdmin(m, hash, new Date())) ? [ADMIN.email, ...staff] : staff;
      });
      console.log(
        added.length
          ? `Demo data is already loaded. Added what was missing: ${added.join(', ')}.`
          : 'Demo data is already loaded - skipping seed (use "npm run seed:reset" to start over).',
      );
      return;
    }
    if (reset) {
      console.log('Resetting all data...');
      await dataSource.query(
        `TRUNCATE audit_logs, internal_notes, actions, evidence, report_indicators, indicators, report_assignments,
                  report_status_history, case_status_history, reports, cases, scam_types,
                  department_memberships, departments, users RESTART IDENTITY CASCADE`,
      );
      await dataSource.query(`ALTER SEQUENCE report_ref_seq RESTART WITH 1`);
      await dataSource.query(`ALTER SEQUENCE case_ref_seq RESTART WITH 1`);
    }

    const config = new ConfigService({
      DEFAULT_COUNTRY_CODE: process.env.DEFAULT_COUNTRY_CODE ?? '92',
      MATCH_USE_TRGM: process.env.MATCH_USE_TRGM !== 'false',
    });
    const indicators = new IndicatorsService(config);
    const matching = new MatchingService(dataSource, config);
    await matching.onModuleInit();

    await dataSource.transaction(async (m) => {
      const now = Date.now();
      const hash = await hashDemoPassword();
      const at = (ms: number) => new Date(Math.min(ms, now - 60_000));

      const audit = (
        actor: User | null,
        action: AuditAction,
        entityType: string,
        entityId: string,
        departmentId: string | null,
        summary: string,
        changes: Record<string, unknown> | null,
        when: Date,
      ) =>
        m.getRepository(AuditLog).insert({
          actorId: actor?.id ?? null,
          actorRole: actor?.role ?? 'SYSTEM',
          action,
          entityType,
          entityId,
          departmentId,
          summary: maskIndicators(summary),
          changes: sanitizeChanges(entityType, changes) as never,
          createdAt: when,
        });

      const addNote = async (
        entityType: 'Report' | 'Case',
        owner: { id: string; departmentId: string },
        number: string,
        author: User,
        body: string,
        createdAt: Date,
      ) => {
        const link = entityType === 'Report' ? { reportId: owner.id } : { caseId: owner.id };
        await m.insert(InternalNote, { ...link, authorId: author.id, body, createdAt });
        await audit(
          author,
          AuditAction.UPDATE,
          entityType,
          owner.id,
          owner.departmentId,
          `${author.fullName} added an internal note to ${number}`,
          { officerNotesUpdated: { old: false, new: true } },
          createdAt,
        );
      };

      const reportMoved = (
        reportId: string,
        previousStatus: ReportStatus | null,
        newStatus: ReportStatus,
        by: User,
        reason: string | null,
        createdAt: Date,
      ) =>
        m.insert(ReportStatusHistory, {
          reportId,
          previousStatus,
          newStatus,
          changedById: by.id,
          reason,
          createdAt,
        });
      const caseMoved = (
        caseId: string,
        previousStatus: CaseStatus | null,
        newStatus: CaseStatus,
        by: User,
        createdAt: Date,
      ) =>
        m.insert(CaseStatusHistory, {
          caseId,
          previousStatus,
          newStatus,
          changedById: by.id,
          createdAt,
        });

      // ---------------- departments and users
      const { departments, heads, officers } = await seedStaff(m, hash, at(now - 190 * DAY));
      await seedDemoAdmin(m, hash, at(now - 190 * DAY));
      // The same rule as AutoAssignmentService, applied to the dates of the demo data.
      const loads: OfficerLoad[] = officers.map((o) => ({
        id: o.id,
        fullName: o.fullName,
        workload: 0,
        lastAssignedAt: null,
      }));
      const caseOf = new Map(CASES.flatMap((c) => c.reports.map((key) => [key, c] as const)));
      const reporters: User[] = [];
      for (const [i, r] of REPORTERS.entries()) {
        const joined = at(now - (185 - i * 3) * DAY);
        reporters.push(
          await m.save(
            m.create(User, {
              ...r,
              passwordHash: hash,
              role: Role.REPORTER,
              createdAt: joined,
              updatedAt: joined,
            }),
          ),
        );
      }

      // ---------------- scam types
      const types: ScamType[] = [];
      for (const { department, ...t } of SCAM_TYPES) {
        const type = await m.save(
          m.create(ScamType, {
            ...t,
            departmentId: department === undefined ? null : departments[department].id,
            createdAt: at(now - 189 * DAY),
            updatedAt: at(now - 189 * DAY),
          }),
        );
        types.push(type);
        await audit(
          officers[0],
          AuditAction.CREATE,
          'ScamType',
          type.id,
          null,
          `${officers[0].fullName} created scam type "${type.name}"`,
          snapshotChanges('ScamType', { ...type }),
          at(now - 189 * DAY),
        );
      }

      // ---------------- reports (chronological, so matching sees earlier reports)
      const byKey = new Map<string, Report>();
      const ordered = [...REPORTS].sort((a, b) => b.daysAgo - a.daysAgo);
      for (const [i, def] of ordered.entries()) {
        const created = at(now - def.daysAgo * DAY + (i % 5) * HOUR);
        const incident = new Date(created.getTime() - (1 + (i % 3)) * DAY)
          .toISOString()
          .slice(0, 10);
        const prepared = indicators.prepare(
          def.indicators.map(([type, value]) => ({ type, value })),
        );
        const rows = await indicators.findOrCreate(m, prepared);
        const [{ n }] = await m.query(`SELECT nextval('report_ref_seq') AS n`);
        const reporter = reporters[def.reporter];
        const department = def.department ?? SCAM_TYPES[def.scamType].department ?? 0;
        const departmentId = departments[department].id;
        const report = m.create(Report, {
          referenceNo: `SRD-${created.getFullYear()}-${String(n).padStart(6, '0')}`,
          reporterId: reporter.id,
          scamTypeId: types[def.scamType].id,
          departmentId,
          title: def.title,
          description: def.description,
          incidentDate: incident,
          contactMethod: def.contactMethod,
          amountLost: def.amountLost,
          status: ReportStatus.SUBMITTED,
          createdAt: created,
          updatedAt: created,
        });
        report.indicators = rows;
        await m.save(report);
        await reportMoved(report.id, null, ReportStatus.SUBMITTED, reporter, null, created);
        const match = await matching.applySnapshot(m, report);
        await audit(
          reporter,
          AuditAction.CREATE,
          'Report',
          report.id,
          departmentId,
          `${reporter.fullName} submitted ${report.referenceNo}` +
            (report.flagged
              ? ` (flagged: matches ${match.candidates.length} report(s), score ${match.score})`
              : ''),
          snapshotChanges('Report', {
            ...report,
            indicators: rows.map((r) => `${r.type} ${r.maskedValue}`),
          }),
          created,
        );
        byKey.set(def.key, report);

        // The head gave the reports of a later case to its officer; the system assigned all others.
        const caseDef = caseOf.get(def.key);
        const head = caseDef
          ? heads[HEADS.findIndex((h) => h.departments.includes(department))]
          : null;
        const team = loads.filter((_, k) => OFFICERS[k].departments.includes(department));
        const chosen = caseDef ? loads[caseDef.officer] : chooseOfficer(team);
        if (chosen) {
          const officer = officers.find((o) => o.id === chosen.id) as User;
          const assignedAt = at(created.getTime() + (head ? 4 * HOUR : 1000));
          const assignmentType = head ? AssignmentType.MANUAL : AssignmentType.AUTOMATIC;
          const assignmentReason = head
            ? 'Looks like other reports this officer works on'
            : `Lowest workload in the department (${chosen.workload} active)`;
          chosen.lastAssignedAt = assignedAt;
          const outcome = caseDef?.statusPath.at(-1) ?? def.triage?.status ?? '';
          if (!['RESOLVED', 'CLOSED', 'REJECTED'].includes(outcome)) chosen.workload += 1;
          await m.insert(ReportAssignment, {
            reportId: report.id,
            assignedOfficerId: officer.id,
            departmentId,
            assignedById: head?.id ?? null,
            assignmentType,
            assignmentReason,
            assignedAt,
          });
          await m.update(
            Report,
            { id: report.id },
            { assignedOfficerId: officer.id, assignedAt, staffRouted: !!head },
          );
          await audit(
            head,
            AuditAction.UPDATE,
            'Report',
            report.id,
            departmentId,
            `${head?.fullName ?? 'System'} assigned ${report.referenceNo} to ${officer.fullName}`,
            {
              assignedOfficerId: { old: null, new: officer.id },
              assignmentType: { old: null, new: assignmentType },
              assignmentReason: { old: null, new: assignmentReason },
            },
            assignedAt,
          );
          if (!def.triage) continue;
          const when = at(created.getTime() + 20 * HOUR);
          const steps: ReportStatus[] =
            def.triage.status === 'CLOSED'
              ? [ReportStatus.UNDER_REVIEW, ReportStatus.CLOSED]
              : [def.triage.status as ReportStatus];
          let prev = ReportStatus.SUBMITTED;
          for (const [k, step] of steps.entries()) {
            const reason =
              step === ReportStatus.REJECTED || step === ReportStatus.CLOSED
                ? (def.triage.reason ?? null)
                : null;
            const isLast = k === steps.length - 1;
            const movedAt =
              isLast && def.triage.afterDays
                ? at(created.getTime() + def.triage.afterDays * DAY)
                : at(when.getTime() + k * 6 * HOUR);
            await m.update(
              Report,
              { id: report.id },
              {
                status: step,
                statusReason: reason ?? report.statusReason,
                resolvedAt: FINAL_REPORT_STATUSES.includes(step) ? movedAt : null,
              },
            );
            await reportMoved(report.id, prev, step, officer, reason, movedAt);
            await audit(
              officer,
              AuditAction.UPDATE,
              'Report',
              report.id,
              departmentId,
              `${officer.fullName} moved ${report.referenceNo} from ${prev} to ${step}`,
              {
                status: { old: prev, new: step },
                ...(reason ? { statusReason: { old: null, new: reason } } : {}),
              },
              movedAt,
            );
            prev = step;
          }
          if (def.triage.notes) {
            const notedAt = at(when.getTime() + HOUR);
            await addNote('Report', report, report.referenceNo, officer, def.triage.notes, notedAt);
          }
        }
      }

      // ---------------- cases, links, actions, lifecycle
      const openedDaysAgo = (def: SeedCase) =>
        Math.min(...REPORTS.filter((r) => def.reports.includes(r.key)).map((r) => r.daysAgo));
      for (const def of [...CASES].sort((a, b) => openedDaysAgo(b) - openedDaysAgo(a))) {
        const officer = officers[def.officer];
        const linked = def.reports.map((k) => byKey.get(k) as Report);
        const departmentId = linked[0].departmentId; // a case and its reports share one department
        const last = Math.max(...linked.map((r) => r.createdAt.getTime()));
        let clock = last + 18 * HOUR;
        const tick = (hours: number) => at((clock += hours * HOUR));

        const [{ n }] = await m.query(`SELECT nextval('case_ref_seq') AS n`);
        const created = tick(0);
        const entity = await m.save(
          m.create(Case, {
            caseNumber: `CASE-${created.getFullYear()}-${String(n).padStart(4, '0')}`,
            title: def.title,
            summary: def.summary,
            severity: def.severity,
            status: CaseStatus.OPEN,
            departmentId,
            assignedOfficerId: officer.id,
            createdById: officer.id,
            createdAt: created,
            updatedAt: created,
          }),
        );
        await caseMoved(entity.id, null, CaseStatus.OPEN, officer, created);
        await audit(
          officer,
          AuditAction.CREATE,
          'Case',
          entity.id,
          departmentId,
          `${officer.fullName} opened ${entity.caseNumber} "${entity.title}" (${entity.severity})`,
          snapshotChanges('Case', { ...entity }),
          created,
        );

        for (const report of linked) {
          const current = await m.findOneByOrFail(Report, { id: report.id });
          const when = tick(1);
          await m.update(
            Report,
            { id: report.id },
            { caseId: entity.id, status: ReportStatus.LINKED, suggestedCaseId: null },
          );
          await reportMoved(report.id, current.status, ReportStatus.LINKED, officer, null, when);
          await audit(
            officer,
            AuditAction.UPDATE,
            'Report',
            report.id,
            departmentId,
            `${officer.fullName} linked ${report.referenceNo} to ${entity.caseNumber}`,
            {
              caseId: { old: null, new: entity.id },
              status: { old: current.status, new: ReportStatus.LINKED },
            },
            when,
          );
          await audit(
            officer,
            AuditAction.UPDATE,
            'Case',
            entity.id,
            departmentId,
            `${officer.fullName} added ${report.referenceNo} to ${entity.caseNumber}`,
            { reportId: { old: null, new: report.id } },
            when,
          );
        }

        const pathBeforeActions = def.statusPath.slice(0, 1);
        const pathAfterActions = def.statusPath.slice(1);
        let status = CaseStatus.OPEN;
        const move = async (to: CaseStatus) => {
          const when = tick(def.daysPerStep ? def.daysPerStep * 24 : 10);
          await m.update(
            Case,
            { id: entity.id },
            {
              status: to,
              updatedAt: when,
              ...(to === CaseStatus.RESOLVED && { resolvedAt: when }),
              ...(to === CaseStatus.CLOSED && { closedAt: when }),
            },
          );
          await caseMoved(entity.id, status, to, officer, when);
          await audit(
            officer,
            AuditAction.UPDATE,
            'Case',
            entity.id,
            departmentId,
            `${officer.fullName} moved ${entity.caseNumber} from ${status} to ${to}`,
            { status: { old: status, new: to } },
            when,
          );
          if (to === CaseStatus.CLOSED) {
            for (const report of linked) {
              const reason = `Case ${entity.caseNumber} was closed`;
              await m.update(
                Report,
                { id: report.id },
                { status: ReportStatus.CLOSED, statusReason: reason, resolvedAt: when },
              );
              await reportMoved(
                report.id,
                ReportStatus.LINKED,
                ReportStatus.CLOSED,
                officer,
                reason,
                when,
              );
              await audit(
                officer,
                AuditAction.UPDATE,
                'Report',
                report.id,
                departmentId,
                `System closed ${report.referenceNo} because ${entity.caseNumber} was closed`,
                {
                  status: { old: ReportStatus.LINKED, new: ReportStatus.CLOSED },
                  statusReason: { old: null, new: reason },
                },
                when,
              );
            }
          }
          status = to;
        };
        for (const to of pathBeforeActions) await move(to);
        for (const note of def.notes ?? []) {
          await addNote('Case', entity, entity.caseNumber, officer, note, tick(3));
        }
        for (const a of def.actions) {
          const when = tick(14);
          const action = await m.save(
            m.create(CaseAction, {
              caseId: entity.id,
              type: a.type,
              status: a.status,
              note: a.note,
              visibleToReporter: a.visibleToReporter,
              performedById: officer.id,
              completedAt: a.status === ActionStatus.DONE ? at(when.getTime() + 4 * HOUR) : null,
              createdAt: when,
              updatedAt: when,
            }),
          );
          await audit(
            officer,
            AuditAction.CREATE,
            'CaseAction',
            action.id,
            departmentId,
            `${officer.fullName} added ${action.type} (${action.status}) to ${entity.caseNumber}`,
            snapshotChanges('CaseAction', { ...action }),
            when,
          );
        }
        for (const to of pathAfterActions) await move(to);
      }

      // ---------------- risk levels that an officer chose
      for (const def of RISK_LEVELS) {
        const [built] = indicators.prepare([{ type: def.type, value: def.value }]);
        const indicator = await m.findOneByOrFail(Indicator, {
          type: built.type,
          normalizedValue: built.normalizedValue,
        });
        const officer = officers[def.officer];
        await m.update(Indicator, { id: indicator.id }, { riskLevel: def.riskLevel });
        await audit(
          officer,
          AuditAction.UPDATE,
          'Indicator',
          indicator.id,
          null,
          `${officer.fullName} set the risk of ${indicator.type} ${indicator.maskedValue} to ${def.riskLevel}`,
          { riskLevel: { old: null, new: def.riskLevel } },
          at(now - 6 * DAY),
        );
      }

      // Refresh snapshots of unlinked reports so suggestedCaseId points at the new cases.
      const open = await m.find(Report, {
        where: [{ status: ReportStatus.SUBMITTED }, { status: ReportStatus.UNDER_REVIEW }],
        relations: { indicators: true },
      });
      for (const report of open) await refresh(m, matching, report);
    });

    const counts = await Promise.all(
      [
        'departments',
        'users',
        'scam_types',
        'reports',
        'indicators',
        'cases',
        'actions',
        'audit_logs',
      ].map(async (t) => {
        const [{ c }] = await dataSource.query(`SELECT COUNT(*)::int AS c FROM ${t}`);
        return `${t}=${c}`;
      }),
    );
    console.log(`Seed complete: ${counts.join(', ')}`);
    // Server logs must not contain a password.
    const shown = process.env.NODE_ENV === 'production' ? 'SEED_DEMO_PASSWORD' : `"${password}"`;
    console.log(`Demo accounts (password: ${shown}):`);
    const admin = await dataSource
      .getRepository(User)
      .exists({ where: { email: ADMIN.email, role: Role.ADMIN } });
    console.log(
      `  admin    : ${admin ? ADMIN.email : 'none, create one with "npm run seed:admin"'}`,
    );
    console.log(`  heads    : ${HEADS.map((h) => h.email).join(', ')}`);
    console.log(`  officers : ${OFFICERS.map((o) => o.email).join(', ')}`);
    console.log(`  reporters: ${REPORTERS.map((r) => r.email).join(', ')}`);
  } finally {
    await dataSource.destroy();
  }
}

async function refresh(m: EntityManager, matching: MatchingService, report: Report): Promise<void> {
  const summary = await matching.findMatches(m, report);
  const matchScore = Math.max(report.matchScore, summary.score);
  await m.update(
    Report,
    { id: report.id },
    {
      matchScore,
      matchLevel: levelFor(matchScore),
      flagged: report.flagged || summary.score >= 20,
      suggestedCaseId: summary.suggestedCaseId,
    },
  );
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
