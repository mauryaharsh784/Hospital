'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { CalendarCheck, FileText, FlaskConical, ReceiptIndianRupee, ShieldCheck, LogOut } from 'lucide-react';
import { PublicHeader } from '@/components/public-header';
import { useAuth } from '@/lib/auth-context';
import { apiFetch } from '@/lib/api';
import { formatINR } from '@niramaya/shared';

interface Patient360 {
  id: string;
  mrn: string;
  qrRefToken: string;
  fullName: string;
  phone: string;
  bloodGroup?: string;
  allergies: string[];
  consents: Array<{ id: string; scope: string; granted: boolean }>;
  appointments: Array<{ id: string; bookingRef: string; scheduledDate: string; slotTime: string; status: string; doctor: { employee: { user: { fullName: string } } }; queueToken?: { tokenCode: string; status: string; estimatedWaitMinutes: number | null } }>;
  consultations: Array<{ id: string; startedAt: string; diagnosis?: string; prescriptions: Array<{ id: string; rxNumber: string; items: Array<{ medicineName: string; dosage: string; frequency: string; duration: string }> }> }>;
  labOrders: Array<{ id: string; orderNumber: string; status: string; reports: Array<{ id: string; version: number; summary: string }> }>;
  invoices: Array<{ id: string; invoiceNumber: string; totalMinor: number; paidMinor: number; status: string }>;
}

