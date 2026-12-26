import { useEffect, useState } from 'react';
import { getFieldErrors } from '../api/client';
import { departmentsApi, reportsApi, usersApi } from '../api/endpoints';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { useManagedDepartments } from '../hooks/useDepartments';
import { useNotify } from '../hooks/useNotify';
import { plural } from '../utils/format';
import ConfirmationModal from './ConfirmationModal';
import FormField from './FormField';
import ReportSummary from './ReportSummary';

const BLANK = { departmentId: '', target: '', reason: '' };
/** The least busy officer first, like automatic assignment; heads can take a report too, but come last. */
const byWorkload = (a, b) => (a.role === 'HEAD') - (b.role === 'HEAD') || a.workload - b.workload || a.fullName.localeCompare(b.fullName);

function personLabel(person, user) {
  let position = person.role === 'HEAD' ? ' (head)' : '';
  if (person.id === user.id) position = ' (you)';
  return `${person.fullName}${position}: ${plural(person.workload, 'report')} in work`;
}

/**
 * One dialog for the three decisions of a head or admin about a report.
 * kind: 'assign' (choose an officer), 'move' (another department), 'escalate' (leave it to an admin) or null.
 * A report in the OTHER department has no officers of its own, so there the department is chosen first.
 * review: shows what was reported above the form, for lists that contain only the title.
 */
export default function RoutingDialog({ kind, report, review = false, onClose, onDone }) {
  const notify = useNotify();
  const { user, isAdmin } = useAuth();
  const headed = useManagedDepartments();
  const [form, setForm] = useState(BLANK);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const moving = kind === 'move';
  const assigning = kind === 'assign';
  const officer = report?.assignedOfficer;
  const routing = assigning && report.department.isOther;
  const only = headed.length === 1 ? headed[0].id : '';
  const officerDepartment = routing ? form.departmentId || only : report?.department.id;

  useEffect(() => {
    setForm(BLANK);
    setErrors({});
  }, [kind, report?.id]);

  const choices = useApi(() => {
    if (assigning && officerDepartment) return usersApi.officers(officerDepartment);
    return moving ? departmentsApi.list() : Promise.resolve([]);
  }, [kind, officerDepartment]);

  if (!kind || !report) return null;

  const options = moving
    ? (choices.data ?? []).filter((d) => d.isActive && d.id !== report.department.id).map((d) => ({ value: d.id, label: d.name }))
    : (choices.data ?? []).filter((o) => o.id !== officer?.id).sort(byWorkload).map((o) => ({ value: o.id, label: personLabel(o, user) }));
  const reasonNeeded = !assigning || !!officer;
  let emptyLabel = 'Nobody is available';
  if (choices.loading) emptyLabel = 'Loading…';
  else if (assigning && !officerDepartment) emptyLabel = 'Choose a department first';
  else if (options.length) emptyLabel = 'Choose…';

  const change = (patch) => {
    setForm((f) => ({ ...f, ...patch }));
    setErrors((e) => ({ ...e, ...Object.fromEntries(Object.keys(patch).map((k) => [k, undefined])) }));
  };

  const send = async (reason) => {
    if (kind === 'escalate') {
      await reportsApi.escalate(report.id, { reason });
      return { message: `${report.referenceNo} escalated. An admin decides now.` };
    }
    if (moving) {
      const { department } = await reportsApi.moveToDepartment(report.id, { departmentId: form.target, reason });
      return { message: `${report.referenceNo} moved to ${department.name}.`, department };
    }
    const { assignedOfficer, department } = await reportsApi.assign(report.id, {
      assignedOfficerId: form.target,
      departmentId: routing ? officerDepartment : undefined,
      reason: reason || undefined,
    });
    return { message: `${report.referenceNo} assigned to ${assignedOfficer.fullName}.`, department };
  };

  const submit = async () => {
    const reason = form.reason.trim();
    const next = {};
    if (routing && !officerDepartment) next.departmentId = 'Choose a department';
    if (kind !== 'escalate' && !form.target) next.target = moving ? 'Choose a department' : 'Choose an officer';
    if (reasonNeeded ? reason.length < 3 : reason && reason.length < 3) next.reason = 'Write at least 3 characters';
    setErrors(next);
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      const { message, department } = await send(reason);
      notify.success(message);
      onDone({ kind, department });
    } catch (err) {
      const fields = getFieldErrors(err);
      setErrors({ target: fields.assignedOfficerId ?? (moving ? fields.departmentId : undefined), departmentId: fields.departmentId, reason: fields.reason });
    } finally {
      setBusy(false);
    }
  };

  const assignLabel = officer ? 'Reassign' : 'Assign';
  const text = {
    assign: { title: `${assignLabel} ${report.referenceNo}`, button: assignLabel },
    move: { title: `Move ${report.referenceNo}`, button: 'Move report' },
    escalate: { title: `Escalate ${report.referenceNo}`, button: 'Escalate to admin' },
  }[kind];

  return (
    <ConfirmationModal show wide={review} title={text.title} confirmLabel={text.button} confirmVariant="primary" busy={busy} onCancel={onClose} onConfirm={submit}>
      {review && <ReportSummary id={report.id} />}
      {moving && officer && <p className="small">{officer.fullName} will be released from this report. The head of the new department chooses an officer.</p>}
      {moving && !officer && <p className="small">The head of the new department chooses an officer.</p>}
      {kind === 'escalate' && <p className="small">Use this when none of your departments can handle the report. It stays in the queue, but only an admin can route it from then on.</p>}
      {routing && (
        <FormField name="departmentId" as="select" label="Department" required value={officerDepartment} error={errors.departmentId}
          onChange={(e) => change({ departmentId: e.target.value, target: '' })}
          options={[{ value: '', label: 'Choose…' }, ...headed.map((d) => ({ value: d.id, label: d.name }))]}
          hint={isAdmin ? undefined : 'Only departments you head. For any other one, move the report or escalate it.'} />
      )}
      {kind !== 'escalate' && (
        <FormField name="target" as="select" label={moving ? 'New department' : 'Officer'} required value={form.target} onChange={(e) => change({ target: e.target.value })} error={errors.target}
          options={[{ value: '', label: emptyLabel }, ...options]} />
      )}
      <FormField name="reason" as="textarea" rows={2} label={reasonNeeded ? 'Reason' : 'Reason (optional)'} required={reasonNeeded} maxLength={500} value={form.reason}
        onChange={(e) => change({ reason: e.target.value })} error={errors.reason} hint="Only staff can see this." />
    </ConfirmationModal>
  );
}
