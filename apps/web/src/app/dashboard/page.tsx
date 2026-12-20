'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Users,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Stethoscope,
  FlaskConical,
  BedDouble,
  IndianRupee,
  Play,
  PhoneCall,
  UserCheck,
  Coffee,
  ClipboardList,
  PackageOpen,
  Wrench,
  Ambulance,
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { DashboardShell } from '@/components/dashboard-shell';
import { useAuth } from '@/lib/auth-context';
import { apiFetch } from '@/lib/api';
import { formatINR } from '@niramaya/shared';

interface ClinicalStats {
  date: string;
  registeredToday: number;
  totalBooked: number;
  checkedIn: number;
  waiting: number;
  inConsultation: number;
  completed: number;
  notCheckedIn: number;
  cancelled: number;
  missed: number;
  emergency: number;
  remaining: number;
  currentToken: string | null;
  nextToken: string | null;
  estimatedWaitMinutes: number | null;
  pendingLabReports: number;
  admittedPatients: number;
  todayRevenueMinor: number;
  recentActivity: Array<{ id: string; action: string; entityType: string; createdAt: string }>;
}

interface AppointmentRow {
  id: string;
  bookingRef: string;
  slotTime: string;
  visitType: string;
  status: string;
  chiefComplaint?: string;
  patient: { id: string; fullName: string; mrn: string; allergies: string[] };
  doctor: { id: string; onBreak: boolean; employee: { user: { fullName: string } }; department: { name: string } };
  queueToken?: { id: string; tokenCode: string; status: string; priority: string; estimatedWaitMinutes: number | null };
}

interface CommandStats {
  totalPatients: number;
  doctorsOnDuty: number;
  nursesOnDuty: number;
  totalEmployees: number;
  employeesWorking: number;
  employeesOnLeave: number;
  employeesAbsent: number;
  activeDepartments: number;
  pendingTasks: number;
  completedTasks: number;
  availableBeds: number;
  occupiedBeds: number;
  totalBeds: number;
  labWorkload: number;
  pharmacyWorkload: number;
  revenueMinor: number;
  expensesMinor: number;
  equipmentAlerts: number;
  stockAlerts: number;
  ambulanceActive: number;
}

