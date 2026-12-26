import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { useDialog } from '../hooks/useDialog';
import { usePresence } from '../hooks/usePresence';

/** A window that slides in from the right, to look at something without leaving the list. */
export default function Drawer({ show, title, footer, onClose, children }) {
  const { mounted, closing } = usePresence(show, 180);
  const dialog = useDialog(show, onClose);
  const last = useRef({});
  if (show) last.current = { title, footer, children };
  if (!mounted) return null;
  return createPortal(
    <div className={`drawer-scrim ${closing ? 'is-closing' : ''}`} inert={closing} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialog} className="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
        <div className="drawer-head">
          <h2 id="drawer-title" className="h5">{last.current.title}</h2>
          <button type="button" className="btn-close" aria-label="Close" onClick={onClose} />
        </div>
        <div className="drawer-body">{last.current.children}</div>
        {last.current.footer && <div className="drawer-foot">{last.current.footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
