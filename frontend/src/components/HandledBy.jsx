/** Table cell: the officer in charge (or `fallback`), with the department below it. */
export default function HandledBy({ officer, department, fallback = '—' }) {
  return (
    <>
      <div className="text-nowrap">{officer?.fullName ?? fallback}</div>
      {department && <div className="small text-muted-strong">{department.name}</div>}
    </>
  );
}
