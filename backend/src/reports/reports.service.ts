import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  StreamableFile,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { createReadStream, existsSync } from 'fs';
import { join, resolve } from 'path';
import { Brackets, DataSource, EntityManager, Repository } from 'typeorm';
import { CaseAction } from '../actions/action.entity';
import { AuditLog } from '../audit/audit-log.entity';
import { AuditService, escapeLike } from '../audit/audit.service';
import { diffChanges, snapshotChanges } from '../audit/audit.util';
import { canAccessDepartment, managedDepartmentIds } from '../common/department-scope';
import { PaginatedResult } from '../common/dto/paginated-result';
import { AuditAction, CaseStatus, ReportStatus, Role } from '../common/enums';
import {
  FINAL_REPORT_STATUSES,
  STATUSES_REQUIRING_REASON,
  UNTRIAGED_REPORT_STATUSES,
  canOfficerMoveReport,
} from '../common/lifecycle';
import { limitToReports } from '../common/report-access';
import { isStaff } from '../common/roles';
import { ACTION_LABEL, TimelineEvent, oldestFirst, statusLabel } from '../common/timeline';
import { AuthUser } from '../common/types';
import { parseSort } from '../common/utils/sort.util';
import { DepartmentsService } from '../departments/departments.service';
import { RecordAccessService } from '../departments/record-access.service';
import { Department } from '../departments/entities/department.entity';
import { StatusHistoryService } from '../history/status-history.service';
import { IndicatorsService } from '../indicators/indicators.service';
import { MatchingService } from '../indicators/matching.service';
import { NotesService } from '../notes/notes.service';
import { ScamType } from '../scam-types/scam-type.entity';
import { AutoAssignmentService } from './auto-assignment.service';
import { CreateReportDto } from './dto/create-report.dto';
import { ReportQueryDto } from './dto/report-query.dto';
import { UpdateReportStatusDto } from './dto/update-report-status.dto';
import { UpdateReportDto } from './dto/update-report.dto';
import { Evidence } from './entities/evidence.entity';
import { ReportAssignment } from './entities/report-assignment.entity';
import { Report } from './entities/report.entity';
import {
  removeStoredFile,
  safeFileName,
  storeEvidence,
  validateEvidence,
} from './evidence-storage';
import { lockReport } from './lock-report';
import {
  toIndicatorView,
  toRelatedReport,
  toReportDetail,
  toReportListItem,
} from './report.mapper';

