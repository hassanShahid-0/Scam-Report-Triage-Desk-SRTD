import { EntityManager, FindOptionsWhere } from 'typeorm';
import { MembershipRole, Role } from '../../common/enums';
import { DepartmentMembership } from '../../departments/entities/department-membership.entity';
import { Department } from '../../departments/entities/department.entity';
import { User } from '../../users/user.entity';
import { ADMIN, DEPARTMENTS, HEADS, OFFICERS, SeedStaff } from './seed-data';

export interface StaffSeed {
  departments: Department[];
  heads: User[];
  officers: User[];
  /** Names of everything that did not exist yet. */
  added: string[];
}

/**
 * Creates the demo departments, heads and officers that are missing. Existing departments, accounts
 * and memberships are left exactly as they are, so this is safe on a database upgraded from Version 1.
 */
export async function seedStaff(
  m: EntityManager,
  passwordHash: string,
  createdAt: Date,
): Promise<StaffSeed> {
  const added: string[] = [];

  const departments: Department[] = [];
  for (const def of DEPARTMENTS) {
    // The default and the OTHER department may have been renamed, so they are found by their flag.
    let where: FindOptionsWhere<Department> = { name: def.name };
    if (def.isDefault) where = { isDefault: true };
    if (def.isOther) where = { isOther: true };
    let department = await m.findOne(Department, { where });
    if (!department) {
      department = await m.save(m.create(Department, { ...def, createdAt, updatedAt: createdAt }));
      added.push(def.name);
    }
    departments.push(department);
  }

  const ensure = async (person: SeedStaff, role: Role, membershipRole: MembershipRole) => {
    const { departments: indexes, ...account } = person;
    const existing = await m.findOne(User, { where: { email: account.email } });
    if (existing) return existing;
    const user = await m.save(
      m.create(User, { ...account, passwordHash, role, createdAt, updatedAt: createdAt }),
    );
    for (const index of indexes) {
      await m.save(
        m.create(DepartmentMembership, {
          userId: user.id,
          departmentId: departments[index].id,
          membershipRole,
          createdAt,
          updatedAt: createdAt,
        }),
      );
    }
    added.push(account.email);
    return user;
  };

  const heads: User[] = [];
  for (const h of HEADS) heads.push(await ensure(h, Role.HEAD, MembershipRole.HEAD));
  const officers: User[] = [];
  for (const o of OFFICERS) officers.push(await ensure(o, Role.OFFICER, MembershipRole.OFFICER));
  return { departments, heads, officers, added };
}

/**
 * Creates the demo Super Admin, unless there already is an admin. Its password is printed in the README,
 * so a production server gets this account only with SEED_DEMO_ADMIN=true. Only docker-compose.yml sets
 * that, for a demonstration on the own computer.
 */
export async function seedDemoAdmin(
  m: EntityManager,
  passwordHash: string,
  createdAt: Date,
  env: NodeJS.ProcessEnv = process.env,
): Promise<boolean> {
  if (env.NODE_ENV === 'production' && env.SEED_DEMO_ADMIN !== 'true') return false;
  if (await m.exists(User, { where: { role: Role.ADMIN } })) return false;
  const account = { ...ADMIN, passwordHash, role: Role.ADMIN, createdAt, updatedAt: createdAt };
  await m.save(m.create(User, account));
  return true;
}
