'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { CalendarCheck, CheckCircle2, AlertCircle, Stethoscope } from 'lucide-react';
import { PublicHeader } from '@/components/public-header';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatINR } from '@niramaya/shared';

interface Doc {
  id: string;
  specialization: string;
  consultationFee: number;
  roomNumber?: string;
  employee: { user: { fullName: string } };
  department: { name: string };
}

const SLOTS = ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30', '13:00', '13:30'];

export default function BookAppointmentPage() {
  const { user } = useAuth();
  const { data: doctors = [] } = useQuery<Doc[]>({ queryKey: ['pub-docs'], queryFn: () => apiFetch('/public/doctors') });
  const [doctorId, setDoctorId] = useState('');
  const [scheduledDate, setScheduledDate] = useState(new Date().toISOString().slice(0, 10));
  const [slotTime, setSlotTime] = useState('10:00');
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [result, setResult] = useState<{ bookingRef?: string; error?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const selectedDoc = doctors.find((d) => d.id === doctorId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setResult({ error: 'Please sign in or register as a patient to complete booking.' });
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const res = await apiFetch<{ bookingRef: string }>('/queue/appointments', {
        method: 'POST',
        body: JSON.stringify({ doctorId, scheduledDate, slotTime, chiefComplaint, visitType: 'OPD' }),
      });
      setResult({ bookingRef: res.bookingRef });
    } catch (err) {
      setResult({ error: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <PublicHeader />
      <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
        <div className="card p-6 sm:p-8">
          <div className="flex items-center gap-3 border-b border-slate-100 pb-5 dark:border-slate-800">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
              <CalendarCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">Book OPD Appointment</h1>
              <p className="text-xs text-slate-500">Instant confirmation · Live token issued on reception check-in</p>
            </div>
          </div>

          {!user && (
            <div className="mt-5 flex items-center justify-between gap-3 rounded-xl bg-sky-50 px-4 py-3 text-xs text-sky-800 dark:bg-sky-950/50 dark:text-sky-200">
              <span>Sign in or create a free patient account so your prescriptions & tokens stay linked securely.</span>
              <Link href="/login" className="btn-primary shrink-0 py-1.5 text-xs">Sign In</Link>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">Select Specialist</label>
              <div className="grid gap-3 sm:grid-cols-2">
                {doctors.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setDoctorId(d.id)}
                    className={`rounded-xl border p-3.5 text-left transition ${doctorId === d.id ? 'border-brand-600 bg-brand-50/50 ring-2 ring-brand-600/20 dark:bg-brand-950/40' : 'border-slate-200 hover:border-slate-300 dark:border-slate-700'}`}
                  >
                    <div className="flex items-center gap-2 font-semibold text-sm text-slate-900 dark:text-white">
                      <Stethoscope className="h-4 w-4 text-brand-600" />
                      {d.employee.user.fullName}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">{d.department.name} · {d.specialization}</div>
                    <div className="mt-2 text-xs font-bold text-slate-900 dark:text-white">{formatINR(d.consultationFee)}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">Appointment Date</label>
                <input type="date" required value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} className="input" />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">Preferred Slot</label>
                <select value={slotTime} onChange={(e) => setSlotTime(e.target.value)} className="input">
                  {SLOTS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">Reason for Visit / Chief Complaint (optional)</label>
              <textarea rows={2} value={chiefComplaint} onChange={(e) => setChiefComplaint(e.target.value)} placeholder="Brief note for your doctor..." className="input" />
            </div>

            {selectedDoc && (
              <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-sm dark:bg-slate-800">
                <span className="text-slate-600 dark:text-slate-300">Consultation Fee ({selectedDoc.department.name})</span>
                <span className="font-bold text-slate-900 dark:text-white">{formatINR(selectedDoc.consultationFee)}</span>
              </div>
            )}

            <button disabled={busy || !doctorId} type="submit" className="btn-primary w-full py-3">
              {busy ? 'Confirming...' : 'Confirm Appointment'}
            </button>
          </form>

          {result?.bookingRef && (
            <div className="mt-5 flex items-center gap-3 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">
              <CheckCircle2 className="h-5 w-5 shrink-0" />
              <div>
                Appointment confirmed! Booking Ref: <strong>{result.bookingRef}</strong>. Check your{' '}
                <Link href="/patient" className="underline font-semibold">Patient Portal</Link> or visit reception on arrival for your live token.
              </div>
            </div>
          )}
          {result?.error && (
            <div className="mt-5 flex items-center gap-2 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">
              <AlertCircle className="h-5 w-5 shrink-0" /> {result.error}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