@Injectable()
export class ReportsService {
  private readonly uploadDir: string;
  private readonly maxUploadMb: number;

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Report) private readonly reports: Repository<Report>,
    private readonly indicators: IndicatorsService,
    private readonly matching: MatchingService,
    private readonly departments: DepartmentsService,
    private readonly statusHistory: StatusHistoryService,
    private readonly automatic: AutoAssignmentService,
    private readonly access: RecordAccessService,
    private readonly notes: NotesService,
    private readonly audit: AuditService,
    config: ConfigService,
  ) {
    this.uploadDir = config.get<string>('UPLOAD_DIR', 'uploads');
    this.maxUploadMb = Number(config.get('MAX_UPLOAD_MB', 5));
  }

  // ------------------------------------------------------------------ create
  /**
   * Core workflow step 2-4: validate, normalise indicators, create or reuse
   * indicator rows, send the report to the chosen department (default: that of its scam
   * type), run matching, write the history and audit entries and give the report to the
   * least busy officer - all in ONE transaction, so a failure leaves no partial data.
   */
  async create(dto: CreateReportDto, user: AuthUser) {
    const prepared = this.indicators.prepare(dto.indicators ?? []);

    const id = await this.dataSource.transaction(async (manager) => {
      const scamType = await this.activeScamType(manager, dto.scamTypeId);
      const department = dto.departmentId
        ? await this.departments.activeDepartment(manager, dto.departmentId)
        : await this.departments.departmentForScamType(manager, scamType);
      const referenceNo = await this.nextReferenceNo(manager);
      const indicatorRows = await this.indicators.findOrCreate(manager, prepared);

      const report = manager.create(Report, {
        referenceNo,
        reporterId: user.id,
        scamTypeId: scamType.id,
        departmentId: department.id,
        title: dto.title,
        description: dto.description,
        incidentDate: dto.incidentDate.slice(0, 10),
        contactMethod: dto.contactMethod,
        amountLost: dto.amountLost ?? 0,
        status: ReportStatus.SUBMITTED,
      });
      report.indicators = indicatorRows;
      await manager.save(report);
      await this.statusHistory.reportCreated(manager, report, user.id);

      const match = await this.matching.applySnapshot(manager, report);

      await this.audit.record(manager, {
        actor: user,
        action: AuditAction.CREATE,
        entityType: 'Report',
        entityId: report.id,
        departmentId: report.departmentId,
        summary:
          `${user.fullName} submitted ${referenceNo}` +
          (report.flagged
            ? ` (flagged: matches ${match.candidates.length} report(s), score ${match.score})`
            : ''),
        changes: snapshotChanges('Report', {
          ...report,
          indicators: indicatorRows.map((i) => `${i.type} ${i.maskedValue}`),
        }),
      });
      // Last step, because it locks the officers of the department until the transaction ends.
      await this.automatic.assign(manager, report, department);
      return report.id;
    });

    return this.findOne(id, user);
  }

  // ------------------------------------------------------------------ list
  /** Waiting reports that the user may assign: departments they head, OTHER included. Oldest first. */
  findUnassigned(query: ReportQueryDto, user: AuthUser) {
    return this.findAll(
      { ...query, sort: query.sort ?? 'createdAt', unassigned: true },
      user,
      true,
    );
  }

  async findAll(query: ReportQueryDto, user: AuthUser, managedOnly = false) {
    const staff = isStaff(user.role);
    const qb = this.reports
      .createQueryBuilder('r')
      .leftJoinAndSelect('r.scamType', 'st')
      .leftJoinAndSelect('r.indicators', 'ind')
      .leftJoinAndSelect('r.case', 'c')
      .leftJoin('r.reporter', 'rep')
      .addSelect(['rep.id', 'rep.fullName']);

    if (staff) {
      limitToReports(qb, 'r', user);
      qb.leftJoin('r.department', 'dep')
        .addSelect(['dep.id', 'dep.name', 'dep.isOther'])
        .leftJoin('r.assignedOfficer', 'ao')
        .addSelect(['ao.id', 'ao.fullName']);
    } else {
      qb.andWhere('r.reporterId = :me', { me: user.id });
    }
    if (managedOnly && user.role !== Role.ADMIN)
      qb.andWhere('r.departmentId = ANY(:managed)', { managed: managedDepartmentIds(user) });
    if (query.status?.length) qb.andWhere('r.status IN (:...status)', { status: query.status });
    if (query.scamTypeId)
      qb.andWhere('r.scamTypeId = :scamTypeId', { scamTypeId: query.scamTypeId });
    if (query.from) qb.andWhere('r.incidentDate >= :from', { from: query.from.slice(0, 10) });
    if (query.to) qb.andWhere('r.incidentDate <= :to', { to: query.to.slice(0, 10) });
    if (staff) {
      if (query.flagged !== undefined)
        qb.andWhere('r.flagged = :flagged', { flagged: query.flagged });
      if (query.caseId) qb.andWhere('r.caseId = :caseId', { caseId: query.caseId });
      if (query.unlinked) qb.andWhere('r.caseId IS NULL');
      if (query.departmentId)
        qb.andWhere('r.departmentId = :departmentId', { departmentId: query.departmentId });
      if (query.assignedOfficerId)
        qb.andWhere('r.assignedOfficerId = :officerId', { officerId: query.assignedOfficerId });
      if (query.escalated) qb.andWhere('r.escalatedAt IS NOT NULL');
      if (query.headReview) qb.andWhere('r.headReviewAt IS NOT NULL');
      if (query.unassigned || query.escalated) {
        qb.andWhere('r.assignedOfficerId IS NULL').andWhere('r.status IN (:...untriaged)', {
          untriaged: UNTRIAGED_REPORT_STATUSES,
        });
      }
      if (query.matchLevel)
        qb.andWhere('r.matchLevel = :matchLevel', { matchLevel: query.matchLevel });
    }

    if (query.search?.trim()) {
      const raw = `%${escapeLike(query.search.trim())}%`;
      const normalised = `%${escapeLike(this.indicators.normalizer.normalizeSearchTerm(query.search))}%`;
      qb.andWhere(
        new Brackets((b) => {
          b.where('r.title ILIKE :raw', { raw })
            .orWhere('r.referenceNo ILIKE :raw', { raw })
            .orWhere(
              `EXISTS (SELECT 1 FROM report_indicators ri INNER JOIN indicators si ON si.id = ri."indicatorId"
                 WHERE ri."reportId" = r.id AND (si."normalizedValue" ILIKE :normalised OR si."normalizedValue" ILIKE :raw))`,
              { normalised },
            );
        }),
      );
    }

    const sortable: Record<string, string> = {
      createdAt: 'r.createdAt',
      incidentDate: 'r.incidentDate',
      amountLost: 'r.amountLost',
      referenceNo: 'r.referenceNo',
      title: 'r.title',
      status: 'r.status',
      ...(staff ? { matchScore: 'r.matchScore', assignedAt: 'r.assignedAt' } : {}),
    };
    const [column, order] = parseSort(query.sort, sortable, ['r.createdAt', 'DESC']);
    qb.orderBy(column, order).addOrderBy('r.id', 'DESC');
    qb.skip((query.page - 1) * query.limit).take(query.limit);

    const [rows, total] = await qb.getManyAndCount();
    return new PaginatedResult(
      rows.map((r) => toReportListItem(r, user)),
      total,
      query.page,
      query.limit,
    );
  }

  // ------------------------------------------------------------------ details
  async findOne(id: string, user: AuthUser) {
    const report = await this.reports.findOne({
      where: { id },
      relations: {
        scamType: true,
        indicators: true,
        evidence: { uploadedBy: true },
        case: true,
        suggestedCase: true,
        reporter: true,
        department: true,
        assignedOfficer: true,
      },
    });
    if (!report) throw new NotFoundException('Report not found');
    await this.assertCanView(report, user);
    const [timeline, latestNote] = await Promise.all([
      this.buildTimeline(report, user),
      isStaff(user.role) ? this.notes.latestOfReport(id) : null,
    ]);
    return toReportDetail(report, user, timeline, latestNote);
  }

  async timeline(id: string, user: AuthUser): Promise<TimelineEvent[]> {
    const report = await this.reports.findOne({ where: { id } });
    if (!report) throw new NotFoundException('Report not found');
    await this.assertCanView(report, user);
    return this.buildTimeline(report, user);
  }

  // ------------------------------------------------------------------ reporter edit
  async update(id: string, dto: UpdateReportDto, user: AuthUser) {
    const prepared =
      dto.indicators !== undefined ? this.indicators.prepare(dto.indicators ?? []) : null;

    await this.dataSource.transaction(async (manager) => {
      const report = await lockReport(manager, id);
      if (report.reporterId !== user.id)
        throw new ForbiddenException('You can only edit your own reports');
      if (report.status !== ReportStatus.SUBMITTED) {
        throw new ConflictException('A report can only be edited while it is SUBMITTED');
      }
      report.indicators = await this.indicators.ofReport(manager, id);

      const before = {
        ...report,
        indicators: report.indicators.map((i) => `${i.type} ${i.maskedValue}`).sort(),
      };
      const newDepartment = await this.departmentAfterEdit(manager, report, dto);
      if (newDepartment) {
        await this.automatic.release(manager, report.id);
        report.departmentId = newDepartment.id;
        report.assignedOfficerId = null;
        report.assignedAt = null;
      }
      if (dto.title !== undefined) report.title = dto.title;
      if (dto.description !== undefined) report.description = dto.description;
      if (dto.scamTypeId !== undefined) report.scamTypeId = dto.scamTypeId;
      if (dto.incidentDate !== undefined) report.incidentDate = dto.incidentDate.slice(0, 10);
      if (dto.contactMethod !== undefined) report.contactMethod = dto.contactMethod;
      if (dto.amountLost !== undefined) report.amountLost = dto.amountLost ?? 0;
      if (prepared) report.indicators = await this.indicators.findOrCreate(manager, prepared);

      await manager.save(report);
      await this.matching.applySnapshot(manager, report);

      const changes = diffChanges('Report', before, {
        ...report,
        indicators: report.indicators.map((i) => `${i.type} ${i.maskedValue}`).sort(),
      });
      if (Object.keys(changes).length) {
        await this.audit.record(manager, {
          actor: user,
          action: AuditAction.UPDATE,
          entityType: 'Report',
          entityId: report.id,
          departmentId: before.departmentId,
          summary: `${user.fullName} edited ${report.referenceNo} (${Object.keys(changes).join(', ')})`,
          changes,
        });
      }
      if (newDepartment) await this.automatic.assign(manager, report, newDepartment);
    });
    return this.findOne(id, user);
  }

  // ------------------------------------------------------------------ officer triage
  async updateStatus(id: string, dto: UpdateReportStatusDto, user: AuthUser) {
    await this.dataSource.transaction(async (manager) => {
      const report = await lockReport(manager, id);
      await this.assertCanView(report, user, manager);
      const before = { ...report };
      const statusChange = dto.status !== undefined && dto.status !== report.status;

      if (!statusChange && !dto.officerNotes && dto.statusReason === undefined) {
        throw new BadRequestException(['Provide a new status, a statusReason or officerNotes']);
      }

      if (statusChange) {
        const to = dto.status as ReportStatus;
        if (to === ReportStatus.LINKED) {
          throw new ConflictException(
            'Reports become LINKED by linking them to a case (POST /cases/:id/reports)',
          );
        }
        if (!canOfficerMoveReport(report.status, to)) {
          throw new ConflictException(`Invalid status transition ${report.status} -> ${to}`);
        }
        if (STATUSES_REQUIRING_REASON.includes(to) && !dto.statusReason) {
          throw new BadRequestException([
            `statusReason: A reason is required to mark a report ${to}`,
          ]);
        }
      }
      if (dto.statusReason !== undefined) report.statusReason = dto.statusReason;

      const to = statusChange ? (dto.status as ReportStatus) : report.status;
      await this.statusHistory.moveReport(manager, report, to, user.id, dto.statusReason);
      const changes = diffChanges('Report', before, { ...report });
      if (Object.keys(changes).length) {
        await this.audit.record(manager, {
          actor: user,
          action: AuditAction.UPDATE,
          entityType: 'Report',
          entityId: report.id,
          departmentId: report.departmentId,
          summary: statusChange
            ? `${user.fullName} moved ${report.referenceNo} from ${before.status} to ${report.status}`
            : `${user.fullName} changed the reason shown on ${report.referenceNo}`,
          changes,
        });
      }
      if (dto.officerNotes) {
        await this.notes.saveForReport(manager, report, dto.officerNotes, user);
      }
    });
    return this.findOne(id, user);
  }

  // ------------------------------------------------------------------ withdraw / delete
  async remove(id: string, user: AuthUser): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const report = await lockReport(manager, id);
      if (user.role === Role.REPORTER) {
        if (report.reporterId !== user.id)
          throw new ForbiddenException('You can only withdraw your own reports');
        if (report.status !== ReportStatus.SUBMITTED) {
          throw new ConflictException('A report can only be withdrawn while it is SUBMITTED');
        }
      } else {
        await this.assertCanView(report, user, manager);
        if (report.caseId) {
          throw new ConflictException('Unlink the report from its case before deleting it');
        }
      }
      await manager.softDelete(Report, { id });
      await this.audit.record(manager, {
        actor: user,
        action: AuditAction.DELETE,
        entityType: 'Report',
        entityId: id,
        departmentId: report.departmentId,
        summary:
          user.role === Role.REPORTER
            ? `${user.fullName} withdrew ${report.referenceNo}`
            : `${user.fullName} deleted ${report.referenceNo}`,
        changes: { status: { old: report.status, new: 'WITHDRAWN' } },
      });
    });
  }

  // ------------------------------------------------------------------ evidence
  async addEvidence(id: string, file: Express.Multer.File | undefined, user: AuthUser) {
    const report = await this.reports.findOne({ where: { id } });
    if (!report) throw new NotFoundException('Report not found');
    await this.assertCanAddEvidence(report, user);
    const ext = validateEvidence(file, this.maxUploadMb);
    const upload = file as Express.Multer.File;
    const storedName = await storeEvidence(this.uploadDir, upload.buffer, ext);

    try {
      return await this.dataSource.transaction(async (manager) => {
        // The report can be closed or moved while the file is being stored, so check the locked row.
        const locked = await lockReport(manager, id);
        await this.assertCanAddEvidence(locked, user, manager);
        const evidence = manager.create(Evidence, {
          reportId: id,
          uploadedById: user.id,
          originalName: safeFileName(upload.originalname),
          storedName,
          url: null,
          mimeType: upload.mimetype,
          sizeBytes: upload.size,
        });
        await manager.save(evidence);
        await this.audit.record(manager, {
          actor: user,
          action: AuditAction.CREATE,
          entityType: 'Evidence',
          entityId: evidence.id,
          departmentId: locked.departmentId,
          summary: `${user.fullName} attached evidence "${evidence.originalName}" to ${locked.referenceNo}`,
          changes: snapshotChanges('Evidence', { ...evidence }),
        });
        return {
          id: evidence.id,
          reportId: id,
          originalName: evidence.originalName,
          mimeType: evidence.mimeType,
          sizeBytes: evidence.sizeBytes,
          createdAt: evidence.createdAt,
        };
      });
    } catch (err) {
      await removeStoredFile(this.uploadDir, storedName);
      throw err;
    }
  }

  async downloadEvidence(id: string, evidenceId: string, user: AuthUser): Promise<StreamableFile> {
    const report = await this.reports.findOne({ where: { id } });
    if (!report) throw new NotFoundException('Report not found');
    await this.assertCanView(report, user);
    const evidence = await this.dataSource
      .getRepository(Evidence)
      .findOne({ where: { id: evidenceId, reportId: id } });
    if (!evidence) throw new NotFoundException('Evidence not found');
    const path = join(resolve(this.uploadDir), evidence.storedName);
    if (!existsSync(path)) throw new NotFoundException('Evidence file is no longer available');
    return new StreamableFile(createReadStream(path), {
      type: evidence.mimeType,
      disposition: `inline; filename="${safeFileName(evidence.originalName)}"`,
      length: evidence.sizeBytes,
    });
  }

  // ------------------------------------------------------------------ matches (staff)
  /**
   * Recomputed live, so officers always see current overlaps (Section 5.3). A match is advice:
   * nothing is linked until an officer confirms it. Of a report in another department only the
   * reference number, the department and what is shared are shown.
   */
  async getMatches(id: string, user: AuthUser) {
    const report = await this.reports.findOne({
      where: { id },
      relations: { indicators: true, suggestedCase: true },
    });
    if (!report) throw new NotFoundException('Report not found');
    await this.assertCanView(report, user);
    const summary = await this.matching.findMatches(this.dataSource.manager, report);
    const best = summary.candidates.find(
      (c) => c.report.caseId && c.report.departmentId === report.departmentId,
    );
    return {
      reportId: report.id,
      referenceNo: report.referenceNo,
      snapshotScore: report.matchScore,
      liveScore: summary.score,
      level: summary.level,
      trigramEnabled: this.matching.usesTrigram,
      suggestedCase: best?.report.case
        ? {
            id: best.report.case.id,
            caseNumber: best.report.case.caseNumber,
            title: best.report.case.title,
            status: best.report.case.status,
          }
        : null,
      indicators: (report.indicators ?? []).map((i) => toIndicatorView(i, true)),
      matches: summary.candidates.map((c) => ({
        score: c.score,
        level: c.level,
        reasons: c.reasons,
        descriptionSimilarity: c.descriptionSimilarity,
        sharedIndicators: c.sharedIndicators.map((s) => ({
          id: s.id,
          type: s.type,
          value: s.normalizedValue,
          maskedValue: s.maskedValue,
        })),
        sameScamType: c.report.scamTypeId === report.scamTypeId,
        ...toRelatedReport(c.report, user),
      })),
    };
  }

  /**
   * Read-only look at one match in the same department, also when a colleague works on it: enough to
   * decide whether the reports belong together. The victim, the evidence and the notes stay with the
   * officer of that report.
   */
  async getRelatedReport(id: string, relatedId: string, user: AuthUser) {
    const report = await this.reports.findOne({ where: { id }, relations: { indicators: true } });
    if (!report) throw new NotFoundException('Report not found');
    await this.assertCanView(report, user);
    const { candidates } = await this.matching.findMatches(this.dataSource.manager, report);
    const match = candidates.find((c) => c.report.id === relatedId);
    if (!match) throw new NotFoundException('This report does not match');
    if (!canAccessDepartment(user, match.report.departmentId)) {
      throw new ForbiddenException('This report belongs to a department you are not a member of');
    }
    const shared = new Set(match.sharedIndicators.map((i) => i.id));
    const related = toRelatedReport(match.report, user);
    return {
      ...related,
      score: match.score,
      reasons: match.reasons,
      report: {
        ...related.report,
        description: match.report.description,
        contactMethod: match.report.contactMethod,
        statusReason: match.report.statusReason,
        resolvedAt: match.report.resolvedAt,
        indicators: (match.report.indicators ?? []).map((i) => ({
          ...toIndicatorView(i, related.canOpen || shared.has(i.id)),
          shared: shared.has(i.id),
        })),
      },
    };
  }

  // ------------------------------------------------------------------ helpers
  /** Reporters: own reports. Staff: the rules in common/report-access.ts. */
  private async assertCanView(
    report: Report,
    user: AuthUser,
    manager?: EntityManager,
  ): Promise<void> {
    if (isStaff(user.role)) await this.access.assertReport(user, report, manager);
    else if (report.reporterId !== user.id) {
      throw new ForbiddenException('You can only access your own reports');
    }
  }

  private async assertCanAddEvidence(
    report: Report,
    user: AuthUser,
    manager?: EntityManager,
  ): Promise<void> {
    await this.assertCanView(report, user, manager);
    if (FINAL_REPORT_STATUSES.includes(report.status)) {
      throw new ConflictException(`Evidence cannot be added to a ${report.status} report`);
    }
  }

  private async activeScamType(manager: EntityManager, id: string): Promise<ScamType> {
    const scamType = await manager.findOne(ScamType, { where: { id, isActive: true } });
    if (!scamType) throw new BadRequestException(['scamTypeId: Choose an active scam type']);
    return scamType;
  }

  /**
   * The new department after an edit by the reporter, or null when it stays the same. The reporter
   * can choose another one until a head or admin has decided. Without an explicit choice, a report
   * that was routed by its scam type follows a corrected scam type.
   */
  private async departmentAfterEdit(
    manager: EntityManager,
    report: Report,
    dto: UpdateReportDto,
  ): Promise<Department | null> {
    const typeChanged = !!dto.scamTypeId && dto.scamTypeId !== report.scamTypeId;
    const nextType = typeChanged
      ? await this.activeScamType(manager, dto.scamTypeId as string)
      : null;

    if (dto.departmentId) {
      if (dto.departmentId === report.departmentId) return null;
      if (report.staffRouted) {
        throw new ConflictException(
          'Our staff already chose the department of this report, so it can no longer be changed',
        );
      }
      return this.departments.activeDepartment(manager, dto.departmentId);
    }

    if (!nextType || report.staffRouted) return null;
    const currentType = await manager.findOneByOrFail(ScamType, { id: report.scamTypeId });
    const routed = await this.departments.departmentForScamType(manager, currentType);
    if (report.departmentId !== routed.id) return null;
    const next = await this.departments.departmentForScamType(manager, nextType);
    return next.id === report.departmentId ? null : next;
  }

  /** SRD-2026-000123 from a PostgreSQL sequence: unique even under concurrent inserts. */
  private async nextReferenceNo(manager: EntityManager): Promise<string> {
    const [{ n }] = await manager.query(`SELECT nextval('report_ref_seq') AS n`);
    return `SRD-${new Date().getFullYear()}-${String(n).padStart(6, '0')}`;
  }

  /** Status changes, assignments, edits, case progress and (public) actions, oldest first. */
  private async buildTimeline(report: Report, user: AuthUser): Promise<TimelineEvent[]> {
    const staff = isStaff(user.role);
    // Reporters never see the names of the people who handle their report.
    const who = (person?: { id: string; fullName: string } | null) => {
      if (!person) return 'System';
      if (staff) return person.fullName;
      return person.id === user.id ? 'You' : 'Case officer';
    };
    const [statuses, assignments, edits, caseStatuses, actions] = await Promise.all([
      this.statusHistory.reportHistory(report.id),
      this.dataSource.getRepository(ReportAssignment).find({
        where: { reportId: report.id },
        relations: { assignedOfficer: true, assignedBy: true },
      }),
      this.dataSource.getRepository(AuditLog).find({
        where: { entityType: 'Report', entityId: report.id, action: AuditAction.UPDATE },
        relations: { actor: true },
      }),
      report.caseId ? this.statusHistory.caseHistory(report.caseId) : [],
      report.caseId
        ? this.dataSource.getRepository(CaseAction).find({
            where: { caseId: report.caseId, ...(staff ? {} : { visibleToReporter: true }) },
            relations: { performedBy: true },
          })
        : [],
    ]);
    const events: TimelineEvent[] = [];

    for (const row of statuses) {
      let title = `Status changed to ${statusLabel(row.newStatus).toLowerCase()}`;
      if (row.newStatus === ReportStatus.SUBMITTED) title = 'Report submitted';
      if (row.newStatus === ReportStatus.LINKED) title = 'Linked to an investigation case';
      if (row.previousStatus === ReportStatus.LINKED && row.newStatus === ReportStatus.UNDER_REVIEW)
        title = 'Unlinked from case, back under review';
      events.push({
        at: row.createdAt,
        kind: 'REPORT',
        title,
        status: row.newStatus,
        detail: row.reason,
        actor: who(row.changedBy),
      });
    }

    for (const a of assignments) {
      events.push({
        at: a.assignedAt,
        kind: 'REPORT',
        title: staff
          ? `Assigned to ${a.assignedOfficer?.fullName ?? 'an officer'}`
          : 'Assigned to a case officer',
        detail: staff ? a.assignmentReason : null,
        actor: who(a.assignedBy),
      });
    }

    // Changes that have no table of their own: edits, notes and moves to another department.
    for (const log of edits) {
      const changes = (log.changes ?? {}) as Record<string, { old: unknown; new: unknown }>;
      if (changes.status || changes.assignmentType) continue;
      const byReporter = log.actorId === report.reporterId;
      const moved = !!changes.departmentId && !byReporter;
      if (!staff && !moved && !byReporter) continue;
      let title = moved ? 'Moved to another department' : 'Report details updated';
      if (changes.officerNotesUpdated) title = 'Internal note added';
      if (changes.escalationReason) title = 'Escalated to the admin';
      if (changes.headReviewReason) {
        title = changes.headReviewReason.new ? 'Head asked for a decision' : 'Answered by the head';
      }
      const escalation = (changes.escalationReason ?? changes.headReviewReason)?.new as
        string | undefined;
      events.push({
        at: log.createdAt,
        kind: 'REPORT',
        title,
        detail: staff ? (escalation ?? (moved ? log.summary : null)) : null,
        actor: who(log.actor),
      });
    }

    for (const row of caseStatuses) {
      events.push({
        at: row.createdAt,
        kind: 'CASE',
        title:
          row.newStatus === CaseStatus.OPEN
            ? 'Case opened'
            : `Case moved to ${statusLabel(row.newStatus).toLowerCase()}`,
        status: row.newStatus,
        actor: who(row.changedBy),
      });
    }

    for (const action of actions) {
      events.push({
        at: action.createdAt,
        kind: 'ACTION',
        title: ACTION_LABEL[action.type],
        detail: action.note,
        status: action.status,
        actor: staff ? (action.performedBy?.fullName ?? null) : 'Case officer',
      });
    }
    return oldestFirst(events);
  }
}
