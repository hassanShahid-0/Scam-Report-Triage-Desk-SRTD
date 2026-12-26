import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, Repository } from 'typeorm';
import { escapeLike } from '../audit/audit.service';
import { limitToDepartments, managedDepartmentIds } from '../common/department-scope';
import { PaginatedResult } from '../common/dto/paginated-result';
import { Role } from '../common/enums';
import { AuthUser, UserDepartment } from '../common/types';
import { parseSort } from '../common/utils/sort.util';
import { isWorkloadSql } from '../common/workload';
import { toUserDepartments } from '../departments/department-scope.service';
import { UserQueryDto } from './dto/user.dto';
import { User } from './user.entity';

export interface PublicUser {
  id: string;
  fullName: string;
  email: string;
  role: Role;
  isActive: boolean;
  createdAt: Date;
}

/** A user together with the departments they currently work in. */
export interface StaffUser extends PublicUser {
  departments: UserDepartment[];
}

/** Somebody who can be given a report or case. Only their supervisors see how much work they have. */
export interface AssignableUser extends StaffUser {
  workload?: number;
}

/** Finding accounts. Creating and changing staff accounts: StaffService. */
@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private readonly repo: Repository<User>) {}

  findById(id: string): Promise<User | null> {
    return this.repo.findOne({ where: { id } });
  }

  findByEmail(email: string): Promise<User | null> {
    return this.repo.findOne({ where: { email: email.toLowerCase() } });
  }

  /** Explicitly selects the password hash - the only place it is ever loaded. */
  findByEmailWithPassword(email: string): Promise<User | null> {
    return this.repo
      .createQueryBuilder('u')
      .addSelect('u.passwordHash')
      .where('u.email = :email', { email: email.toLowerCase() })
      .getOne();
  }

  findByIdWithPassword(id: string): Promise<User | null> {
    return this.repo
      .createQueryBuilder('u')
      .addSelect('u.passwordHash')
      .where('u.id = :id', { id })
      .getOne();
  }

  // ------------------------------------------------------------------ lists
  /** People who can be given work: active officers and heads of the departments the user can see. */
  async listOfficers(user: AuthUser, departmentId?: string): Promise<AssignableUser[]> {
    const qb = this.repo
      .createQueryBuilder('u')
      .innerJoinAndSelect('u.memberships', 'm', 'm.isActive = true')
      .innerJoinAndSelect('m.department', 'd', 'd.isActive = true')
      .where('u.isActive = true')
      .orderBy('u.fullName', 'ASC')
      .addOrderBy('d.name', 'ASC');
    limitToDepartments(qb, 'm.departmentId', user);
    if (departmentId) qb.andWhere('m.departmentId = :departmentId', { departmentId });
    const people = (await qb.getMany()).map((u) => UsersService.toStaff(u));

    const headed = managedDepartmentIds(user);
    const supervised = people.filter(
      (p) => user.role === Role.ADMIN || p.departments.some((d) => headed.includes(d.id)),
    );
    const workloads = await this.workloads(supervised.map((p) => p.id));
    return people.map((p) => ({ ...p, workload: workloads.get(p.id) }));
  }

  /** Reports in work per person, over all departments: what automatic assignment compares. */
  private async workloads(userIds: string[]): Promise<Map<string, number>> {
    if (userIds.length === 0) return new Map();
    const rows: { id: string; workload: number }[] = await this.repo.query(
      `SELECT u.id, count(r.id)::int AS workload
         FROM users u
         LEFT JOIN (reports r LEFT JOIN cases c ON c.id = r."caseId")
           ON r."assignedOfficerId" = u.id AND r."deletedAt" IS NULL AND ${isWorkloadSql('r', 'c')}
        WHERE u.id = ANY($1::uuid[])
        GROUP BY u.id`,
      [userIds],
    );
    return new Map(rows.map((r) => [r.id, r.workload]));
  }

  /** Admins see every account; heads see the members of the departments they head. */
  async findAll(query: UserQueryDto, user: AuthUser): Promise<PaginatedResult<StaffUser>> {
    const qb = this.repo
      .createQueryBuilder('u')
      .leftJoinAndSelect('u.memberships', 'm', 'm.isActive = true')
      .leftJoinAndSelect('m.department', 'd');

    const memberOf = `EXISTS (SELECT 1 FROM department_memberships x
                               WHERE x."userId" = u.id AND x."isActive" AND x."departmentId"`;
    if (user.role !== Role.ADMIN) {
      const headed = managedDepartmentIds(user);
      qb.andWhere(`${memberOf} = ANY(:headed))`, { headed });
    }
    if (query.departmentId)
      qb.andWhere(`${memberOf} = :departmentId)`, { departmentId: query.departmentId });
    if (query.role) qb.andWhere('u.role = :role', { role: query.role });
    if (query.isActive !== undefined)
      qb.andWhere('u.isActive = :isActive', { isActive: query.isActive });
    if (query.search?.trim()) {
      const q = `%${escapeLike(query.search.trim())}%`;
      qb.andWhere(
        new Brackets((b) =>
          b.where('u.fullName ILIKE :q', { q }).orWhere('u.email ILIKE :q', { q }),
        ),
      );
    }
    const [column, order] = parseSort(
      query.sort,
      { fullName: 'u.fullName', email: 'u.email', role: 'u.role', createdAt: 'u.createdAt' },
      ['u.createdAt', 'DESC'],
    );
    qb.orderBy(column, order).addOrderBy('u.id', 'DESC');
    qb.skip((query.page - 1) * query.limit).take(query.limit);

    const [rows, total] = await qb.getManyAndCount();
    return new PaginatedResult(
      rows.map((u) => UsersService.toStaff(u)),
      total,
      query.page,
      query.limit,
    );
  }

  // ------------------------------------------------------------------ views
  static toPublic(user: User): PublicUser {
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt,
    };
  }

  static toStaff(user: User): StaffUser {
    return {
      ...UsersService.toPublic(user),
      departments: toUserDepartments(user.memberships ?? []),
    };
  }
}
