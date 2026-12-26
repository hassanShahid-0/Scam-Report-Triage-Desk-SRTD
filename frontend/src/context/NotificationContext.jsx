import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NotificationContext } from './contexts';

const LOOK = {
  success: { icon: 'check-circle-fill text-success', tone: 'done' },
  error: { icon: 'exclamation-octagon-fill text-danger', tone: 'rejected' },
  warning: { icon: 'exclamation-triangle-fill text-warning', tone: 'flagged' },
  info: { icon: 'info-circle-fill text-info', tone: 'review' },
};

/** One message. It leaves after `time` ms; pointing at it or moving the focus into it stops the time. */
function Toast({ toast: { type, message, time }, onGone }) {
  const [paused, setPaused] = useState(false);
  const [closing, setClosing] = useState(false);
  const left = useRef(time);

  useEffect(() => {
    if (closing) {
      const timer = setTimeout(onGone, 180);
      return () => clearTimeout(timer);
    }
    if (paused) return undefined;
    const started = Date.now();
    const timer = setTimeout(() => setClosing(true), left.current);
    return () => {
      clearTimeout(timer);
      left.current -= Date.now() - started;
    };
  }, [paused, closing, onGone]);

  const { icon, tone } = LOOK[type];
  return (
    <div className={`srtd-toast tone-${tone} ${closing ? 'is-closing' : ''}`} style={{ '--time': `${time}ms` }} role={type === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <i className={`bi bi-${icon}`} aria-hidden="true" />
      <div>{message}</div>
      <button type="button" className="btn-close btn-sm" aria-label="Dismiss message" onClick={() => setClosing(true)} />
    </div>
  );
}

/**
 * Global success / error messages. Rendered in an aria-live region so screen
 * readers announce them; errors use role="alert" (assertive).
 */
export function NotificationProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(1);

  const push = useCallback((type, message) => {
    if (!message) return;
    const id = nextId.current++;
    // Don't stack the same message twice (e.g. two parallel requests failing).
    setToasts((list) => (list.some((t) => t.message === message) ? list : [...list.slice(-3), { id, type, message, time: type === 'error' ? 7000 : 4500 }]));
  }, []);

  const notify = useMemo(
    () => ({
      success: (m) => push('success', m),
      error: (m) => push('error', m),
      warning: (m) => push('warning', m),
      info: (m) => push('info', m),
    }),
    [push],
  );

  return (
    <NotificationContext.Provider value={notify}>
      {children}
      <div className="toast-region" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => <ToastSlot key={t.id} toast={t} setToasts={setToasts} />)}
      </div>
    </NotificationContext.Provider>
  );
}

function ToastSlot({ toast, setToasts }) {
  const onGone = useCallback(() => setToasts((list) => list.filter((t) => t.id !== toast.id)), [toast.id, setToasts]);
  return <Toast toast={toast} onGone={onGone} />;
}
