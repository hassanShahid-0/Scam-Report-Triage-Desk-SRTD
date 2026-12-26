import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Relation,
} from 'typeorm';
import { AssignmentType } from '../../common/enums';
import type { Department } from '../../departments/entities/department.entity';
import type { User } from '../../users/user.entity';
import type { Report } from './report.entity';

/**
 * Who was responsible for a report, and when. Old rows are ended, never changed or deleted.
 * The partial unique index guarantees at most one open assignment per report.
 */
@Entity('report_assignments')
@Check('CHK_report_assignments_period', '"endedAt" IS NULL OR "endedAt" >= "assignedAt"')
@Index('IDX_report_assignments_report', ['reportId', 'assignedAt'])
@Index('UQ_report_assignments_active', ['reportId'], { unique: true, where: '"endedAt" IS NULL' })
export class ReportAssignment {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  reportId!: string;

  @ManyToOne('Report', { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'reportId' })
  report?: Relation<Report>;

  @Index('IDX_report_assignments_officer_id')
  @Column({ type: 'uuid' })
  assignedOfficerId!: string;

  @ManyToOne('User', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'assignedOfficerId' })
  assignedOfficer?: Relation<User>;

  /** Department at the time of the assignment (the report can move later). */
  @Column({ type: 'uuid' })
  departmentId!: string;

  @ManyToOne('Department', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'departmentId' })
  department?: Relation<Department>;

  /** null when the system made the assignment. */
  @Column({ type: 'uuid', nullable: true })
  assignedById!: string | null;

  @ManyToOne('User', { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'assignedById' })
  assignedBy?: Relation<User> | null;

  @Column({ type: 'enum', enum: AssignmentType, enumName: 'assignment_type_enum' })
  assignmentType!: AssignmentType;

  @Column({ type: 'text', nullable: true })
  assignmentReason!: string | null;

  @Column({ type: 'timestamptz', default: () => 'clock_timestamp()' })
  assignedAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  endedAt!: Date | null;
}
