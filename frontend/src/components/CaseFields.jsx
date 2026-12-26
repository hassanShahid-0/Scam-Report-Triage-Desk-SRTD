import { usersApi } from '../api/endpoints';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { SEVERITY } from '../utils/constants';
import FormField from './FormField';

/**
 * The fields of a case, for a new one and for editing. With `caseData` the department is fixed.
 * `canChangeOfficer`: only the officer in charge and the department head hand a case over.
 */
export default function CaseFields({ form, onChange, errors, caseData, departments = [], canChangeOfficer = true }) {
  const { user } = useAuth();
  const departmentId = caseData?.department.id ?? form.departmentId;
  const officers = useApi(() => (departmentId ? usersApi.officers(departmentId) : Promise.resolve([])), [departmentId]);

  const officerOptions = (officers.data ?? []).map((o) => ({ value: o.id, label: o.id === user.id ? `${o.fullName} (me)` : o.fullName }));
  // The current officer may have left or been disabled. Keep them in the list, so nobody replaces them by accident.
  const current = caseData?.assignedOfficer;
  if (current && officers.data && !officers.data.some((o) => o.id === current.id)) {
    officerOptions.unshift({ value: current.id, label: `${current.fullName} (no longer available)` });
  }

  return (
    <>
      <FormField name="title" label="Title" required maxLength={150} value={form.title ?? ''} onChange={(e) => onChange({ title: e.target.value })} error={errors.title} />
      {!caseData && departments.length > 1 && (
        <FormField name="departmentId" as="select" label="Department" value={form.departmentId ?? ''} onChange={(e) => onChange({ departmentId: e.target.value, assignedOfficerId: user.id })}
          options={departments.map((d) => ({ value: d.id, label: d.name }))} error={errors.departmentId} hint="Only reports of this department can be linked to the case." />
      )}
      <div className="row">
        <div className="col-sm-6">
          <FormField name="severity" as="select" label="Severity" value={form.severity ?? 'MEDIUM'} onChange={(e) => onChange({ severity: e.target.value })}
            options={Object.entries(SEVERITY).map(([value, m]) => ({ value, label: m.label }))} error={errors.severity} />
        </div>
        <div className="col-sm-6">
          <FormField name="assignedOfficerId" as="select" label="Officer in charge" value={form.assignedOfficerId ?? ''} onChange={(e) => onChange({ assignedOfficerId: e.target.value })}
            options={officerOptions} error={errors.assignedOfficerId} disabled={!canChangeOfficer}
            hint={canChangeOfficer ? undefined : 'Only the officer in charge or the department head can hand over a case.'} />
        </div>
      </div>
      <FormField name="summary" as="textarea" rows={3} label="Summary" value={form.summary ?? ''} onChange={(e) => onChange({ summary: e.target.value })} error={errors.summary}
        hint="What links these reports and what the plan is." />
    </>
  );
}