export default function PatientPortalPage() {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);

  const { data: profile } = useQuery<Patient360>({
    queryKey: ['my-patient-360'],
    queryFn: () => apiFetch('/patients/me/profile'),
    enabled: Boolean(user?.patientId),
  });

  const toggleConsent = useMutation({
    mutationFn: ({ scope, granted }: { scope: string; granted: boolean }) =>
      apiFetch(`/patients/${profile!.id}/consent`, { method: 'PUT', body: JSON.stringify({ scope, granted }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['my-patient-360'] }),
  });

  if (loading || !user) return null;

  return (
    <div className="min-h-screen flex flex-col">
      <PublicHeader />
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 space-y-6">{user?.hospital&&user.hospital.id!=='legacy'&&<div className="hospital-banner">{user.hospital.name} {user.hospital.expires&&<> · Synthetic demo only · No real information · Ends {new Date(user.hospital.expires).toLocaleTimeString()} · <a href="/demo">Try another role</a></>}</div>}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">My care</h1>
            <p className="text-sm text-slate-500">Visits, prescriptions and reports for {profile?.fullName || user.fullName}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link className="btn-secondary" href="/account">Account settings</Link>
            <Link href="/book" className="btn-primary py-2 text-xs"><CalendarCheck className="h-3.5 w-3.5" /> Book OPD</Link>
            <button onClick={async () => { await logout(); router.push('/'); }} className="btn-secondary py-2 text-xs"><LogOut className="h-3.5 w-3.5" /> Sign Out</button>
          </div>
        </div>

        {/* Digital Patient Card (Opaque Non-PHI QR Ref) */}
        {profile && (
          <div className="member-card">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs uppercase tracking-widest text-brand-200">Patient identification</div>
                <div className="mt-1 text-2xl font-bold">{profile.fullName}</div>
                <div className="mt-1 font-mono text-sm text-brand-100">MRN: {profile.mrn} · Blood Group: {profile.bloodGroup || '—'}</div>
                {profile.allergies.length > 0 && (
                  <div className="mt-2 inline-block rounded-full bg-rose-500/30 px-3 py-0.5 text-xs">Allergies: {profile.allergies.join(', ')}</div>
                )}
              </div>
              <div className="rounded-xl bg-white p-2 text-center">
                <QRCodeSVG value={profile.qrRefToken} title="Patient reference" size={144} marginSize={4} className="mx-auto max-w-full h-auto"/>
                <div className="text-xs text-slate-700">Show at reception</div>
              </div>
            </div>
          </div>
        )}

        <div className="grid gap-5 lg:grid-cols-2">
          {/* Appointments & Live Tokens */}
          <div className="card p-5">
            <h2 className="text-sm font-bold flex items-center gap-2"><CalendarCheck className="h-4 w-4 text-brand-600" /> Appointments & Live Tokens</h2>
            <div className="mt-3 space-y-2.5 text-xs">
              {(profile?.appointments || []).length === 0 ? <div className="text-slate-400">No appointments booked.</div> : profile?.appointments.map((a) => (
                <div key={a.id} className="flex items-center justify-between rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                  <div>
                    <div className="font-semibold">{a.doctor.employee.user.fullName}</div>
                    <div className="text-slate-500">{a.scheduledDate} · {a.slotTime} · {a.bookingRef}</div>
                  </div>
                  <div className="text-right">
                    {a.queueToken ? (
                      <Link href="/live-queue" className="badge bg-brand-100 text-brand-800 font-mono font-bold">
                        {a.queueToken.tokenCode}
                      </Link>
                    ) : (
                      <span className="badge bg-slate-200 text-slate-700">{a.status}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Approved Prescriptions */}
          <div className="card p-5">
            <h2 className="text-sm font-bold flex items-center gap-2"><FileText className="h-4 w-4 text-brand-600" /> Approved Prescriptions</h2>
            <div className="mt-3 space-y-2.5 text-xs">
              {(profile?.consultations || []).flatMap((c) => c.prescriptions).length === 0 ? (
                <div className="text-slate-400">No approved prescriptions yet.</div>
              ) : (
                profile?.consultations.flatMap((c) => c.prescriptions).map((rx) => (
                  <div key={rx.id} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                    <div className="font-mono font-bold text-brand-700">{rx.rxNumber}</div>
                    <div className="mt-1 text-slate-600 dark:text-slate-300">
                      {rx.items.map((it) => `${it.medicineName} (${it.dosage} ${it.frequency} × ${it.duration})`).join(' · ')}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Verified Lab Reports */}
          <div className="card p-5">
            <h2 className="text-sm font-bold flex items-center gap-2"><FlaskConical className="h-4 w-4 text-brand-600" /> Verified Lab Reports</h2>
            <div className="mt-3 space-y-2 text-xs">
              {(profile?.labOrders || []).flatMap((o) => o.reports).length === 0 ? (
                <div className="text-slate-400">Only verified & released reports appear here.</div>
              ) : (
                profile?.labOrders.flatMap((o) => o.reports).map((r) => (
                  <div key={r.id} className="rounded-xl bg-emerald-50 p-3 text-emerald-900">
                    <div className="font-semibold">Report v{r.version}</div>
                    <div>{r.summary}</div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Invoices & Consent */}
          <div className="card p-5 space-y-4">
            <div>
              <h2 className="text-sm font-bold flex items-center gap-2"><ReceiptIndianRupee className="h-4 w-4 text-brand-600" /> Billing & Receipts</h2>
              <div className="mt-2 space-y-2 text-xs">
                {(profile?.invoices || []).map((inv) => (
                  <div key={inv.id} className="flex items-center justify-between rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                    <span className="font-mono font-semibold">{inv.invoiceNumber}</span>
                    <span>{formatINR(inv.totalMinor)} · <span className="font-semibold">{inv.status}</span></span>
                  </div>
                ))}
              </div>
            </div>

            {profile && (
              <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                <h3 className="text-xs font-bold flex items-center gap-1.5 text-slate-600 dark:text-slate-300"><ShieldCheck className="h-3.5 w-3.5 text-brand-600" /> Privacy & Consent Controls</h3>
                <div className="mt-2 space-y-2 text-xs">
                  {['PORTAL_RELEASE', 'SMS_ALERTS'].map((scope) => {
                    const current = profile.consents.find((c) => c.scope === scope)?.granted ?? false;
                    return (
                      <label key={scope} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800">
                        <span>{scope.replace(/_/g, ' ')}</span>
                        <input type="checkbox" checked={current} onChange={(e) => toggleConsent.mutate({ scope, granted: e.target.checked })} className="accent-brand-600" />
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
