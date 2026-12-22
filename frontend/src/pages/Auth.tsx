import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, GraduationCap, Loader2, LockKeyhole, ShieldCheck, UserCheck } from 'lucide-react';
import { Brand, ErrorPanel, PhaseBadge, useToast } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { api, ApiError } from '../services/api';
import { canAccessWorkspace, rolePath, type Role } from '../types';
import { universityConfig } from '../universityConfig';

export default function AuthPage({ register = false, admin = false }: { register?: boolean; admin?: boolean }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const [accountType, setAccountType] = useState<'STUDENT' | 'FACULTY'>('STUDENT');
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    enrollmentNumber: '',
    program: '',
    year: '',
    department: '',
    hostelOrDayScholar: 'DAY_SCHOLAR' as 'HOSTEL' | 'DAY_SCHOLAR',
    employeeId: '',
    designation: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSent, setForgotSent] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});

  useEffect(() => {
    setError('');
    setFields({});
    setForgotMode(false);
    setForgotSent(false);
  }, [register, admin]);

  function safeNextPath(raw: string | null | undefined): string | null {
    if (!raw) return null;
    const trimmed = raw.trim();
    if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\') || trimmed.includes('://')) return null;
    return trimmed;
  }

  const nextQuery = safeNextPath(new URLSearchParams(location.search).get('next'));
  const validRoles: Role[] = ['STUDENT', 'FACULTY', 'MENTOR', 'STAFF', 'ADMIN'];
  function resolveAllowedDestination(userRole: Role, candidate: string | null | undefined): string {
    const safe = safeNextPath(candidate);
    if (safe && (validRoles.some(r => canAccessWorkspace({ role: userRole } as never, r) && safe.startsWith(`/${r.toLowerCase()}/`)) || /^\/(community|help|lost-found|chat)/.test(safe))) {
      return safe;
    }
    return rolePath(userRole);
  }

  if (auth.user) return <Navigate to={resolveAllowedDestination(auth.user.role, nextQuery)} replace />;

  async function signIn(email: string, password: string, mode: string) {
    setBusy(mode);
    setError('');
    setFields({});
    try {
      if (register && mode === 'form') {
        const result = await auth.register({
          name: form.name.trim(),
          email,
          password,
          accountType,
          ...(accountType === 'STUDENT'
            ? {
                enrollmentNumber: form.enrollmentNumber.trim() || undefined,
                program: form.program.trim() || undefined,
                year: form.year.trim() || undefined,
                department: form.department.trim() || undefined,
                hostelOrDayScholar: form.hostelOrDayScholar,
              }
            : {
                employeeId: form.employeeId.trim() || undefined,
                department: form.department.trim() || undefined,
                designation: form.designation.trim() || undefined,
              }),
        });
        if (result.verificationRequired) {
          toast('Account created! Please check your university email to verify before signing in.');
          navigate('/login', { replace: true });
          return;
        }
        toast(`Welcome to ${universityConfig.shortName} Campus Helpdesk, ${result.user.name.split(' ')[0]}.`);
        navigate(rolePath(result.user.role), { replace: true });
        return;
      }

      const user = await auth.login(email, password, admin ? 'ADMIN' : undefined);
      const from = nextQuery || (location.state as { from?: string } | null)?.from;
      const destination = resolveAllowedDestination(user.role, from);
      toast(`Welcome back, ${user.name.split(' ')[0]}.`);
      navigate(destination, { replace: true });
    } catch (failure) {
      setError((failure as Error).message);
      if (failure instanceof ApiError) setFields(Object.fromEntries(failure.errors.map(item => [item.field, item.message])));
    } finally {
      setBusy('');
    }
  }

  async function handleForgot(event: FormEvent) {
    event.preventDefault();
    setBusy('forgot');
    setError('');
    try {
      await api('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email: forgotEmail.trim() }) });
      setForgotSent(true);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy('');
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void signIn(form.email.trim(), form.password, 'form');
  }

  const domainHint = universityConfig.allowedEmailDomains.map(d => `@${d}`).join(' or ');

  return (
    <main className="auth-page" id="main-content">
      <aside className="auth-story">
        <Brand />
        <div className="auth-story-copy">
          <span className="eyebrow">{universityConfig.name.toUpperCase()}</span>
          <h1>Campus help<br />made <span className="gradient-text">clear.</span></h1>
          <p>Report campus issues, find answers in the Knowledge Base, track Lost &amp; Found, or ask the Campus Assistant.</p>
        </div>
        <div className="auth-story-footer">
          <PhaseBadge />
          <span>{universityConfig.tagline}</span>
        </div>
      </aside>

      <section className="auth-form-side">
        <Link className="back-link" to="/"><ArrowLeft size={16} />Back to {universityConfig.shortName} Portal</Link>
        <div className="auth-form-wrap">
          <div className="auth-mobile-brand"><Brand /></div>
          <span className="eyebrow muted">UNIVERSITY ACCESS ONLY</span>

          {forgotMode ? (
            <>
              <h2>Reset your password.</h2>
              <p className="auth-subtitle">Enter your university email address to receive a password reset link.</p>
              {forgotSent ? (
                <div className="registration-note">
                  <Check size={17} />
                  <p>If an active account matches <strong>{forgotEmail}</strong>, a reset link has been sent.</p>
                </div>
              ) : (
                <form onSubmit={handleForgot} className="auth-form">
                  <div className="form-field">
                    <label htmlFor="forgot-email">University email</label>
                    <input id="forgot-email" type="email" value={forgotEmail} onChange={e => setForgotEmail(e.target.value)} placeholder={`you@${universityConfig.allowedEmailDomains[0]}`} required />
                  </div>
                  {error && <div className="form-error" role="alert">{error}</div>}
                  <button type="submit" className="btn btn-primary full-width" disabled={!!busy}>
                    {busy === 'forgot' ? <><Loader2 size={18} className="spin" />Sending…</> : <>Send reset link<ArrowRight size={17} /></>}
                  </button>
                </form>
              )}
              <p className="auth-alternate"><button type="button" className="text-link" onClick={() => setForgotMode(false)}>Back to sign in</button></p>
            </>
          ) : (
            <>
              <h2>{register ? 'Create your university account.' : admin ? 'Administration sign-in.' : `Sign in to ${universityConfig.shortName}.`}</h2>
              <p className="auth-subtitle">
                {register
                  ? `Register using your official university email (${domainHint}).`
                  : admin
                    ? 'Use your provisioned administrator credentials.'
                    : 'Students, faculty, mentors, and department staff sign in here.'}
              </p>

              {auth.connectionError && <ErrorPanel message={auth.connectionError} retry={() => { void auth.refresh(); }} />}
              {!register && !admin && <p className="staff-login-note">Mentors, department staff, and admins are provisioned by University Administration.</p>}
              {admin && <p className="staff-login-note"><ShieldCheck size={16} />Administrator accounts are provisioned privately.</p>}

              {register && (
                <div className="personal-workspace-switch" role="group" aria-label="Account type" style={{ marginBottom: '1rem' }}>
                  <button type="button" className={accountType === 'STUDENT' ? 'selected' : ''} onClick={() => setAccountType('STUDENT')}>
                    <GraduationCap size={16} /> Student
                  </button>
                  <button type="button" className={accountType === 'FACULTY' ? 'selected' : ''} onClick={() => setAccountType('FACULTY')}>
                    <UserCheck size={16} /> Faculty / Teacher
                  </button>
                </div>
              )}

              <form onSubmit={submit} className="auth-form" aria-label={register ? 'Create university account' : 'Sign in'}>
                {register && (
                  <div className="form-field">
                    <label htmlFor="name">Full name</label>
                    <input id="name" name="name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Your full name" autoComplete="name" minLength={2} maxLength={80} required />
                    {fields.name && <span className="field-error">{fields.name}</span>}
                  </div>
                )}

                <div className="form-field">
                  <label htmlFor="email">University email</label>
                  <input id="email" name="email" type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder={`you@${universityConfig.allowedEmailDomains[0]}`} autoComplete="email" maxLength={254} required />
                  {fields.email && <span className="field-error">{fields.email}</span>}
                </div>

                {register && accountType === 'STUDENT' && (
                  <>
                    <div className="form-field">
                      <label htmlFor="enrollment">Enrollment / Roll number</label>
                      <input id="enrollment" value={form.enrollmentNumber} onChange={e => setForm({ ...form, enrollmentNumber: e.target.value })} placeholder="e.g. MRU2024001" maxLength={40} />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                      <div className="form-field">
                        <label htmlFor="program">Program</label>
                        <input id="program" value={form.program} onChange={e => setForm({ ...form, program: e.target.value })} placeholder="e.g. B.Tech CSE" maxLength={80} />
                      </div>
                      <div className="form-field">
                        <label htmlFor="year">Year / Semester</label>
                        <input id="year" value={form.year} onChange={e => setForm({ ...form, year: e.target.value })} placeholder="e.g. 3rd Year" maxLength={24} />
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                      <div className="form-field">
                        <label htmlFor="student-dept">Department</label>
                        <input id="student-dept" value={form.department} onChange={e => setForm({ ...form, department: e.target.value })} placeholder="e.g. Computer Science" maxLength={100} />
                      </div>
                      <div className="form-field">
                        <label htmlFor="residence">Residence</label>
                        <select id="residence" value={form.hostelOrDayScholar} onChange={e => setForm({ ...form, hostelOrDayScholar: e.target.value as 'HOSTEL' | 'DAY_SCHOLAR' })}>
                          <option value="DAY_SCHOLAR">Day Scholar</option>
                          <option value="HOSTEL">Hostel Resident</option>
                        </select>
                      </div>
                    </div>
                  </>
                )}

                {register && accountType === 'FACULTY' && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                    <div className="form-field">
                      <label htmlFor="employee-id">Employee ID</label>
                      <input id="employee-id" value={form.employeeId} onChange={e => setForm({ ...form, employeeId: e.target.value })} placeholder="e.g. FAC-104" maxLength={40} />
                    </div>
                    <div className="form-field">
                      <label htmlFor="faculty-dept">Department</label>
                      <input id="faculty-dept" value={form.department} onChange={e => setForm({ ...form, department: e.target.value })} placeholder="e.g. School of Engineering" maxLength={100} />
                    </div>
                  </div>
                )}

                <div className="form-field">
                  <label htmlFor="password">Password</label>
                  <div className="password-input">
                    <input id="password" name="password" type={showPassword ? 'text' : 'password'} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} placeholder={register ? 'Create a strong password' : 'Enter your password'} autoComplete={register ? 'new-password' : 'current-password'} minLength={register ? 8 : 1} maxLength={128} required />
                    <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  {register && <span className="field-help">8+ characters with uppercase, lowercase, and a number.</span>}
                  {fields.password && <span className="field-error">{fields.password}</span>}
                </div>

                {error && <div className="form-error" role="alert">{error}</div>}
                <button type="submit" className="btn btn-primary full-width" disabled={!!busy || auth.loading}>
                  {busy === 'form' ? <><Loader2 size={18} className="spin" />{register ? 'Creating account…' : 'Signing in…'}</> : <>{register ? `Create ${accountType === 'STUDENT' ? 'student' : 'faculty'} account` : 'Sign in to workspace'}<ArrowRight size={17} /></>}
                </button>
              </form>

              {!register && !admin && (
                <p className="auth-alternate">
                  <button type="button" className="text-link" onClick={() => setForgotMode(true)}>Forgot password?</button>
                </p>
              )}

              {admin ? (
                <p className="auth-alternate"><Link to="/login">Student / Faculty / Staff sign-in</Link></p>
              ) : (
                <>
                  <p className="auth-alternate">
                    {register ? 'Already have an account?' : 'New to the portal?'}{' '}
                    <Link to={register ? '/login' : '/register'}>{register ? 'Sign in' : 'Register with university email'}</Link>
                  </p>
                  <p className="auth-alternate"><Link to="/admin/login">Administration login</Link></p>
                </>
              )}

              {register && (
                <div className="registration-note">
                  <Check size={17} />
                  <p>Only {domainHint} email addresses can self-register. Mentors, department staff, and admins are added by Administration.</p>
                </div>
              )}
              <div className="auth-security"><LockKeyhole size={14} /><span>University-only access. Role-enforced workflows.</span></div>
            </>
          )}
        </div>
        <p className="auth-bottom">{universityConfig.name} · Campus Help &amp; Resolution Portal</p>
      </section>
    </main>
  );
}
