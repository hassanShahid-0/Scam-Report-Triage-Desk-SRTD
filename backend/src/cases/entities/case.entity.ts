import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany, Relation } from 'typeorm';
import { BaseEntity } from '../../common/base.entity';
import { CaseSeverity, CaseStatus } from '../../common/enums';
import type { Department } from '../../departments/entities/department.entity';
import type { User } from '../../users/user.entity';
import type { Report } from '../../reports/entities/report.entity';
import type { CaseAction } from '../../actions/action.entity';

@Entity('cases')
@Index('IDX_cases_department_status', ['departmentId', 'status'])
@Index('IDX_cases_created_at', ['createdAt'])
@Index('IDX_cases_resolved_at', ['resolvedAt'])
export class Case extends BaseEntity {
  @Index('UQ_cases_case_number', { unique: true })
  @Column({ length: 20 })
  caseNumber!: string;

  @Column({ length: 150 })
  title!: string;

  @Column({ type: 'text', nullable: true })
  summary!: string | null;

  @Index('IDX_cases_severity')
  @Column({
    type: 'enum',
    enum: CaseSeverity,
    enumName: 'case_severity_enum',
    default: CaseSeverity.MEDIUM,
  })
  severity!: CaseSeverity;

  @Index('IDX_cases_status')
  @Column({
    type: 'enum',
    enum: CaseStatus,
    enumName: 'case_status_enum',
    default: CaseStatus.OPEN,
  })
  status!: CaseStatus;

  /** Department that owns the case. Every linked report belongs to the same department. */
  @Column({ type: 'uuid' })
  departmentId!: string;

  @ManyToOne('Department', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'departmentId' })
  department?: Relation<Department>;

  @Index('IDX_cases_assigned_officer_id')
  @Column({ type: 'uuid' })
  assignedOfficerId!: string;

  @ManyToOne('User', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'assignedOfficerId' })
  assignedOfficer?: Relation<User>;

  @Column({ type: 'uuid' })
  createdById!: string;

  @ManyToOne('User', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'createdById' })
  createdBy?: Relation<User>;

  /** Last time the case became RESOLVED (cleared when it is reopened). */
  @Column({ type: 'timestamptz', nullable: true })
  resolvedAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  closedAt!: Date | null;

  @OneToMany('Report', 'case')
  reports?: Relation<Report[]>;

  @OneToMany('CaseAction', 'case')
  actions?: Relation<CaseAction[]>;
}
