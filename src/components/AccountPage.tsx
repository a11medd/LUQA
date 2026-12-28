import { useEffect, useState, type FormEvent } from 'react';
import { BrandLogo } from './BrandLogo';
import { getAuthSession, listOwnedInvitations, type OwnedInvitation } from '../lib/cloudBackend';
import type { LiveConfig } from '../liveConfig';

type AccountMode = 'login' | 'signup';

function normalizeIdentifier(value: string) {
  const clean = value.trim().replace(/[\s()-]/g, '');
  if (clean.includes('@')) return { email: clean };
  const phone = clean.startsWith('01') ? `+2${clean}` : clean;
  return { phone };
}

interface AccountPageProps {
  mode: AccountMode;
  onSwitchMode: (mode: AccountMode) => void;
  onContinue: () => void;
  onOpenInvitation: (config: Partial<LiveConfig>) => void;
}

export function AccountPage({ mode, onSwitchMode, onContinue, onOpenInvitation }: AccountPageProps) {
  const isSignup = mode === 'signup';
  const [identifier, setIdentifier] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryToken, setRecoveryToken] = useState('');
  const [otp, setOtp] = useState('');
  const [needsOtp, setNeedsOtp] = useState(false);
  const [library, setLibrary] = useState<OwnedInvitation[]>([]);
  const [libraryError, setLibraryError] = useState('');

  useEffect(() => {
    const session = getAuthSession();
    if (session) void listOwnedInvitations(session.access_token).then(setLibrary).catch(() => setLibraryError('تعذّر تحميل الدعوات المحفوظة.'));
    const params = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const tokenHash = params.get('token_hash');
    const type = params.get('type') || hashParams.get('type');
    const hashAccessToken = hashParams.get('access_token');
    if (type === 'recovery' && hashAccessToken) {
      setRecoveryMode(true); setRecoveryToken(hashAccessToken); setMessage('أكد ملكية الحساب. اكتب كلمة المرور الجديدة.');
    }
    const baseUrl = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
    if (!tokenHash || type !== 'signup' || !baseUrl || !anonKey) return;
    void fetch(`${baseUrl}/auth/v1/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: anonKey }, body: JSON.stringify({ token_hash: tokenHash, type: 'email' }) })
      .then(async (response) => { const result = await response.json().catch(() => ({})); if (!response.ok) throw new Error(result.msg || 'تعذّر تأكيد البريد.'); return result; })
      .then(async (result) => { if (result.access_token) { window.localStorage.setItem('luga-auth-session', JSON.stringify({ access_token: result.access_token, refresh_token: result.refresh_token, expires_at: result.expires_at, user: result.user })); setLibrary(await listOwnedInvitations(result.access_token)); } setMessage('تم تأكيد البريد الإلكتروني بنجاح.'); window.history.replaceState({}, '', '/login'); })
      .catch((caught) => setError(caught instanceof Error ? caught.message : 'تعذّر تأكيد البريد.'));
  }, []);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    setError('');
    const env = import.meta.env;
    const baseUrl = (env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
    const anonKey = env.VITE_SUPABASE_ANON_KEY || '';
    if (!baseUrl || !anonKey) {
      setError('تسجيل الحسابات غير متاح حاليًا. حاول مرة أخرى لاحقًا.');
      setBusy(false);
      return;
    }

    if (recoveryMode) {
      if (password.length < 6 || password !== confirmPassword) {
        setError('اكتب كلمة مرور جديدة وتأكد من تطابقها.'); setBusy(false); return;
      }
      try {
        const response = await fetch(`${baseUrl}/auth/v1/user`, { method: 'PUT', headers: { 'Content-Type': 'application/json', apikey: anonKey, Authorization: `Bearer ${recoveryToken}` }, body: JSON.stringify({ password }) });
        if (!response.ok) throw new Error('تعذّر تغيير كلمة المرور.');
        setRecoveryMode(false); setPassword(''); setConfirmPassword(''); setMessage('تم تغيير كلمة المرور. يمكنك تسجيل الدخول الآن.');
      } catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذّر تغيير كلمة المرور.'); }
      finally { setBusy(false); }
      return;
    }

    const normalized = normalizeIdentifier(identifier);
    const isEmail = 'email' in normalized;
    if (isSignup && fullName.trim().length < 3) {
      setError('اكتب اسمك بالكامل.'); setBusy(false); return;
    }
    if (isSignup && password !== confirmPassword) {
      setError('تأكيد كلمة المرور غير مطابق.'); setBusy(false); return;
    }
    try {
      const endpoint = isSignup
        ? `${baseUrl}/auth/v1/signup${isEmail ? `?redirect_to=${encodeURIComponent(`${window.location.origin}/login`)}` : ''}`
        : `${baseUrl}/auth/v1/token?grant_type=password`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: anonKey },
        body: JSON.stringify({ ...normalized, password, ...(isSignup ? { data: { full_name: fullName.trim() } } : {}) }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.msg || result.message || result.error_description || 'تعذّر إكمال الطلب. تحقق من البيانات وحاول مرة أخرى.');
      if (isSignup && result.access_token) {
        window.localStorage.setItem('luga-auth-session', JSON.stringify({ access_token: result.access_token, refresh_token: result.refresh_token, expires_at: result.expires_at, user: result.user }));
        setLibrary(await listOwnedInvitations(result.access_token));
      }
      if (!isSignup && result.access_token) {
        window.localStorage.setItem('luga-auth-session', JSON.stringify({ access_token: result.access_token, refresh_token: result.refresh_token, expires_at: result.expires_at, user: result.user }));
        setLibrary(await listOwnedInvitations(result.access_token));
      }
      if (isSignup && !result.access_token) {
        setNeedsOtp(true);
        setMessage(isEmail ? 'أرسلنا رمز التأكيد إلى بريدك الإلكتروني.' : 'أرسلنا رمز التأكيد برسالة SMS إلى هاتفك.');
      } else {
        setMessage(isSignup ? 'تم إنشاء الحساب بنجاح.' : 'تم تسجيل الدخول بنجاح.');
      }
      setPassword('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'حدث خطأ. حاول مرة أخرى.');
    } finally {
      setBusy(false);
    }
  };

  const requestPasswordReset = async () => {
    const normalized = normalizeIdentifier(identifier);
    if (!('email' in normalized)) {
      setError('استعادة كلمة المرور متاحة عبر البريد الإلكتروني حاليًا.');
      return;
    }
    const baseUrl = (import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
    if (!normalized.email || !baseUrl || !anonKey) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch(`${baseUrl}/auth/v1/recover`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: anonKey }, body: JSON.stringify({ ...normalized, redirect_to: `${window.location.origin}/login` }) });
      if (!response.ok) { const result = await response.json().catch(() => ({})); throw new Error(result.msg || result.message || 'تعذّر إرسال رابط تغيير كلمة المرور.'); }
      setMessage('أرسلنا رابط تغيير كلمة المرور إلى بريدك الإلكتروني بعد التأكد من ملكية الحساب.');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذّر إرسال الرابط.'); }
    finally { setBusy(false); }
  };

  const verifyOtp = async () => {
    const env = import.meta.env;
    const baseUrl = (env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
    const anonKey = env.VITE_SUPABASE_ANON_KEY || '';
    const normalized = normalizeIdentifier(identifier);
    const isEmail = 'email' in normalized;
    setBusy(true); setError('');
    try {
      const response = await fetch(`${baseUrl}/auth/v1/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: anonKey }, body: JSON.stringify({ ...normalized, token: otp.trim(), type: isEmail ? 'email' : 'sms' }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.msg || result.message || 'رمز التأكيد غير صحيح أو انتهت صلاحيته.');
      if (result.access_token) {
        window.localStorage.setItem('luga-auth-session', JSON.stringify({ access_token: result.access_token, refresh_token: result.refresh_token, expires_at: result.expires_at, user: result.user }));
        setLibrary(await listOwnedInvitations(result.access_token));
      }
      setNeedsOtp(false); setMessage('تم تأكيد الحساب بنجاح.');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'تعذّر تأكيد الحساب.'); }
    finally { setBusy(false); }
  };

  const existingSession = getAuthSession();

  return (
    <main dir="rtl" className="min-h-screen bg-[#F8F4EC] px-4 py-10 font-sans text-[#182437]">
      <div className="mx-auto flex min-h-[80vh] max-w-md flex-col items-center justify-center">
        <BrandLogo size="lg" tone="dark" />
        <section className="mt-8 w-full rounded-3xl border border-[#DFD3C3] bg-[#FFFDF9] p-6 shadow-xl sm:p-8">
          <h1 className="text-2xl font-bold">{recoveryMode ? 'تغيير كلمة المرور' : isSignup ? 'إنشاء حساب جديد' : 'تسجيل الدخول'}</h1>
          <p className="mt-2 text-sm text-[#5A6475]">سجّل بالبريد الإلكتروني أو رقم الموبايل للوصول إلى دعواتك.</p>
          <form onSubmit={submit} className="mt-6 space-y-4">
            {isSignup && <label className="block text-sm font-semibold">الاسم بالكامل
              <input required autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} className="mt-1.5 w-full rounded-xl border border-[#D9C7B0] bg-white px-3 py-3 text-start outline-none focus:border-[#C45116]" />
            </label>}
            {!recoveryMode && <label className="block text-sm font-semibold">البريد الإلكتروني أو رقم الموبايل
              <input required autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} className="mt-1.5 w-full rounded-xl border border-[#D9C7B0] bg-white px-3 py-3 text-start outline-none focus:border-[#C45116]" />
            </label>}
            <label className="block text-sm font-semibold">
              كلمة المرور
              <span className="mt-1.5 flex items-center rounded-xl border border-[#D9C7B0] bg-white focus-within:border-[#C45116]"><input required minLength={6} type={showPassword ? 'text' : 'password'} autoComplete={isSignup ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} className="min-w-0 flex-1 bg-transparent px-3 py-3 text-start outline-none" /><button type="button" onClick={() => setShowPassword((value) => !value)} className="px-3 text-lg" aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}>{showPassword ? '◉' : '◌'}</button></span>
            </label>
            {(isSignup || recoveryMode) && <label className="block text-sm font-semibold">تأكيد كلمة المرور
              <span className="mt-1.5 flex items-center rounded-xl border border-[#D9C7B0] bg-white focus-within:border-[#C45116]"><input required minLength={6} type={showConfirmPassword ? 'text' : 'password'} autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="min-w-0 flex-1 bg-transparent px-3 py-3 text-start outline-none" /><button type="button" onClick={() => setShowConfirmPassword((value) => !value)} className="px-3 text-lg" aria-label={showConfirmPassword ? 'إخفاء تأكيد كلمة المرور' : 'إظهار تأكيد كلمة المرور'}>{showConfirmPassword ? '◉' : '◌'}</button></span>
            </label>}
            {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
            {message && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800">{message}</p>}
            <button disabled={busy} type="submit" className="w-full rounded-xl bg-[#C45116] px-4 py-3 font-bold text-white disabled:opacity-60">
              {busy ? 'جارٍ الإرسال…' : isSignup ? 'إنشاء الحساب' : 'تسجيل الدخول'}
            </button>
          </form>
          {!isSignup && !recoveryMode && <button type="button" onClick={requestPasswordReset} className="mt-3 text-sm font-semibold text-[#C45116] underline underline-offset-4">نسيت كلمة المرور؟</button>}
          {needsOtp && <div className="mt-4 flex gap-2"><input inputMode="numeric" value={otp} onChange={(e) => setOtp(e.target.value)} placeholder="رمز التأكيد" className="min-w-0 flex-1 rounded-xl border border-[#D9C7B0] px-3"/><button type="button" disabled={busy || otp.length < 4} onClick={verifyOtp} className="rounded-xl bg-[#182437] px-4 py-2 text-white">تأكيد</button></div>}
          <div className="mt-5 flex items-center justify-between gap-3 text-sm">
            <button type="button" onClick={() => onSwitchMode(isSignup ? 'login' : 'signup')} className="font-semibold text-[#C45116] underline underline-offset-4">
              {isSignup ? 'لديك حساب؟ تسجيل الدخول' : 'مستخدم جديد؟ إنشاء حساب'}
            </button>
            {message && <button type="button" onClick={onContinue} className="font-semibold text-[#182437] underline underline-offset-4">متابعة للرئيسية</button>}
          </div>
          {existingSession && <section className="mt-7 border-t border-[#E6DCD0] pt-5"><h2 className="font-bold">دعواتي المنشورة</h2>{libraryError && <p className="mt-2 text-sm text-red-700">{libraryError}</p>}{library.length === 0 && !libraryError && <p className="mt-2 text-sm text-[#5A6475]">لا توجد دعوات منشورة على هذا الحساب حتى الآن.</p>}<div className="mt-3 space-y-2">{library.map((invite) => <article key={invite.slug} className="flex items-center justify-between gap-3 rounded-xl bg-[#F8F4EC] p-3"><div className="min-w-0"><p className="truncate text-sm font-semibold">{invite.config?.inviteTitle?.ar || invite.config?.slug || 'دعوة منشورة'}</p><a className="text-xs text-[#C45116] underline" href={`${window.location.origin}/i/${invite.slug}`} target="_blank" rel="noreferrer">فتح الرابط المنشور</a></div><button type="button" onClick={() => onOpenInvitation(invite.config)} className="shrink-0 rounded-full bg-[#C45116] px-3 py-2 text-xs font-bold text-white">نسخة جديدة مدفوعة</button></article>)}</div></section>}
        </section>
      </div>
    </main>
  );
}
