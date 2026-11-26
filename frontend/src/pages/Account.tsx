import { CalendarDays, Fingerprint, LockKeyhole, Mail, ShieldCheck, UserRound } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { roleLabel } from '../types';
import { universityConfig } from '../universityConfig';

export default function Account() {
  const { user } = useAuth();
  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow muted">{universityConfig.shortName} IDENTITY</span>
          <h1>My account<span className="title-period">.</span></h1>
          <p>Your university profile and role access.</p>
        </div>
      </div>
      <div className="account-layout">
        <section className="panel account-details">
          <div className="account-profile">
            <div className="avatar large">{user!.name.split(' ').map(part => part[0]).slice(0, 2).join('')}</div>
            <div>
              <h2>{user!.name}</h2>
              <span className={`role-badge ${user!.role.toLowerCase()}`}>{roleLabel(user!.role)}</span>
              {user!.isDemo && <span className="demo-account-tag">Demo account</span>}
            </div>
          </div>
          <dl>
            {[
              { icon: UserRound, label: 'Full name', value: user!.name },
              { icon: Mail, label: 'University email', value: user!.email },
              { icon: ShieldCheck, label: 'Workspace role', value: roleLabel(user!.role) },
              ...(user!.enrollmentNumber ? [{ icon: Fingerprint, label: 'Enrollment No.', value: user!.enrollmentNumber }] : []),
              ...(user!.employeeId ? [{ icon: Fingerprint, label: 'Employee ID', value: user!.employeeId }] : []),
              ...(user!.department ? [{ icon: UserRound, label: 'Department', value: user!.department }] : []),
              { icon: CalendarDays, label: 'Account created', value: new Intl.DateTimeFormat('en-IN', { dateStyle: 'long' }).format(new Date(user!.createdAt)) },
            ].map(({ icon: Icon, label, value }) => (
              <div key={label}><dt><Icon size={17} />{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>
        </section>
        <section className="panel session-panel">
          <div className="feature-icon green"><LockKeyhole size={23} /></div>
          <h2>University-only access.</h2>
          <p>Your role is enforced server-side. Signing out revokes active sessions for this account.</p>
          <div className="session-note"><ShieldCheck size={17} /><span>Your password is never returned to the browser.</span></div>
        </section>
      </div>
    </>
  );
}
