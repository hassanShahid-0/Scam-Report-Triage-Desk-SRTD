import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { diffChanges, snapshotChanges } from '../audit/audit.util';
import { assertManagesDepartment, managesDepartment } from '../common/department-scope';
import { AuditAction, MembershipRole, Role } from '../common/enums';
import { PasswordService } from '../common/security/password.service';
import { AuthUser } from '../common/types';
import { DepartmentsService } from '../departments/departments.service';
import { DepartmentMembership } from '../departments/entities/department-membership.entity';
import { Department } from '../departments/entities/department.entity';
import { MembershipService } from '../departments/membership.service';
import { CreateStaffDto, UpdateStaffDto } from './dto/user.dto';
import { User } from './user.entity';
import { PublicUser, StaffUser, UsersService } from './users.service';

export type StaffRole = Role.OFFICER | Role.HEAD;

/** What somebody with this role does in the departments of their account. */
const MEMBERSHIP_OF: Record<StaffRole, MembershipRole> = {
  [Role.OFFICER]: MembershipRole.OFFICER,
  [Role.HEAD]: MembershipRole.HEAD,
};

/**
 * Accounts of officers and heads.
 *  - Heads create officers; only admins create heads. The role never comes from the request.
 *  - A head changes only officers of the departments they head, and only which of THESE departments an
 *    officer works in.
 *  - Name, email, password and status belong to the whole account. A head may change them only while
 *    they head every department of the officer: whoever sets the password can log in as the officer and
 *    would otherwise reach the reports of a department that is not theirs. An admin can always do it.
 */
