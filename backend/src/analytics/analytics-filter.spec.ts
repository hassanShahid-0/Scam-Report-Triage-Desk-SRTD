import { MembershipRole, ReportStatus, Role } from '../common/enums';
import { AuthUser } from '../common/types';
import { analyticsFilter, betweenSql, casesSql, reportsSql } from './analytics-filter';

const user = (role: Role, departments: [string, MembershipRole][] = []): AuthUser => ({
  id: 'me',
  fullName: 'Test',
  email: 'me@srtd.test',
  role,
  tokenVersion: 0,
  departments: departments.map(([id, membershipRole]) => ({
    id,
    name: id,
    isDefault: false,
    isOther: false,
    membershipRole,
  })),
});
const { HEAD, OFFICER } = MembershipRole;

describe('analyticsFilter', () => {
  it('gives admins everything, heads what they head, and officers their departments', () => {
    expect(analyticsFilter({}, user(Role.ADMIN)).scope).toBeNull();
    const head = user(Role.HEAD, [
      ['a', HEAD],
      ['b', OFFICER], // works there, but does not supervise it
    ]);
    expect(analyticsFilter({}, head).scope).toEqual(['a']);
    expect(analyticsFilter({}, user(Role.OFFICER, [['a', OFFICER]])).scope).toEqual(['a']);
  });

  it('refuses departments outside the scope and the numbers of a colleague', () => {
    const head = user(Role.HEAD, [['a', HEAD]]);
    expect(() => analyticsFilter({ departmentId: 'b' }, head)).toThrow(/own departments/);
    expect(analyticsFilter({ departmentId: 'a', officerId: 'x' }, head).officerId).toBe('x');
    const officer = user(Role.OFFICER, [['a', OFFICER]]);
    expect(() => analyticsFilter({ officerId: 'x' }, officer)).toThrow(/Only heads/);
    expect(analyticsFilter({ officerId: 'me' }, officer).officerId).toBe('me');
  });

  it('refuses a range that ends before it starts, and ignores empty lists', () => {
    const admin = user(Role.ADMIN);
    const range = { from: '2026-02-01', to: '2026-01-31' };
    expect(() => analyticsFilter(range, admin)).toThrow();
    expect(analyticsFilter({ reportStatus: [] }, admin).reportStatus).toBeUndefined();
  });

  it('never puts a value into the SQL text, only named parameters', () => {
    const f = analyticsFilter(
      { departmentId: 'a', scamTypeId: 's', officerId: 'o', reportStatus: [ReportStatus.CLOSED] },
      user(Role.HEAD, [['a', HEAD]]),
    );
    for (const sql of [reportsSql(f), casesSql(f)]) {
      expect(sql).toContain(':departmentId');
      expect(sql).toContain(':scamTypeId');
      expect(sql).toContain(':officerId');
      expect(sql).toContain('ANY(:reportStatus)');
      expect(sql).toContain('ANY(:scope::uuid[])');
    }
    expect(reportsSql(f)).toContain('"deletedAt" IS NULL');
  });

  it('includes the last day of a range completely', () => {
    expect(betweenSql('t', { from: '2026-01-01', to: '2026-01-31' })).toBe(
      't >= :from::date AND t < :to::date + 1',
    );
    expect(betweenSql('t', {})).toBe('TRUE');
  });
});
