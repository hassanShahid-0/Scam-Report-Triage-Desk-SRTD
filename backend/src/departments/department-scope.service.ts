import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { ScopedResource } from '../common/decorators/department-scoped.decorator';
import { MembershipRole } from '../common/enums';
import { ReportOwner } from '../common/report-access';
import { UserDepartment } from '../common/types';
import { User } from '../users/user.entity';
import { DepartmentMembership } from './entities/department-membership.entity';
import { Department } from './entities/department.entity';

/** What the guard needs to know about a record. Only reports also depend on their officers. */
export interface RecordOwner extends Partial<ReportOwner> {
  departmentId: string;
}

const OWNER_QUERY: Record<ScopedResource, string> = {
  report: `SELECT r."departmentId", r."assignedOfficerId", c."assignedOfficerId" AS "caseOfficerId"
             FROM reports r LEFT JOIN cases c ON c.id = r."caseId"
            WHERE r.id = $1 AND r."deletedAt" IS NULL`,
  case: `SELECT "departmentId" FROM cases WHERE id = $1`,
  action: `SELECT c."departmentId" FROM actions a JOIN cases c ON c.id = a."caseId" WHERE a.id = $1`,
  department: `SELECT id AS "departmentId" FROM departments WHERE id = $1`,
};

/** Memberships (loaded with their department) as shown to clients: default department first, then by name. */
export function toUserDepartments(memberships: DepartmentMembership[]): UserDepartment[] {
  return memberships
    .map((m) => ({
      id: m.departmentId,
      name: m.department?.name ?? '',
      isDefault: m.department?.isDefault ?? false,
      isOther: m.department?.isOther ?? false,
      membershipRole: m.membershipRole,
    }))
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name));
}

/** Answers "which departments does this user have?" and "which department owns this record?". */
@Injectable()
export class DepartmentScopeService {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Read on every request, so removing somebody from a department takes effect immediately.
   * Whoever heads a department also manages the shared OTHER queue.
   */
  async departmentsOf(userId: string): Promise<UserDepartment[]> {
    const memberships = await this.dataSource.getRepository(DepartmentMembership).find({
      where: { userId, isActive: true, department: { isActive: true } },
      relations: { department: true },
    });
    const departments = toUserDepartments(memberships);
    if (departments.some((d) => d.membershipRole === MembershipRole.HEAD && !d.isOther)) {
      const other = await this.dataSource.getRepository(Department).findOneBy({ isOther: true });
      if (other && !departments.some((d) => d.id === other.id)) {
        const { id, name } = other;
        departments.push({
          id,
          name,
          isDefault: false,
          isOther: true,
          membershipRole: MembershipRole.HEAD,
        });
      }
    }
    return departments;
  }

  /** Department (and officers) of a record, or null when the record does not exist. */
  async ownerOf(resource: ScopedResource, id: string): Promise<RecordOwner | null> {
    const rows: RecordOwner[] = await this.dataSource.query(OWNER_QUERY[resource], [id]);
    return rows[0] ?? null;
  }

  /**
   * Returns the user if they are active in the department, otherwise 400. The shared row lock makes
   * a simultaneous "remove from department" wait, so work is never given to somebody who just left.
   */
  async activeMember(
    manager: EntityManager,
    userId: string,
    departmentId: string,
    field = 'assignedOfficerId',
  ): Promise<User> {
    const membership = await manager
      .getRepository(DepartmentMembership)
      .createQueryBuilder('m')
      .innerJoinAndSelect('m.user', 'u')
      .where('m.userId = :userId AND m.departmentId = :departmentId', { userId, departmentId })
      .andWhere('m.isActive = true AND u.isActive = true')
      .setLock('pessimistic_read', undefined, ['m'])
      .getOne();
    if (!membership?.user) {
      throw new BadRequestException([`${field}: Must be an active officer of this department`]);
    }
    return membership.user;
  }
}
