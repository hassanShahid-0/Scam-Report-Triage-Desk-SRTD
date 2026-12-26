import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { diffChanges, snapshotChanges } from '../audit/audit.util';
import {
  assertDepartmentAccess,
  assertManagesDepartment,
  canAccessDepartment,
  departmentIdsOf,
  managesDepartment,
} from '../common/department-scope';
import { AuditAction, MembershipRole, Role } from '../common/enums';
import {
  FINAL_REPORT_STATUSES,
  OPEN_CASE_STATUSES,
  UNTRIAGED_REPORT_STATUSES,
} from '../common/lifecycle';
import { isDepartmentRole } from '../common/roles';
import { AuthUser } from '../common/types';
import { ScamType } from '../scam-types/scam-type.entity';
import { User } from '../users/user.entity';
import {
  AddMemberDto,
  CreateDepartmentDto,
  UpdateDepartmentDto,
  UpdateMemberDto,
} from './dto/department.dto';
import { DepartmentMembership } from './entities/department-membership.entity';
import { Department } from './entities/department.entity';
import { MembershipService } from './membership.service';
import { openWork } from './open-work';

export interface DepartmentStats {
  members: number;
  officers: number;
  heads: { id: string; fullName: string }[];
  openReports: number;
  unassignedReports: number;
  openCases: number;
}

