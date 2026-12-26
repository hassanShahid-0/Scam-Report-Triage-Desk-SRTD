import { useEffect, useRef } from 'react';

const FOCUSABLE = 'a[href], button:enabled, input:enabled, select:enabled, textarea:enabled, [tabindex]:not([tabindex="-1"])';
const open = []; // open dialogs, the one in front is the last

/**
 * What every dialog needs: the focus moves in and stays in, Escape closes the one in front, the page behind
 * does not scroll, and afterwards the focus is back where it was. Returns the ref for the dialog element.
 * firstFocus: selector of the element that gets the focus.
 */
export function useDialog(show, onClose, firstFocus = FOCUSABLE) {
  const ref = useRef(null);
  // Read through a ref, so that a new onClose on every render does not move the focus while somebody types.
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!show) return undefined;
    const me = {};
    open.push(me);
    const previous = document.activeElement;
    (ref.current?.querySelector(firstFocus) ?? ref.current?.querySelector(FOCUSABLE))?.focus();
    document.body.classList.add('modal-open');
    document.body.style.overflow = 'hidden';

    const onKey = (e) => {
      if (open.at(-1) !== me) return;
      if (e.key === 'Escape') close.current?.();
      if (e.key !== 'Tab' || !ref.current) return;
      const items = [...ref.current.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (items.length === 0) return;
      const [first, last] = [items[0], items.at(-1)];
      const inside = ref.current.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      open.splice(open.indexOf(me), 1);
      if (open.length === 0) {
        document.body.classList.remove('modal-open');
        document.body.style.overflow = '';
      }
      previous?.focus?.();
    };
  }, [show, firstFocus]);
  return ref;
}