function KpiCard({ label, value, sub, icon: Icon, tone = 'default' }: { label: string; value: string | number; sub?: string; icon: React.ElementType; tone?: 'default' | 'brand' | 'warn' | 'danger' }) {
  const toneCls =
    tone === 'brand'
      ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300'
      : tone === 'warn'
      ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
      : tone === 'danger'
      ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';

  return (
    <div className="card p-4">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-xs font-medium text-slate-500">{label}</div>
          <div className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{value}</div>
          {sub && <div className="mt-1 text-[11px] text-slate-400">{sub}</div>}
        </div>
        <span className={`rounded-xl p-2 ${toneCls}`}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { user, activeWorkspace } = useAuth();
  const qc = useQueryClient();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const router = useRouter();
  const specialty = user?.role === 'PHARMACIST' ? 'pharmacy'
    : user && ['LAB_TECHNICIAN', 'RADIOLOGIST'].includes(user.role) ? 'lab' : null;
  React.useEffect(() => {
    if (specialty) router.replace('/dashboard/operations?tab=' + specialty);
  }, [specialty, router]);
  const isManagement = activeWorkspace === 'management';

  const { data: cStats } = useQuery<ClinicalStats>({
    queryKey: ['clinical-stats', date],
    queryFn: () => apiFetch(`/queue/stats/clinical?date=${date}`),
    enabled: Boolean(user && !specialty && !isManagement),
  });

  const { data: appointments = [] } = useQuery<AppointmentRow[]>({
    queryKey: ['appointments', date],
    queryFn: () => apiFetch(`/queue/appointments?date=${date}`),
    enabled: Boolean(user && !specialty && !isManagement),
  });

  const { data: mStats } = useQuery<CommandStats>({
    queryKey: ['command-center'],
    queryFn: () => apiFetch('/operations/command-center'),
    enabled: Boolean(user && isManagement),
  });

  const checkIn = useMutation({
    mutationFn: ({ id, priority }: { id: string; priority: 'NORMAL' | 'EMERGENCY' }) =>
      apiFetch(`/queue/appointments/${id}/check-in`, { method: 'POST', body: JSON.stringify({ priority }) }),
    onSuccess: () => { setErrMsg(null); qc.invalidateQueries({ queryKey: ['appointments'] }); qc.invalidateQueries({ queryKey: ['clinical-stats'] }); },
    onError: (e: Error) => setErrMsg(e.message),
  });

  const setTokenStatus = useMutation({
    mutationFn: ({ tokenId, status }: { tokenId: string; status: string }) =>
      apiFetch(`/queue/tokens/${tokenId}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => { setErrMsg(null); qc.invalidateQueries({ queryKey: ['appointments'] }); qc.invalidateQueries({ queryKey: ['clinical-stats'] }); },
    onError: (e: Error) => setErrMsg(e.message),
  });

  const toggleBreak = useMutation({
    mutationFn: (onBreak: boolean) =>
      apiFetch(`/queue/doctors/${user?.doctorId}/break`, { method: 'PATCH', body: JSON.stringify({ onBreak }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['appointments'] }),
  });

  React.useEffect(() => {
    const callNext = (event: KeyboardEvent) => {
      if (!event.altKey || event.key.toLowerCase() !== 'n' || event.repeat || isManagement ||
          !user?.permissions.includes('queue:manage') || setTokenStatus.isPending) return;
      const next = appointments.find(a => a.queueToken?.status === 'WAITING' &&
        a.queueToken.tokenCode === cStats?.nextToken);
      if (next?.queueToken) setTokenStatus.mutate({ tokenId: next.queueToken.id, status: 'CALLED' });
    };
    window.addEventListener('keydown', callNext);
    return () => window.removeEventListener('keydown', callNext);
  }, [appointments, cStats, isManagement, setTokenStatus, user]);

  if (specialty) return null;
  return (
    <DashboardShell>
      {isManagement ? (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Hospital Management Command Center</h1>
            <p className="text-sm text-slate-500">Live operational telemetry across workforce, beds, diagnostics & finance — no unnecessary clinical PHI exposed.</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard label="Employees Working Today" value={`${mStats?.employeesWorking ?? '—'} / ${mStats?.totalEmployees ?? '—'}`} sub={`Leave: ${mStats?.employeesOnLeave ?? 0} · Absent: ${mStats?.employeesAbsent ?? 0}`} icon={Users} tone="brand" />
            <KpiCard label="Bed Occupancy" value={`${mStats?.occupiedBeds ?? '—'} / ${mStats?.totalBeds ?? '—'}`} sub={`${mStats?.availableBeds ?? 0} available now`} icon={BedDouble} />
            <KpiCard label="Total Revenue Collected" value={mStats ? formatINR(mStats.revenueMinor) : '—'} sub={`Expenses: ${mStats ? formatINR(mStats.expensesMinor) : '—'}`} icon={IndianRupee} tone="brand" />
            <KpiCard label="Open Staff Tasks" value={mStats?.pendingTasks ?? '—'} sub={`${mStats?.completedTasks ?? 0} completed`} icon={ClipboardList} tone={mStats && mStats.pendingTasks > 5 ? 'warn' : 'default'} />
            <KpiCard label="Doctors on Duty" value={mStats?.doctorsOnDuty ?? '—'} sub={`Nurses: ${mStats?.nursesOnDuty ?? 0}`} icon={Stethoscope} />
            <KpiCard label="Lab / Pharmacy Queue" value={`${mStats?.labWorkload ?? 0} / ${mStats?.pharmacyWorkload ?? 0}`} sub="Pending orders" icon={FlaskConical} />
            <KpiCard label="Stock & Expiry Alerts" value={mStats?.stockAlerts ?? '—'} sub="Requires attention" icon={PackageOpen} tone={mStats && mStats.stockAlerts > 0 ? 'warn' : 'default'} />
            <KpiCard label="Equipment / Ambulance" value={`${mStats?.equipmentAlerts ?? 0} / ${mStats?.ambulanceActive ?? 0}`} sub="Service due / active dispatch" icon={mStats && mStats.ambulanceActive > 0 ? Ambulance : Wrench} tone={mStats && mStats.equipmentAlerts > 0 ? 'danger' : 'default'} />
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="card p-5 lg:col-span-7">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Operational Load Snapshot</h2>
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[
                      { name: 'Working', count: mStats?.employeesWorking || 0 },
                      { name: 'Beds Occ.', count: mStats?.occupiedBeds || 0 },
                      { name: 'Beds Free', count: mStats?.availableBeds || 0 },
                      { name: 'Lab Queue', count: mStats?.labWorkload || 0 },
                      { name: 'Rx Queue', count: mStats?.pharmacyWorkload || 0 },
                      { name: 'Open Tasks', count: mStats?.pendingTasks || 0 },
                    ]}
                  >
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#0D7A6F" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card p-5 lg:col-span-5">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Quick Management Actions</h2>
              <div className="mt-4 grid gap-2.5">
                <Link href="/dashboard/operations?tab=qr" className="btn-secondary justify-start">Manage Dynamic QR Attendance Station</Link>
                <Link href="/dashboard/operations?tab=hr" className="btn-secondary justify-start">Review Employees, Leaves & Payroll</Link>
                <Link href="/dashboard/operations?tab=billing" className="btn-secondary justify-start">Billing, Invoices & Department Revenue</Link>
                <Link href="/dashboard/wards" className="btn-secondary justify-start">Interactive Floor & Bed Occupancy Map</Link>
                <Link href="/dashboard/operations?tab=extended" className="btn-secondary justify-start">Equipment, Blood Bank & Audit Log</Link>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Live Clinical Dashboard</h1>
              <p className="text-sm text-slate-500">Real-time OPD queue, token flow & clinician workbench.</p>
            </div>
            <div className="flex items-center gap-2">
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input py-2 text-xs w-auto" />
              {user?.doctorId && (
                <button onClick={() => toggleBreak.mutate(true)} className="btn-secondary py-2 text-xs">
                  <Coffee className="h-3.5 w-3.5" /> Take Break
                </button>
              )}
              <Link href="/queue-display" target="_blank" className="btn-secondary py-2 text-xs">
                Open Waiting TV
              </Link>
            </div>
          </div>

          {errMsg && (
            <div className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{errMsg}</div>
          )}

          {/* Authoritative Non-Double-Counted KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
            <KpiCard label="Current Token" value={cStats?.currentToken || '—'} sub={`Next: ${cStats?.nextToken || '—'}`} icon={Stethoscope} tone="brand" />
            <KpiCard label="Waiting / Checked-in" value={`${cStats?.waiting ?? 0} / ${cStats?.checkedIn ?? 0}`} sub={`Est. wait: ${cStats?.estimatedWaitMinutes ?? '—'}m`} icon={Clock} />
            <KpiCard label="Completed / Booked" value={`${cStats?.completed ?? 0} / ${cStats?.totalBooked ?? 0}`} sub={`Not arrived: ${cStats?.notCheckedIn ?? 0}`} icon={CheckCircle2} />
            <KpiCard label="Emergency / Missed" value={`${cStats?.emergency ?? 0} / ${cStats?.missed ?? 0}`} sub={`Cancelled: ${cStats?.cancelled ?? 0}`} icon={AlertTriangle} tone={cStats && cStats.emergency > 0 ? 'danger' : 'default'} />
            <KpiCard label="Pending Labs / IPD" value={`${cStats?.pendingLabReports ?? 0} / ${cStats?.admittedPatients ?? 0}`} sub={cStats ? `Today: ${formatINR(cStats.todayRevenueMinor)}` : ''} icon={FlaskConical} />
          </div>

          {/* Live Patient Queue Table */}
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Today’s Patient Queue ({appointments.length})</h2>
              <span className="text-xs text-slate-400">Sorted by slot & priority</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500 dark:bg-slate-800/60">
                  <tr>
                    <th className="px-5 py-3">Token</th>
                    <th className="px-5 py-3">Patient</th>
                    <th className="px-5 py-3">Doctor & Slot</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Quick Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {appointments.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-500">
                        No appointments scheduled for {date}.
                      </td>
                    </tr>
                  ) : (
                    appointments.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                        <td className="px-5 py-3.5 font-mono font-bold text-slate-900 dark:text-white">
                          {a.queueToken ? (
                            <span className="flex items-center gap-1.5">
                              {a.queueToken.tokenCode}
                              {a.queueToken.priority === 'EMERGENCY' && (
                                <span className="badge bg-rose-100 text-rose-700 text-[10px]">EMG</span>
                              )}
                            </span>
                          ) : (
                            <span className="text-xs font-normal text-slate-400">Not checked in</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="font-semibold text-slate-900 dark:text-white">{a.patient.fullName}</div>
                          <div className="text-xs text-slate-500">
                            {a.patient.mrn}
                            {a.patient.allergies.length > 0 && (
                              <span className="ml-2 font-semibold text-rose-600">Allergy: {a.patient.allergies.join(', ')}</span>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-xs">
                          <div className="font-medium text-slate-700 dark:text-slate-200">{a.doctor.employee.user.fullName}</div>
                          <div className="text-slate-500">{a.doctor.department.name} · {a.slotTime}</div>
                        </td>
                        <td className="px-5 py-3.5">
                          <span className={`badge ${
                            a.status === 'IN_CONSULTATION' ? 'bg-emerald-100 text-emerald-800'
                            : a.status === 'CHECKED_IN' ? 'bg-sky-100 text-sky-800'
                            : a.status === 'COMPLETED' ? 'bg-slate-100 text-slate-600'
                            : 'bg-amber-50 text-amber-700'
                          }`}>
                            {a.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            {!a.queueToken && a.status !== 'CANCELLED' && (
                              <button
                                onClick={() => checkIn.mutate({ id: a.id, priority: 'NORMAL' })}
                                className="btn-secondary py-1.5 px-2.5 text-xs"
                              >
                                <UserCheck className="h-3.5 w-3.5" /> Check In
                              </button>
                            )}
                            {a.queueToken && a.queueToken.status === 'WAITING' && (
                              <button
                                onClick={() => setTokenStatus.mutate({ tokenId: a.queueToken!.id, status: 'CALLED' })}
                                className="btn-secondary py-1.5 px-2.5 text-xs"
                              >
                                <PhoneCall className="h-3.5 w-3.5" /> Call
                              </button>
                            )}
                            {a.queueToken && ['WAITING', 'CALLED', 'IN_CONSULTATION'].includes(a.queueToken.status) && (
                              <Link
                                href={`/dashboard/consult/${a.id}`}
                                className="btn-primary py-1.5 px-3 text-xs"
                              >
                                <Play className="h-3.5 w-3.5" /> {a.status === 'IN_CONSULTATION' ? 'Resume Consult' : 'Consult'}
                              </Link>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Live Activity Feed */}
          <div className="card p-5">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Live Audit & Activity Feed</h2>
            <div className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
              {(cStats?.recentActivity || []).slice(0, 6).map((act) => (
                <div key={act.id} className="flex items-center justify-between py-2.5">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{act.action.replace(/_/g, ' ')} · <span className="text-slate-400">{act.entityType}</span></span>
                  <span className="text-slate-400">{new Date(act.createdAt).toLocaleTimeString('en-IN')}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