@Injectable()
export class StaffService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly departments: DepartmentsService,
    private readonly memberships: MembershipService,
    private readonly audit: AuditService,
  ) {}

  // ------------------------------------------------------------------ create
  /** Heads hire officers, but only for departments they head. */
  async createOfficer(dto: CreateStaffDto, head: AuthUser): Promise<StaffUser> {
    dto.departmentIds.forEach((id) => assertManagesDepartment(head, id));
    return this.create(dto, Role.OFFICER, head);
  }

  /** Only an admin reaches this (RolesGuard). */
  createHead(dto: CreateStaffDto, admin: AuthUser): Promise<StaffUser> {
    return this.create(dto, Role.HEAD, admin);
  }

  private async create(dto: CreateStaffDto, role: StaffRole, actor: AuthUser): Promise<StaffUser> {
    await this.assertEmailIsFree(dto.email);
    const passwordHash = await this.passwords.hash(dto.password);

    return this.dataSource.transaction(async (manager) => {
      const departments = await this.activeDepartments(manager, dto.departmentIds);
      const person = await manager.save(
        manager.create(User, { fullName: dto.fullName, email: dto.email, passwordHash, role }),
      );
      await this.audit.record(manager, {
        actor,
        action: AuditAction.CREATE,
        entityType: 'User',
        entityId: person.id,
        departmentId: null,
        summary: `${actor.fullName} created ${role} account for ${person.fullName}`,
        changes: snapshotChanges('User', { ...person }),
      });
      person.memberships = [];
      for (const department of departments) {
        const membership = MEMBERSHIP_OF[role];
        person.memberships.push(
          await this.memberships.add(manager, person, department, membership, actor),
        );
      }
      return UsersService.toStaff(person);
    });
  }

  // ------------------------------------------------------------------ read
  /** One officer or head. 404 for an account with another role, 403 for an officer of other heads. */
  async findOne(id: string, role: StaffRole, viewer: AuthUser) {
    const person = await this.load(this.dataSource.manager, id, role);
    this.assertSees(viewer, person);
    return {
      ...UsersService.toStaff({ ...person, memberships: activeMemberships(person) }),
      /** May the viewer change name, email, password and status? The departments follow other rules. */
      canEditAccount: this.controls(viewer, person),
    };
  }

  /**
   * Whose results are asked for. Officers may ask only about themselves (analyticsFilter() checks it);
   * managers about the officers they see.
   */
  async findOfficerFor(viewer: AuthUser, id: string): Promise<PublicUser> {
    const person = await this.load(this.dataSource.manager, id, Role.OFFICER);
    if (id !== viewer.id) this.assertSees(viewer, person);
    return UsersService.toPublic(person);
  }

  /** A head with the departments they are responsible for, and what is waiting there. */
  async findHead(id: string, admin: AuthUser) {
    const head = await this.findOne(id, Role.HEAD, admin);
    const headed = head.departments.filter((d) => d.membershipRole === MembershipRole.HEAD);
    const stats = await this.departments.stats(headed.map((d) => d.id));
    return {
      ...head,
      responsibilities: headed.map(({ id: departmentId, name, isDefault }) => {
        const { heads = [], ...numbers } = stats.get(departmentId) ?? {};
        return {
          id: departmentId,
          name,
          isDefault,
          ...numbers,
          otherHeads: heads.filter((h) => h.id !== id),
        };
      }),
    };
  }

  // ------------------------------------------------------------------ change
  async update(id: string, role: StaffRole, dto: UpdateStaffDto, actor: AuthUser) {
    // Hashing is slow on purpose, so it happens before anything is locked.
    const passwordHash = dto.password ? await this.passwords.hash(dto.password) : null;
    await this.dataSource.transaction(async (manager) => {
      const person = await this.load(manager, id, role, true);
      this.assertSees(actor, person);
      await this.changeAccount(manager, person, dto, passwordHash, actor);
      if (dto.departmentIds) {
        await this.changeDepartments(manager, person, role, dto.departmentIds, actor);
      }
    });
    return this.findOne(id, role, actor);
  }

  private async changeAccount(
    manager: EntityManager,
    person: User,
    dto: UpdateStaffDto,
    passwordHash: string | null,
    actor: AuthUser,
  ): Promise<void> {
    const before = { fullName: person.fullName, email: person.email };
    const after = { fullName: dto.fullName ?? before.fullName, email: dto.email ?? before.email };
    const changes = diffChanges('User', before, after);
    if (passwordHash) changes.passwordChanged = { old: null, new: true };
    if (Object.keys(changes).length === 0) return;

    this.assertControls(actor, person);
    if (after.email !== before.email) await this.assertEmailIsFree(after.email);
    await manager.update(
      User,
      { id: person.id },
      {
        ...after,
        // A new password ends all sessions, like changing it yourself does.
        ...(passwordHash && { passwordHash, tokenVersion: person.tokenVersion + 1 }),
      },
    );
    Object.assign(person, after);
    await this.audit.record(manager, {
      actor,
      action: AuditAction.UPDATE,
      entityType: 'User',
      entityId: person.id,
      departmentId: null,
      summary: `${actor.fullName} changed the account of ${person.fullName} (${Object.keys(changes).join(', ')})`,
      changes,
    });
  }

  /**
   * `ids` is the complete list for this person. A head decides only about own departments: the ones
   * they do not head stay as they are, and naming one of those is refused.
   */
  private async changeDepartments(
    manager: EntityManager,
    person: User,
    role: StaffRole,
    ids: string[],
    actor: AuthUser,
  ): Promise<void> {
    ids.forEach((id) => assertManagesDepartment(actor, id));
    const chosen = await this.activeDepartments(manager, ids);
    const membershipRole = MEMBERSHIP_OF[role];
    const current = activeMemberships(person).filter(
      (m) => m.membershipRole === membershipRole && managesDepartment(actor, m.departmentId),
    );
    // Join first: somebody who changes departments is never without one.
    for (const department of chosen) {
      if (current.some((m) => m.departmentId === department.id)) continue;
      await this.memberships.add(manager, person, department, membershipRole, actor);
    }
    for (const membership of current) {
      if (ids.includes(membership.departmentId)) continue;
      const department = membership.department as Department;
      await this.memberships.change(
        manager,
        person,
        department,
        membership,
        { isActive: false },
        actor,
      );
    }
  }

  /**
   * Disabling an account always works at once, even when the person has open work, because it may be
   * urgent (stolen password). Their reports and cases stay assigned until a head gives them away.
   * Without a role, any account except the own one (admins only).
   */
  async setStatus(
    id: string,
    isActive: boolean,
    actor: AuthUser,
    role?: StaffRole,
  ): Promise<PublicUser> {
    if (id === actor.id)
      throw new ConflictException('You cannot change the status of your own account');
    return this.dataSource.transaction(async (manager) => {
      const person = await this.load(manager, id, role, true);
      this.assertSees(actor, person);
      this.assertControls(actor, person);
      if (person.isActive === isActive) return UsersService.toPublic(person);

      person.isActive = isActive;
      await manager.update(
        User,
        { id },
        // Old tokens stay invalid after a later re-activation.
        { isActive, ...(!isActive && { tokenVersion: person.tokenVersion + 1 }) },
      );
      await this.audit.record(manager, {
        actor,
        action: AuditAction.UPDATE,
        entityType: 'User',
        entityId: id,
        departmentId: null,
        summary: `${actor.fullName} ${isActive ? 'enabled' : 'disabled'} the account of ${person.fullName}`,
        changes: { isActive: { old: !isActive, new: isActive } },
      });
      return UsersService.toPublic(person);
    });
  }

  // ------------------------------------------------------------------ rules
  /** The account with all its memberships. `/officers/:id` never finds a head, and the other way round. */
  private async load(
    manager: EntityManager,
    id: string,
    role?: StaffRole,
    lock = false,
  ): Promise<User> {
    const person = await manager.findOne(User, {
      where: { id, ...(role && { role }) },
      ...(lock && { lock: { mode: 'pessimistic_write' } }),
    });
    if (!person) {
      const what = role ? { OFFICER: 'Officer', HEAD: 'Department head' }[role] : 'User';
      throw new NotFoundException(`${what} not found`);
    }
    person.memberships = await manager.find(DepartmentMembership, {
      where: { userId: id },
      relations: { department: true },
      // Assigning a report holds these rows too, so nobody gets one while leaving its department.
      ...(lock && { lock: { mode: 'pessimistic_write', tables: ['department_memberships'] } }),
    });
    return person;
  }

  /** Heads know the officers who work, or used to work, in a department they head. */
  private assertSees(viewer: AuthUser, person: User): void {
    const known = person.memberships?.some((m) => managesDepartment(viewer, m.departmentId));
    if (viewer.role !== Role.ADMIN && !known) {
      throw new ForbiddenException('This officer does not work in a department you head');
    }
  }

  private controls(actor: AuthUser, person: User): boolean {
    return activeMemberships(person).every((m) => managesDepartment(actor, m.departmentId));
  }

  private assertControls(actor: AuthUser, person: User): void {
    if (!this.controls(actor, person)) {
      throw new ForbiddenException(
        `${person.fullName} also works in a department you do not head. Ask an admin to change the account`,
      );
    }
  }

  private async assertEmailIsFree(email: string): Promise<void> {
    if (await this.users.findByEmail(email)) {
      throw new ConflictException('An account with this email already exists');
    }
  }

  /** 400 unless all of them exist, are active and can have members. */
  private async activeDepartments(manager: EntityManager, ids: string[]): Promise<Department[]> {
    const departments = await manager.find(Department, {
      where: { id: In(ids), isActive: true, isOther: false },
      order: { name: 'ASC' },
      lock: { mode: 'pessimistic_read' },
    });
    if (departments.length !== ids.length) {
      throw new BadRequestException(['departmentIds: Choose active departments']);
    }
    return departments;
  }
}

/** Memberships that give access now. Somebody in a deactivated department has no access through it. */
function activeMemberships(person: User): DepartmentMembership[] {
  return (person.memberships ?? []).filter((m) => m.isActive && m.department?.isActive);
}
