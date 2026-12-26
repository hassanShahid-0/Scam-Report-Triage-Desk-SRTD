import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Relation,
} from 'typeorm';
import { ReportStatus } from '../../common/enums';
import type { User } from '../../users/user.entity';
import type { Report } from './report.entity';

/** One row per status change of a report, written in the same transaction as the change. */
@Entity('report_status_history')
@Index('IDX_report_status_history_report', ['reportId', 'createdAt'])
export class ReportStatusHistory {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  reportId!: string;

  @ManyToOne('Report', { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'reportId' })
  report?: Relation<Report>;

  /** null for the first row (report submitted). */
  @Column({ type: 'enum', enum: ReportStatus, enumName: 'report_status_enum', nullable: true })
  previousStatus!: ReportStatus | null;

  @Column({ type: 'enum', enum: ReportStatus, enumName: 'report_status_enum' })
  newStatus!: ReportStatus;

  @Column({ type: 'uuid', nullable: true })
  changedById!: string | null;

  @ManyToOne('User', { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'changedById' })
  changedBy?: Relation<User> | null;

  @Column({ type: 'text', nullable: true })
  reason!: string | null;

  /** clock_timestamp() (not now()) keeps rows in order when two transactions wait for one lock. */
  @CreateDateColumn({ type: 'timestamptz', default: () => 'clock_timestamp()' })
  createdAt!: Date;
}
