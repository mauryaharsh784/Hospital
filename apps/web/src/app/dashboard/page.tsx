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
  Pill, PackageOpen,
  Wrench,
  Ambulance,
} from 'lucide-react';
import { CalendarDays, Activity, ArrowUpRight, ChevronRight, PanelTop, CircleCheck, AlarmClock } from 'lucide-react';
import dynamic from 'next/dynamic';
const ActivityTrend=dynamic(()=>import('@/components/activity-trend'),{ssr:false,loading:()=> <div className="skeleton">Loading chart…</div>});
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

function Metric({icon:Icon,label,value,hint}:{icon:React.ElementType;label:string;value:React.ReactNode;hint?:string}){
  return <section className="metric card"><i><Icon size={21}/></i><div><span>{label}</span><strong>{value??'—'}</strong>{hint&&<small>{hint}</small>}</div></section>
}
const initials=(s:string)=>s.replace(/^Dr\.\s*/,'').split(' ').slice(0,2).map(x=>x[0]).join('');
const words=(s:string)=>s.toLowerCase().replaceAll('_',' ');
function BarRow({label,n,total}:{label:string;n:number;total:number}){
  return <div className="meter"><div>{label}<b>{n}</b></div><progress aria-label={label} value={n} max={Math.max(1,total)}/></div>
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

  const { data: cStats, isError:statsError } = useQuery<ClinicalStats>({
    queryKey: ['clinical-stats', date],
    queryFn: () => apiFetch(`/queue/stats/clinical?date=${date}`),
    enabled: Boolean(user && !specialty && !isManagement),
  });

  const { data: appointments = [],isLoading,isError:queueError } = useQuery<AppointmentRow[]>({
    queryKey: ['appointments', date],
    queryFn: () => apiFetch(`/queue/appointments?date=${date}`),
    enabled: Boolean(user && !specialty && !isManagement),
  });

  const { data: mStats,isError:managementError } = useQuery<CommandStats>({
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

  const [view,setView]=useState('All');
  const can=(key:string)=>user?.role==='CHIEF_DOCTOR_OWNER'||!!user?.permissions.includes(key);
  const {data:billing}=useQuery<{outstandingMinor:number}>({queryKey:['rev-summary'],queryFn:()=>apiFetch('/billing/summary'),enabled:isManagement&&can('billing:read')});
  const {data:registry}=useQuery<{total:number}>({queryKey:['patients','total-count'],queryFn:()=>apiFetch('/patients?limit=1'),enabled:!!user?.doctorId&&can('patients:read')&&!isManagement});
  const {data:tasks=[]}=useQuery<{id:string;title:string;assigneeId?:string;dueAt?:string;status:string;isClinical:boolean}[]>({queryKey:['tasks'],queryFn:()=>apiFetch('/operations/tasks'),enabled:can('tasks:manage')});
  const {data:directory=[]}=useQuery<{id:string;isAvailable:boolean;onBreak:boolean}[]>({queryKey:['doctor-status'],queryFn:()=>apiFetch('/public/doctors'),enabled:!!user?.doctorId,refetchInterval:60000});
  const me=directory.find(d=>d.id===user?.doctorId);
  const [since,setSince]=useState(7);
  const {data:history=[]}=useQuery<{date:string;totalBooked:number;todayRevenueMinor:number}[]>({
    queryKey:['daily-history',since],enabled:isManagement&&can('workspace:clinical')&&can('billing:read'),
    queryFn:async()=>Promise.all(Array.from({length:since},(_,i)=>apiFetch<{date:string;totalBooked:number;todayRevenueMinor:number}>('/queue/stats/clinical?date='+new Date(Date.now()-(since-i-1)*86400000).toISOString().slice(0,10))))
  });
  if(specialty)return null;
  const m=mStats,s=cStats;
  const hr=user?.role==='HR_MANAGER', stock=user?.role==='INVENTORY_MANAGER',finance=user?.role==='ACCOUNTANT';
  const managementTitle=hr?'Workforce overview':stock?'Inventory & equipment':finance?'Finance overview':'Command center';
  const frontDesk=user?.role==='RECEPTIONIST',nursing=user?.role==='NURSE';
  const upcoming=appointments.filter(a=>a.status==='BOOKED');
  const current=appointments.find(a=>a.queueToken?.tokenCode===s?.currentToken&&a.queueToken);
  const rows=appointments.filter(a=>view==='All'||(view==='Waiting'?['WAITING','CALLED'].includes(a.queueToken?.status||''):view==='Upcoming'?a.status==='BOOKED':a.status==='COMPLETED'));
  const activeTasks=tasks.filter(t=>!['VERIFIED','COMPLETED','CANCELLED'].includes(t.status));
  const assigned=activeTasks.filter(t=>t.assigneeId===user?.employeeId);
  const pct=s?.totalBooked?Math.round(s.completed*100/s.totalBooked):0;
  const today=new Date().toISOString().slice(0,10);
  const greeting=new Date().getHours()<12?'Good morning':new Date().getHours()<17?'Good afternoon':'Good evening';
  const when=new Date(date+'T12:00').toLocaleDateString('en-IN',{weekday:'long',month:'long',day:'numeric',year:'numeric'});
  return <DashboardShell>
    {isManagement?<div className="work">
      <header className="page-head"><div><small>Hospital management</small><h1>{managementTitle}</h1><p>Hospital-wide snapshot · {new Date().toLocaleDateString('en-IN',{dateStyle:'long'})}</p></div>
        <Link className="btn-primary" href={'/dashboard/operations?tab='+(hr?'hr':stock?'pharmacy':finance?'billing':'tasks')}>{hr?'Manage employees':stock?'Medicine stock':finance?'Review invoices':'Staff tasks'} <ArrowUpRight size={16}/></Link></header>
      {!m ? <p role="status">{managementError?'Unable to load operations. Please retry.':'Loading hospital activity…'}</p>:<>
      <div className="metrics">
        {hr?<><Metric icon={Users} label="Employees" value={m.totalEmployees}/><Metric icon={UserCheck} label="On duty" value={m.employeesWorking}/><Metric icon={CalendarDays} label="On leave" value={m.employeesOnLeave}/><Metric icon={Clock} label="No attendance" value={m.employeesAbsent}/></>:stock?<><Metric icon={PackageOpen} label="Stock alerts" value={m.stockAlerts}/><Metric icon={Wrench} label="Equipment alerts" value={m.equipmentAlerts}/><Metric icon={Pill} label="Pharmacy orders" value={m.pharmacyWorkload}/><Metric icon={ClipboardList} label="Open tasks" value={m.pendingTasks}/></>:<>
        <Metric icon={Users} label="Total patients" value={m.totalPatients}/>
        <Metric icon={IndianRupee} label="Net collections" value={formatINR(m.revenueMinor)}/>
        <Metric icon={ClipboardList} label="Expenses" value={formatINR(m.expensesMinor)}/>
        <Metric icon={Clock} label="Outstanding dues" value={billing?formatINR(billing.outstandingMinor):'—'}/></>}
      </div>
      <div className="overview">
        <div className="stack">
          {can('workspace:clinical')&&can('billing:read')&&<section className="card inset">
            <div className="between"><h2>Activity over time</h2><select className="input" aria-label="History period" value={since} onChange={e=>setSince(Number(e.target.value))}><option value="7">Last 7 days</option><option value="14">Last 14 days</option></select></div>
            {(['todayRevenueMinor','totalBooked'] as const).map(key=><div key={key} className="mt-5"><h3>{key==='totalBooked'?'Appointments booked':'Net revenue (₹)'}</h3>
            {history.filter(d=>d[key]!==0).length<2?<p className="empty">A trend will appear after two days of recorded activity.</p>:
            <ActivityTrend history={history} measure={key}/>}</div>)}
          </section>}
          <section className="card inset"><h2>Department queues</h2><BarRow label="Laboratory orders" n={m.labWorkload} total={m.labWorkload+m.pharmacyWorkload}/><BarRow label="Pharmacy orders" n={m.pharmacyWorkload} total={m.labWorkload+m.pharmacyWorkload}/></section>
          <section className="card inset"><h2>Operations requiring review</h2>{[['Open tasks',m.pendingTasks],['Overdue tasks',activeTasks.filter(t=>t.status==='OVERDUE'||(t.dueAt&&Date.parse(t.dueAt)<Date.now())).length],['Completed tasks',m.completedTasks],['Stock and expiry alerts',m.stockAlerts],['Equipment alerts',m.equipmentAlerts],['Active ambulance requests',m.ambulanceActive]].map(([k,v])=><div key={k} className="line">{k}<b>{v}</b></div>)}</section>
        </div>
        <div className="stack">
          <section className="token-panel"><small>Inpatient occupancy</small><strong>{m.occupiedBeds} / {m.totalBeds}</strong><progress value={m.occupiedBeds} max={m.totalBeds||1}/><p>{m.availableBeds} beds available</p></section>
          <section className="card inset"><h2>Workforce · {m.totalEmployees}</h2>
            <BarRow label="On duty" n={m.employeesWorking} total={m.totalEmployees}/><BarRow label="On leave" n={m.employeesOnLeave} total={m.totalEmployees}/><BarRow label="No attendance" n={m.employeesAbsent} total={m.totalEmployees}/>
            <div className="line">Doctors on duty <b>{m.doctorsOnDuty}</b></div><div className="line">Nurses on duty <b>{m.nursesOnDuty}</b></div>
          </section>
          <section className="card inset"><h2>Quick access</h2>{user?.role==='CHIEF_DOCTOR_OWNER'&&!user.hospital?.expires&&<Link href="/onboarding" className="line">Hospital setup <ChevronRight size={16}/></Link>}{user?.role==='CHIEF_DOCTOR_OWNER'&&<Link href="/dashboard/accounts" className="line">Employee accounts <ChevronRight size={16}/></Link>}{[['qr','Attendance','attendance:qr'],['hr','Employees','hr:employees'],['billing','Finance','billing:read'],['extended','Hospital operations','ops:extended'],['wards','Beds and wards','wards:manage']].map(([path,title,perm])=>can(perm)&&<Link className="line" key={path} href={path==='wards'?'/dashboard/wards':'/dashboard/operations?tab='+path}>{title}<ChevronRight size={16}/></Link>)}</section>
        </div>
      </div></>}
    </div>:<div className="work">
      <header className="page-head">
        <div><small>{frontDesk?'Reception':nursing?'Nursing station':'Clinical workspace'}</small><h1>{greeting}, {user?.fullName.split(' ').slice(0,user?.role==='CHIEF_DOCTOR_OWNER'||user?.doctorId?2:1).join(' ')}</h1><p>{when} {me&&<span className="chip">● {me.onBreak?'On break':me.isAvailable?'Available':'Unavailable'}</span>}</p></div>
        <div className="actions">
          {frontDesk&&<Link href="/dashboard/patients" className="btn-primary">Patient directory</Link>}
          {nursing&&<Link href="/dashboard/wards" className="btn-primary">Ward rounds</Link>}
          <input className="input" aria-label="Appointment date" type="date" value={date} onChange={e=>setDate(e.target.value||today)}/>
          {user?.doctorId&&<button className="btn-secondary" disabled={!me||toggleBreak.isPending} onClick={()=>toggleBreak.mutate(!me?.onBreak,{onSuccess:()=>qc.invalidateQueries({queryKey:['doctor-status']})})}><Coffee size={16}/>{me?.onBreak?'Resume':'Take break'}</button>}
          <Link className="btn-primary" href="/queue-display" target="_blank"><PanelTop size={16}/>Waiting room</Link>
        </div>
      </header>
      {(errMsg||queueError||statsError||toggleBreak.error)&&<p role="alert">{errMsg||toggleBreak.error?.message||'Unable to refresh the queue. Check your connection.'}</p>}
      <div className="metrics">
        <Metric icon={Users} label={registry?"Total patients":"New registrations"} value={registry?.total??s?.registeredToday} hint={registry?(s?.registeredToday??"–")+" new on this date":"Hospital-wide"}/>
        <Metric icon={CircleCheck} label="Completed" value={s?.completed} hint={s?s.totalBooked+(s.totalBooked===1?' appointment':' appointments'):''}/>
        <Metric icon={Clock} label="Waiting" value={s?.waiting} hint={s?.estimatedWaitMinutes?'Est. '+s.estimatedWaitMinutes+' min':'Checked in'}/>
        <Metric icon={CalendarDays} label="Remaining" value={s?.remaining} hint={s?s.notCheckedIn+' yet to arrive':''}/>
      </div>
      <div className="overview">
        <div className="stack">
          <section className="card queue">
            <div className="between inset"><h2>Patient queue <span className="count">{appointments.length}</span></h2>
              {!!s?.emergency&&<span className="urgent"><AlertTriangle size={14}/>{s.emergency} emergency</span>}
            </div>
            <div className="filters">{['All','Waiting','Upcoming','Completed'].map(f=><button key={f} aria-pressed={view===f} onClick={()=>setView(f)}>{f}</button>)}</div>
            {isLoading?<div className="skeleton" role="status">Loading queue…</div>:!rows.length?<div className="empty">No appointments in this view.</div>:rows.map(a=>{
              const token=a.queueToken;
              const urgent=token?.priority==='EMERGENCY'||a.visitType==='EMERGENCY';
              return <div key={a.id} className={'queue-row '+(urgent?'priority':'')}>
                <div className="number">{token?.tokenCode||'—'}<small>{a.slotTime}</small></div>
                <div className="person"><span className="avatar">{initials(a.patient.fullName)}</span><div><b>{a.patient.fullName}</b><small>{a.doctor.department.name} · {a.doctor.employee.user.fullName}</small>
                {(can("consultations:write")||nursing)&&a.patient.allergies.length>0&&<small className="risk">Allergy · {a.patient.allergies.join(', ')}</small>}</div></div>
                <span className={'chip '+(urgent?'risk':'')} >{urgent?'Emergency · ':''}{words(token?.status||a.status)}</span>
                <div className="actions">
                  {!token&&a.status==='BOOKED'&&can('queue:manage')&&<button className="btn-secondary" disabled={checkIn.isPending} onClick={()=>checkIn.mutate({id:a.id,priority:urgent?'EMERGENCY':'NORMAL'})}>Check in</button>}
                  {token&&['WAITING','MISSED'].includes(token.status)&&can('queue:manage')&&<button disabled={setTokenStatus.isPending} className="btn-secondary" onClick={()=>setTokenStatus.mutate({tokenId:token.id,status:'CALLED'})}><PhoneCall size={14}/>{token.status==='MISSED'?'Recall':'Call'}</button>}
                  {token&&['WAITING','CALLED','IN_CONSULTATION'].includes(token.status)&&can('consultations:write')&&<Link className="btn-primary" href={'/dashboard/consult/'+a.id}>{a.status==='IN_CONSULTATION'?'Resume':'Consult'}<ChevronRight size={14}/></Link>}
                </div></div>})}
            <div className="queue-foot">{s?.checkedIn??'—'} checked in · {s?.missed??'—'} missed · {s?.cancelled??'—'} cancelled</div>
          </section>
          <section className="card inset"><div className="between"><h2>Recent activity</h2><Activity size={18}/></div>
            {s?.recentActivity.slice(0,5).map(item=><div className="line capitalize" key={item.id}>{words(item.action)}<time>{new Date(item.createdAt).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})}</time></div>)}
            {!s?.recentActivity.length&&<p className="empty">No activity recorded.</p>}
          </section>
        </div>
        <div className="stack">
          <section className="token-panel"><div className="between"><small>Now serving</small><Stethoscope size={21}/></div>
            <strong>{s?.currentToken||'—'}</strong>
            <p>{current?.patient.fullName||'No active consultation'}</p>
            <div className="line">Next token <b>{s?.nextToken||'—'}</b></div>
            <div className="between">Appointment progress <b>{pct}%</b></div><progress aria-label="Completion" max={100} value={pct}/>
          </section>
          <section className="card inset"><h2>Care priorities</h2>
            <div className="line"><span><FlaskConical size={16}/>Pending labs</span><b>{s?.pendingLabReports??'—'}</b></div>
            <div className="line"><span><BedDouble size={16}/>Inpatients</span><b>{s?.admittedPatients??'—'}</b></div>
            <Link className="line" href="/dashboard/operations?tab=tasks"><span><ClipboardList size={16}/>Assigned tasks</span><b>{assigned.length}</b></Link>
            {assigned.slice(0,3).map(t=><p key={t.id}>{t.title}</p>)}
            {can('billing:read')&&s&&<div className="line">Net collections <b>{formatINR(s.todayRevenueMinor)}</b></div>}
          </section>
          <section className="card inset"><h2>Upcoming visits</h2>{upcoming.slice(0,5).map(a=><div className="line" key={a.id}><b>{a.slotTime}</b>{a.patient.fullName}</div>)}
            {!upcoming.length&&<p className="empty">No arrivals expected.</p>}
            <h3 className="mt-4">Follow-ups</h3>{upcoming.filter(a=>a.visitType==='FOLLOW_UP').map(a=><p key={a.id}>{a.slotTime} · {a.patient.fullName}</p>)}
            {!upcoming.some(a=>a.visitType==='FOLLOW_UP')&&<p>No follow-up bookings pending.</p>}
          </section>
        </div>
      </div>
    </div>}
  </DashboardShell>
}
