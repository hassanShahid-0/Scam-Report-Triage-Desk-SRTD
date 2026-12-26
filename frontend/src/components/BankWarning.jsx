/** Banks can often stop a transfer in the first hours, a report here cannot. */
export default function BankWarning({ className = '' }) {
  return (
    <aside className={`bank-warning ${className}`}>
      <i className="bi bi-telephone-outbound" aria-hidden="true" />
      <p className="mb-0">
        <strong>Money left your account in the last 24 hours?</strong>
        Call the helpline of your bank straight away and ask them to block the transfer.
      </p>
    </aside>
  );
}
