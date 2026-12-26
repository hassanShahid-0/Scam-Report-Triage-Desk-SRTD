import { MembershipRole, Role } from './enums';
import { ReportOwner, assertCanOpenReport, canOpenReport, reportAccessSql } from './report-access';
import { AuthUser } from './types';

const user = (role: Role, memberships: Record<string, MembershipRole> = {}): AuthUser => ({
  id: 'me',
  email: 'me@srtd.test',
  fullName: 'Me',
  role,
  tokenVersion: 0,
  departments: Object.entries(memberships).map(([id, membershipRole]) => ({
    id,
    name: id,
    isDefault: false,
    isOther: false,
    membershipRole,
  })),
});
const report = (extra: Partial<ReportOwner> = {}): ReportOwner => ({
  departmentId: 'A',
  assignedOfficerId: 'somebody',
  caseOfficerId: null,
  ...extra,
});

describe('who may open a report', () => {
  const officer = user(Role.OFFICER, { A: MembershipRole.OFFICER });

  it('an officer: assigned to them, or in a case they lead', () => {
    expect(canOpenReport(officer, report())).toBe(false);
    expect(canOpenReport(officer, report({ assignedOfficerId: null }))).toBe(false);
    expect(canOpenReport(officer, report({ assignedOfficerId: 'me' }))).toBe(true);
    expect(canOpenReport(officer, report({ caseOfficerId: 'me' }))).toBe(true);
  });

  it('never outside the own departments, even when the report still names the officer', () => {
    const elsewhere = report({ departmentId: 'B', assignedOfficerId: 'me', caseOfficerId: 'me' });
    expect(canOpenReport(officer, elsewhere)).toBe(false);
    expect(() => assertCanOpenReport(officer, elsewhere)).toThrow(/department/);
    expect(() => assertCanOpenReport(officer, report())).toThrow('not assigned to you');
  });

  it('a head: everything in departments they head, but only own work where they are an officer', () => {
    const head = user(Role.HEAD, { A: MembershipRole.HEAD, B: MembershipRole.OFFICER });
    expect(canOpenReport(head, report())).toBe(true);
    expect(canOpenReport(head, report({ departmentId: 'B' }))).toBe(false);
    expect(canOpenReport(head, report({ departmentId: 'B', assignedOfficerId: 'me' }))).toBe(true);
    expect(canOpenReport(head, report({ departmentId: 'C' }))).toBe(false);
  });

  it('an admin: everything; a reporter: nothing through this rule', () => {
    expect(canOpenReport(user(Role.ADMIN), report())).toBe(true);
    expect(canOpenReport(user(Role.REPORTER), report({ assignedOfficerId: 'me' }))).toBe(false);
    expect(reportAccessSql('r', user(Role.ADMIN))).toBe('TRUE');
  });
});
