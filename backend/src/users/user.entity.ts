import { Column, Entity, Index, OneToMany, Relation } from 'typeorm';
import { BaseEntity } from '../common/base.entity';
import { Role } from '../common/enums';
import type { DepartmentMembership } from '../departments/entities/department-membership.entity';
import type { Report } from '../reports/entities/report.entity';

@Entity('users')
export class User extends BaseEntity {
  @Column({ length: 100 })
  fullName!: string;

  @Index('UQ_users_email', { unique: true })
  @Column({ length: 160 })
  email!: string;

  /** bcrypt hash; select:false so it is never loaded (or returned) unless asked for explicitly. */
  @Column({ select: false })
  passwordHash!: string;

  @Index('IDX_users_role')
  @Column({ type: 'enum', enum: Role, enumName: 'user_role_enum', default: Role.REPORTER })
  role!: Role;

  /** Incremented on logout / password change; tokens carrying an older version are rejected. */
  @Column({ type: 'int', default: 0 })
  tokenVersion!: number;

  @Column({ default: true })
  isActive!: boolean;

  @OneToMany('Report', 'reporter')
  reports?: Relation<Report[]>;

  /** Departments of an officer or head (empty for reporters and admins). */
  @OneToMany('DepartmentMembership', 'user')
  memberships?: Relation<DepartmentMembership[]>;
}
