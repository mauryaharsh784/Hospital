'use client';

import React,{useRef,useState} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {MailPlus,Users} from 'lucide-react';
import {DashboardShell} from '@/components/dashboard-shell';
import {useAuth} from '@/lib/auth-context';
import {apiFetch} from '@/lib/api';

type Invitation={fullName:string;email:string;phone:string;departmentId:string;role:string};
type Application=Invitation&{id:string;status:string;qualification?:string;specialization?:string;registrationNumber?:string;expiresAt:string};
type Employee={id:string;designation:string;employeeCode:string;departmentId:string;qualification?:string;
 doctor?:{registrationNumber:string;specialization:string;consultationFee:number;isAvailable:boolean};
 user:{fullName:string;email:string;phone:string;isActive:boolean;role:{code:string};deniedPermissions:string[]}};
type Directory={applications:Application[];employees:Employee[];departments:{id:string;name:string}[];roles:{code:string;permissions:string[]}[]};
const title=(s:string)=>s.replaceAll('_',' ').replaceAll(':',' · ').toLowerCase().replace(/\b\w/g,a=>a.toUpperCase());
function download(data:string){
 const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
 const anchor=document.createElement('a');
 anchor.href=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
 anchor.download='qualification.pdf';anchor.click();setTimeout(()=>URL.revokeObjectURL(anchor.href),5000);
}
export default function Accounts(){
 const {user}=useAuth();
 const owner=user?.role==='CHIEF_DOCTOR_OWNER';
 const cache=useQueryClient();
 const [employee,edit]=useState<Employee>();
 const [role,choose]=useState('');
 const [search,filter]=useState('');
 const [manual,link]=useState('');
 const [status,notify]=useState('');
 const drawer=useRef<HTMLDialogElement>(null);
 const {data,isError}=useQuery<Directory>({queryKey:['staff-accounts',user?.id],queryFn:()=>apiFetch('/auth/staff'),enabled:owner,refetchInterval:30000});
 const action=useMutation({
   mutationFn:({route,body,method='POST'}:{route:string;body?:object;method?:string})=>
     apiFetch<{delivery?:string;url?:string;document?:string}>('/auth/'+route,{method,body:JSON.stringify(body)}),
   onMutate:()=>{link('');notify('')},
   onSuccess:(result)=>{
     if(result.document){download(result.document);return}
     if(result.url)link(result.url);
     notify(result.delivery==='ACCEPTED'?'Invitation accepted by the email provider. Delivery is not confirmed.':result.url?'Email unavailable. Share this private link directly with the invited employee after checking their identity.':'Account records updated.');
     drawer.current?.close();
     for(const key of ['staff-accounts','employees','command-center','pub-docs'])cache.invalidateQueries({queryKey:[key]});
   }
 });
 const busy=action.isPending;
 const alert=action.isError&&<p role="alert">{action.error.message}</p>;
 function invite({fullName,email,phone,departmentId,role}:Invitation){
   action.mutate({route:'invitations',body:{fullName,email,phone,departmentId,role}});
 }
 const departments=data?.departments.map(d=><option value={d.id} key={d.id}>{d.name}</option>);
 const roles=data?.roles.map(r=><option key={r.code} value={r.code}>{title(r.code)}</option>);
 const proof=(id:string)=><button className="btn-secondary" disabled={busy} onClick={()=>action.mutate({route:'documents/'+id,method:'GET'})} type="button">Download PDF</button>;
 const permissions=data?.roles.find(r=>r.code===role)?.permissions||[];
 return <DashboardShell>
  {!owner?<p role="alert">Only the hospital owner can manage staff access.</p>:!data?<p role="status">{isError?'Unable to load accounts.':'Loading staff accounts…'}</p>:
  <main className="stack">
   <header className="page-head"><div><span className="eyebrow">Owner · Access management</span><h1>Employee accounts</h1><p>Invite staff, review credentials and manage access.</p></div><span className="chip"><Users size={16}/>{data.employees.filter(e=>e.user.isActive).length} active employees</span></header>
   {alert}
   {status&&<section className="card inset" role="status">{status}
    {manual&&<label className="block mt-2">Single-use link · expires in 48 hours<input className="input" readOnly value={manual} onFocus={e=>e.target.select()}/><button className="btn-secondary mt-2" onClick={()=>{link('');notify('')}}>Hide link</button></label>}
   </section>}
   <div className="staff-access">
    <div className="stack">
     <section className="card inset"><h2>Invitations & approval</h2>
      {!data.applications.length&&<p className="empty">No open invitations or pending applications.</p>}
      {data.applications.map(a=><div className="line" key={a.id}>
       <div><b>{a.fullName} · {title(a.role)}</b><small>{a.email} · {a.phone}</small><small>{data.departments.find(d=>d.id===a.departmentId)?.name}</small>
        {a.status==='PENDING'?<p>{[a.qualification,a.specialization,a.registrationNumber].filter(Boolean).join(' · ')}</p>:<p>{Date.parse(a.expiresAt)<Date.now()?'Expired':'Expires '+new Date(a.expiresAt).toLocaleString()}</p>}</div>
       <span className="chip">{title(a.status)}</span>
       <div className="flex flex-wrap gap-2">{a.status==='PENDING'?<>{proof(a.id)}<button className="btn-primary" disabled={busy} onClick={()=>{if(confirm('Confirm you verified the identity, role and qualifications of '+a.fullName+' before activation.'))action.mutate({route:'applications/'+a.id,body:{decision:'APPROVE'}})}}>Approve</button></>:
        <button className="btn-secondary" disabled={busy} onClick={()=>invite(a)}>Resend invitation</button>}
        <button className="btn-secondary" disabled={busy} onClick={()=>{if(confirm('Close this invitation or application?'))action.mutate({route:'applications/'+a.id,body:{decision:'REJECT'}})}}>{a.status==='PENDING'?'Reject':'Cancel invitation'}</button></div>
      </div>)}
     </section>
     <section className="card inset"><h2>Staff directory</h2>
      <input className="input" aria-label="Search employees" placeholder="Name, email or employee ID" value={search} onChange={e=>filter(e.target.value)}/>
      {data.employees.filter(e=>[e.user.fullName,e.employeeCode,e.user.email].join(' ').toLowerCase().includes(search.trim().toLowerCase())).map(e=><div className="line" key={e.id}>
        <div><b>{e.user.fullName}</b><small>{e.employeeCode} · {title(e.user.role.code)}</small><small>{e.user.email} · {e.user.phone}</small></div>
        <span className="chip">{e.user.isActive?'Active':'Inactive'}</span>
        <button className="btn-secondary" onClick={()=>{action.reset();edit(e);choose(e.user.role.code);drawer.current?.showModal()}}>Manage</button>
      </div>)}
     </section>
    </div>
    <aside className="card inset"><h2>Invite a colleague</h2><p>Account access starts only after your approval.</p>
     <form className="access-form" onSubmit={e=>{e.preventDefault();invite(Object.fromEntries(new FormData(e.currentTarget)) as Invitation)}}>
      <label>Full name<input name="fullName" className="input" required minLength={2}/></label>
      <label>Work email<input name="email" type="email" className="input" required/></label>
      <label>Phone<input name="phone" type="tel" className="input" required/></label>
      <label>Role<select className="input" required name="role"><option value="">Choose role</option>{roles}</select></label>
      <label>Department<select className="input" required name="departmentId"><option value="">Choose department</option>{departments}</select></label>
      <button className="btn-primary" disabled={busy}><MailPlus size={16}/>{busy?'Working…':'Send invitation'}</button>
     </form>
    </aside>
   </div>
   <dialog className="drawer" ref={drawer} aria-label="Manage employee" onClose={()=>edit(undefined)}>
    {employee&&<><div className="between"><h2>Manage employee</h2><button className="btn-secondary" onClick={()=>drawer.current?.close()}>Close</button></div>
     <form className="access-form" key={employee.id} onSubmit={e=>{
       e.preventDefault();const form=new FormData(e.currentTarget);
       const {enabled,active,available,consultationFee,...rest}=Object.fromEntries(form);
       if(confirm('Save account changes and end existing sessions for '+employee.user.fullName+'?'))
        action.mutate({route:'staff/'+employee.id,method:'PATCH',body:{...rest,active:!!active,deniedPermissions:permissions.filter(p=>!form.getAll('enabled').includes(p)),
          ...(employee.doctor?{available:!!available,consultationFee:Number(consultationFee)}:{})}});
     }}>
      <label>Full name<input name="fullName" className="input" defaultValue={employee.user.fullName} required/></label>
      <label>Designation<input name="designation" className="input" defaultValue={employee.designation} required/></label>
      <label>Qualification<input name="qualification" className="input" defaultValue={employee.qualification||''}/></label>
      {proof(employee.id)}
      <label>Department<select name="departmentId" required className="input" defaultValue={employee.departmentId||''}><option value="">Select department</option>{departments}</select></label>
      <label>Role<select name="role" className="input" value={role} onChange={e=>choose(e.target.value)}>{roles?.filter(r=>(r.props.value==='DOCTOR')===!!employee.doctor)}</select></label>
      {employee.doctor&&<>
       <label>Registration number<input name="registrationNumber" className="input" defaultValue={employee.doctor.registrationNumber} required/></label>
       <label>Specialization<input name="specialization" className="input" defaultValue={employee.doctor.specialization} required/></label>
       <label>Consultation fee (paise)<input name="consultationFee" type="number" className="input" min={0} defaultValue={employee.doctor.consultationFee} required/></label>
       <label className="flex gap-2"><input type="checkbox" name="available" defaultChecked={employee.doctor.isAvailable}/>Available for consultations</label>
      </>}
      <fieldset key={role} className="card inset"><legend>Allowed role permissions</legend>{permissions.map(p=><label className="flex gap-2 py-1" key={p}><input type="checkbox" name="enabled" value={p} defaultChecked={employee.user.role.code!==role||!employee.user.deniedPermissions.includes(p)}/>{title(p)}</label>)}</fieldset>
      <label className="flex gap-2"><input name="active" type="checkbox" defaultChecked={employee.user.isActive}/>Account active</label>
      {alert}<button className="btn-primary" disabled={busy}>Save access changes</button>
     </form></>}
   </dialog>
  </main>}
 </DashboardShell>
}
