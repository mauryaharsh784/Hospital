'use client';

import { useAuth } from '@/lib/auth-context';
import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { BedDouble, CheckCircle2, Sparkles, Wrench } from 'lucide-react';
import { DashboardShell } from '@/components/dashboard-shell';
import { apiFetch } from '@/lib/api';

interface FloorMapResponse {
  summary: { totalBeds: number; available: number; occupied: number; cleaning: number; maintenance: number; reserved: number };
  wards: Array<{
    id: string;
    name: string;
    floor: string;
    wardType: string;
    beds: Array<{
      id: string;
      bedCode: string;
      status: string;
      admissions: Array<{ id: string; admissionNumber: string; dischargeDraft?:string; wardRounds:{id:string;notes:string;recordedAt:string}[]; patient: { prescriptions:{id:string;rxNumber:string;items:{id:string;medicineName:string;dosage:string;route:string}[]}[]; fullName: string; mrn: string }; doctor: { employee: { user: { fullName: string } } } }>;
    }>;
  }>;
}

interface MarItem {
  id: string;
  medicineName: string;
  instructions?: string;
  dosage: string;
  route: string;
  scheduledFor: string;
  status: string;
  patient: { fullName: string; mrn: string };
}

const BED_STYLES: Record<string, string> = {
  AVAILABLE: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-800',
  OCCUPIED: 'border-sky-300 bg-sky-50 text-sky-900 dark:bg-sky-950/40 dark:text-sky-200 dark:border-sky-800',
  CLEANING: 'border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800',
  MAINTENANCE: 'border-rose-300 bg-rose-50 text-rose-900 dark:bg-rose-950/40 dark:text-rose-200 dark:border-rose-800',
  RESERVED: 'border-violet-300 bg-violet-50 text-violet-900',
};

