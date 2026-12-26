import { useAuth } from '../hooks/useAuth';
import { useDepartments } from '../hooks/useDepartments';
import FilterSelect from './FilterSelect';

/**
 * Department filter for list pages. Hidden for people who see only one department. OTHER has only
 * reports. `managed`: leaves out departments in which a head is only an officer.
 */
export default function DepartmentFilter({ value, onChange, withOther = true, managed = false }) {
  const { user } = useAuth();
  const headedOnly = managed && user.role === 'HEAD';
  const departments = useDepartments().filter((d) => (withOther || !d.isOther) && (!headedOnly || d.isOther || d.membershipRole === 'HEAD'));
  if (departments.length < 2) return null;
  return <FilterSelect id="f-department" label="Department" value={value} onChange={onChange} any="All departments" options={departments.map((d) => ({ value: d.id, label: d.name }))} />;
}
