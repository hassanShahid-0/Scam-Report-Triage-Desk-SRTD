import AuthScene from '../components/AuthScene';
import ThemeMenu from '../components/ThemeMenu';

/** Two columns for login and registration: what the application does, and the form. */
export default function AuthLayout({ children }) {
  return (
    <div className="auth-shell">
      <aside className="auth-aside">
        <div className="brand">
          <img src="/favicon.svg" width="36" height="36" alt="" />
          Scam-Report Triage Desk
        </div>
        <div>
          <h1>Report a scam. See what happens next.</h1>
          <p className="lead">
            Scammers use the same phone numbers, accounts and websites again and again. We connect your report with others
            about the same scammer, and you can follow every step.
          </p>
        </div>
        <AuthScene />
        <p className="aside-foot">Academic simulation for CS-301L. No real bank, police or telecom system is contacted.</p>
      </aside>
      <main className="auth-main" id="main">
        <ThemeMenu />
        <div className="auth-card">{children}</div>
      </main>
    </div>
  );
}
