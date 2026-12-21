'use client';

import {useAuth} from '@/lib/auth-context';
import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Save,
  CheckCircle2,
  Printer,
  Mic,
  Sparkles,
  Plus,
  Trash2,
  AlertTriangle,
  FlaskConical,
  FileSignature,
} from 'lucide-react';
import { DashboardShell } from '@/components/dashboard-shell';
import { apiFetch } from '@/lib/api';

interface RxItem {
  medicineId?: string;
  medicineName: string;
  dosage: string;
  frequency: string;
  duration: string;
  route: string;
  instructions: string;
  quantity: number;
}

interface WorkspaceData {
  appointment: {
    id: string;
    bookingRef: string;
    queueToken?: { tokenCode: string };
    doctor: { id: string; employee: { user: { fullName: string } }; department: { name: string } };
  };
  consultation: {
    id: string;
    chiefComplaint?: string;
    historyNotes?: string;
    examinationNotes?: string;
    assessmentNotes?: string;
    diagnosis?: string;
    planNotes?: string;
    followUpDate?: string;
    referralDept?: string;
    status: string;
    prescriptions: Array<{ id: string; rxNumber: string; status: string; signatureHash?: string; items: RxItem[] }>;
    versions: Array<{ id: string; versionNumber: number; createdAt: string }>;
  };
  patient: {
    id: string;
    fullName: string;
    mrn: string;
    gender: string;
    bloodGroup?: string;
    allergies: string[];
    chronicConditions: string[];
    vitals: Array<{ id: string; bloodPressure?: string; pulseBpm?: number; temperatureC?: number; spo2Percent?: number; recordedAt: string }>;
    consultations: Array<{ id: string; diagnosis?: string; startedAt: string; doctor: { employee: { user: { fullName: string } } } }>;
    invoices?: {invoiceNumber:string;status:string}[];
    labOrders: Array<{ reports?: {id:string;isVerified:boolean;summary:string}[]; id: string; orderNumber: string; status: string; items: Array<{ test: { name: string } }> }>;
  };
  templates: Array<{ id: string; name: string; specialty: string; diagnosis?: string; advice?: string; items: RxItem[] }>;
  medicines: Array<{ id: string; name: string; genericName: string; strength: string; availableQty: number }>;
  labCatalog: Array<{ id: string; code: string; name: string; category: string }>;
  clinicalSafetyNotice: { drugInteractionProvider: string; message: string };
}

