import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Relation,
} from 'typeorm';
import type { Case } from '../cases/entities/case.entity';
import type { Report } from '../reports/entities/report.entity';
import type { User } from '../users/user.entity';

/**
 * Investigation note on a report or on a case. Staff only: no reporter endpoint reads this table.
 * Notes are added, never changed or removed, so the record of an investigation stays complete.
 */
@Entity('internal_notes')
@Check('CHK_internal_notes_owner', '("reportId" IS NULL) <> ("caseId" IS NULL)')
@Index('IDX_internal_notes_report', ['reportId', 'createdAt'])
@Index('IDX_internal_notes_case', ['caseId', 'createdAt'])
export class InternalNote {
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_internal_notes' })
  id!: string;

  @Column({ type: 'uuid', nullable: true })
  reportId!: string | null;

  @ManyToOne('Report', { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'reportId', foreignKeyConstraintName: 'FK_internal_notes_report' })
  report?: Relation<Report> | null;

  @Column({ type: 'uuid', nullable: true })
  caseId!: string | null;

  @ManyToOne('Case', { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'caseId', foreignKeyConstraintName: 'FK_internal_notes_case' })
  case?: Relation<Case> | null;

  /** Empty only for notes from before Version 2 whose author is not in the audit log. */
  @Column({ type: 'uuid', nullable: true })
  authorId!: string | null;

  @ManyToOne('User', { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'authorId', foreignKeyConstraintName: 'FK_internal_notes_author' })
  author?: Relation<User> | null;

  @Column({ type: 'text' })
  body!: string;

  @CreateDateColumn({ type: 'timestamptz', default: () => 'clock_timestamp()' })
  createdAt!: Date;
}
