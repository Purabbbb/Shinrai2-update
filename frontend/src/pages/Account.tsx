import { CalendarDays, Fingerprint, LockKeyhole, Mail, ShieldCheck, UserRound } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { roleLabel } from '../types';

export default function Account() {
  const { user } = useAuth();
  return <><div className="page-title"><div><span className="eyebrow muted">YOUR SHINRAI IDENTITY</span><h1>My account<span className="title-period">.</span></h1><p>A clear view of your profile and workspace access.</p></div></div><div className="account-layout"><section className="panel account-details"><div className="account-profile"><div className="avatar large">{user!.name.split(' ').map(part => part[0]).slice(0, 2).join('')}</div><div><h2>{user!.name}</h2><span className={`role-badge ${user!.role.toLowerCase()}`}>{roleLabel(user!.role)}</span>{user!.isDemo && <span className="demo-account-tag">Demo account</span>}</div></div><dl>{[
    { icon: UserRound, label: 'Full name', value: user!.name },
    { icon: Mail, label: 'Email address', value: user!.email },
    { icon: ShieldCheck, label: 'Workspace access', value: user!.role === 'OFFICER' ? 'Citizen and Officer' : roleLabel(user!.role) },
    { icon: CalendarDays, label: 'Account created', value: new Intl.DateTimeFormat('en-IN', { dateStyle: 'long' }).format(new Date(user!.createdAt)) },
    { icon: Fingerprint, label: 'Account ID', value: user!.id },
  ].map(({ icon: Icon, label, value }) => <div key={label}><dt><Icon size={17} />{label}</dt><dd>{value}</dd></div>)}</dl></section><section className="panel session-panel"><div className="feature-icon green"><LockKeyhole size={23} /></div><h2>A protected workspace.</h2><p>Your role is checked by the server. Signing in creates an eight-hour session; signing out revokes existing sessions for this account.</p><div className="session-note"><ShieldCheck size={17} /><span>Your password is never returned to the browser.</span></div><small>Edit your public bio from the community Profile tab. Password recovery is not available in this release.</small></section></div></>;
}
