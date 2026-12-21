'use client';

import { useAuth } from '@/lib/auth-context';
import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Search, UserPlus, ChevronRight } from 'lucide-react';
import { DashboardShell } from '@/components/dashboard-shell';
import { apiFetch } from '@/lib/api';

interface PatientItem {
  id: string;
  mrn: string;
  qrRefToken: string;
  fullName: string;
  phone: string;
  gender: string;
  bloodGroup?: string;
  allergies: string[];
  chronicConditions: string[];
  isSyntheticDemo: boolean;
}

export default function PatientsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ fullName: '', phone: '', gender: 'MALE' });

  const {user}=useAuth();
  const can=(permission:string)=>user?.role==='CHIEF_DOCTOR_OWNER'||user?.permissions.includes(permission);
  const [page,setPage]=useState(1);
  const [filter,setFilter]=useState('');
  const [id,open]=useState('');
  const drawer=React.useRef<HTMLDialogElement>(null);
  React.useEffect(()=>{open(new URLSearchParams(location.search).get('id')||'')},[]);
  React.useEffect(()=>{if(id) drawer.current?.showModal()},[id]);
  const profile=useQuery<PatientItem & {
    appointments:{id:string;scheduledDate:string;status:string;department?:{name:string}}[];
    consultations:{id:string;startedAt:string;diagnosis?:string;prescriptions:{rxNumber:string;status:string;items:{medicineName:string;dosage:string}[]}[]}[];
    labOrders:{orderNumber:string;reports:{id:string;summary:string;isVerified:boolean}[]}[];
    invoices:{invoiceNumber:string;status:string;totalMinor:number;paidMinor:number}[]
  }>({queryKey:['patient-record',user?.id,id],queryFn:()=>apiFetch('/patients/'+encodeURIComponent(id)),enabled:!!id&&!!can('patients:read'),gcTime:0,refetchOnWindowFocus:false});
  const record=profile.data;
  const { data,isError,isLoading } = useQuery<{ items: PatientItem[]; total: number }>({
    queryKey: ['patients', search,page],
    queryFn: () => apiFetch(`/patients?page=${page}&search=${encodeURIComponent(search)}`),
  });

  const createPatient = useMutation({
    mutationFn: () => apiFetch('/patients', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      setShowAdd(false);
      setForm({ fullName: '', phone: '', gender: 'MALE' });
      qc.invalidateQueries({ queryKey: ['patients'] });
    },
  });

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Patient directory</h1>
            <p className="text-sm text-slate-500">Find a record or register a new patient.</p>
          </div>
          {can("patients:write") && <button onClick={() => setShowAdd(!showAdd)} className="btn-primary py-2 text-xs">
            <UserPlus className="h-4 w-4" /> Register Patient
          </button>}
        </div>

        {showAdd && (
          <form
            onSubmit={(e) => { e.preventDefault(); createPatient.mutate(); }}
            className="card grid gap-3 p-5 sm:grid-cols-4"
          >
            <input required placeholder="Full Name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="input text-xs" />
            <input required placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="input text-xs" />
            <select aria-label="Gender" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} className="input text-xs">
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
              <option value="OTHER">Other</option>
            </select>
            <button type="submit" className="btn-primary text-xs">Save & Generate MRN</button>
          </form>
        )}

        {createPatient.isError&&<p role="alert">Registration failed. Check the details and try again.</p>}
        <div className="flex gap-3 flex-wrap"><div className="relative grow">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
          <input value={search} onChange={(e) => {setPage(1);setSearch(e.target.value)}} placeholder="Search by name, MRN, or phone..." className="input pl-10 text-xs" />
        </div>

        <select className="input max-w-xs" aria-label="Gender on this page" value={filter} onChange={e=>setFilter(e.target.value)}>
          <option value="">All genders on this page</option>{['FEMALE','MALE','OTHER'].map(v=><option key={v}>{v}</option>)}
        </select></div>
        <div className="card overflow-x-auto">
          <table className="w-full text-left"><thead><tr><th>Patient</th><th>Record ID</th><th>Gender</th><th>Registration</th></tr></thead>
          <tbody>{data?.items.filter(p=>!filter||p.gender===filter).map(p=><tr key={p.id}>
            <td><button className="flex items-center gap-3 text-left font-semibold" onClick={()=>open(p.id)}><span className="avatar">{p.fullName.split(' ').slice(0,2).map(n=>n[0]).join('')}</span>{p.fullName}<ChevronRight size={15}/></button></td>
            <td>{p.mrn}</td><td>{p.gender}</td><td><span className="chip">{p.isSyntheticDemo?'Training record':'Registered'}</span></td>
          </tr>)}</tbody></table>
          {!data?.items.some(p=>!filter||p.gender===filter)&&<p className="empty">{isLoading?'Finding patients…':isError?'Directory unavailable. Try again.':'No matching patients on this page.'}</p>}
          <div className="flex gap-3 items-center p-4 flex-wrap"><span className="mr-auto">{data?.total??'–'} records · Page {page}</span><button className="btn-secondary" disabled={page<=1} onClick={()=>setPage(page-1)}>Previous</button><button className="btn-secondary" disabled={page*25>=(data?.total||0)} onClick={()=>setPage(page+1)}>Next</button></div>
        </div>
        <dialog className="drawer" aria-label="Patient record" ref={drawer} onClose={()=>open('')}>
          <button className="btn-secondary mb-4" onClick={()=>drawer.current?.close()}>Close record</button>
          {!record?<p role="status">{profile.isError?'Could not open this record.':'Opening record…'}</p>:<div className="stack">
            <div><h2>{record.fullName}</h2>{record.mrn} · {record.phone}</div>
            <section className="card p-4"><h3>Visits</h3>{!record.appointments.length&&'No visits scheduled.'}{record.appointments.map(a=><p key={a.id} className="py-2">{a.scheduledDate.slice(0,10)} · {a.department?.name} · {a.status}</p>)}</section>
            {(can('consultations:write')||user?.role==='NURSE')&&<>
            <div className="card p-4">Allergies · {record.allergies.join(', ')||'None recorded'}<br/>History · {record.chronicConditions.join(', ')||'None recorded'}</div>
            <section className="card p-4"><h3>Consultations & prescriptions</h3>{!record.consultations.length&&'No consultations recorded.'}{record.consultations.map(c=><details key={c.id} className="py-2"><summary>{c.startedAt.slice(0,10)} · {c.diagnosis||'Visit'}</summary>{c.prescriptions.map(rx=><p key={rx.rxNumber}>{rx.rxNumber} · {rx.status} · {rx.items.map(i=>i.medicineName+' '+i.dosage).join(', ')}</p>)}</details>)}</section>
            <section className="card p-4"><h3>Verified reports</h3>{record.labOrders.flatMap(o=>o.reports.filter(r=>r.isVerified).map(r=><p key={r.id}>{o.orderNumber} · {r.summary}</p>))}<p className="text-slate-500">Separate document attachments are unavailable.</p></section></>}
            {can('billing:read')&&<section className="card p-4"><h3>Billing</h3>{!record.invoices.length&&'No invoices.'}{record.invoices.map(i=><p key={i.invoiceNumber}>{i.invoiceNumber} · {i.status} · ₹{(i.totalMinor-i.paidMinor)/100} outstanding</p>)}</section>}
          </div>}
        </dialog>
      </div>
    </DashboardShell>
  );
}
