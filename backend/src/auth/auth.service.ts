import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { snapshotChanges } from '../audit/audit.util';
import { AuditAction, Role } from '../common/enums';
import { isDepartmentRole } from '../common/roles';
import { PasswordService } from '../common/security/password.service';
import { AuthUser, JwtPayload, UserDepartment } from '../common/types';
import { DepartmentScopeService } from '../departments/department-scope.service';
import { User } from '../users/user.entity';
import { PublicUser, UsersService } from '../users/users.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ChangePasswordDto, UpdateProfileDto } from './dto/update-profile.dto';

/** The logged-in user as the frontend sees it: public fields plus their departments. */
export interface SessionUser extends PublicUser {
  departments: UserDepartment[];
}

export interface AuthResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: string;
  user: SessionUser;
}

const INVALID_CREDENTIALS = 'Invalid email or password';

@Injectable()
export class AuthService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly scope: DepartmentScopeService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  /** Public self-registration always creates a REPORTER, whatever the request contains. */
  async register(dto: RegisterDto): Promise<AuthResponse> {
    if (await this.users.findByEmail(dto.email)) {
      throw new ConflictException('An account with this email already exists');
    }
    const passwordHash = await this.passwords.hash(dto.password);

    const user = await this.dataSource.transaction(async (manager) => {
      const created = await manager.save(
        manager.create(User, {
          fullName: dto.fullName,
          email: dto.email.toLowerCase(),
          passwordHash,
          role: Role.REPORTER,
        }),
      );
      await this.audit.record(manager, {
        actor: created,
        action: AuditAction.CREATE,
        entityType: 'User',
        entityId: created.id,
        departmentId: null,
        summary: `${created.fullName} registered a reporter account`,
        changes: snapshotChanges('User', { ...created }),
      });
      return created;
    });
    return this.issueToken(user);
  }

  async login(dto: LoginDto): Promise<AuthResponse> {
    const user = await this.users.findByEmailWithPassword(dto.email);
    const passwordOk = await this.passwords.verify(dto.password, user?.passwordHash);
    // Same message and same work for unknown email, wrong password and disabled account.
    if (!user || !user.isActive || !passwordOk) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    return this.issueToken(user);
  }

  /** Logout = bump tokenVersion, which invalidates every token issued before now. */
  async logout(user: AuthUser): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await manager.increment(User, { id: user.id }, 'tokenVersion', 1);
      await this.audit.record(manager, {
        actor: user,
        action: AuditAction.UPDATE,
        entityType: 'User',
        entityId: user.id,
        departmentId: null,
        summary: `${user.fullName} logged out`,
      });
    });
  }

  /**
   * Called by JwtAuthGuard for every protected request. Role, departments and account status come
   * from the database, not from the token, so a change applies to the very next request.
   */
  async validatePayload(payload: JwtPayload): Promise<AuthUser> {
    if (!payload?.sub) throw new UnauthorizedException('Invalid token');
    const user = await this.users.findById(payload.sub);
    if (!user || !user.isActive) throw new UnauthorizedException('Invalid token');
    if (user.tokenVersion !== payload.tv) {
      throw new UnauthorizedException('Token has been revoked, please log in again');
    }
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      tokenVersion: user.tokenVersion,
      departments: await this.departmentsOf(user),
    };
  }

  async me(user: AuthUser): Promise<SessionUser> {
    const entity = await this.users.findById(user.id);
    if (!entity) throw new UnauthorizedException('Invalid token');
    return this.toSessionUser(entity);
  }

  async updateProfile(user: AuthUser, dto: UpdateProfileDto): Promise<SessionUser> {
    const entity = await this.dataSource.transaction(async (manager) => {
      const current = await manager.findOneOrFail(User, { where: { id: user.id } });
      const before = current.fullName;
      if (before === dto.fullName) return current;
      current.fullName = dto.fullName;
      await manager.save(current);
      await this.audit.record(manager, {
        actor: user,
        action: AuditAction.UPDATE,
        entityType: 'User',
        entityId: user.id,
        departmentId: null,
        summary: `${dto.fullName} updated their profile name`,
        changes: { fullName: { old: before, new: dto.fullName } },
      });
      return current;
    });
    return this.toSessionUser(entity);
  }

  /** Changing the password also revokes all existing sessions and returns a fresh token. */
  async changePassword(user: AuthUser, dto: ChangePasswordDto): Promise<AuthResponse> {
    const entity = await this.users.findByIdWithPassword(user.id);
    if (!entity) throw new UnauthorizedException('Invalid token');
    if (!(await this.passwords.verify(dto.currentPassword, entity.passwordHash))) {
      throw new BadRequestException(['currentPassword: Current password is incorrect']);
    }
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException(['newPassword: New password must differ from the current one']);
    }
    entity.passwordHash = await this.passwords.hash(dto.newPassword);
    entity.tokenVersion += 1;

    await this.dataSource.transaction(async (manager) => {
      await manager.save(entity);
      await this.audit.record(manager, {
        actor: user,
        action: AuditAction.UPDATE,
        entityType: 'User',
        entityId: user.id,
        departmentId: null,
        summary: `${entity.fullName} changed their password`,
        changes: { passwordChanged: { old: null, new: true } },
      });
    });
    return this.issueToken(entity);
  }

  private async departmentsOf(user: User): Promise<UserDepartment[]> {
    return isDepartmentRole(user.role) ? this.scope.departmentsOf(user.id) : [];
  }

  private async toSessionUser(user: User): Promise<SessionUser> {
    return { ...UsersService.toPublic(user), departments: await this.departmentsOf(user) };
  }

  private async issueToken(user: User): Promise<AuthResponse> {
    const payload: JwtPayload = { sub: user.id, role: user.role, tv: user.tokenVersion };
    return {
      accessToken: await this.jwt.signAsync(payload),
      tokenType: 'Bearer',
      expiresIn: this.config.get<string>('JWT_EXPIRES_IN', '60m'),
      user: await this.toSessionUser(user),
    };
  }
}
