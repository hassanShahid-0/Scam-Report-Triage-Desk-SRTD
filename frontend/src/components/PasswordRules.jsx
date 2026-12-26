/** The password rules of the API, ticked off while somebody types. */
export default function PasswordRules({ password }) {
  const rules = [
    ['8 characters', password.length >= 8],
    ['A letter', /[a-z]/i.test(password)],
    ['A digit', /\d/.test(password)],
  ];
  return (
    <ul className="strength" aria-label="The password needs">
      {rules.map(([rule, ok]) => (
        <li key={rule} className={ok ? 'is-ok' : ''}>
          {ok && <i className="bi bi-check-lg me-1" aria-hidden="true" />}
          {rule}
          <span className="visually-hidden">{ok ? ' (done)' : ' (missing)'}</span>
        </li>
      ))}
    </ul>
  );
}
