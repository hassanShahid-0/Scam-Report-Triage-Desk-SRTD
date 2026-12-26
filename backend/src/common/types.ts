import { MembershipRole, Role } from './enums';

/** One active department of an officer or head. */
export interface UserDepartment {
  id: string;
  name: string;
  isDefault: boolean;
  /** The shared OTHER queue. Heads get it without a membership; it has no officers. */
  isOther: boolean;
  membershipRole: MembershipRole;
}

/** Shape of the user object attached to every authenticated request. */
export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  tokenVersion: number;
  /** Active memberships in active departments, plus the OTHER department for heads. Always empty for reporters and admins. */
  departments: UserDepartment[];
}

export interface JwtPayload {
  sub: string;
  role: Role;
  tv: number;
  iat?: number;
  exp?: number;
}
