import { Link } from 'react-router-dom';

/** The departments of a person, one per line; `linked` makes them links. */
export default function DepartmentNames({ departments, linked = false }) {
  const shown = departments.filter((d) => !d.isOther);
  if (shown.length === 0) return <span className="text-muted-strong">None</span>;
  return shown.map((d) => (
    <div key={d.id} className="small">
      {linked ? <Link to={`/departments/${d.id}`}>{d.name}</Link> : d.name}
      {d.membershipRole === 'HEAD' && ' (head)'}
    </div>
  ));
}
