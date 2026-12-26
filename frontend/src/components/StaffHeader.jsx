import { useState } from 'react';
import PageHeader from './PageHeader';
import StaffDialogs from './StaffDialogs';

/** Title of the page of an officer or head, with the buttons that change the account. */
export default function StaffHeader({ kind, person, subtitle, back, onChanged }) {
  const [dialog, setDialog] = useState(null); // null | { type, person }
  return (
    <>
      <PageHeader avatar={person.fullName} title={person.fullName} subtitle={subtitle} back={back}>
        <button type="button" className="btn btn-outline-primary" onClick={() => setDialog({ type: 'edit', person })}>
          <i className="bi bi-pencil" aria-hidden="true" />Edit
        </button>
        {person.canEditAccount && (
          <button type="button" className={`btn ${person.isActive ? 'btn-outline-danger' : 'btn-primary'}`} onClick={() => setDialog({ type: 'status', person })}>
            <i className={`bi bi-person-${person.isActive ? 'x' : 'check'}`} aria-hidden="true" />{person.isActive ? 'Disable account' : 'Enable account'}
          </button>
        )}
      </PageHeader>
      <StaffDialogs kind={kind} dialog={dialog} onClose={() => setDialog(null)} onDone={() => { setDialog(null); onChanged(); }} />
    </>
  );
}
