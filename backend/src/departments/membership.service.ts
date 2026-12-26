import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { diffChanges, snapshotChanges } from '../audit/audit.util';
import { AuditAction, MembershipRole, Role } from '../common/enums';
import { AuthUser } from '../common/types';
import { User } from '../users/user.entity';
import { DepartmentMembership } from './entities/department-membership.entity';
import { Department } from './entities/department.entity';
import { openWork } from './open-work';

/**
 * Who works in which department. Every change goes through here, whether it starts at a department, an
 * officer or a head, so the rules and the audit entries are the same. The callers check permissions.
 */
@Injectable()
export class MembershipService {
  constructor(private readonly audit: AuditService) {}

  /** Adds a person, or brings back a former member with the given role. */
  async add(
    manager: EntityManager,
    person: User,
    department: Department,
    membershipRole: MembershipRole,
    actor: AuthUser,
  ): Promise<DepartmentMembership> {
    this.assertMayHoldRole(person, membershipRole);
    const existing = await manager.findOne(DepartmentMembership, {
      where: { userId: person.id, departmentId: department.id },
      lock: { mode: 'pessimistic_write' },
    });
    if (existing?.isActive && existing.membershipRole === membershipRole) {
      throw new ConflictException(`${person.fullName} is already a member of ${department.name}`);
    }
    const before = existing ? { ...existing } : null;
    const membership = await manager.save(
      manager.create(DepartmentMembership, {
        ...existing,
        userId: person.id,
        departmentId: department.id,
        membershipRole,
        isActive: true,
      }),
    );
    await this.audit.record(manager, {
      actor,
      action: before ? AuditAction.UPDATE : AuditAction.CREATE,
      entityType: 'DepartmentMembership',
      entityId: membership.id,
      departmentId: department.id,
      summary: `${actor.fullName} added ${person.fullName} to ${department.name} as ${membershipRole}`,
      changes: before
        ? diffChanges('DepartmentMembership', before, { ...membership })
        : snapshotChanges('DepartmentMembership', { ...membership }),
    });
    membership.user = person;
    membership.department = department;
    return membership;
  }

  /** Changes the role of a member, removes them or restores them. `membership` is a locked row. */
  async change(
    manager: EntityManager,
    person: User,
    department: Department,
    membership: DepartmentMembership,
    patch: { membershipRole?: MembershipRole; isActive?: boolean },
    actor: AuthUser,
  ): Promise<void> {
    const before = {
      membershipRole: membership.membershipRole,
      isActive: membership.isActive,
    };
    const after = {
      membershipRole: patch.membershipRole ?? before.membershipRole,
      isActive: patch.isActive ?? before.isActive,
    };
    const changes = diffChanges('DepartmentMembership', before, after);
    if (Object.keys(changes).length === 0) return;

    this.assertMayHoldRole(person, after.membershipRole);
    if (before.isActive && !after.isActive) {
      await this.assertNoOpenWork(manager, person, department);
    }
    await manager.update(DepartmentMembership, { id: membership.id }, after);
    Object.assign(membership, after);

    let what = `made ${person.fullName} ${after.membershipRole} in`;
    if (before.isActive !== after.isActive) {
      what = after.isActive ? `restored ${person.fullName} in` : `removed ${person.fullName} from`;
    }
    await this.audit.record(manager, {
      actor,
      action: AuditAction.UPDATE,
      entityType: 'DepartmentMembership',
      entityId: membership.id,
      departmentId: department.id,
      summary: `${actor.fullName} ${what} ${department.name}`,
      changes,
    });
  }

  private assertMayHoldRole(person: User, membershipRole: MembershipRole): void {
    if (membershipRole === MembershipRole.HEAD && person.role !== Role.HEAD) {
      throw new BadRequestException([
        'membershipRole: Only an account created as department head can head a department',
      ]);
    }
  }

  private async assertNoOpenWork(
    manager: EntityManager,
    person: User,
    department: Department,
  ): Promise<void> {
    const work = await openWork(manager, {
      departmentId: department.id,
      assignedOfficerId: person.id,
    });
    if (work) {
      throw new ConflictException(
        `${person.fullName} still has ${work} in ${department.name}. Give them to somebody else first`,
      );
    }
  }
}
