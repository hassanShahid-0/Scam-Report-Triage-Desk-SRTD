import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { MembershipRole, Role } from '../common/enums';
import { PasswordService } from '../common/security/password.service';
import { DepartmentScopeService } from '../departments/department-scope.service';
import { User } from '../users/user.entity';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const user = {
    id: 'u1',
    email: 'a@b.test',
    fullName: 'A',
    role: Role.REPORTER,
    tokenVersion: 3,
    isActive: true,
  } as User;
  const department = {
    id: 'd1',
    name: 'General Fraud Desk',
    isDefault: true,
    membershipRole: MembershipRole.OFFICER,
  };
  const users = {
    findById: jest.fn(async () => user),
    findByEmailWithPassword: jest.fn(),
  };
  const scope = { departmentsOf: jest.fn(async () => [department]) };
  const config = new ConfigService({ BCRYPT_ROUNDS: 10, JWT_EXPIRES_IN: '60m' });
  const passwords = new PasswordService(config);
  const service = new AuthService(
    {} as DataSource,
    users as unknown as UsersService,
    passwords,
    scope as unknown as DepartmentScopeService,
    new JwtService({ secret: 'unit-test-secret' }),
    config,
    {} as AuditService,
  );

  beforeEach(() => jest.clearAllMocks());

  it('accepts a token whose version matches the user', async () => {
    await expect(
      service.validatePayload({ sub: 'u1', role: Role.REPORTER, tv: 3 }),
    ).resolves.toMatchObject({ id: 'u1', role: Role.REPORTER, departments: [] });
    expect(scope.departmentsOf).not.toHaveBeenCalled();
  });

  it('takes the role and departments from the database, not from the token', async () => {
    users.findById.mockResolvedValueOnce({ ...user, role: Role.OFFICER } as User);
    await expect(
      service.validatePayload({ sub: 'u1', role: Role.ADMIN, tv: 3 }),
    ).resolves.toMatchObject({ role: Role.OFFICER, departments: [department] });
  });

  it('rejects a token issued before logout (stale tokenVersion)', async () => {
    await expect(
      service.validatePayload({ sub: 'u1', role: Role.REPORTER, tv: 2 }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a token for a deactivated user', async () => {
    users.findById.mockResolvedValueOnce({ ...user, isActive: false } as User);
    await expect(
      service.validatePayload({ sub: 'u1', role: Role.REPORTER, tv: 3 }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('gives the same error for unknown email, wrong password and disabled account', async () => {
    const passwordHash = await passwords.hash('Secret123');
    const attempt = async (found: Partial<User> | null, password: string) => {
      users.findByEmailWithPassword.mockResolvedValueOnce(found);
      return service.login({ email: 'a@b.test', password }).catch((e: Error) => e.message);
    };
    const messages = [
      await attempt(null, 'Secret123'),
      await attempt({ ...user, passwordHash }, 'wrong-pass1'),
      await attempt({ ...user, passwordHash, isActive: false }, 'Secret123'),
    ];
    expect(messages).toEqual(Array(3).fill('Invalid email or password'));
  });
});
