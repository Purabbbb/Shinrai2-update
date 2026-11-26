import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, Loader2, LockKeyhole, ShieldCheck } from 'lucide-react';
import { Brand, ErrorPanel, PhaseBadge, useToast } from '../components/ui';
import { CityIllustration } from '../components/CityIllustration';
import { useAuth } from '../hooks/useAuth';
import { ApiError } from '../services/api';
import { canAccessWorkspace, rolePath, type Role } from '../types';

export default function AuthPage({ register = false, admin = false }: { register?: boolean; admin?: boolean }) {
  const auth = useAuth(); const navigate = useNavigate(); const location = useLocation(); const toast = useToast();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  useEffect(() => { setError(''); setFields({}); }, [register, admin]);

  if (auth.user) return <Navigate to={rolePath(auth.user.role)} replace />;

  async function signIn(email: string, password: string, mode: string) {
    setBusy(mode); setError(''); setFields({});
    try {
      const user = register && mode === 'form' ? await auth.register(form.name.trim(), email, password) : await auth.login(email, password, admin ? 'ADMIN' : undefined);
      const from = (location.state as { from?: string } | null)?.from;
      const destination = from && ((['CITIZEN', 'OFFICER', 'ADMIN'] as Role[]).some(role => canAccessWorkspace(user, role) && from.startsWith(`/${role.toLowerCase()}/`)) || /^\/community(?:[/?#]|$)/.test(from)) ? from : rolePath(user.role);
      toast(register && mode === 'form' ? 'Your citizen account is ready. Welcome to SHINRAI.' : `Welcome back, ${user.name.split(' ')[0]}.`);
      navigate(destination, { replace: true });
    } catch (failure) {
      setError((failure as Error).message);
      if (failure instanceof ApiError) setFields(Object.fromEntries(failure.errors.map(item => [item.field, item.message])));
    } finally { setBusy(''); }
  }
  function submit(event: FormEvent) { event.preventDefault(); void signIn(form.email.trim(), form.password, 'form'); }

  return <main className="auth-page" id="main-content">
    <aside className="auth-story"><Brand /><div className="auth-story-copy"><span className="eyebrow">A LITTLE CONCERN. A REAL DIFFERENCE.</span><h1>Better cities<br />start with <span className="gradient-text">us.</span></h1><p>A shared space for people who care<br />and the teams who make things happen.</p></div><CityIllustration small /><div className="auth-story-footer"><PhaseBadge /><span>From Concern to Completion</span></div></aside>
    <section className="auth-form-side"><Link className="back-link" to="/"><ArrowLeft size={16} />Back to SHINRAI</Link><div className="auth-form-wrap"><div className="auth-mobile-brand"><Brand /></div><span className="eyebrow muted">YOUR CITY. YOUR WORKSPACE.</span><h2>{register ? 'Make your voice count.' : admin ? 'Administrator sign-in.' : 'Welcome to SHINRAI.'}</h2><p className="auth-subtitle">{register ? 'Create your citizen account to get started.' : admin ? 'Use your assigned administrator email and password.' : 'Citizens and officers sign in with their own email and password.'}</p>
      {auth.connectionError && <ErrorPanel message={auth.connectionError} retry={() => { void auth.refresh(); }} />}
      {!register && !admin && <p className="staff-login-note">Officers use the credentials created by an administrator. Your account includes a personal Citizen workspace.</p>}
      {admin && <p className="staff-login-note"><ShieldCheck size={16} />Administrator accounts are provisioned privately. There is no public admin registration.</p>}
      <form onSubmit={submit} className="auth-form" aria-label={register ? 'Create citizen account' : 'Sign in'}>
        {register && <div className="form-field"><label htmlFor="name">Full name</label><input id="name" name="name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Your full name" autoComplete="name" minLength={2} maxLength={80} required aria-invalid={!!fields.name} aria-describedby={fields.name ? 'name-error' : undefined} />{fields.name && <span className="field-error" id="name-error">{fields.name}</span>}</div>}
        <div className="form-field"><label htmlFor="email">Email address</label><input id="email" name="email" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="you@example.com" autoComplete="email" maxLength={254} required aria-invalid={!!fields.email} aria-describedby={fields.email ? 'email-error' : undefined} />{fields.email && <span className="field-error" id="email-error">{fields.email}</span>}</div>
        <div className="form-field"><label htmlFor="password">Password</label><div className="password-input"><input id="password" name="password" type={showPassword ? 'text' : 'password'} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} placeholder={register ? 'Create a strong password' : 'Enter your password'} autoComplete={register ? 'new-password' : 'current-password'} minLength={register ? 8 : 1} maxLength={128} required aria-invalid={!!fields.password} aria-describedby={register ? 'password-help' : undefined} /><button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>{register && <span className="field-help" id="password-help">8+ characters with uppercase, lowercase, and a number.</span>}{fields.password && <span className="field-error">{fields.password}</span>}</div>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button type="submit" className="btn btn-primary full-width" disabled={!!busy || auth.loading}>{busy === 'form' ? <><Loader2 size={18} className="spin" />{register ? 'Creating account…' : 'Signing in…'}</> : <>{register ? 'Create citizen account' : 'Sign in to your workspace'}<ArrowRight size={17} /></>}</button>
      </form>
      {admin ? <p className="auth-alternate"><Link to="/login">Citizen / officer sign-in</Link></p> : <><p className="auth-alternate">{register ? 'Already part of SHINRAI?' : 'New to the community?'} <Link to={register ? '/login' : '/register'}>{register ? 'Sign in' : 'Create an account'}</Link></p><p className="auth-alternate"><Link to="/admin/login">Admin login</Link></p></>}
      {register && <div className="registration-note"><Check size={17} /><p>Public registration creates a citizen account. Officer and administrator accounts are managed separately.</p></div>}
      <div className="auth-security"><LockKeyhole size={14} /><span>Protected sessions. Clear roles. A foundation of trust.</span></div>
    </div><p className="auth-bottom">SHINRAI · University capstone web prototype</p></section>
  </main>;
}
