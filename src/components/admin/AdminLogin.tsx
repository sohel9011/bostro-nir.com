import { useEffect, useState } from 'react';
import { ArrowLeft, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import type { Language } from '../../types/store';
import { signInWithGoogleSmart } from '../../lib/firebase';

interface AdminLoginProps {
  lang: Language;
  onSuccess: (token: string, email: string) => void;
  onBack: () => void;
}

export function AdminLogin({ lang, onSuccess, onBack }: AdminLoginProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfigured, setPasswordConfigured] = useState<boolean | null>(null);
  const [setupMode, setSetupMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/admin/auth-status')
      .then((r) => r.json())
      .then((d: { passwordConfigured?: boolean }) => {
        const configured = Boolean(d.passwordConfigured);
        setPasswordConfigured(configured);
        setSetupMode(!configured);
      })
      .catch(() => setPasswordConfigured(true));
  }, []);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = setupMode ? '/api/admin/setup-password' : '/api/admin/login';
      let res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      let data = (await res.json().catch(() => ({}))) as { token?: string; email?: string; error?: string };
      if (res.status === 409) {
        setSetupMode(false);
        setPasswordConfigured(true);
        res = await fetch('/api/admin/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email.trim(), password }),
        });
        data = (await res.json().catch(() => ({}))) as { token?: string; email?: string; error?: string };
      } else if (res.status === 412) {
        setSetupMode(true);
        setPasswordConfigured(false);
        res = await fetch('/api/admin/setup-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email.trim(), password }),
        });
        data = (await res.json().catch(() => ({}))) as { token?: string; email?: string; error?: string };
      }
      if (!res.ok || !data.token) {
        setError(data.error || 'Authentication failed');
        return;
      }
      onSuccess(data.token, data.email || email.trim());
    } catch {
      setError('Connection error');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async (mode: 'popup' | 'redirect') => {
    setError('');
    setLoading(true);
    try {
      const user = await signInWithGoogleSmart(mode);
      if (!user) return; // redirect initiated
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/google-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      const data = (await res.json()) as { token?: string; email?: string; error?: string };
      if (!res.ok || !data.token) {
        setError(data.error || 'Unauthorized Google account');
        return;
      }
      onSuccess(data.token, data.email || user.email || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-12 bg-[#FAFAFA]">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-7 shadow-sm">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#111827] mb-5 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{lang === 'bn' ? 'স্টোরে ফিরে যান' : 'Back to Store'}</span>
        </button>

        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-xl bg-[#111827] text-white flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#111827]">
              {lang === 'bn' ? 'অ্যাডমিন প্যানেল লগইন' : 'Admin Portal Sign In'}
            </h1>
            <p className="text-xs text-slate-500">
              {setupMode
                ? lang === 'bn'
                  ? 'প্রথমবার অ্যাডমিন পাসওয়ার্ড সেট ও লগইন করুন'
                  : 'First-run admin passcode setup & claim'
                : lang === 'bn'
                  ? 'অনুমোদিত অ্যাডমিন তথ্য দিয়ে প্রবেশ করুন'
                  : 'Enter authorized administrator credentials'}
            </p>
          </div>
        </div>

        <form onSubmit={handlePasswordSubmit} autoComplete="on" className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {lang === 'bn' ? 'অ্যাডমিন ইমেইল' : 'Admin Email'}
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="sohel901190@gmail.com"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#111827]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {setupMode
                ? lang === 'bn'
                  ? 'নতুন অ্যাডমিন পাসওয়ার্ড সেট করুন'
                  : 'Set Admin Passcode'
                : lang === 'bn'
                  ? 'পাসওয়ার্ড'
                  : 'Password'}
            </label>
            <div className="relative flex items-center">
              <input
                type={showPass ? 'text' : 'password'}
                required
                autoComplete={setupMode ? 'new-password' : 'current-password'}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-3.5 pr-14 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#111827]"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-2.5 text-xs font-semibold text-slate-500 hover:text-[#111827] cursor-pointer"
              >
                {showPass ? (lang === 'bn' ? 'লুকান' : 'Hide') : (lang === 'bn' ? 'দেখুন' : 'Show')}
              </button>
            </div>
          </div>

          {error && (
            <p className="text-xs text-[#B91C1C] bg-red-50 border border-red-200 rounded-lg p-2.5">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 bg-[#111827] text-white text-sm font-semibold rounded-lg hover:bg-slate-800 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {setupMode ? <KeyRound className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            <span>
              {loading
                ? '...'
                : setupMode
                  ? lang === 'bn'
                    ? 'পাসওয়ার্ড সেট করে প্রবেশ করুন'
                    : 'Claim Passcode & Sign In'
                  : lang === 'bn'
                    ? 'লগইন করুন'
                    : 'Sign In'}
            </span>
          </button>

          {passwordConfigured === false && (
            <button
              type="button"
              onClick={() => setSetupMode((v) => !v)}
              className="w-full text-xs text-slate-500 hover:text-[#111827] text-center cursor-pointer"
            >
              {setupMode
                ? lang === 'bn'
                  ? 'ইতিমধ্যে সেট করা থাকলে লগইন করুন'
                  : 'Already configured? Switch to Login'
                : lang === 'bn'
                  ? 'প্রথমবার পাসওয়ার্ড সেট করুন'
                  : 'First-run passcode setup'}
            </button>
          )}
        </form>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200" />
          <span className="text-xs text-slate-400">
            {lang === 'bn' ? 'অথবা Google অথরাইজড' : 'OR AUTHORIZED GOOGLE'}
          </span>
          <div className="h-px flex-1 bg-slate-200" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={() => handleGoogleSignIn('popup')}
            className="py-2.5 px-3 border border-slate-200 rounded-lg text-xs font-semibold text-[#111827] hover:bg-slate-50 cursor-pointer"
          >
            {lang === 'bn' ? 'Google সাইন-ইন (Desktop)' : 'Google Sign-In (Popup)'}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => handleGoogleSignIn('redirect')}
            className="py-2.5 px-3 border border-slate-200 rounded-lg text-xs font-semibold text-[#111827] hover:bg-slate-50 cursor-pointer"
          >
            {lang === 'bn' ? 'Google সাইন-ইন (Mobile)' : 'Google Sign-In (Redirect)'}
          </button>
        </div>
      </div>
    </div>
  );
}
