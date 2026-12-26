import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { AuditLog } from '../../src/audit/audit-log.entity';
import { MembershipRole, RiskLevel, Role } from '../../src/common/enums';
import { DepartmentMembership } from '../../src/departments/entities/department-membership.entity';
import { Department } from '../../src/departments/entities/department.entity';
import { Report } from '../../src/reports/entities/report.entity';
import { ScamType } from '../../src/scam-types/scam-type.entity';
import { User } from '../../src/users/user.entity';
import { testDatabaseName } from './database';

export const PASSWORD = 'Correct-horse-9';

export interface TestUser {
  id: string;
  fullName: string;
  email: string;
  token: string;
}

type Method = 'get' | 'post' | 'patch' | 'delete';
let counter = 0;
/** Letters only: a mix with digits can look like an account number, which the audit log masks. */
const unique = () =>
  `${Date.now()}${process.pid}${counter++}`.replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)]);

/** The real application on the test database, plus shortcuts to create data and send requests. */
export class TestApi {
  private constructor(
    readonly app: INestApplication<App>,
    readonly db: DataSource,
  ) {}

  static async start(): Promise<TestApi> {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = moduleRef.createNestApplication<INestApplication<App>>();
    configureApp(app);
    await app.init();
    const db = app.get(DataSource);
    if (db.options.database !== testDatabaseName()) throw new Error('Not the test database');
    return new TestApi(app, db);
  }

  stop(): Promise<void> {
    return this.app.close();
  }

  /** Forgets earlier requests, for test files that send more reports than one person may per minute. */
  resetRateLimits(): void {
    // The library has no public method for this. Every record is "idle" at the end of time.
    const storage = this.app.get<{ evictIdleRecords(now: number): void }>(ThrottlerStorage, {
      strict: false,
    });
    storage.evictIdleRecords(Infinity);
  }

  /** `as` is a user from user(), a raw token, or nothing for an anonymous request. */
  send(method: Method, path: string, as?: TestUser | string, body?: object): request.Test {
    const req = request(this.app.getHttpServer())[method](`/api${path}`);
    if (as) req.set('Authorization', `Bearer ${typeof as === 'string' ? as : as.token}`);
    return body ? req.send(body) : req;
  }

  get(path: string, as?: TestUser | string) {
    return this.send('get', path, as);
  }
  post(path: string, as?: TestUser | string, body: object = {}) {
    return this.send('post', path, as, body);
  }
  patch(path: string, as?: TestUser | string, body: object = {}) {
    return this.send('patch', path, as, body);
  }
  delete(path: string, as?: TestUser | string) {
    return this.send('delete', path, as);
  }

  // ------------------------------------------------------------------ data
  /** Creates an account directly in the database, the way the seed scripts do. */
  async user(
    role: Role,
    departments: Department[] = [],
    membershipRole = role === Role.HEAD ? MembershipRole.HEAD : MembershipRole.OFFICER,
  ): Promise<TestUser> {
    const id = unique();
    const user = await this.db.getRepository(User).save({
      fullName: `${role} ${id}`,
      email: `${role.toLowerCase()}-${id}@srtd.test`,
      passwordHash: await bcrypt.hash(PASSWORD, 4), // low cost: test data only
      role,
    });
    for (const department of departments) await this.join(user.id, department, membershipRole);
    return { id: user.id, fullName: user.fullName, email: user.email, token: this.sign(user) };
  }

  join(userId: string, department: Department, membershipRole = MembershipRole.OFFICER) {
    return this.db
      .getRepository(DepartmentMembership)
      .save({ userId, departmentId: department.id, membershipRole });
  }

  sign(user: Pick<User, 'id' | 'role'> & { tokenVersion?: number }): string {
    const jwt = this.app.get(JwtService, { strict: false });
    return jwt.sign({ sub: user.id, role: user.role, tv: user.tokenVersion ?? 0 });
  }

  department(): Promise<Department> {
    return this.db.getRepository(Department).save({ name: `Department ${unique()}` });
  }

  defaultDepartment(): Promise<Department> {
    return this.db.getRepository(Department).findOneByOrFail({ isDefault: true });
  }

  otherDepartment(): Promise<Department> {
    return this.db.getRepository(Department).findOneByOrFail({ isOther: true });
  }

  /** A scam type whose reports go to the given department (default department when omitted). */
  scamType(department?: Department): Promise<ScamType> {
    return this.db.getRepository(ScamType).save({
      name: `Scam type ${unique()}`,
      riskLevel: RiskLevel.LOW,
      departmentId: department?.id ?? null,
    });
  }

  reportBody(scamType: ScamType, extra: object = {}) {
    return {
      title: `Report ${unique()}`,
      description: 'A synthetic report that was written by an automated test.',
      scamTypeId: scamType.id,
      incidentDate: '2026-01-15',
      contactMethod: 'CALL',
      ...extra,
    };
  }

  /** Submits a report through the API and returns the response body. */
  async report(reporter: TestUser, scamType: ScamType, extra: object = {}) {
    const res = await this.post('/reports', reporter, this.reportBody(scamType, extra)).expect(201);
    return res.body;
  }

  /**
   * A report that waits for a head: it arrives while its new department has no officers yet. The
   * officers join afterwards, so the head can choose between them.
   */
  async waitingReport(reporter: TestUser, extra: object = {}) {
    const department = await this.department();
    const type = await this.scamType(department);
    const head = await this.user(Role.HEAD, [department]);
    const { id } = await this.report(reporter, type, extra);
    const officer = await this.user(Role.OFFICER, [department]);
    const colleague = await this.user(Role.OFFICER, [department]);
    return { id, department, type, head, officer, colleague };
  }

  private admin?: TestUser;
  /** Makes this officer the one who works on the report, whoever the automatic assignment chose. */
  async giveTo(officer: TestUser, reportId: string): Promise<void> {
    const report = await this.db.getRepository(Report).findOneByOrFail({ id: reportId });
    if (report.assignedOfficerId === officer.id) return;
    this.admin ??= await this.user(Role.ADMIN);
    const body = { assignedOfficerId: officer.id, reason: 'Arranged by a test' };
    await this.patch(`/reports/${reportId}/assign`, this.admin, body).expect(200);
  }

  async case(officer: TestUser, extra: object = {}) {
    const body = { title: `Case ${unique()}`, severity: 'LOW', ...extra };
    return (await this.post('/cases', officer, body).expect(201)).body;
  }

  /** Audit entries of one record, oldest first. */
  auditOf(entityId: string): Promise<AuditLog[]> {
    return this.db
      .getRepository(AuditLog)
      .find({ where: { entityId }, order: { createdAt: 'ASC' } });
  }
}

/** A phone number that no other test uses, so reports do not match by accident. */
export function uniquePhone(): string {
  const digits = String((Date.now() * 100 + (counter++ % 100)) % 1_000_000_000).padStart(9, '0');
  return `03${digits}`;
}
