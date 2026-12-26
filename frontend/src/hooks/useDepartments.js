import { departmentsApi } from '../api/endpoints';
import { useApi } from './useApi';
import { useAuth } from './useAuth';

let pending = null;
/** Several parts of a page ask at the same moment: one request answers all of them. */
function loadDepartments() {
  pending ??= departmentsApi.list().finally(() => {
    pending = null;
  });
  return pending;
}

/** Departments whose records the user can see: all of them for an admin, otherwise their own. */
export function useDepartments() {
  const { user, isAdmin } = useAuth();
  const all = useApi(() => (isAdmin ? loadDepartments() : Promise.resolve([])), [isAdmin]);
  return isAdmin ? all.data ?? [] : user?.departments ?? [];
}

/** Departments whose officers and reports the user decides about. OTHER has no members, so it is left out. */
export function useManagedDepartments() {
  const { isAdmin } = useAuth();
  return useDepartments().filter((d) => !d.isOther && (isAdmin ? d.isActive : d.membershipRole === 'HEAD'));
}
