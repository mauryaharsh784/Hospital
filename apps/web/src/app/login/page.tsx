'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Activity, ShieldCheck, AlertCircle, UserPlus, LogIn } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { apiFetch, setTokens } from '@/lib/api';

const DEMO_ACCOUNTS = [
  { label: 'Chief Doctor / Owner', email: 'owner@niramaya.demo' },
  { label: 'Doctor', email: 'doctor@niramaya.demo' },
  { label: 'Receptionist', email: 'reception@niramaya.demo' },
  { label: 'Nurse', email: 'nurse@niramaya.demo' },
  { label: 'Pharmacist', email: 'pharmacy@niramaya.demo' },
  { label: 'Lab Technician', email: 'lab@niramaya.demo' },
  { label: 'Accountant', email: 'accountant@niramaya.demo' },
  { label: 'HR Manager', email: 'hr@niramaya.demo' },
  { label: 'Inventory Mgr', email: 'inventory@niramaya.demo' },
  { label: 'Patient (Demo)', email: 'patient@niramaya.demo' },
];

export default function LoginPage() {
  const { login, refreshUser } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [regForm, setRegForm] = useState({ fullName: '', phone: '', email: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const user = await login(identifier, password);
      router.push(user.role === 'PATIENT' ? '/patient' : '/dashboard');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ accessToken: string; refreshToken: string }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(regForm),
      });
      setTokens(res.accessToken, res.refreshToken);
      await refreshUser();
      router.push('/patient');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8F9] dark:bg-slate-950 flex flex-col items-center justify-center px-4 py-10">
      <Link href="/" className="mb-6 flex items-center gap-2.5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
          <Activity className="h-5 w-5" />
        </div>
        <div>
          <div className="text-base font-bold text-slate-900 dark:text-white">Niramaya Care Hospital</div>
          <div className="text-xs text-slate-500">One login · Role-secured access</div>
        </div>
      </Link>

      <div className="grid w-full max-w-4xl gap-6 lg:grid-cols-12">
        <div className="card p-6 sm:p-8 lg:col-span-7">
          <div className="flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(null); }}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold transition ${mode === 'login' ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white' : 'text-slate-500'}`}
            >
              <LogIn className="mr-1.5 inline h-4 w-4" /> Sign In
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(null); }}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold transition ${mode === 'register' ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white' : 'text-slate-500'}`}
            >
              <UserPlus className="mr-1.5 inline h-4 w-4" /> Patient Sign Up
            </button>
          </div>

          {error && (
            <div className="mt-4 flex items-center gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" /> {error}
            </div>
          )}

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Email or Phone Number</label>
                <input
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="owner@niramaya.demo or phone"
                  className="input"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Password</label>
                <input
                  required
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="input"
                />
              </div>
              <button disabled={busy} type="submit" className="btn-primary w-full py-3">
                {busy ? 'Authenticating...' : 'Continue to Portal'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="mt-6 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Full Name</label>
                <input required value={regForm.fullName} onChange={(e) => setRegForm({ ...regForm, fullName: e.target.value })} className="input" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Phone</label>
                  <input required value={regForm.phone} onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })} className="input" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Email (optional)</label>
                  <input type="email" value={regForm.email} onChange={(e) => setRegForm({ ...regForm, email: e.target.value })} className="input" />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Password (min 8 chars)</label>
                <input required minLength={8} type="password" value={regForm.password} onChange={(e) => setRegForm({ ...regForm, password: e.target.value })} className="input" />
              </div>
              <button disabled={busy} type="submit" className="btn-primary w-full py-3">
                {busy ? 'Creating Account...' : 'Create Patient Account'}
              </button>
            </form>
          )}

          <div className="mt-6 flex items-center gap-2 border-t border-slate-100 pt-4 text-xs text-slate-500 dark:border-slate-800">
            <ShieldCheck className="h-4 w-4 text-brand-600 shrink-0" />
            Protected by server-side RBAC, rotating refresh tokens & audit logging.
          </div>
        </div>

        {/* Clearly labeled synthetic demo role helper */}
        <div className="card p-6 lg:col-span-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-brand-600">Synthetic Demo Accounts</div>
          <p className="mt-1 text-xs text-slate-500">
            Click a role to prefill its seeded demo email. Seeded password uses <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">DEMO_SEED_PASSWORD</code> (default: <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">Demo@12345</code>).
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  setMode('login');
                  setIdentifier(acc.email);
                  setPassword('Demo@12345');
                }}
                className="rounded-xl border border-slate-200 px-3 py-2 text-left text-xs transition hover:border-brand-500 hover:bg-brand-50/50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <div className="font-semibold text-slate-900 dark:text-white">{acc.label}</div>
                <div className="truncate text-[10px] text-slate-400">{acc.email}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
