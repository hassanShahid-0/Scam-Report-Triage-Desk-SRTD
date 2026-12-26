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
import { AuditAction } from '../common/enums';
import type { Department } from '../departments/entities/department.entity';
import type { User } from '../users/user.entity';

/** Append-only activity log. No update or delete endpoint exists for this table. */
@Entity('audit_logs')
@Index('IDX_audit_logs_entity', ['entityType', 'entityId'])
@Index('IDX_audit_logs_department', ['departmentId', 'createdAt'])
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index('IDX_audit_logs_actor_id')
  @Column({ type: 'uuid', nullable: true })
  actorId!: string | null;

  @ManyToOne('User', { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'actorId' })
  actor?: Relation<User> | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  actorRole!: string | null;

  @Column({ type: 'enum', enum: AuditAction, enumName: 'audit_action_enum' })
  action!: AuditAction;

  @Column({ length: 40 })
  entityType!: string;

  @Column({ type: 'uuid' })
  entityId!: string;

  /** Department the record belonged to at that moment; null = organisation-wide (accounts, settings). */
  @Column({ type: 'uuid', nullable: true })
  departmentId!: string | null;

  /** Not a foreign key: the log outlives a department that was deleted because nobody used it. */
  @ManyToOne('Department', { nullable: true, createForeignKeyConstraints: false })
  @JoinColumn({ name: 'departmentId' })
  department?: Relation<Department> | null;

  @Column({ type: 'text' })
  summary!: string;

  /** Whitelisted, redacted { field: { old, new } } map. Never contains secrets. */
  @Column({ type: 'jsonb', nullable: true })
  changes!: Record<string, unknown> | null;

  /** The real time, not the start of the transaction, so several entries of one request stay in order. */
  @Index('IDX_audit_logs_created_at')
  @CreateDateColumn({ type: 'timestamptz', default: () => 'clock_timestamp()' })
  createdAt!: Date;
}
