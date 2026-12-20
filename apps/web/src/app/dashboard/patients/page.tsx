'use client';

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Search, UserPlus, QrCode, AlertTriangle } from 'lucide-react';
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
  const [form, setForm] = useState({ fullName: '', phone: '', gender: 'MALE', bloodGroup: 'O+' });

  const { data } = useQuery<{ items: PatientItem[]; total: number }>({
    queryKey: ['patients', search],
    queryFn: () => apiFetch(`/patients?search=${encodeURIComponent(search)}`),
  });

  const createPatient = useMutation({
    mutationFn: () => apiFetch('/patients', { method: 'POST', body: JSON.stringify(form) }),
    onSuccess: () => {
      setShowAdd(false);
      setForm({ fullName: '', phone: '', gender: 'MALE', bloodGroup: 'O+' });
      qc.invalidateQueries({ queryKey: ['patients'] });
    },
  });

  return (
    <DashboardShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Patient 360 Registry</h1>
            <p className="text-sm text-slate-500">Opaque QR references only · Full audit logging on record access.</p>
          </div>
          <button onClick={() => setShowAdd(!showAdd)} className="btn-primary py-2 text-xs">
            <UserPlus className="h-4 w-4" /> Register Patient
          </button>
        </div>

        {showAdd && (
          <form
            onSubmit={(e) => { e.preventDefault(); createPatient.mutate(); }}
            className="card grid gap-3 p-5 sm:grid-cols-4"
          >
            <input required placeholder="Full Name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="input text-xs" />
            <input required placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="input text-xs" />
            <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} className="input text-xs">
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
              <option value="OTHER">Other</option>
            </select>
            <button type="submit" className="btn-primary text-xs">Save & Generate MRN</button>
          </form>
        )}

        <div className="relative max-w-md">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, MRN, or phone..." className="input pl-10 text-xs" />
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {(data?.items || []).map((p) => (
            <div key={p.id} className="card p-5">
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">{p.fullName}</div>
                  <div className="font-mono text-xs text-brand-700 dark:text-brand-300">{p.mrn}</div>
                </div>
                <QrCode className="h-5 w-5 text-slate-400" />
              </div>
              <div className="mt-3 text-xs text-slate-500">
                {p.gender} · Blood: {p.bloodGroup || '—'} · {p.phone}
              </div>
              {p.allergies.length > 0 && (
                <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
                  <AlertTriangle className="h-3 w-3" /> {p.allergies.join(', ')}
                </div>
              )}
              <div className="mt-3 border-t border-slate-100 pt-2.5 text-[10px] font-mono text-slate-400 dark:border-slate-800">
                QR Ref (no PHI): {p.qrRefToken}
              </div>
            </div>
          ))}
        </div>
      </div>
    </DashboardShell>
  );
}
