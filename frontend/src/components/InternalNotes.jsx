import { useState } from 'react';
import { getFieldErrors } from '../api/client';
import { useApi } from '../hooks/useApi';
import { useNotify } from '../hooks/useNotify';
import { formatDateTime } from '../utils/format';
import ErrorState from './ErrorState';
import FormField from './FormField';
import Spinner from './Spinner';

/**
 * Notes of the staff on a report or a case, newest first. They are never sent to reporters and cannot
 * be changed later. api: reportsApi or casesApi. `version` reloads the list when the record changed.
 */
export default function InternalNotes({ api, id, canWrite, version, onAdded }) {
  const notify = useNotify();
  const notes = useApi(() => api.notes(id), [id, version]);
  const [text, setText] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const add = async (e) => {
    e.preventDefault();
    if (text.trim().length < 3) {
      setError('Write at least 3 characters');
      return;
    }
    setBusy(true);
    try {
      await api.addNote(id, text.trim());
      setText('');
      setError(null);
      notify.success('Note saved.');
      notes.refetch();
      onAdded?.();
    } catch (err) {
      setError(getFieldErrors(err).body);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel mb-4" aria-labelledby="notes-title">
      <div className="panel-head">
        <h2 id="notes-title">Internal notes</h2>
        <span className="small text-muted-strong"><i className="bi bi-eye-slash me-1" aria-hidden="true" />Never shown to reporters</span>
      </div>
      <div className="panel-body">
        {canWrite && (
          <form onSubmit={add} noValidate className="mb-3">
            <FormField name="note-body" as="textarea" rows={2} label="New note" maxLength={4000} value={text} error={error}
              onChange={(e) => setText(e.target.value)} className="mb-2" />
            <button type="submit" className="btn btn-sm btn-primary" disabled={busy}>
              {busy && <span className="spinner-border spinner-border-sm" aria-hidden="true" />}
              Add note
            </button>
          </form>
        )}
        {notes.loading && !notes.data ? (
          <Spinner small label="Loading notes…" />
        ) : notes.error ? (
          <ErrorState error={notes.error} onRetry={notes.refetch} />
        ) : notes.data.length === 0 ? (
          <p className="small text-muted-strong mb-0">No notes yet.</p>
        ) : (
          <ul className="list-unstyled mb-0" aria-label="Notes, newest first">
            {notes.data.map((n) => (
              <li key={n.id} className="note">
                <p>{n.body}</p>
                <div className="small text-muted-strong mt-1">{n.author?.fullName ?? 'Unknown author'}, <time dateTime={n.createdAt}>{formatDateTime(n.createdAt)}</time></div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