@Injectable()
export class DepartmentsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly memberships: MembershipService,
    private readonly audit: AuditService,
  ) {}

  // ------------------------------------------------------------------ reading
  /** What reporters may see: the names they can choose from, without any numbers or members. */
  async options() {
    const departments = await this.dataSource
      .getRepository(Department)
      .find({ where: { isActive: true }, order: { isOther: 'ASC', name: 'ASC' } });
    return departments.map(({ id, name, description, isDefault, isOther }) => ({
      id,
      name,
      description,
      isDefault,
      isOther,
    }));
  }

  /**
   * Officers and heads need the names of all active departments (a report can be moved to one),
   * but see numbers only for their own. Admins see everything, including inactive departments.
   */
  async findAll(user: AuthUser) {
    const departments = await this.dataSource.getRepository(Department).find({
      where: user.role === Role.ADMIN ? {} : { isActive: true },
      order: { isOther: 'ASC', isDefault: 'DESC', name: 'ASC' },
    });
    const stats = await this.stats(departmentIdsOf(user));
    return departments.map((d) => ({
      ...this.toView(d),
      canManage: managesDepartment(user, d.id),
      stats: canAccessDepartment(user, d.id) ? (stats.get(d.id) ?? null) : null,
    }));
  }

  async findOne(id: string, user: AuthUser) {
    const department = await this.assertExists(id);
    assertDepartmentAccess(user, id);

    const canManage = managesDepartment(user, id);
    const members = await this.dataSource.getRepository(DepartmentMembership).find({
      where: { departmentId: id },
      relations: { user: true },
      order: { membershipRole: 'DESC', user: { fullName: 'ASC' } },
    });
    return {
      ...this.toView(department),
      canManage,
      stats: (await this.stats([id])).get(id) ?? null,
      members: members
        // Former members are listed only for the people who can bring them back.
        .filter((m) => canManage || (m.isActive && m.user?.isActive))
        .map((m) => this.toMemberView(m)),
    };
  }

  /** 404 or 403 unless the user supervises this department. */
  async assertManaged(id: string, user: AuthUser): Promise<Department> {
    const department = await this.assertExists(id);
    assertManagesDepartment(user, id);
    return department;
  }

  async assertExists(id: string): Promise<Department> {
    const department = await this.dataSource.getRepository(Department).findOne({ where: { id } });
    if (!department) throw new NotFoundException('Department not found');
    return department;
  }

  /**
   * Department that receives a report of this scam type: its own department while that is active,
   * otherwise the default one. The shared lock makes a simultaneous deactivation wait.
   */
  async departmentForScamType(manager: EntityManager, scamType: ScamType): Promise<Department> {
    const lock = { mode: 'pessimistic_read' } as const;
    const own = scamType.departmentId
      ? await manager.findOne(Department, {
          where: { id: scamType.departmentId, isActive: true },
          lock,
        })
      : null;
    return own ?? manager.findOneOrFail(Department, { where: { isDefault: true }, lock });
  }

  /** 400 unless the department exists and is active. */
  async activeDepartment(manager: EntityManager, id: string): Promise<Department> {
    const department = await manager.findOne(Department, {
      where: { id, isActive: true },
      lock: { mode: 'pessimistic_read' },
    });
    if (!department) throw new BadRequestException(['departmentId: Choose an active department']);
    return department;
  }

  // ------------------------------------------------------------------ departments (admin)
  async create(dto: CreateDepartmentDto, admin: AuthUser) {
    return this.dataSource.transaction(async (manager) => {
      await this.assertNameIsFree(manager, dto.name);
      const department = await manager.save(
        manager.create(Department, { name: dto.name, description: dto.description || null }),
      );
      await this.audit.record(manager, {
        actor: admin,
        action: AuditAction.CREATE,
        entityType: 'Department',
        entityId: department.id,
        departmentId: department.id,
        summary: `${admin.fullName} created department "${department.name}"`,
        changes: snapshotChanges('Department', { ...department }),
      });
      return this.toView(department);
    });
  }

  async update(id: string, dto: UpdateDepartmentDto, admin: AuthUser) {
    return this.dataSource.transaction(async (manager) => {
      const department = await manager.findOne(Department, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!department) throw new NotFoundException('Department not found');
      if (dto.name && dto.name.toLowerCase() !== department.name.toLowerCase()) {
        await this.assertNameIsFree(manager, dto.name);
      }
      if (dto.isActive === false && department.isActive) {
        await this.assertCanDeactivate(manager, department);
      }

      const before = { ...department };
      if (dto.name !== undefined) department.name = dto.name;
      if (dto.description !== undefined) department.description = dto.description || null;
      if (dto.isActive !== undefined) department.isActive = dto.isActive;

      const changes = diffChanges('Department', before, { ...department });
      if (Object.keys(changes).length === 0) return this.toView(department);
      await manager.save(department);
      await this.audit.record(manager, {
        actor: admin,
        action: AuditAction.UPDATE,
        entityType: 'Department',
        entityId: id,
        departmentId: id,
        summary: `${admin.fullName} updated department "${department.name}" (${Object.keys(changes).join(', ')})`,
        changes,
      });
      return this.toView(department);
    });
  }

  /**
   * Only for a department that nothing refers to, for example one created by mistake. A department that
   * was used is deactivated instead, so that its reports, cases and history stay complete.
   */
  async remove(id: string, admin: AuthUser): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const department = await manager.findOne(Department, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!department) throw new NotFoundException('Department not found');
      this.assertNotPermanent(department, 'deleted');
      const used = await this.references(manager, id);
      if (used) {
        throw new ConflictException(
          `${department.name} is used by ${used}. Deactivate it instead of deleting it`,
        );
      }
      await manager.delete(Department, { id });
      await this.audit.record(manager, {
        actor: admin,
        action: AuditAction.DELETE,
        entityType: 'Department',
        entityId: id,
        departmentId: id,
        summary: `${admin.fullName} deleted department "${department.name}"`,
        changes: { name: { old: department.name, new: null } },
      });
    });
  }

  // ------------------------------------------------------------------ members
  /** Adds an existing officer or head; this is how one person joins several departments. */
  async addMember(departmentId: string, dto: AddMemberDto, admin: AuthUser) {
    return this.dataSource.transaction(async (manager) => {
      const department = await manager.findOne(Department, {
        where: { id: departmentId },
        lock: { mode: 'pessimistic_read' },
      });
      if (!department) throw new NotFoundException('Department not found');
      if (!department.isActive) throw new ConflictException('This department is not active');
      if (department.isOther) {
        throw new ConflictException('The OTHER department has no members: every head can route it');
      }

      const person = await manager.findOne(User, { where: { id: dto.userId } });
      if (!person) throw new NotFoundException('User not found');
      if (!isDepartmentRole(person.role) || !person.isActive) {
        throw new BadRequestException(['userId: Choose an active officer or head']);
      }
      const membershipRole = dto.membershipRole ?? MembershipRole.OFFICER;
      const member = await manager.existsBy(DepartmentMembership, {
        userId: person.id,
        departmentId,
        isActive: true,
      });
      if (member) {
        throw new ConflictException(`${person.fullName} is already a member of ${department.name}`);
      }
      return this.toMemberView(
        await this.memberships.add(manager, person, department, membershipRole, admin),
      );
    });
  }

  /** Heads can remove and restore officers of the departments they head; admins can change everything. */
  async updateMember(departmentId: string, userId: string, dto: UpdateMemberDto, actor: AuthUser) {
    return this.dataSource.transaction(async (manager) => {
      const department = await manager.findOne(Department, { where: { id: departmentId } });
      if (!department) throw new NotFoundException('Department not found');
      assertManagesDepartment(actor, departmentId);

      const membership = await manager.findOne(DepartmentMembership, {
        where: { userId, departmentId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!membership) throw new NotFoundException('This user is not a member of the department');
      const person = await manager.findOneOrFail(User, { where: { id: userId } });

      const touchesHead = [membership.membershipRole, dto.membershipRole].includes(
        MembershipRole.HEAD,
      );
      if (touchesHead && actor.role !== Role.ADMIN) {
        throw new ForbiddenException('Only an admin can change the heads of a department');
      }
      await this.memberships.change(manager, person, department, membership, dto, actor);
      membership.user = person;
      return this.toMemberView(membership);
    });
  }

  // ------------------------------------------------------------------ rules
  private async assertNameIsFree(manager: EntityManager, name: string): Promise<void> {
    const taken = await manager
      .createQueryBuilder(Department, 'd')
      .where('LOWER(d.name) = LOWER(:name)', { name })
      .getExists();
    if (taken) throw new ConflictException(`A department named "${name}" already exists`);
  }

  private assertNotPermanent(department: Department, what: string): void {
    if (department.isDefault) {
      throw new ConflictException(`The default department cannot be ${what}`);
    }
    if (department.isOther) {
      throw new ConflictException(`The OTHER department cannot be ${what}`);
    }
  }

  private async assertCanDeactivate(manager: EntityManager, department: Department): Promise<void> {
    this.assertNotPermanent(department, 'deactivated');
    const work = await openWork(manager, { departmentId: department.id });
    if (work) {
      throw new ConflictException(
        `${department.name} still has ${work}. Move or finish them first`,
      );
    }
  }

  /** Everything that refers to the department ("3 report(s), 1 scam type(s)"), or null. */
  private async references(manager: EntityManager, id: string): Promise<string | null> {
    const [counts]: Record<string, number>[] = await manager.query(
      `SELECT (SELECT count(*)::int FROM reports WHERE "departmentId" = $1) AS "report(s)",
              (SELECT count(*)::int FROM report_assignments WHERE "departmentId" = $1) AS "assignment(s)",
              (SELECT count(*)::int FROM cases WHERE "departmentId" = $1) AS "case(s)",
              (SELECT count(*)::int FROM scam_types WHERE "departmentId" = $1) AS "scam type(s)",
              (SELECT count(*)::int FROM department_memberships WHERE "departmentId" = $1) AS "current or former member(s)"`,
      [id],
    );
    const used = Object.entries(counts).filter(([, count]) => count > 0);
    return used.length ? used.map(([what, count]) => `${count} ${what}`).join(', ') : null;
  }

  // ------------------------------------------------------------------ helpers
  /** Numbers per department; null = all departments. */
  async stats(ids: string[] | null): Promise<Map<string, DepartmentStats>> {
    const rows: (DepartmentStats & { id: string })[] = await this.dataSource.query(
      `SELECT d.id, COALESCE(m.members, 0) AS members, COALESCE(m.officers, 0) AS officers,
              COALESCE(m.heads, '[]') AS heads,
              COALESCE(r.open, 0) AS "openReports", COALESCE(r.unassigned, 0) AS "unassignedReports",
              COALESCE(c.open, 0) AS "openCases"
         FROM departments d
         LEFT JOIN (SELECT dm."departmentId", COUNT(*)::int AS members,
                           (COUNT(*) FILTER (WHERE dm."membershipRole" = 'OFFICER'))::int AS officers,
                           json_agg(json_build_object('id', u.id, 'fullName', u."fullName") ORDER BY u."fullName")
                             FILTER (WHERE dm."membershipRole" = 'HEAD') AS heads
                      FROM department_memberships dm JOIN users u ON u.id = dm."userId"
                     WHERE dm."isActive" AND u."isActive" GROUP BY 1) m ON m."departmentId" = d.id
         LEFT JOIN (SELECT "departmentId", COUNT(*)::int AS open,
                           (COUNT(*) FILTER (WHERE "assignedOfficerId" IS NULL
                              AND status = ANY($4::report_status_enum[])))::int AS unassigned
                      FROM reports
                     WHERE "deletedAt" IS NULL AND status <> ALL($2::report_status_enum[])
                     GROUP BY 1) r ON r."departmentId" = d.id
         LEFT JOIN (SELECT "departmentId", COUNT(*)::int AS open
                      FROM cases WHERE status = ANY($3::case_status_enum[])
                     GROUP BY 1) c ON c."departmentId" = d.id
        WHERE $1::uuid[] IS NULL OR d.id = ANY($1::uuid[])`,
      [ids, FINAL_REPORT_STATUSES, OPEN_CASE_STATUSES, UNTRIAGED_REPORT_STATUSES],
    );
    return new Map(rows.map(({ id, ...stats }) => [id, stats]));
  }

  private toView(d: Department) {
    return {
      id: d.id,
      name: d.name,
      description: d.description,
      isActive: d.isActive,
      isDefault: d.isDefault,
      isOther: d.isOther,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
    };
  }

  private toMemberView(m: DepartmentMembership) {
    return {
      userId: m.userId,
      fullName: m.user?.fullName ?? null,
      email: m.user?.email ?? null,
      role: m.user?.role ?? null,
      accountActive: m.user?.isActive ?? false,
      membershipRole: m.membershipRole,
      isActive: m.isActive,
      joinedAt: m.createdAt,
    };
  }
}
