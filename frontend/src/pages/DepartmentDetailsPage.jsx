import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getFieldErrors } from '../api/client';
import { departmentsApi, usersApi } from '../api/endpoints';
import Alert from '../components/Alert';
import Avatar from '../components/Avatar';
import { ActiveBadge } from '../components/Badges';
import ConfirmationModal from '../components/ConfirmationModal';
import DataTable from '../components/DataTable';
import DepartmentFormModal from '../components/DepartmentFormModal';
import FormField from '../components/FormField';
import PageError from '../components/PageError';
import PageHeader from '../components/PageHeader';
import { PageSkeleton } from '../components/Skeleton';
import StaffFormModal from '../components/StaffFormModal';
import StatStrip from '../components/StatStrip';
import WorkloadBar from '../components/WorkloadBar';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { useDebounce } from '../hooks/useDebounce';
import { useNotify } from '../hooks/useNotify';
import { CASE_STATUS_GROUPS, MEMBERSHIP_ROLES, REPORT_STATUS_GROUPS, ROLES } from '../utils/constants';
import { formatDate, formatHours, formatRate, plural } from '../utils/format';

const BACK = { to: '/departments', label: 'Departments' };
const NEW_MEMBER = { userId: '', membershipRole: 'HEAD' };

/** Super admin: gives this department a head, or puts an existing officer or head into it as an officer. */
function AddMemberModal({ show, department, onClose, onAdded }) {
  const notify = useNotify();
  const [term, setTerm] = useState('');
  const search = useDebounce(term, 350);
  const [form, setForm] = useState(NEW_MEMBER);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const people = useApi(async () => {
    if (!show) return [];
    const query = { isActive: true, search: search || undefined, sort: 'fullName', limit: 50 };
    // Only an account created as department head can head a department.
    const roles = form.membershipRole === 'HEAD' ? ['HEAD'] : ['OFFICER', 'HEAD'];
    const pages = await Promise.all(roles.map((role) => usersApi.list({ ...query, role })));
    return pages.flatMap((p) => p.data);
  }, [show, search, form.membershipRole]);

  useEffect(() => {
    if (!show) return;
    setTerm('');
    setForm(NEW_MEMBER);
    setErrors({});
  }, [show]);

  const current = new Set(department.members.filter((m) => m.isActive).map((m) => m.userId));
  const options = (people.data ?? []).filter((p) => !current.has(p.id));
  const person = options.find((p) => p.id === form.userId);

  const submit = async () => {
    if (!person) return setErrors({ userId: 'Choose a person' });
    setBusy(true);
    try {
      await departmentsApi.addMember(department.id, form);
      notify.success(`${person.fullName} added to ${department.name}.`);
      onAdded();
    } catch (err) {
      setErrors(getFieldErrors(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmationModal show={show} title={`Assign a head or officer to ${department.name}`} confirmLabel="Assign" confirmVariant="primary" busy={busy} onCancel={onClose} onConfirm={submit}>
      <FormField name="membershipRole" as="select" label="Position in this department" value={form.membershipRole} error={errors.membershipRole}
        onChange={(e) => setForm({ userId: '', membershipRole: e.target.value })}
        options={[{ value: 'HEAD', label: 'Head: assigns reports and manages the officers' }, { value: 'OFFICER', label: 'Officer: works on reports and cases' }]} />
      <FormField name="personSearch" type="search" label="Find" placeholder="Name or email" value={term} onChange={(e) => setTerm(e.target.value)} />
      <FormField name="userId" as="select" label="Person" required value={person ? form.userId : ''} error={errors.userId}
        onChange={(e) => setForm({ ...form, userId: e.target.value })}
        options={[
          { value: '', label: people.loading ? 'Loading…' : options.length ? 'Choose…' : 'Nobody found' },
          ...options.map((p) => ({ value: p.id, label: `${p.fullName} (${ROLES[p.role].label.toLowerCase()}, ${p.email})` })),
        ]}
        hint={form.membershipRole === 'HEAD' ? 'Only accounts of department heads. Use "New department head" for a new one.' : undefined} />
    </ConfirmationModal>
  );
}

export default function DepartmentDetailsPage() {
  const { id } = useParams();
  const { user, isAdmin } = useAuth();
  const notify = useNotify();
  const { data: d, error, loading, refetch } = useApi(async () => {
    const department = await departmentsApi.get(id);
    // Results of colleagues are only for the people who supervise them.
    return { ...department, workload: department.canManage ? await departmentsApi.workload(id) : null };
  }, [id]);
  const [dialog, setDialog] = useState(null); // null | 'edit' | 'staff' | 'member'
  const [change, setChange] = useState(null); // { member, body, title, text, label, done }
  const [busy, setBusy] = useState(false);

  if (loading && !d) return <PageSkeleton label="Loading the department…" />;
  if (error) return <PageError error={error} onRetry={refetch} what="department" back={BACK} />;

  const closeAndReload = () => {
    setDialog(null);
    refetch();
  };

  const applyChange = async () => {
    setBusy(true);
    try {
      await departmentsApi.updateMember(d.id, change.member.userId, change.body);
      notify.success(change.done);
      refetch();
    } catch {
      /* 409 toast, for example when the person still has open work */
    } finally {
      setChange(null);
      setBusy(false);
    }
  };

  const askRemove = (m) =>
    setChange({
      member: m,
      body: { isActive: false },
      title: `Remove ${m.fullName}?`,
      text: `${m.fullName} can no longer open reports and cases of ${d.name}. Open work has to be handed over first. The account itself stays active.`,
      label: 'Remove',
      done: `${m.fullName} removed from ${d.name}.`,
    });
  const askRestore = (m) =>
    setChange({
      member: m,
      body: { isActive: true },
      title: `Bring back ${m.fullName}?`,
      text: `${m.fullName} can open the reports and cases of ${d.name} again.`,
      label: 'Bring back',
      done: `${m.fullName} is a member of ${d.name} again.`,
    });
  const askPosition = (m) => {
    const next = m.membershipRole === 'HEAD' ? 'OFFICER' : 'HEAD';
    setChange({
      member: m,
      body: { membershipRole: next },
      title: `Make ${m.fullName} ${next === 'HEAD' ? 'a head' : 'an officer'} of ${d.name}?`,
      text: next === 'HEAD' ? 'Heads assign reports, move them to other departments and create officers.' : 'Officers work on reports and cases, but cannot assign them or manage staff.',
      label: 'Change position',
      done: `${m.fullName} is now ${next === 'HEAD' ? 'a head' : 'an officer'} of ${d.name}.`,
    });
  };

  const results = new Map(d.workload?.officers.map((o) => [o.id, o]));
  const most = Math.max(0, ...[...results.values()].map((o) => o.workload));
  const result = (render) => (m) => (results.has(m.userId) ? render(results.get(m.userId)) : <span className="text-muted-strong">—</span>);
  const name = (m) => {
    const page = m.role === 'OFFICER' ? '/officers' : isAdmin && '/heads';
    return d.canManage && page ? <Link to={`${page}/${m.userId}`} className="fw-semibold">{m.fullName}</Link> : <span className="fw-semibold">{m.fullName}{m.userId === user.id && ' (you)'}</span>;
  };
  const columns = [
    { key: 'fullName', header: 'Name', render: (m) => <div className="d-flex align-items-center gap-3"><Avatar name={m.fullName} /><div className="min-w-0">{name(m)}<div className="small text-muted-strong text-break">{m.email}</div></div></div> },
    { key: 'membershipRole', header: 'Position', render: (m) => MEMBERSHIP_ROLES[m.membershipRole] },
    ...(d.canManage
      ? [
          { key: 'workload', header: 'In work now', render: result((o) => <WorkloadBar value={o.workload} max={most} />) },
          { key: 'active', header: 'Open', className: 'text-end', render: result((o) => o.active) },
          { key: 'resolved', header: 'Resolved', className: 'text-end', render: result((o) => o.resolved) },
          { key: 'rate', header: 'Rate', className: 'text-end', render: result((o) => formatRate(o.resolutionRate)) },
        ]
      : []),
    { key: 'joinedAt', header: 'Member since', render: (m) => <span className="small text-nowrap">{formatDate(m.joinedAt)}</span> },
    { key: 'status', header: 'Status', render: (m) => <ActiveBadge active={m.isActive && m.accountActive} inactiveLabel={m.isActive ? 'Account disabled' : 'Removed'} /> },
    ...(d.canManage
      ? [{
          key: 'actions',
          header: <span className="visually-hidden">Actions</span>,
          className: 'text-end text-nowrap',
          render: (m) => {
            // Only an admin can change heads.
            if (m.membershipRole === 'HEAD' && !isAdmin) return null;
            if (!m.isActive) return <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => askRestore(m)}>Bring back<span className="visually-hidden"> {m.fullName}</span></button>;
            return (
              <>
                {isAdmin && m.role === 'HEAD' && (
                  <button type="button" className="btn btn-sm btn-outline-primary me-2" onClick={() => askPosition(m)}>{m.membershipRole === 'HEAD' ? 'Make officer' : 'Make head'}<span className="visually-hidden">: {m.fullName}</span></button>
                )}
                <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => askRemove(m)}>Remove<span className="visually-hidden"> {m.fullName}</span></button>
              </>
            );
          },
        }]
      : []),
  ];

  const totals = d.workload?.totals;
  // Officers open only their own reports, so for them the numbers are not links to the list.
  const link = (to) => (d.canManage ? to : undefined);
  const numbers = [
    { label: 'Open reports', count: d.stats.openReports, tone: 'linked', to: link(`/reports?departmentId=${d.id}&status=${REPORT_STATUS_GROUPS.OPEN.value}`) },
    { label: 'Without officer', count: d.stats.unassignedReports, tone: 'flagged', to: link(d.isOther ? '/assignments/other' : `/assignments?departmentId=${d.id}`) },
    ...(d.isOther
      ? []
      : [
          { label: 'Active cases', count: d.stats.openCases, tone: 'linked', to: `/cases?departmentId=${d.id}&status=${CASE_STATUS_GROUPS.ACTIVE.value}` },
          { label: 'Officers', count: d.stats.officers, tone: 'neutral' },
        ]),
    ...(totals && !d.isOther
      ? [
          { label: 'Resolution rate', count: formatRate(totals.resolutionRate), tone: 'done', note: totals.total > 0 ? `${totals.resolved} of ${plural(totals.total, 'report')}` : undefined },
          { label: 'Average time to resolve', count: formatHours(totals.averageResolutionHours), tone: 'review' },
        ]
      : []),
  ];
  const badges = (
    <>
      {d.isDefault && <span className="badge bg-secondary ms-2">Default department</span>}
      {!d.isActive && <span className="ms-2"><ActiveBadge active={false} inactiveLabel="Inactive" /></span>}
    </>
  );

  return (
    <>
      <PageHeader title={d.name} subtitle={<>{d.description}{badges}</>} back={BACK}>
        {d.canManage && !d.isOther && <Link to={`/analytics?departmentId=${d.id}`} className="btn btn-outline-primary"><i className="bi bi-bar-chart" aria-hidden="true" />Charts</Link>}
        {isAdmin && (
          <button type="button" className="btn btn-outline-primary" onClick={() => setDialog('edit')}>
            <i className="bi bi-pencil" aria-hidden="true" />Edit
          </button>
        )}
        {isAdmin && d.isActive && !d.isOther && (
          <button type="button" className="btn btn-outline-primary" onClick={() => setDialog('member')}>
            <i className="bi bi-person-check" aria-hidden="true" />Assign a head or officer
          </button>
        )}
        {d.canManage && d.isActive && !d.isOther && (
          <button type="button" className="btn btn-primary" onClick={() => setDialog('staff')}>
            <i className="bi bi-person-plus" aria-hidden="true" />{isAdmin ? 'New department head' : 'New officer'}
          </button>
        )}
      </PageHeader>

      {isAdmin && d.isActive && !d.isOther && d.stats.heads.length === 0 && (
        <Alert variant="warning">This department has no head. Until you assign one, only you can assign its reports and manage its officers.</Alert>
      )}

      <StatStrip label={`Numbers of ${d.name}`} items={numbers} />

      <h2 className="h5">Heads and officers</h2>
      {d.members.length ? <DataTable caption={`Members of ${d.name}`} columns={columns} rows={d.members} rowKey="userId" /> : <p className="text-muted-strong">{d.isOther ? 'This department has no members. Every department head can send its reports to the right team.' : 'Nobody works here yet.'}</p>}

      <DepartmentFormModal show={dialog === 'edit'} department={d} onClose={() => setDialog(null)} onSaved={closeAndReload} />
      <StaffFormModal show={dialog === 'staff'} kind={isAdmin ? 'head' : 'officer'} departments={[d]} onClose={() => setDialog(null)} onSaved={closeAndReload} />
      {isAdmin && <AddMemberModal show={dialog === 'member'} department={d} onClose={() => setDialog(null)} onAdded={closeAndReload} />}
      <ConfirmationModal show={!!change} title={change?.title} confirmLabel={change?.label} confirmVariant={change?.body.isActive === false ? 'danger' : 'primary'} busy={busy} onCancel={() => setChange(null)} onConfirm={applyChange}>
        <p className="mb-0">{change?.text}</p>
      </ConfirmationModal>
    </>
  );
}