export default function ConsultationWorkspacePage() {
  const {user}=useAuth();
  const { appointmentId } = useParams<{ appointmentId: string }>();
  const router = useRouter();
  const qc = useQueryClient();

  const { data, isLoading, error } = useQuery<WorkspaceData>({
    queryKey: ['consult-workspace', appointmentId],
    queryFn: () => apiFetch(`/clinical/workspace/${appointmentId}`),
    enabled: Boolean(appointmentId),
  });

  const [notes, setNotes] = useState({
    chiefComplaint: '',
    historyNotes: '',
    examinationNotes: '',
    diagnosis: '',
    planNotes: '',
    referralDept: '',
    followUpDate: '',
  });
  const [rxItems, setRxItems] = useState<RxItem[]>([]);
  const [generalAdvice, setGeneralAdvice] = useState('');
  const [selectedLabs, setSelectedLabs] = useState<string[]>([]);
  const [vitals, setVitals] = useState({ bloodPressure: '', pulseBpm: '', spo2Percent: '', temperatureC: '' });
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [medSearch, setMedSearch] = useState('');

  const [saved, setSaved] = useState<typeof notes | null>(null);
  useEffect(() => {
    if (data?.consultation) {
      const initial = {
        chiefComplaint: data.consultation.chiefComplaint || '',
        historyNotes: data.consultation.historyNotes || '',
        examinationNotes: data.consultation.examinationNotes || '',
        diagnosis: data.consultation.diagnosis || '',
        planNotes: data.consultation.planNotes || '',
        referralDept: data.consultation.referralDept || '',
        followUpDate: data.consultation.followUpDate ? data.consultation.followUpDate.slice(0, 10) : '',
      };
      setSaved(initial);
      setNotes(initial);
    }
  }, [data?.consultation?.id]);

  const saveDraft = useMutation({
    mutationFn: (snapshot: typeof notes) =>
      apiFetch(`/clinical/consultations/${data!.consultation.id}/draft`, {
        method: 'PUT',
        body: JSON.stringify(snapshot),
      }),
    onError: () => setStatusMsg('Draft could not be saved. Retry before leaving.'),
    onSuccess: (_, snapshot) => {
      setSaved(snapshot);
      setStatusMsg('Draft saved & versioned.');
      qc.invalidateQueries({ queryKey: ['consult-workspace', appointmentId] });
    },
  });

  const draftAssist = useMutation({
    mutationFn: () =>
      apiFetch<{ draft: string }>('/clinical/draft-assist', {
        method: 'POST',
        body: JSON.stringify({ rawNotes: `${notes.chiefComplaint} ${notes.historyNotes}` }),
      }),
    onSuccess: (res) => {
      setNotes((prev) => ({ ...prev, planNotes: `${prev.planNotes ? prev.planNotes + '\n\n' : ''}${res.draft}` }));
      setStatusMsg('Structured draft inserted — review & edit before approving.');
    },
  });

  const saveVitals = useMutation({
    mutationFn: () =>
      apiFetch(`/clinical/patients/${data!.patient.id}/vitals`, {
        method: 'POST',
        body: JSON.stringify({
          consultationId: data!.consultation.id,
          bloodPressure: vitals.bloodPressure || undefined,
          pulseBpm: vitals.pulseBpm ? Number(vitals.pulseBpm) : undefined,
          spo2Percent: vitals.spo2Percent ? Number(vitals.spo2Percent) : undefined,
          temperatureC: vitals.temperatureC ? Number(vitals.temperatureC) : undefined,
        }),
      }),
    onSuccess: () => {
      setVitals({ bloodPressure: '', pulseBpm: '', spo2Percent: '', temperatureC: '' });
      setStatusMsg('Vitals recorded.');
      qc.invalidateQueries({ queryKey: ['consult-workspace', appointmentId] });
    },
  });

  const approveRx = useMutation({
    mutationFn: () =>
      apiFetch('/clinical/prescriptions/approve', {
        method: 'POST',
        body: JSON.stringify({
          consultationId: data!.consultation.id,
          generalAdvice,
          items: rxItems,
        }),
      }),
    onSuccess: () => {
      setStatusMsg('Prescription digitally approved & routed to Pharmacy!');
      qc.invalidateQueries({ queryKey: ['consult-workspace', appointmentId] });
    },
  });

  const orderLabs = useMutation({
    mutationFn: () =>
      apiFetch('/diagnostics/lab/orders', {
        method: 'POST',
        body: JSON.stringify({
          patientId: data!.patient.id,
          consultationId: data!.consultation.id,
          doctorId: data!.appointment.doctor.id,
          testIds: selectedLabs,
        }),
      }),
    onSuccess: () => {
      setSelectedLabs([]);
      setStatusMsg('Lab order sent to Laboratory queue.');
      qc.invalidateQueries({ queryKey: ['consult-workspace', appointmentId] });
    },
  });

  const completeConsult = useMutation({
    mutationFn: async () => {
      if (notes !== saved) await saveDraft.mutateAsync(notes);
      return apiFetch(`/clinical/consultations/${data!.consultation.id}/complete`, { method: 'POST' });
    },
    onError: () => setStatusMsg('Could not complete consultation. Review your draft and retry.'),
    onSuccess: () => router.push('/dashboard'),
  });

  const failedSnapshot = saveDraft.isError ? saveDraft.variables : null;
  const editable = data?.consultation.status === 'IN_PROGRESS';
  useEffect(() => {
    if (failedSnapshot === notes || !editable || !saved || saved === notes || saveDraft.isPending || completeConsult.isPending) return;
    const timer = window.setTimeout(() => saveDraft.mutate(notes), 1500);
    return () => window.clearTimeout(timer);
  }, [editable, saved, notes, failedSnapshot, saveDraft.isPending, saveDraft.mutate, completeConsult.isPending]);

  // Optional browser Web Speech API voice-to-text note capture
  const startVoiceNote = () => {
    const w = window as unknown as { SpeechRecognition?: new () => { lang: string; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; start: () => void }; webkitSpeechRecognition?: new () => { lang: string; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; start: () => void } };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setStatusMsg('Voice dictation is not supported in this browser.');
      return;
    }
    const rec = new SR();
    rec.lang = 'en-IN';
    rec.onresult = (e) => {
      const text = e.results[0][0].transcript;
      setNotes((prev) => ({ ...prev, historyNotes: `${prev.historyNotes} ${text}`.trim() }));
    };
    rec.start();
    setStatusMsg('Listening for dictation...');
  };

  if (isLoading) return <DashboardShell><div className="p-8 text-sm text-slate-500">Opening clinical workspace...</div></DashboardShell>;
  if (error || !data) return <DashboardShell><div className="rounded-xl bg-rose-50 p-6 text-sm text-rose-700">{(error as Error)?.message || 'Failed to load workspace'}</div></DashboardShell>;

  const filteredMeds = data.medicines.filter((m) =>
    `${m.name} ${m.genericName}`.toLowerCase().includes(medSearch.toLowerCase()),
  );

  return (
    <DashboardShell>
      {/* Top Patient Safety Banner */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4 pb-5">
        <div className="flex items-center gap-3">
          <Link aria-label="Back to dashboard" href="/dashboard" className="btn-secondary p-2"><ArrowLeft className="h-4 w-4" /></Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">{data.patient.fullName}</h1>
              <span className="badge bg-slate-100 text-slate-700 font-mono">{data.patient.mrn}</span>
              {data.appointment.queueToken && (
                <span className="badge bg-brand-100 text-brand-800 font-bold">Token {data.appointment.queueToken.tokenCode}</span>
              )}
              {data.patient.allergies.length > 0 && (
                <span className="badge bg-rose-100 text-rose-800 font-semibold">
                  <AlertTriangle className="h-3 w-3" /> Allergy: {data.patient.allergies.join(', ')}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              {data.patient.gender} · Blood Group: {data.patient.bloodGroup || '—'} · Conditions: {data.patient.chronicConditions.join(', ') || 'None recorded'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button disabled={!editable || saveDraft.isPending || completeConsult.isPending} onClick={() => saveDraft.mutate(notes)} className="btn-secondary py-2 text-xs">
            <Save className="h-3.5 w-3.5" /> Save Draft (v{data.consultation.versions.length})
          </button>
          <button onClick={() => window.print()} className="btn-secondary py-2 text-xs">
            <Printer className="h-3.5 w-3.5" /> Print Rx
          </button>
          <button disabled={!editable || saveDraft.isPending || completeConsult.isPending} onClick={() => completeConsult.mutate()} className="btn-primary py-2 text-xs">
            <CheckCircle2 className="h-3.5 w-3.5" /> Complete & Advance Queue
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="no-print mb-4 rounded-xl bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">{statusMsg}</div>
      )}

      {/* Safety Notice */}
      <div className="no-print mb-5 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span>
          Automatic interaction checking is unavailable. Review allergies and interactions before signing.
        </span>
      </div>

      <div className="consult-layout">
        {/* Left Column: Vitals & Patient History */}
        <div className="no-print space-y-5">
          <div className="card p-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Record Vitals</h2>
            <div className="vitals mt-3 grid gap-2">
              <label>BP (mmHg)<input  value={vitals.bloodPressure} onChange={(e) => setVitals({ ...vitals, bloodPressure: e.target.value })} className="input py-2 text-xs" /></label>
              <label>Pulse (bpm)<input  value={vitals.pulseBpm} onChange={(e) => setVitals({ ...vitals, pulseBpm: e.target.value })} className="input py-2 text-xs" /></label>
              <label>SpO2 (%)<input  value={vitals.spo2Percent} onChange={(e) => setVitals({ ...vitals, spo2Percent: e.target.value })} className="input py-2 text-xs" /></label>
              <label>Temp (°C)<input  value={vitals.temperatureC} onChange={(e) => setVitals({ ...vitals, temperatureC: e.target.value })} className="input py-2 text-xs" /></label>
            </div>
            <button onClick={() => saveVitals.mutate()} className="btn-secondary mt-2.5 w-full py-1.5 text-xs">Save Vitals</button>
            <div className="mt-3 space-y-1.5 text-xs">
              {data.patient.vitals.slice(0, 3).map((v) => (
                <div key={v.id} className="grid gap-1 rounded-lg bg-slate-50 px-2.5 py-1.5 dark:bg-slate-800">
                  <span>BP {v.bloodPressure || '—'} · P {v.pulseBpm || '—'} · SpO2 {v.spo2Percent || '—'}%</span>
                  <span className="text-slate-400">{new Date(v.recordedAt).toLocaleDateString('en-IN')}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="card p-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Previous Consultations</h2>
            <div className="mt-2 space-y-2 text-xs">
              {data.patient.consultations.slice(0, 4).map((c) => (
                <div key={c.id} className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800">
                  <div className="font-semibold">{c.diagnosis || 'Consultation Note'}</div>
                  <div className="text-slate-500">{c.doctor.employee.user.fullName} · {new Date(c.startedAt).toLocaleDateString('en-IN')}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Clinical Notes + Prescription Editor + Printable Sheet */}
        <div className="space-y-5">
          <div className="no-print card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Clinical Notes (SOAP)</h2><span className="chip" role="status">{!editable?"Read only":saveDraft.isPending?"Saving…":notes===saved?"Saved":saveDraft.isError?"Save failed":"Unsaved changes"}</span>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={startVoiceNote} className="btn-secondary py-1.5 text-xs">
                  <Mic className="h-3.5 w-3.5" /> Voice Note
                </button>
                <button type="button" onClick={() => draftAssist.mutate()} className="btn-secondary py-1.5 text-xs">
                  <Sparkles className="h-3.5 w-3.5 text-brand-600" /> Structure Draft
                </button>
              </div>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <input placeholder="Chief Complaint" value={notes.chiefComplaint} onChange={(e) => setNotes({ ...notes, chiefComplaint: e.target.value })} className="input text-xs" />
              <input placeholder="Working Diagnosis" value={notes.diagnosis} onChange={(e) => setNotes({ ...notes, diagnosis: e.target.value })} className="input text-xs font-medium" />
            </div>
            <textarea rows={2} placeholder="History / Symptoms" value={notes.historyNotes} onChange={(e) => setNotes({ ...notes, historyNotes: e.target.value })} className="input mt-3 text-xs" />
            <textarea rows={2} placeholder="Examination Findings" value={notes.examinationNotes} onChange={(e) => setNotes({ ...notes, examinationNotes: e.target.value })} className="input mt-3 text-xs" />
            <textarea rows={3} placeholder="Assessment & Care Plan" value={notes.planNotes} onChange={(e) => setNotes({ ...notes, planNotes: e.target.value })} className="input mt-3 text-xs" />
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <input placeholder="Referral department" value={notes.referralDept} onChange={(e) => setNotes({ ...notes, referralDept: e.target.value })} className="input text-xs" />
              <a className="btn-secondary" href="#follow-up">Set follow-up date</a>
            </div>
          </div>

          {/* Digital Prescription Editor */}
          <div className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">Digital Prescription (Rx)</h2>
                <p className="text-[11px] text-slate-500">Niramaya Care Hospital · {data.appointment.doctor.employee.user.fullName} ({data.appointment.doctor.department.name})</p>
              </div>
              <div className="no-print flex flex-wrap gap-1.5">
                {data.templates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      setRxItems(tpl.items.map((it) => ({ ...it, route: it.route || 'Oral', instructions: it.instructions || '' })));
                      if (tpl.advice) setGeneralAdvice(tpl.advice);
                      if (tpl.diagnosis) setNotes((n) => ({ ...n, diagnosis: tpl.diagnosis! }));
                    }}
                    className="rounded-lg bg-brand-50 px-2.5 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-100"
                  >
                    + {tpl.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Medicine Stock Search */}
            <div className="no-print mt-3 flex gap-2">
              <input
                value={medSearch}
                onChange={(e) => setMedSearch(e.target.value)}
                placeholder="Search pharmacy catalog to add medicine..."
                className="input py-2 text-xs"
              />
              <button
                type="button"
                onClick={() =>
                  setRxItems((prev) => [
                    ...prev,
                    { medicineName: medSearch || '', dosage: '1 Tablet', frequency: 'OD', duration: '5 days', route: 'Oral', instructions: 'After food', quantity: 5 },
                  ])
                }
                className="btn-secondary shrink-0 py-2 text-xs"
              >
                <Plus className="h-3.5 w-3.5" /> Add Row
              </button>
            </div>
            {medSearch && filteredMeds.length > 0 && (
              <div className="no-print mt-2 flex flex-wrap gap-1.5">
                {filteredMeds.slice(0, 5).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setRxItems((prev) => [
                        ...prev,
                        { medicineId: m.id, medicineName: m.name, dosage: '1 Tablet', frequency: 'OD', duration: '5 days', route: 'Oral', instructions: 'After food', quantity: 5 },
                      ]);
                      setMedSearch('');
                    }}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] hover:border-brand-500"
                  >
                    {m.name} <span className={m.availableQty > 0 ? 'text-emerald-600' : 'text-rose-600'}>({m.availableQty} in stock)</span>
                  </button>
                ))}
              </div>
            )}

            <div className="mt-4 space-y-2">
              {rxItems.map((item, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800">
                  <input value={item.medicineName} onChange={(e) => { const n = [...rxItems]; n[idx].medicineName = e.target.value; setRxItems(n); }} placeholder="Medicine" className="input col-span-4 py-1.5 text-xs" />
                  <input value={item.dosage} onChange={(e) => { const n = [...rxItems]; n[idx].dosage = e.target.value; setRxItems(n); }} placeholder="Dose" className="input col-span-2 py-1.5 text-xs" />
                  <input value={item.frequency} onChange={(e) => { const n = [...rxItems]; n[idx].frequency = e.target.value; setRxItems(n); }} placeholder="Freq" className="input col-span-2 py-1.5 text-xs" />
                  <input value={item.duration} onChange={(e) => { const n = [...rxItems]; n[idx].duration = e.target.value; setRxItems(n); }} placeholder="Duration" className="input col-span-2 py-1.5 text-xs" />
                  <input aria-label="Quantity" type="number" min={1} value={item.quantity} onChange={(e) => { const n = [...rxItems]; n[idx].quantity = Number(e.target.value); setRxItems(n); }} className="input col-span-1 py-1.5 text-xs" />
                  <button type="button" aria-label="Remove medicine" onClick={() => setRxItems(rxItems.filter((_, i) => i !== idx))} className="no-print col-span-1 flex justify-center text-rose-500 hover:text-rose-700"><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
              {rxItems.length === 0 && (
                <div className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">
                  Choose a specialty template or search medicines above to build the prescription.
                </div>
              )}
            </div>

            <textarea rows={2} placeholder="General Advice & Precautions" value={generalAdvice} onChange={(e) => setGeneralAdvice(e.target.value)} className="input mt-3 text-xs" />

            <div className="no-print mt-4 flex justify-end">
              <button
                disabled={!editable || rxItems.length === 0 || approveRx.isPending}
                onClick={() => approveRx.mutate()}
                className="btn-primary py-2.5 text-xs"
              >
                <FileSignature className="h-4 w-4" /> Digitally Approve & Send to Pharmacy
              </button>
            </div>

            {data.consultation.prescriptions.length > 0 && (
              <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
                <div className="text-xs font-bold text-slate-500 uppercase">Approved Prescriptions</div>
                <div className="mt-2 space-y-2 text-xs">
                  {data.consultation.prescriptions.map((p) => (
                    <div key={p.id} className="rounded-xl bg-emerald-50/70 p-3 dark:bg-emerald-950/30">
                      <div className="flex justify-between font-semibold text-emerald-900 dark:text-emerald-200">
                        <span>{p.rxNumber} ({p.status})</span>
                        <span className="font-mono text-[10px]">Sig: {p.signatureHash?.slice(0, 12)}…</span>
                      </div>
                      <div className="mt-1 text-slate-600 dark:text-slate-300">
                        {p.items.map((it) => `${it.medicineName} (${it.dosage} ${it.frequency} × ${it.duration})`).join(' · ')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
        <aside className="no-print stack">
          <label className="card p-4 font-semibold">Follow-up date<input id="follow-up" className="input mt-2" disabled={!editable} type="date" value={notes.followUpDate} onChange={e=>setNotes({...notes,followUpDate:e.target.value})}/></label>
          <div className="card p-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Lab Orders & History</h2>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {data.labCatalog.map((t) => {
                const active = selectedLabs.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedLabs((prev) => active ? prev.filter((x) => x !== t.id) : [...prev, t.id])}
                    className={`rounded-lg border px-2.5 py-1 text-xs transition ${active ? 'border-brand-600 bg-brand-50 text-brand-700 font-semibold' : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}
                  >
                    {t.code}
                  </button>
                );
              })}
            </div>
            <button disabled={selectedLabs.length === 0} onClick={() => orderLabs.mutate()} className="btn-secondary mt-3 w-full py-1.5 text-xs">
              <FlaskConical className="h-3.5 w-3.5" /> Order Selected Labs ({selectedLabs.length})
            </button>
            <div className="mt-3 space-y-1.5 text-xs">
              {data.patient.labOrders.slice(0, 4).map((o) => (
                <div key={o.id} className="grid gap-1 rounded-lg bg-slate-50 px-2.5 py-1.5 dark:bg-slate-800">
                  <span className="font-mono font-medium">{o.orderNumber}</span>
                  <span className="text-slate-500">{o.status.replaceAll('_',' ')}</span>
                </div>
              ))}
            </div>
          </div>

          
          <section className="card p-4"><h3>Verified reports</h3>
            {!data.patient.labOrders.some(o=>o.reports?.some(r=>r.isVerified))&&<p className="empty">No verified results in recent orders.</p>}
            {data.patient.labOrders.map(o=>o.reports?.filter(r=>r.isVerified).map(r=><details key={r.id}><summary>{o.orderNumber}</summary>{r.summary}</details>))}
          </section>
          <section className="card p-4"><h3>Note history</h3>
            {!data.consultation.versions.length&&<p>Saved drafts will appear here.</p>}
            {data.consultation.versions.map(v=><div key={v.id} className="line">Version {v.versionNumber} · {new Date(v.createdAt).toLocaleString()}</div>)}
          </section>
          {(user?.role==='CHIEF_DOCTOR_OWNER'||user?.permissions.includes('billing:read'))&&<section className="card p-4"><h3>Billing</h3>{data.patient.invoices?.length?data.patient.invoices.map(i=><p key={i.invoiceNumber}>{i.invoiceNumber} · {i.status}</p>):'No recent invoices.'}</section>}
        </aside>
      </div>
    </DashboardShell>
  );
}
