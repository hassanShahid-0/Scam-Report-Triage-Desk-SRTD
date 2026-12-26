import {
  Check,
  Column,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  JoinTable,
  ManyToMany,
  ManyToOne,
  OneToMany,
  Relation,
} from 'typeorm';
import { BaseEntity } from '../../common/base.entity';
import { ContactMethod, MatchLevel, ReportStatus } from '../../common/enums';
import { numericTransformer } from '../../common/utils/money.transformer';
import type { User } from '../../users/user.entity';
import type { ScamType } from '../../scam-types/scam-type.entity';
import type { Indicator } from '../../indicators/indicator.entity';
import type { Case } from '../../cases/entities/case.entity';
import type { Department } from '../../departments/entities/department.entity';
import type { Evidence } from './evidence.entity';

@Entity('reports')
@Check('CHK_reports_amount_lost', '"amountLost" >= 0')
@Check('CHK_reports_match_score', '"matchScore" BETWEEN 0 AND 100')
@Check('CHK_reports_assignment', '("assignedOfficerId" IS NULL) = ("assignedAt" IS NULL)')
@Check('CHK_reports_escalation', '("escalatedAt" IS NULL) = ("escalationReason" IS NULL)')
@Check('CHK_reports_head_review', '("headReviewAt" IS NULL) = ("headReviewReason" IS NULL)')
@Index('IDX_reports_created_at', ['createdAt'])
@Index('IDX_reports_resolved_at', ['resolvedAt'])
@Index('IDX_reports_department_status', ['departmentId', 'status'])
export class Report extends BaseEntity {
  @Index('UQ_reports_reference_no', { unique: true })
  @Column({ length: 20 })
  referenceNo!: string;

  @Index('IDX_reports_reporter_id')
  @Column({ type: 'uuid' })
  reporterId!: string;

  @ManyToOne('User', 'reports', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'reporterId' })
  reporter?: Relation<User>;

  @Index('IDX_reports_scam_type_id')
  @Column({ type: 'uuid' })
  scamTypeId!: string;

  @ManyToOne('ScamType', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'scamTypeId' })
  scamType?: Relation<ScamType>;

  /** Department that handles the report. Officers and heads only see their own departments. */
  @Column({ type: 'uuid' })
  departmentId!: string;

  @ManyToOne('Department', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'departmentId' })
  department?: Relation<Department>;

  /** Current officer; earlier ones are kept in report_assignments. */
  @Index('IDX_reports_assigned_officer_id')
  @Column({ type: 'uuid', nullable: true })
  assignedOfficerId!: string | null;

  @ManyToOne('User', { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'assignedOfficerId' })
  assignedOfficer?: Relation<User> | null;

  @Column({ type: 'timestamptz', nullable: true })
  assignedAt!: Date | null;

  /** A head or admin chose the department or the officer, so the reporter can no longer change it. */
  @Column({ default: false })
  staffRouted!: boolean;

  /** Set together with escalationReason: a head left the decision to an admin. */
  @Column({ type: 'timestamptz', nullable: true })
  escalatedAt!: Date | null;

  /** Internal - never returned to reporters. */
  @Column({ type: 'text', nullable: true })
  escalationReason!: string | null;

  /** Set together with headReviewReason: the officer asked the head of the department for a decision. */
  @Column({ type: 'timestamptz', nullable: true })
  headReviewAt!: Date | null;

  /** Internal - never returned to reporters. */
  @Column({ type: 'text', nullable: true })
  headReviewReason!: string | null;

  @Column({ length: 120 })
  title!: string;

  @Column({ type: 'text' })
  description!: string;

  @Column({ type: 'date' })
  incidentDate!: string;

  @Column({ type: 'enum', enum: ContactMethod, enumName: 'contact_method_enum' })
  contactMethod!: ContactMethod;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0, transformer: numericTransformer })
  amountLost!: number;

  @Index('IDX_reports_status')
  @Column({
    type: 'enum',
    enum: ReportStatus,
    enumName: 'report_status_enum',
    default: ReportStatus.SUBMITTED,
  })
  status!: ReportStatus;

  @Column({ default: false })
  flagged!: boolean;

  @Column({ type: 'int', default: 0 })
  matchScore!: number;

  /** Level of matchScore, stored so it can be filtered and reported on. */
  @Column({
    type: 'enum',
    enum: MatchLevel,
    enumName: 'match_level_enum',
    default: MatchLevel.NONE,
  })
  matchLevel!: MatchLevel;

  @Column({ type: 'uuid', nullable: true })
  suggestedCaseId!: string | null;

  @ManyToOne('Case', { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'suggestedCaseId' })
  suggestedCase?: Relation<Case> | null;

  @Index('IDX_reports_case_id')
  @Column({ type: 'uuid', nullable: true })
  caseId!: string | null;

  @ManyToOne('Case', 'reports', { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'caseId' })
  case?: Relation<Case> | null;

  /** Reason for REJECTED / CLOSED - shown to the reporter. */
  @Column({ type: 'text', nullable: true })
  statusReason!: string | null;

  /** When the report was CLOSED or REJECTED (null while it is open). */
  @Column({ type: 'timestamptz', nullable: true })
  resolvedAt!: Date | null;

  /** Soft delete ("withdrawn"): excluded from lists, counts, dashboards and matching. */
  @DeleteDateColumn({ type: 'timestamptz', nullable: true })
  deletedAt!: Date | null;

  @ManyToMany('Indicator', 'reports')
  @JoinTable({
    name: 'report_indicators',
    joinColumn: { name: 'reportId', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'indicatorId', referencedColumnName: 'id' },
  })
  indicators?: Relation<Indicator[]>;

  @OneToMany('Evidence', 'report')
  evidence?: Relation<Evidence[]>;
}
