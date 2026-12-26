import { Column, Entity, Index, JoinColumn, ManyToOne, Relation, Unique } from 'typeorm';
import { BaseEntity } from '../../common/base.entity';
import { MembershipRole } from '../../common/enums';
import type { User } from '../../users/user.entity';
import type { Department } from './department.entity';

/** Puts an officer or head in a department. One user can belong to several departments. */
@Entity('department_memberships')
@Unique('UQ_department_memberships_user_department', ['userId', 'departmentId'])
export class DepartmentMembership extends BaseEntity {
  @Column({ type: 'uuid' })
  userId!: string;

  @ManyToOne('User', 'memberships', { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user?: Relation<User>;

  @Index('IDX_department_memberships_department_id')
  @Column({ type: 'uuid' })
  departmentId!: string;

  @ManyToOne('Department', 'memberships', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'departmentId' })
  department?: Relation<Department>;

  @Column({ type: 'enum', enum: MembershipRole, enumName: 'membership_role_enum' })
  membershipRole!: MembershipRole;

  /** false = access removed; the row stays so the history is not lost. */
  @Column({ default: true })
  isActive!: boolean;
}
