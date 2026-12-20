'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  LayoutDashboard,
  Users,
  BedDouble,
  Pill,
  FlaskConical,
  ReceiptIndianRupee,
  QrCode,
  ClipboardList,
  ShieldAlert,
  LogOut,
  Wifi,
  WifiOff,
  Search,
  Bell,
  Moon,
  Sun,
  Globe,
  ArrowLeftRight,
  Stethoscope,
  Building2,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { DICT } from '@/lib/i18n';
import { apiFetch } from '@/lib/api';
import { getRealtimeSocket, isNewEvent } from '@/lib/socket';
import { REALTIME_EVENTS, ROLE_LABELS } from '@niramaya/shared';

interface SearchResults {
  patients: Array<{ id: string; mrn: string; fullName: string }>;
  doctors: Array<{ id: string; employee: { user: { fullName: string } }; department: { name: string } }>;
  medicines: Array<{ id: string; name: string; strength: string }>;
  tasks: Array<{ id: string; title: string; status: string }>;
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const { user, loading, lang, setLang, dark, toggleDark, activeWorkspace, setActiveWorkspace, logout } = useAuth();
  const t = DICT[lang];
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const [connected, setConnected] = useState(false);
  const [query, setQuery] = useState('');
  const [searchRes, setSearchRes] = useState<SearchResults | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
    if (!loading && user?.role === 'PATIENT') router.replace('/patient');
  }, [loading, user, router]);

  // Global authenticated Socket.IO listener for instant zero-refresh sync across all dashboards
  useEffect(() => {
    if (!user) return;
    const socket = getRealtimeSocket(false);
    const onConnect = () => {
      setConnected(true);
      qc.invalidateQueries(); // Authoritative resync after reconnect
    };
    const onDisconnect = () => setConnected(false);

    const onEvent = (env: { eventId?: string; eventName?: string }) => {
      if (env.eventName === REALTIME_EVENTS.ATTENDANCE_PUNCHED) qc.invalidateQueries({queryKey:['station-code']});
      if (!isNewEvent(env?.eventId)) return;
      qc.invalidateQueries({ queryKey: ['clinical-stats'] });
      qc.invalidateQueries({ queryKey: ['appointments'] });
      qc.invalidateQueries({ queryKey: ['command-center'] });
      qc.invalidateQueries({ queryKey: ['floor-map'] });
      qc.invalidateQueries({ queryKey: ['pharmacy-orders'] });
      qc.invalidateQueries({ queryKey: ['lab-orders'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['tasks'] });
      qc.invalidateQueries({queryKey:['mar-list']});
      qc.invalidateQueries({queryKey:['employees']});
      qc.invalidateQueries({ queryKey: ['attendance'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    Object.values(REALTIME_EVENTS).forEach((evtName) => socket.on(evtName, onEvent));
    setConnected(socket.connected);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      Object.values(REALTIME_EVENTS).forEach((evtName) => socket.off(evtName, onEvent));
    };
  }, [user, qc]);

  useEffect(() => {
    if (query.trim().length < 2) {
      setSearchRes(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch<SearchResults>(`/operations/search?q=${encodeURIComponent(query.trim())}`);
        setSearchRes(res);
      } catch {
        setSearchRes(null);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  const { data: notifications = [] } = useQuery<Array<{ id: string; title: string; body: string; isRead: boolean }>>({
    queryKey: ['notifications'],
    queryFn: () => apiFetch('/operations/notifications'),
    enabled: Boolean(user),
  });

  React.useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        document.getElementById('dashboard-search')?.focus();
      }
      if (e.altKey && e.key.toLowerCase() === 'w' && user?.role === 'CHIEF_DOCTOR_OWNER') {
        e.preventDefault();
        setActiveWorkspace(activeWorkspace === 'clinical' ? 'management' : 'clinical');
        router.push('/dashboard');
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [activeWorkspace, router, setActiveWorkspace, user]);

  const { data: doses = [] } = useQuery<{scheduledFor:string}[]>({
    queryKey:['mar-list'], queryFn:()=>apiFetch('/inpatient/mar'),refetchInterval:15000,
    enabled:user?.role==='NURSE'
  });
  const due = doses.filter(d=>Date.parse(d.scheduledFor)<=Date.now()).length;
  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F8F9] dark:bg-slate-950">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" />
      </div>
    );
  }

  const canSwitchWorkspace = user.role === 'CHIEF_DOCTOR_OWNER';
  const unread = notifications.reduce((sum,n)=>sum+Number(!n.isRead),0);


  const clinicalNav = [
    { href: '/dashboard/operations?tab=tasks', label: 'Staff Tasks', icon: ClipboardList },
    { href: '/dashboard', label: 'Live OPD & Queue', icon: LayoutDashboard },
    { href: '/dashboard/patients', label: 'Patient 360', icon: Users },
    { href: '/dashboard/wards', label: 'Wards, Beds & MAR', icon: BedDouble },
    { href: '/dashboard/operations?tab=lab', label: 'Lab & Radiology', icon: FlaskConical },
    { href: '/dashboard/operations?tab=pharmacy', label: 'Pharmacy', icon: Pill },
    { href: '/dashboard/operations?tab=qr', label: 'QR Attendance', icon: QrCode },
  ];

  const managementNav = [
    { href: '/dashboard', label: 'Command Center', icon: LayoutDashboard },
    { href: '/dashboard/operations?tab=billing', label: 'Billing & Finance', icon: ReceiptIndianRupee },
    { href: '/dashboard/operations?tab=hr', label: 'HR & Payroll', icon: Users },
    { href: '/dashboard/operations?tab=qr', label: 'QR Attendance', icon: QrCode },
    { href: '/dashboard/operations?tab=tasks', label: 'Staff Tasks', icon: ClipboardList },
    { href: '/dashboard/wards', label: 'Bed Occupancy', icon: BedDouble },
    { href: '/dashboard/operations?tab=extended', label: 'Hospital Ops', icon: ShieldAlert },
  ];

  const navItems = (activeWorkspace === 'management' ? managementNav : clinicalNav).filter(({ href }) => {
    if (canSwitchWorkspace) return true;
    const requirements: Record<string, string[]> = {
      '/dashboard': ['workspace:clinical', 'workspace:management'],
      '/dashboard/wards': ['wards:manage'],
      '/dashboard/patients': ['patients:read'],
      lab: ['lab:order', 'lab:process', 'radiology:report', 'radiology:order'],
      pharmacy: ['pharmacy:inventory'], billing: ['billing:read'],
      hr: ['hr:employees'], extended: ['ops:extended'],
    };
    return requirements[href.split('?tab=').pop()!]?.some(k => user.permissions.includes(k)) ?? true;
  });

  return (
    <div className="flex min-h-screen bg-[#F6F8F9] dark:bg-slate-950">
      {/* Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-100 px-5 dark:border-slate-800">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white">
            <Activity className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-bold text-slate-900 dark:text-white">{t.brand}</div>
            <div className="text-[11px] text-slate-500">
              {activeWorkspace === 'management' ? t.managementWorkspace : t.clinicalWorkspace}
            </div>
          </div>
        </div>

        {/* Single-account Workspace Switcher for Chief Doctor / Owner */}
        {canSwitchWorkspace && (
          <div className="border-b border-slate-100 p-3 dark:border-slate-800">
            <button
              onClick={() => { setActiveWorkspace(activeWorkspace === 'clinical' ? 'management' : 'clinical'); router.push('/dashboard'); }}
              className="flex w-full items-center justify-between rounded-xl border border-brand-200 bg-brand-50/70 px-3 py-2 text-xs font-semibold text-brand-800 transition hover:bg-brand-100 dark:border-brand-800 dark:bg-brand-950/50 dark:text-brand-200"
            >
              <span className="flex items-center gap-2">
                {activeWorkspace === 'clinical' ? <Building2 className="h-3.5 w-3.5" /> : <Stethoscope className="h-3.5 w-3.5" />}
                {activeWorkspace === 'clinical' ? 'Switch to Management' : 'Switch to Clinical'}
              </span>
              <ArrowLeftRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href.split('?')[0];
            return (
              <Link
                key={item.label}
                href={item.href}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  active && !item.href.includes('?')
                    ? 'bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 p-4 dark:border-slate-800">
          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">{user.fullName}</div>
          <div className="text-xs text-slate-500">{ROLE_LABELS[user.role]?.[lang] || user.role}</div>
          <button
            onClick={async () => {
              await logout();
              router.push('/login');
            }}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" /> {t.logout}
          </button>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="relative min-w-0 flex-1 max-w-md">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search hospital records" id="dashboard-search" placeholder="Search patients, MRN, doctors, medicines..."
              className="input py-2 pl-9 text-xs"
            />
            {searchRes && (
              <div className="absolute left-0 right-0 top-11 z-50 rounded-2xl border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-700 dark:bg-slate-900 text-xs space-y-2">
                {searchRes.patients.length > 0 && (
                  <div>
                    <div className="px-2 pb-1 text-[10px] font-semibold uppercase text-slate-400">Patients</div>
                    {searchRes.patients.map((p) => (
                      <Link key={p.id} href={`/dashboard/patients?id=${p.id}`} onClick={() => setQuery('')} className="block rounded-lg px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800">
                        <span className="font-semibold">{p.fullName}</span> <span className="text-slate-400">{p.mrn}</span>
                      </Link>
                    ))}
                  </div>
                )}
                {searchRes.medicines.length > 0 && (
                  <div>
                    <div className="px-2 pb-1 text-[10px] font-semibold uppercase text-slate-400">Medicines</div>
                    {searchRes.medicines.map((m) => (
                      <div key={m.id} className="px-2 py-1">{m.name} ({m.strength})</div>
                    ))}
                  </div>
                )}
                {searchRes.patients.length === 0 && searchRes.medicines.length === 0 && searchRes.doctors.length === 0 && (
                  <div className="px-2 py-1 text-slate-400">No matches found</div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className={`badge hidden sm:inline-flex ${connected ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-amber-50 text-amber-700'}`}>
              {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              {connected ? 'Live Sync' : 'Reconnecting'}
            </span>
            <button onClick={() => setLang(lang === 'en' ? 'hi' : 'en')} className="btn-secondary p-2 text-xs" aria-label="Toggle language">
              <Globe className="h-4 w-4" />
            </button>
            <button onClick={toggleDark} className="btn-secondary p-2" aria-label="Toggle dark mode">
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <div className="relative">
              <button onClick={() => setNotifOpen(!notifOpen)} className="btn-secondary relative p-2" aria-label="Notifications">
                <Bell className="h-4 w-4" />
                {unread > 0 && <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-600 text-[10px] font-bold text-white">{unread}</span>}
              </button>
              {notifOpen && (
                <div className="absolute right-0 top-12 z-50 w-80 rounded-2xl border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                  <div className="border-b border-slate-100 pb-2 text-xs font-bold dark:border-slate-800">Notifications</div>
                  <div className="mt-2 max-h-64 space-y-2 overflow-y-auto text-xs">
                    {notifications.length === 0 ? (
                      <div className="py-4 text-center text-slate-400">No notifications yet.</div>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800">
                          <div className="font-semibold">{n.title}</div>
                          <div className="text-slate-500">{n.body}</div>
                          {!n.isRead && <button className="btn-secondary mt-1" onClick={async () => {
                            await apiFetch('/operations/notifications/'+n.id+'/read',{method:'PATCH'});
                            qc.invalidateQueries({queryKey:['notifications']});
                          }}>Mark read</button>}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <nav aria-label="Mobile workspace" className="flex gap-2 overflow-x-auto bg-white p-3 dark:bg-slate-900 lg:hidden">
          {navItems.map(item => <Link className="btn-secondary shrink-0 text-xs" key={item.href} href={item.href}>{item.label}</Link>)}
          <button className="btn-secondary shrink-0" onClick={() => logout()}>Sign out</button>
        </nav>
        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          {user.role==='NURSE' && due>0 && <div role="status" className="mb-4 rounded-xl bg-amber-100 p-3 text-sm font-semibold text-amber-950">
            <Link href="/dashboard/wards">{due} medication reminders due · Review MAR</Link>
          </div>}
          {children}</main>
      </div>
    </div>
  );
}