export default function WardsPage() {
  const {user} = useAuth();
  const clinician = user?.role === 'CHIEF_DOCTOR_OWNER' || user?.role === 'DOCTOR';
  const [selected, select] = useState('');
  const [action, choose] = useState('DRAFT');
  const qc = useQueryClient();
  const [msg, setMsg] = useState<string | null>(null);

  const { data } = useQuery<FloorMapResponse>({ queryKey: ['floor-map'], queryFn: () => apiFetch('/inpatient/floor-map') });
  const { data: mar = [] } = useQuery<MarItem[]>({ queryKey: ['mar-list'], refetchInterval:15000, queryFn: () => apiFetch('/inpatient/mar') });

  const [floor,setFloor]=useState('');
  const [ward,setWard]=useState('');
  const wards=(data?.wards||[]).filter(w=>!floor||w.floor===floor);
  const beds = data?.wards.flatMap(w=>w.beds) ?? [];
  const active = beds.flatMap(b=>b.admissions).find(a=>a.id===selected);
  const care = useMutation({
    mutationFn: (fields: FormData) => {
      const input = Object.fromEntries(fields);
      const discharge = action === 'DISCHARGE';
      return apiFetch('/inpatient/admissions/'+selected+(discharge?'/discharge':'/care'),{
        method:'POST',body:JSON.stringify(discharge?{dischargeDraft:input.notes}:{
          ...input,action,scheduledFor:input.scheduledFor?new Date(String(input.scheduledFor)).toISOString():undefined
        })
      });
    },
    onSuccess:()=>{select('');setMsg('Care record saved.');qc.invalidateQueries({queryKey:['floor-map']});qc.invalidateQueries({queryKey:['mar-list']})},
    onError:(error:Error)=>setMsg(error.message)
  });
  const setBed = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/inpatient/beds/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => { setMsg('Bed status synced live across hospital.'); qc.invalidateQueries({ queryKey: ['floor-map'] }); },
  });

  const recordMar = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/inpatient/mar/${id}/record`, { method: 'POST', body: JSON.stringify({ status }) }),
    onSuccess: () => { setMsg('MAR recorded.'); qc.invalidateQueries({ queryKey: ['mar-list'] }); },
  });

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Beds & inpatient care</h1>
            <p className="text-sm text-slate-500">Hospital occupancy · {data?.summary.occupied} of {data?.summary.totalBeds} beds occupied</p>
          </div>
          {data && (
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="badge bg-emerald-100 text-emerald-800">Available: {data.summary.available}</span>
              <span className="badge bg-sky-100 text-sky-800">Occupied: {data.summary.occupied}</span>
              <span className="badge bg-amber-100 text-amber-800">Cleaning: {data.summary.cleaning}</span>
              <span className="badge bg-rose-100 text-rose-800">Maintenance: {data.summary.maintenance}</span>
            </div>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <select aria-label="Floor" className="input" value={floor} onChange={e=>{setFloor(e.target.value);setWard('')}}><option value="">All floors</option>{Array.from(new Set(data?.wards.map(w=>w.floor))).map(f=><option key={f}>{f}</option>)}</select>
          <select aria-label="Ward" className="input" value={ward} onChange={e=>setWard(e.target.value)}><option value="">All wards</option>{wards.map(w=><option value={w.id} key={w.id}>{w.name}</option>)}</select>
        </div>
        {active && <form key={selected+action} className="card space-y-3 p-5" onSubmit={e=>{e.preventDefault();care.mutate(new FormData(e.currentTarget))}}>
          <h2 className="font-semibold">{active.patient.fullName} · {active.admissionNumber}</h2>
          <select aria-label="Care action" className="input" value={action} onChange={e=>choose(e.target.value)}>
            <option value="DRAFT">Draft discharge summary</option><option value="TRANSFER">Transfer bed</option><option value="HANDOVER">Create clinical handover task</option>
            {clinician && <><option value="ROUND">Record ward round</option><option value="DOSE">Approve scheduled dose</option><option value="DISCHARGE">Review and discharge</option></>}
          </select>
          {action==='TRANSFER' && <select aria-label="Available bed" name="bedId" required className="input">
            <option value="">Choose destination</option>{beds.filter(b=>b.status==='AVAILABLE').map(b=><option key={b.id} value={b.id}>{b.bedCode}</option>)}
          </select>}
          {action==='DOSE' && <>
            <select required className="input" name="itemId" aria-label="Prescription item"><option value="">Choose prescribed medicine</option>
              {active.patient.prescriptions.flatMap(p=>p.items.map(i=><option key={i.id} value={i.id}>{p.rxNumber} · {i.medicineName} · {i.dosage} · {i.route}</option>))}
            </select>
            <label>Scheduled time (local)<input required className="input" type="datetime-local" name="scheduledFor"/></label>
          </>}
          <label>{action==='TRANSFER'?'Transfer reason':action==='DOSE'?'Administration instructions':'Clinical notes'}
            <textarea className="input" required name="notes" defaultValue={['DISCHARGE','DRAFT'].includes(action)?active.dischargeDraft??'':''}/>
          </label>
          <button className="btn-primary" disabled={care.isPending}>{action==='DISCHARGE'?'Approve summary and discharge':action==='DOSE'?'Approve dose':'Save record'}</button>
          <button type="button" className="btn-secondary ml-2" onClick={()=>select('')}>Close</button>
          {active.wardRounds.map(r=><p className="text-sm" key={r.id}>{new Date(r.recordedAt).toLocaleString()} · {r.notes}</p>)}
        </form>}
        {recordMar.error && <p role="alert">{recordMar.error.message}</p>}
        {msg && <div className="rounded-xl bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">{msg}</div>}

        <div className="space-y-5">
          {wards.filter(w=>!ward||ward===w.id).map((w) => (
            <div key={w.id} className="card p-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <BedDouble className="h-4 w-4 text-brand-600" />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">{w.name}</h2>
                  <span className="badge bg-slate-100 text-slate-600 text-[10px]">{w.wardType}</span>
                </div>
                <span className="text-xs text-slate-400">{w.floor}</span>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
                {w.beds.map((bed) => {
                  const adm = bed.admissions[0];
                  return (
                    <div key={bed.id} className={`rounded-2xl border p-3.5 ${BED_STYLES[bed.status] || ''}`}>
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-sm font-bold"><BedDouble className="inline mr-1" size={18}/>{bed.bedCode}</span>
                        <span className="text-[10px] font-semibold uppercase">{bed.status}</span>
                      </div>
                      {adm ? (
                        <div className="mt-2 text-xs">
                          <div className="font-semibold truncate">{adm.patient.fullName}</div>
                          <button className="btn-secondary my-2" onClick={()=>{select(adm.id);choose('DRAFT');setMsg(null);window.scrollTo(0,0)}}>Manage stay</button>
                          <div className="opacity-75 truncate">{adm.doctor.employee.user.fullName}</div>
                        </div>
                      ) : (
                        <div className="mt-2 text-[11px] opacity-70">No active patient</div>
                      )}
                      <div className="mt-3 flex flex-wrap gap-1">
                        {bed.status === 'CLEANING' && (
                          <button onClick={() => setBed.mutate({ id: bed.id, status: 'AVAILABLE' })} className="rounded-lg bg-white/80 px-2 py-1 text-[10px] font-semibold text-emerald-700 hover:bg-white">
                            <Sparkles className="mr-0.5 inline h-3 w-3" /> Mark Ready
                          </button>
                        )}
                        {bed.status === 'AVAILABLE' && (
                          <button onClick={() => setBed.mutate({ id: bed.id, status: 'MAINTENANCE' })} className="rounded-lg bg-white/80 px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-white">
                            <Wrench className="mr-0.5 inline h-3 w-3" /> Maint.
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Nursing Medication Administration Record (MAR) */}
        <div className="card p-5">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Nursing Medication Administration Record (MAR)</h2>
          <div className="mt-3 space-y-2 text-xs">
            {mar.length === 0 ? (
              <div className="py-6 text-center text-slate-400">No pending scheduled medications.</div>
            ) : (
              mar.map((m) => (
                <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                  <div>
                    <span className="font-semibold">{m.patient.fullName}</span> · {m.medicineName} ({m.dosage} {m.route}) · {m.instructions}
                    <div className="text-slate-400">Scheduled: {new Date(m.scheduledFor).toLocaleString('en-IN')} · Status: {m.status}</div>
                  </div>
                  {Date.parse(m.scheduledFor)<=Date.now() && <strong className="text-amber-800 dark:text-amber-200">Due for review</strong>}
                  {(user?.role==='NURSE'||user?.role==='CHIEF_DOCTOR_OWNER') && <>
                    {['DELAYED','MISSED'].map(status=><button className="btn-secondary" key={status} disabled={recordMar.isPending} onClick={()=>recordMar.mutate({id:m.id,status})}>{status}</button>)}
                    <button onClick={() => recordMar.mutate({ id: m.id, status: 'ADMINISTERED' })} className="btn-primary py-1 px-2.5 text-[11px]">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Confirm Given
                    </button>
                  </>}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
