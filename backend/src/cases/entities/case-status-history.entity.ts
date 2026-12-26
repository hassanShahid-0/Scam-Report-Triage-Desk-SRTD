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
import { CaseStatus } from '../../common/enums';
import type { User } from '../../users/user.entity';
import type { Case } from './case.entity';

/** One row per status change of a case, written in the same transaction as the change. */
@Entity('case_status_history')
@Index('IDX_case_status_history_case', ['caseId', 'createdAt'])
export class CaseStatusHistory {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  caseId!: string;

  @ManyToOne('Case', { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'caseId' })
  case?: Relation<Case>;

  /** null for the first row (case opened). */
  @Column({ type: 'enum', enum: CaseStatus, enumName: 'case_status_enum', nullable: true })
  previousStatus!: CaseStatus | null;

  @Column({ type: 'enum', enum: CaseStatus, enumName: 'case_status_enum' })
  newStatus!: CaseStatus;

  @Column({ type: 'uuid', nullable: true })
  changedById!: string | null;

  @ManyToOne('User', { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'changedById' })
  changedBy?: Relation<User> | null;

  @CreateDateColumn({ type: 'timestamptz', default: () => 'clock_timestamp()' })
  createdAt!: Date;
}
