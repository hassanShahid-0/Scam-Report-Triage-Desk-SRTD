import { useRef } from 'react';
import { useDialog } from '../hooks/useDialog';
import { usePresence } from '../hooks/usePresence';

/** Accessible dialog: focus moves to the first field (or to Cancel), Escape cancels. Without onConfirm it only shows something. */
export default function ConfirmationModal(props) {
  const { show, busy = false, onConfirm, onCancel, confirmDisabled = false } = props;
  const { mounted, closing } = usePresence(show);
  const dialog = useDialog(show, () => !busy && onCancel(), '.modal-body :is(input, select, textarea):enabled, .modal-cancel');
  // While it closes, the page has often already forgotten what the dialog was about: keep the last content.
  const last = useRef(props);
  if (show) last.current = props;
  if (!mounted) return null;

  const { title, children, confirmLabel = 'Confirm', confirmVariant = 'danger', wide = false } = last.current;
  return (
    <div ref={dialog} className={`modal d-block ${closing ? 'is-closing' : ''}`} inert={closing} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="confirm-title"
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <div className={`modal-dialog modal-dialog-centered modal-dialog-scrollable ${wide ? 'modal-lg' : ''}`}>
        <div className="modal-content">
          <div className="modal-header">
            <h2 className="modal-title h5" id="confirm-title">{title}</h2>
            <button type="button" className="btn-close" aria-label="Close" onClick={onCancel} disabled={busy} />
          </div>
          <div className="modal-body">{children}</div>
          <div className="modal-footer">
            <button type="button" className="btn btn-outline-secondary modal-cancel" onClick={onCancel} disabled={busy}>
              {last.current.onConfirm ? 'Cancel' : 'Close'}
            </button>
            {last.current.onConfirm && (
              <button type="button" className={`btn btn-${confirmVariant}`} onClick={onConfirm} disabled={busy || confirmDisabled}>
                {busy && <span className="spinner-border spinner-border-sm" aria-hidden="true" />}
                {confirmLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
