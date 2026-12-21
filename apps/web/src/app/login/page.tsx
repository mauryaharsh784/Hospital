'use client';
import {AccessSide,HospitalLinks} from '@/components/access-side';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Brand } from '@/components/brand';
import Link from 'next/link';
import { Eye,EyeOff, UserRound, Stethoscope,Users,Building2,ShieldCheck, AlertCircle, UserPlus, LogIn } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { AccessFlow } from '@/components/access-flow';

import {HospitalPicker} from '@/components/hospital-picker';

function CreatedNotice(){
 const [created,set]=useState(false)
 React.useEffect(()=>{set(new URLSearchParams(location.search).has('created'))},[])
 return created?<p className="hospital-banner" role="status">Hospital created. Sign in to configure your workspace.</p>:null
}
export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [role,pick]=useState('Patient');
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [visible,show] = useState(false);
  const [password, setPassword] = useState('');
  const [remember,setRemember]=useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const user = await login(identifier, password,remember);
      router.push(user.onboarding?'/onboarding':user.role === 'PATIENT' ? '/patient' : '/dashboard');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };


  return (
    <div className="auth">
      <AccessSide/>
      <main><div className="auth-box">
        <Brand/>
        <h1>{mode==='login'?'Welcome back':'Create your account'}</h1>
        <p>{mode==='login'?'Sign in to access your care or staff workspace.':'Register to book visits and access your records.'}</p>
          <CreatedNotice/>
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

          {mode==='login'&&<>
          <div className="role-access" aria-label="Choose sign-in view">{['Patient','Doctor','Staff','Owner'].map((r,i)=><button type="button" key={r} aria-pressed={role===r} onClick={()=>pick(r)}>{React.createElement([UserRound,Stethoscope,Users,Building2][i],{size:17})}{r}</button>)}</div>
          <small>{role==='Owner'?'Chief doctor or hospital owner':role==='Patient'?'Patient portal':role+' workspace'} · Use your registered credentials.</small>
          <HospitalPicker/></>}

          {error && (
            <div role="alert" className="mt-4 flex items-center gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" /> {error}
            </div>
          )}

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div>
                <label htmlFor="login-id" className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Email or Phone Number</label>
                <input
                  required
                  id="login-id" aria-label="Email or phone" autoComplete="username" value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Email address or phone"
                  className="input"
                />
              </div>
              <div>
                <label htmlFor="login-pass" className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">Password</label>
                <div className="secret-input"><input
                  required
                  type={visible?'text':'password'} autoComplete="current-password"
                  id="login-pass" aria-label="Password" value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="input"
                /><button type="button" aria-pressed={visible} onClick={()=>show(!visible)}>{visible?<EyeOff/>:<Eye/>}<span className="sr-only">{visible?'Hide':'Show'} password</span></button></div>
              </div>
              <div className="between account-links"><label className="flex items-center gap-2"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/>Remember me</label><Link href="/forgot-password">Forgot password?</Link></div>
              <button disabled={busy} type="submit" className="btn-primary w-full py-3">
                {busy ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
          ) : (
            <AccessFlow mode="register"/>
          )}

          <Link className="btn-secondary mt-4 w-full" href="/accept-invitation">Doctor & staff · Accept invitation</Link>
          <div className="between account-links mt-4"><Link href="/forgot-login">Forgot login ID?</Link></div><div className="mobile-entry"><HospitalLinks/></div>
          <div className="mt-6 flex items-center gap-2 border-t border-slate-100 pt-4 text-xs text-slate-500 dark:border-slate-800">
            <ShieldCheck className="h-4 w-4 text-brand-600 shrink-0" />
            Sign out when you finish on a shared device.
          </div>
        </div>


      </main>
    </div>
  );
}
