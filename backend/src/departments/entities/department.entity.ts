import { Check, Column, Entity, Index, OneToMany, Relation } from 'typeorm';
import { BaseEntity } from '../../common/base.entity';
import type { DepartmentMembership } from './department-membership.entity';

/** A team that owns reports and cases. Once something refers to it, it is deactivated instead of deleted. */
@Entity('departments')
@Index('UQ_departments_default', ['isDefault'], { unique: true, where: '"isDefault"' })
@Index('UQ_departments_other', ['isOther'], { unique: true, where: '"isOther"' })
@Check('CHK_departments_default_or_other', 'NOT ("isDefault" AND "isOther")')
export class Department extends BaseEntity {
  @Index('UQ_departments_name', { unique: true })
  @Column({ length: 100 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ default: true })
  isActive!: boolean;

  /** Receives reports whose scam type has no department. A partial unique index allows only one. */
  @Column({ default: false })
  isDefault!: boolean;

  /**
   * The one department for "I do not know who handles this". It has no members: every department
   * head can read its reports and send them to the right team. Nothing here is assigned automatically.
   */
  @Column({ default: false })
  isOther!: boolean;

  @OneToMany('DepartmentMembership', 'department')
  memberships?: Relation<DepartmentMembership[]>;
}
