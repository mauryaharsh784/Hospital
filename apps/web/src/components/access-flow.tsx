'use client';
import {AccessSide,HospitalLinks} from '@/components/access-side';

import React,{useEffect,useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {BadgeCheck,Eye,EyeOff,KeyRound} from 'lucide-react';
import {HospitalPicker} from './hospital-picker';
import {apiFetch,setTokens,selected,choose,bindHome} from '@/lib/api';
import {useAuth} from '@/lib/auth-context';
import {Brand} from './brand';

type Mode='register'|'forgot-password'|'reset-password'|'accept-invitation'|'setup'|'account'|'pending';
const copy:Record<Mode,string>={
  register:'Patient registration','forgot-password':'Recover your account','reset-password':'Set a new password',
  'accept-invitation':'Doctor & staff registration',setup:'Set up hospital ownership',account:'Account settings',pending:'Pending approval'
};
const instructions:Record<Mode,string>={
  register:'Verify a contact to create a patient profile.',
  'forgot-password':'Use the verified email or phone linked to your account.',
  'reset-password':'Enter your recovery code and choose a new password.',
  'accept-invitation':'Ask the hospital owner for a private invitation. The owner assigns your role and department and reviews your credentials before activation.',
  setup:'First installation only. Use the private setup secret supplied by the hospital administrator.',
  account:'Changing your password signs you out on all devices.',
  pending:'Staff applications need hospital owner approval. Once approved, sign in with your invited email or phone and the password you chose.'
};
function Field({name,label,type='text',required=true,auto}:{name:string;label:string;type?:string;required?:boolean;auto?:string}){
  return <label>{label}<input className="input" name={name} type={type} autoComplete={auto} required={required} maxLength={type==='email'?254:100}/></label>
}
export function Password({label,name}:{label:string;name:string}){
  const [show,toggle]=useState(false);
  return <label>{label}<span className="secret-input">
    <input className="input" name={name} required type={show?'text':'password'} autoComplete={name==='current'?'current-password':'new-password'} minLength={name==='current'?6:12}/>
    <button type="button" aria-label={(show?'Hide ':'Show ')+label} aria-pressed={show} onClick={()=>toggle(!show)}>{show?<EyeOff/>:<Eye/>}</button>
  </span></label>
}

export function AccessFlow({mode}:{mode:Mode}){
  const {user,loading,logout}=useAuth();
  const router=useRouter();
  const [busy,wait]=useState(false);
  const [error,fail]=useState('');
  const [notice,inform]=useState('');
  const [done,finish]=useState(false);
  const [token,changeToken]=useState('');
  const [identifier,identify]=useState('');
  const [verifiedTarget,target]=useState('');
  const [cooldown,cool]=useState(0);
  const patient=mode==='register', invite=mode==='accept-invitation', setup=mode==='setup', account=mode==='account';
  const recovery=mode==='forgot-password'||mode==='reset-password';
  const needsCode=patient||recovery;
  useEffect(()=>{
    if(invite&&location.hash){changeToken(location.hash.slice(1));history.replaceState(null,'',location.pathname)}
  },[invite]);
  useEffect(()=>{
    if(!cooldown)return;
    const timer=setTimeout(()=>cool(c=>Math.max(0,c-1)),1000);
    return ()=>clearTimeout(timer);
  },[cooldown]);
  const post=<T,>(path:string,body:object)=>apiFetch<T>('/auth/'+path,{method:'POST',body:JSON.stringify(body)});
  async function requestCode(){
    wait(true);fail('');inform('');
    try{
      const value=identifier.trim().toLowerCase();
      if(!/^([^\s@]+@[^\s@]+\.[^\s@]+|\d{10}|\+[1-9]\d{7,14})$/.test(value))throw Error('Enter a valid email address or phone number.');
      const result=await post<{message:string}>('codes',{identifier:value,purpose:patient?'REGISTER':'RESET'});
      target(value);cool(60);inform(result.message);
    }catch(e){fail((e as Error).message)}finally{wait(false)}
  }
  async function submit(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(needsCode&&!verifiedTarget&&mode!=='reset-password')return requestCode();
    const form=new FormData(e.currentTarget);
    const read=(key:string)=>String(form.get(key)||'').trim();
    const password=String(form.get('password'));
    fail('');wait(true);
    try{
      if(password!==form.get('confirm'))throw Error('The passwords do not match.');
      if(password.length<12||new TextEncoder().encode(password).length>72||!/[A-Z]/.test(password)||!/[a-z]/.test(password)||!/[0-9]/.test(password))throw Error('Use uppercase, lowercase and a number, with 12–72 characters and at most 72 bytes.');
      const credentials={password,code:read('code'),identifier:verifiedTarget||identifier.trim().toLowerCase()};
      if(patient){
        const result=await post<{accessToken:string}>('register',{...credentials,fullName:read('fullName'),browser:true,
          phone:verifiedTarget.includes('@')?read('phone'):verifiedTarget,
          email:verifiedTarget.includes('@')?verifiedTarget:undefined});
        bindHome(selected());setTokens(result.accessToken);location.replace('/patient');return;
      }
      if(recovery)await post('reset-password',credentials);
      if(account){await post('change-password',{current:String(form.get('current')),password});await logout()}
      if(setup)await post('setup',{fullName:read('fullName'),email:read('email'),phone:read('phone'),secret:read('secret'),department:read('department'),
        registrationNumber:read('registrationNumber'),qualification:read('qualification'),specialization:read('specialization'),password});
      if(invite){
        const file=form.get('document') as File;
        if(file.size>1048576)throw Error('PDF must be 1 MB or smaller.');
        const document=file.size?await new Promise<string>((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(String(reader.result).split(',')[1]);
          reader.onerror=()=>reject(Error('Unable to read your file.'));
          reader.readAsDataURL(file);
        }):undefined;
        if(token.includes('?hospital='))choose(new URL(token).searchParams.get('hospital')||'legacy');
        await post('accept-invitation',{token:token.trim().split('#').pop(),password,qualification:read('qualification'),specialization:read('specialization'),registrationNumber:read('registrationNumber'),document});
        router.replace('/pending');return;
      }
      finish(true);inform('');
    }catch(e){fail((e as Error).message)}finally{wait(false)}
  }
  if(done||mode==='pending')return <div className="stack"><BadgeCheck size={36} className="text-teal-600"/><h2 role="status">{done?(setup?'Owner account created':'Password updated'):'Approval required'}</h2><Link className="btn-primary" href="/login">Continue to sign in</Link></div>;
  if(account&&!user)return loading?<p role="status">Loading account…</p>:<Link className="btn-primary" href="/login">Sign in to manage your account</Link>;
  const showFields=!needsCode||!!verifiedTarget||mode==='reset-password';
  return <form onSubmit={submit} className="access-form" aria-busy={busy}>
    {(needsCode||invite)&&<HospitalPicker locked={!!verifiedTarget}/>}
    {account&&user&&<div className="card inset"><b>{user.fullName}</b><p>{user.email||user.phone} · {user.role.replaceAll('_',' ')}</p><Link href={user.role==='PATIENT'?'/patient':'/dashboard'}>Return to dashboard</Link></div>}
    {needsCode&&<>
      <label>Email or phone number<input className="input" autoComplete="username" required value={identifier} readOnly={!!verifiedTarget} onChange={e=>identify(e.target.value)} placeholder="Email or 10-digit phone"/></label>
      {showFields&&<>
        <div className="between"><strong>{patient?'Verify your contact':'Reset password'}</strong>
          {verifiedTarget&&<button type="button" onClick={()=>{target('');inform('');fail('')}}>Edit contact</button>}</div>
        <label>Verification code<input name="code" className="input" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{8}" maxLength={8} required placeholder="8 digits · valid for 10 minutes"/></label>
        <button type="button" disabled={busy||cooldown>0} onClick={requestCode}>{cooldown?'Resend in '+cooldown+'s':'Resend code'}</button>
      </>}
    </>}
    {notice&&<p role="status">{notice}</p>}
    {invite&&<label>Private invitation<input type="password" className="input" value={token} autoComplete="off" onChange={e=>changeToken(e.target.value)} required placeholder="Paste the invitation link or code"/></label>}
    {setup&&<Field label="Setup secret" name="secret" type="password" auto="off"/>}
    {showFields&&(patient||setup)&&<Field name="fullName" label="Full name" auto="name"/>}
    {(setup||patient&&verifiedTarget.includes('@'))&&<Field name="phone" label="Phone number" type="tel" auto="tel"/>}
    {setup&&<><Field name="email" label="Email" type="email"/><Field name="department" label="Department"/></>}
    {(setup||invite)&&<>
      <Field label="Qualification or professional training" name="qualification"/>
      <Field label={invite?'Specialization (doctors)':'Specialization'} name="specialization" required={setup}/>
      <Field label={invite?'Registration number (doctors)':'Registration number'} name="registrationNumber" required={setup}/>
      {invite&&<label>Qualification PDF · up to 1 MB<input className="input" type="file" accept="application/pdf" name="document"/><small>Required for doctors, nurses, pharmacists, radiologists and laboratory technicians.</small></label>}
    </>}
    {account&&<Password label="Current password" name="current"/>}
    {showFields&&<><Password label="New password" name="password"/><small>Use at least 12 characters with uppercase, lowercase and a number.</small><Password label="Confirm password" name="confirm"/></>}
    {error&&<p role="alert">{error}</p>}
    <button type="submit" disabled={busy} className="btn-primary"><KeyRound size={16}/>{busy?'Please wait…':!showFields?'Request verification code':invite?'Submit for approval':setup?'Create owner account':patient?'Verify and create account':account?'Change password':'Reset password'}</button>
    {mode==='forgot-password'&&!showFields&&<Link href="/reset-password">I already have a code</Link>}
  </form>
}

export function AccountPage({mode}:{mode:Mode}){
  return <div className="auth"><AccessSide/>
    <main><div className="auth-box"><Brand/><h1>{copy[mode]}</h1><p>{instructions[mode]}</p><AccessFlow mode={mode}/>
      {mode!=='pending'&&<Link className="back-link" href="/login">Back to sign in</Link>}
    </div></main>
  </div>
}
