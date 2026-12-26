import { useEffect, useState } from 'react';

/** Copies a reference number, for example for an email to the bank. */
export default function CopyButton({ text, label }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);
  // Browsers only offer the clipboard on https and on localhost.
  if (!navigator.clipboard) return null;
  return (
    <button type="button" className="icon-btn d-inline-grid align-middle ms-1" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})} aria-label={copied ? 'Copied' : `Copy ${label}`} title={copied ? 'Copied' : `Copy ${label}`}>
      <i className={`bi bi-${copied ? 'check-lg text-success' : 'copy'}`} style={{ fontSize: '1.05rem' }} aria-hidden="true" />
    </button>
  );
}
