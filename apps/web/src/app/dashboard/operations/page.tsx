'use client';

import { Attendance } from '@/components/attendance';
import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Pill,
  FlaskConical,
  ReceiptIndianRupee,
  Users,
  QrCode,
  ClipboardList,
  ShieldAlert,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { DashboardShell } from '@/components/dashboard-shell';
import { useAuth } from '@/lib/auth-context';
import { apiFetch } from '@/lib/api';
import { formatINR } from '@niramaya/shared';

type Tab = 'pharmacy' | 'lab' | 'billing' | 'hr' | 'qr' | 'tasks' | 'extended';

function OperationsContent() {
  const { user } = useAuth();
  const can = (...keys: string[]) => user?.role === 'CHIEF_DOCTOR_OWNER' || keys.some(k => user?.permissions.includes(k));
  const params = useSearchParams();
  const initialTab = (params.get('tab') as Tab) || 'pharmacy';
  const [tab, setTab] = useState<Tab>(initialTab);
  const [toast, setToast] = useState<string | null>(null);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const qc = useQueryClient();

  useEffect(() => {
    const t = params.get('tab') as Tab | null;
    if (t) setTab(t);
  }, [params]);

  const notify = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(null), 4000);
  };

  const { data: pharmInv } = useQuery<{ medicines: Array<{ id: string; batches: Array<{id:string;batchNumber:string;expiryDate:string;quantityOnHand:number}>; name: string; strength: string; totalQty: number; reorderLevel: number; isLowStock: boolean; expiringSoon: boolean }>; alerts: { lowStockCount: number; expiringSoonCount: number } }>({
    queryKey: ['pharm-inv'],
    queryFn: () => apiFetch('/pharmacy/inventory'),
    enabled: can('pharmacy:inventory') && tab === 'pharmacy',
  });
  const { data: pharmOrders = [] } = useQuery<Array<{ id: string; orderNumber: string; status: string; totalMinor: number; prescription?: { items:Array<{id:string;medicineId:string;medicineName:string;quantity:number;dosage:string}>; rxNumber: string; patient: { fullName: string } } }>>({
    queryKey: ['pharmacy-orders'],
    queryFn: () => apiFetch('/pharmacy/orders'),
    enabled: can('prescriptions:dispense') && tab === 'pharmacy',
  });

  const { data: labOrders = [] } = useQuery<Array<{ id: string; orderNumber: string; reports:Array<{id:string;summary:string;findings:Array<{testName:string;value:string}>}>; sampleBarcode?: string; status: string; priority: string; patient: { fullName: string }; items: Array<{ test: { name: string } }> }>>({
    queryKey: ['lab-orders'],
    queryFn: () => apiFetch('/diagnostics/lab/orders'),
    enabled: can('lab:order', 'lab:process', 'lab:verify') && tab === 'lab',
  });
  const { data: radOrders = [] } = useQuery<Array<{ id: string; orderNumber: string; modality: string; bodyPart: string; status: string; patient: { fullName: string } }>>({
    queryKey: ['rad-orders'],
    queryFn: () => apiFetch('/diagnostics/radiology/orders'),
    enabled: can('radiology:order', 'radiology:report') && tab === 'lab',
  });

  const { data: invoices = [] } = useQuery<Array<{ id: string; invoiceNumber: string; totalMinor: number; paidMinor: number; status: string; patient: { fullName: string; mrn: string } }>>({
    queryKey: ['invoices'],
    queryFn: () => apiFetch('/billing/invoices'),
    enabled: can('billing:read') && tab === 'billing',
  });
  const { data: revSummary } = useQuery<{ totalCollectedMinor: number; totalExpensesMinor: number; outstandingMinor: number; byDepartment: Array<{ department: string; totalMinor: number }> }>({
    queryKey: ['rev-summary'],
    queryFn: () => apiFetch('/billing/summary'),
    enabled: can('billing:read') && tab === 'billing',
  });

  const {data:shifts=[]} = useQuery<{id:string;name:string;startTime:string;endTime:string}[]>({
    queryKey:['shifts'],queryFn:()=>apiFetch('/hr/shifts'),enabled:can('hr:employees') && tab==='hr'
  });
  const assign = useMutation({
    mutationFn: ({id,shiftId}:{id:string;shiftId:string})=>apiFetch('/hr/employees/'+id+'/shift',{method:'PATCH',body:JSON.stringify({shiftId})}),
    onSuccess:()=>{qc.invalidateQueries({queryKey:['employees']});notify('Shift updated and employee notified.')},
    onError:(e:Error)=>notify(e.message)
  });
  const { data: employees = [] } = useQuery<Array<{ id: string; attendance: {action:string;isLate:boolean;punchedAt:string}[]; employeeCode: string; designation: string; user: { fullName: string; role: { code: string } }; department?: { name: string }; shift?: { id:string; name: string; startTime: string; endTime: string } }>>({
    queryKey: ['employees'],
    queryFn: () => apiFetch('/hr/employees'),
    enabled: can('hr:employees') && tab === 'hr',
  });
  const { data: attendance = [] } = useQuery<Array<{ id: string; employeeId:string; workDate:string; action: string; punchedAt: string; isLate: boolean; workingMinutes?: number; employee: { user: { fullName: string } } }>>({
    queryKey: ['attendance'],
    queryFn: () => apiFetch('/hr/attendance'),
    enabled: tab === 'qr',
  });

  const { data: tasks = [] } = useQuery<Array<{ id: string; title: string; description?:string; priority: string; status: string; isClinical: boolean; department?: { name: string } }>>({
    queryKey: ['tasks'],
    queryFn: () => apiFetch('/operations/tasks'),
    enabled: tab === 'tasks',
  });

  const { data: extended } = useQuery<{
    equipment: Array<{ id: string; assetCode: string; name: string; location: string; status: string }>;
    bloodUnits: Array<{ id: string; unitCode: string; bloodGroup: string; component: string; status: string }>;
    ambulanceRequests: Array<{ id: string; requestCode: string; callerName: string; severity: string; status: string }>;
  }>({
    queryKey: ['extended-ops'],
    queryFn: () => apiFetch('/operations/extended'),
    enabled: can('ops:extended') && tab === 'extended',
  });

  const { data: auditLogs = [] } = useQuery<Array<{ id: string; action: string; entityType: string; actorRole?: string; createdAt: string }>>({
    queryKey: ['audit-logs'],
    queryFn: () => apiFetch('/operations/audit-logs'),
    enabled: can('audit:read') && tab === 'extended',
  });

  const collectSample = useMutation({
    mutationFn: (id: string) => apiFetch(`/diagnostics/lab/orders/${id}/collect`, { method: 'POST' }),
    onSuccess: () => { notify('Sample marked collected.'); qc.invalidateQueries({ queryKey: ['lab-orders'] }); },
  });

  const createTask = useMutation({
    mutationFn: () => apiFetch('/operations/tasks', { method: 'POST', body: JSON.stringify({ title: newTaskTitle, priority: 'MEDIUM' }) }),
    onSuccess: () => { setNewTaskTitle(''); qc.invalidateQueries({ queryKey: ['tasks'] }); notify('Task created.'); },
  });

  const completeTask = useMutation({
    mutationFn: (id: string) => apiFetch(`/operations/tasks/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'COMPLETED' }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['tasks'] }); notify('Task completed.'); },
  });

  const workflow = useMutation({
    mutationFn:({path,body,method='POST'}:{path:string;body:unknown;method?:string})=>apiFetch(path,{method,body:JSON.stringify(body)}),
    onSuccess:()=>{
      for(const key of ['pharm-inv','pharmacy-orders','lab-orders','rad-orders','invoices','rev-summary']) qc.invalidateQueries({queryKey:[key]});
      notify('Record updated.');
    },
    onError:(e:Error)=>notify(e.message)
  });

  const payInvoice = useMutation({
    mutationFn: ({ id, amountMinor }: { id: string; amountMinor: number }) =>
      apiFetch('/billing/payments', {
        method: 'POST',
        body: JSON.stringify({ invoiceId: id, amountMinor, method: 'CASH', idempotencyKey: `ui-${id}-${amountMinor}` }),
      }),
    onSuccess: () => { notify('Payment recorded.'); qc.invalidateQueries({ queryKey: ['invoices'] }); qc.invalidateQueries({ queryKey: ['rev-summary'] }); },
  });

  const [staffSearch,findStaff]=useState('');
  const payroll=useQuery<{id:string;periodMonth:string;netMinor:number;status:'DRAFT'|'VERIFIED'|'APPROVED'|'PAID';employee:{user:{fullName:string}}}[]>({
    queryKey:['payroll',user?.id],queryFn:()=>apiFetch('/hr/payroll'),enabled:can('payroll:manage')&&['hr','billing'].includes(tab)
  });
  const review=useMutation({
    mutationFn:({id,status}:{id:string;status:string})=>apiFetch('/hr/payroll/'+id+'/status',{method:'PATCH',body:JSON.stringify({status})}),
    onSettled:()=>qc.invalidateQueries({queryKey:['payroll']})
  });
  const staffTab=(tab==='qr'||tab==='hr')&&!!user?.employeeId;
  const {data:me}=useQuery<{shift?:{name:string;startTime:string;endTime:string}}>({queryKey:['shift',user?.id],queryFn:()=>apiFetch('/auth/me'),enabled:staffTab});
  const leaves=useQuery<{id:string;employeeId:string;employee:{user:{fullName:string}};leaveType:string;startDate:string;endDate:string;reason:string;status:string}[]>({queryKey:['leave',user?.id],queryFn:()=>apiFetch('/hr/leaves'),enabled:staffTab});
  const leave=useMutation({
    mutationFn:({id,body}:{id?:string;body:object})=>apiFetch('/hr/leaves'+(id?'/'+id:''),{method:id?'PATCH':'POST',body:JSON.stringify(body)}),
    onSuccess:()=>{notify('Leave record saved.');qc.invalidateQueries({queryKey:['leave']})}
  });
  const now=new Date(Date.now()+19800000);
  const today=now.toISOString().slice(0,10);
  const monday=new Date(now.getTime()-(now.getUTCDay()+6)%7*86400000).toISOString().slice(0,10);
  const mine=attendance.filter(a=>a.employeeId===user?.employeeId);
  const punches=mine.filter(a=>a.workDate===today);
  const hours=(from:string)=>(mine.reduce((n,a)=>a.workDate>=from&&a.workDate<=today&&a.action==='CHECK_OUT'?n+(a.workingMinutes||0):n,0)/60).toFixed(1);
  const tabs: Array<{ id: Tab; label: string; icon: React.ElementType }> = [
    { id: 'pharmacy', label: 'Pharmacy', icon: Pill },
    { id: 'lab', label: 'Lab & Radiology', icon: FlaskConical },
    { id: 'billing', label: 'Billing & Finance', icon: ReceiptIndianRupee },
    { id: 'hr', label: 'HR & Employees', icon: Users },
    { id: 'qr', label: 'QR Attendance', icon: QrCode },
    { id: 'tasks', label: 'Staff Tasks', icon: ClipboardList },
    { id: 'extended', label: 'Ops & Audit', icon: ShieldAlert },
  ];

  return (
    <div className="space-y-6">
      <header><span className="eyebrow">Hospital services</span><h1>{tabs.find(t=>t.id===tab)?.label}</h1></header>
      <nav aria-label="Service areas" className="service-tabs">
        {tabs.filter(t => ({
          pharmacy: can('pharmacy:inventory'), lab: can('lab:order','lab:process','radiology:report'),
          billing: can('billing:read'), hr: can('hr:employees'), qr: can('attendance:qr'),
          tasks: can('tasks:manage'), extended: can('ops:extended','audit:read')
        })[t.id]).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id} aria-pressed={tab===t.id}
              onClick={() => {setTab(t.id);window.history.replaceState(null,'','?tab='+t.id)}}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                tab === t.id ? 'bg-brand-600 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          );
        })}
      </nav>

      {toast && (
        <div role="status" className="rounded-xl bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">{toast}</div>
      )}

      {tab === 'pharmacy' && (
        <div className="space-y-5">
          {pharmInv && (
            <div className="flex gap-3 text-xs">
              <span className="badge bg-amber-100 text-amber-800"><AlertTriangle className="h-3 w-3" /> Low stock items: {pharmInv.alerts.lowStockCount}</span>
              <span className="badge bg-rose-100 text-rose-800"><AlertTriangle className="h-3 w-3" /> Expiring &lt;30d: {pharmInv.alerts.expiringSoonCount}</span>
            </div>
          )}
          <div className="card p-5">
            <h2 className="text-sm font-bold">Incoming Approved Prescription Orders</h2>
            <div className="mt-3 space-y-2 text-xs">
              {pharmOrders.length === 0 ? <div className="text-slate-400">No pharmacy orders yet.</div> : pharmOrders.map((o) => (
                <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                  <div><span className="font-mono font-bold">{o.orderNumber}</span> · {o.prescription?.patient.fullName || 'Walk-in'} ({o.prescription?.rxNumber || 'POS'})</div>
                  <span className="badge bg-sky-100 text-sky-800">{o.status}</span>
                  {o.status==='PENDING' && o.prescription && can('prescriptions:dispense') && <form className="w-full space-y-2" onSubmit={e=>{
                    e.preventDefault();
                    const form=new FormData(e.currentTarget);
                    const allocations=o.prescription!.items.map(i=>({batchId:form.get(i.id),quantity:i.quantity}));
                    workflow.mutate({path:'/pharmacy/orders/'+o.id+'/dispense',body:{allocations}});
                  }}>
                    {o.prescription.items.map(i=><label key={i.id} className="block">{i.medicineName} · {i.dosage} · Qty {i.quantity}
                      <select required name={i.id} className="input">
                        <option value="">Choose batch</option>
                        {pharmInv?.medicines.find(m=>m.id===i.medicineId)?.batches.filter(b=>b.quantityOnHand>=i.quantity && Date.parse(b.expiryDate)>Date.now()).map(b=>
                          <option key={b.id} value={b.id}>{b.batchNumber} · Expires {b.expiryDate.slice(0,10)} · {b.quantityOnHand} available</option>)}
                      </select>
                    </label>)}
                    <button className="btn-primary" disabled={workflow.isPending}>Confirm dispensing</button>
                  </form>}
                </div>
              ))}
            </div>
          </div>
          <div className="card overflow-x-auto p-5">
            <h2 className="text-sm font-bold">Medicine Stock Ledger</h2>
            <table className="mt-3 w-full text-left text-xs">
              <thead className="text-slate-400 border-b dark:border-slate-800">
                <tr><th className="py-2">Medicine</th><th>Total Qty</th><th>Reorder Level</th><th>Alerts</th></tr>
              </thead>
              <tbody className="divide-y dark:divide-slate-800">
                {(pharmInv?.medicines || []).map((m) => (
                  <tr key={m.id}>
                    <td className="py-2.5 font-medium">{m.name}</td>
                    <td>{m.totalQty}</td>
                    <td>{m.reorderLevel}</td>
                    <td className="space-x-1">
                      {m.isLowStock && <span className="badge bg-amber-100 text-amber-800 text-[10px]">LOW STOCK</span>}
                      {m.expiringSoon && <span className="badge bg-rose-100 text-rose-800 text-[10px]">EXPIRING SOON</span>}
                      {!m.isLowStock && !m.expiringSoon && <span className="badge bg-emerald-50 text-emerald-700 text-[10px]">OK</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'lab' && (
        <div className={can('lab:order','lab:process','lab:verify')&&can('radiology:order','radiology:report')?'grid gap-5 lg:grid-cols-2':'grid gap-5'}>
          <div hidden={!can("lab:order","lab:process","lab:verify")} className="card p-5 last:col-span-full">
            <h2 className="text-sm font-bold">Laboratory Queue</h2>
            <div className="mt-3 space-y-2 text-xs">
              {labOrders.length === 0 ? <div className="text-slate-400">No active lab orders.</div> : labOrders.map((o) => (
                <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                  <div>
                    <div className="font-mono font-bold">{o.orderNumber} · <span className="font-sans font-medium">{o.patient.fullName}</span></div>
                    <div className="text-slate-500">Barcode: {o.sampleBarcode} · {o.items.map((i) => i.test.name).join(', ')}</div>
                  </div>
                  {can('lab:process') && ['SAMPLE_COLLECTED','DRAFT_REPORT'].includes(o.status) && <form className="w-full space-y-2" onSubmit={e=>{
                    e.preventDefault();
                    const form=new FormData(e.currentTarget);
                    workflow.mutate({path:'/diagnostics/lab/orders/'+o.id+'/draft-report',body:{
                      summary:form.get('summary'),findings:o.items.map((item,i)=>({testName:item.test.name,value:form.get('result'+i)}))
                    }});
                  }}>
                    {o.items.map((item,i)=><label key={i}>{item.test.name}<input className="input" name={'result'+i} required defaultValue={o.reports[0]?.findings[i]?.value}/></label>)}
                    <label>Report summary<textarea className="input" required name="summary" defaultValue={o.reports[0]?.summary}/></label>
                    <button className="btn-secondary" disabled={workflow.isPending}>Save report draft</button>
                  </form>}
                  {can('lab:verify') && o.status==='DRAFT_REPORT' && o.reports[0] && <details className="w-full">
                    <summary>Review for release</summary>
                    <p>{o.reports[0].summary}</p>
                    {o.reports[0].findings.map((f,i)=><p key={i}>{f.testName} · {f.value}</p>)}
                    <button className="btn-primary" disabled={workflow.isPending} onClick={()=>workflow.mutate({
                      path:'/diagnostics/lab/reports/'+o.reports[0].id+'/verify',body:{releaseToPatient:true}
                    })}>Verify and release to patient</button>
                  </details>}
                  {o.status === 'PENDING' && can('lab:process') ? (
                    <button onClick={() => collectSample.mutate(o.id)} className="btn-secondary py-1 px-2.5 text-[11px]">Collect Sample</button>
                  ) : (
                    <span className="badge bg-emerald-100 text-emerald-800">{o.status}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
          <div hidden={!can("radiology:order","radiology:report")} className="card p-5">
            <h2 className="text-sm font-bold">Radiology & Imaging Queue</h2>
            <div className="mt-3 space-y-2 text-xs">
              {radOrders.length === 0 ? <div className="text-slate-400">No radiology orders yet.</div> : radOrders.map((o) => (
                <div key={o.id} className="flex flex-wrap gap-2 items-center justify-between rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                  {can('radiology:report') && o.status==='PENDING' && <form className="order-last w-full space-y-2" onSubmit={e=>{
                    e.preventDefault();
                    workflow.mutate({path:'/diagnostics/radiology/orders/'+o.id+'/report',method:'PUT',body:Object.fromEntries(new FormData(e.currentTarget))});
                  }}>
                    <label>Findings<textarea className="input" name="reportText" required/></label>
                    <label>Impression<textarea className="input" name="impression" required/></label>
                    <button className="btn-primary" disabled={workflow.isPending}>Verify report</button>
                  </form>}
                  <div><span className="font-mono font-bold">{o.orderNumber}</span> · {o.modality} {o.bodyPart} ({o.patient.fullName})</div>
                  <span className="badge bg-sky-100 text-sky-800">{o.status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'billing' && (
        <div className="space-y-5">
          {revSummary && (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="card p-4"><div className="text-xs text-slate-500">Total Collected</div><div className="mt-1 text-2xl font-bold text-brand-700">{formatINR(revSummary.totalCollectedMinor)}</div></div>
              <div className="card p-4"><div className="text-xs text-slate-500">Pending Dues</div><div className="mt-1 text-2xl font-bold text-amber-600">{formatINR(revSummary.outstandingMinor)}</div></div>
              <div className="card p-4"><div className="text-xs text-slate-500">Recorded Expenses</div><div className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{formatINR(revSummary.totalExpensesMinor)}</div></div>
            </div>
          )}
          <div className="card overflow-x-auto p-5">
            <h2 className="text-sm font-bold">Patient invoices</h2>
            <table className="mt-3 w-full text-left text-xs">
              <thead className="border-b text-slate-400 dark:border-slate-800">
                <tr><th className="py-2">Invoice</th><th>Patient</th><th>Total</th><th>Paid</th><th>Status</th><th className="text-right">Action</th></tr>
              </thead>
              <tbody className="divide-y dark:divide-slate-800">
                {invoices.map((inv) => {
                  const due = inv.totalMinor - inv.paidMinor;
                  return (
                    <tr key={inv.id}>
                      <td className="py-2.5 font-mono font-semibold">{inv.invoiceNumber}</td>
                      <td>{inv.patient.fullName}</td>
                      <td>{formatINR(inv.totalMinor)}</td>
                      <td>{formatINR(inv.paidMinor)}</td>
                      <td><span className="badge bg-slate-100 text-slate-700">{inv.status}</span></td>
                      <td className="text-right">
                        {due > 0 && can('billing:write') && inv.status!=='REFUNDED' && (
                          <button disabled={payInvoice.isPending} onClick={() => payInvoice.mutate({ id: inv.id, amountMinor: due })} className="btn-primary py-1 px-2.5 text-[11px]">
                            Record Cash {formatINR(due)}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'hr' && (
        <div className="card overflow-x-auto p-5">
          <h2 className="text-sm font-bold">Employees ({employees.length})</h2>
          <input className="input mt-3 max-w-md" aria-label="Find employee" placeholder="Name, role or employee code" value={staffSearch} onChange={e=>findStaff(e.target.value)}/>
          <table className="mt-3 w-full text-left text-xs">
            <thead className="border-b text-slate-400 dark:border-slate-800">
              <tr><th className="py-2">Code</th><th>Name</th><th>Role</th><th>Department</th><th>Latest punch</th><th>Shift</th></tr>
            </thead>
            <tbody className="divide-y dark:divide-slate-800">
              {employees.filter(e=>[e.user.fullName,e.designation,e.employeeCode].join(' ').toLowerCase().includes(staffSearch.trim().toLowerCase())).map((e) => (
                <tr key={e.id}>
                  <td className="py-2.5 font-mono">{e.employeeCode}</td>
                  <td className="font-semibold">{e.user.fullName}</td>
                  <td>{e.designation}</td>
                  <td>{e.department?.name || '—'}</td>
                  <td>{e.attendance[0] ? e.attendance[0].action+' · '+new Date(e.attendance[0].punchedAt).toLocaleString() : 'No punches'}</td>
                  <td><select className="input min-w-48" aria-label={'Shift for '+e.user.fullName} value={e.shift?.id??''} disabled={assign.isPending}
                    onChange={ev=>assign.mutate({id:e.id,shiftId:ev.target.value})}>
                    <option disabled value="">Assign shift</option>{shifts.map(s=><option key={s.id} value={s.id}>{s.name} · {s.startTime}–{s.endTime}</option>)}
                  </select></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'qr' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <section className="card inset col-span-full">
            <div className="page-head"><h2>My shift · {today} IST</h2><span className="chip">{me?.shift?me.shift.name+' · '+me.shift.startTime+' – '+me.shift.endTime:'No shift listed'}</span></div>
            <div className="grid gap-3 sm:grid-cols-3 my-4">
              <div><b>{punches[0]?.action.replaceAll('_',' ')||'No punches shown today'}</b>
              {punches.map(p=><p key={p.id}>{p.action.replaceAll('_',' ')} · {new Date(p.punchedAt).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'})}</p>)}</div>
              <div><h2>{hours(monday)} h</h2>Since Monday</div><div><h2>{hours(today.slice(0,7)+'-01')} h</h2>This month</div>
            </div>
            <small>Completed shifts in the latest {attendance.length} visible punches. Older entries may be missing.</small>
          </section>
          <Attendance station={can('attendance:correct')} />
          <div className="card p-6 lg:col-span-7">
            <h2 className="text-sm font-bold">Recent Attendance Logs</h2>
            <div className="mt-3 space-y-2 text-xs">
              {attendance.length === 0 ? <div className="text-slate-400">No attendance punches recorded yet.</div> : attendance.map((a) => (
                <div key={a.id} className="flex items-center justify-between rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                  <div>
                    <span className="font-semibold">{a.employee.user.fullName}</span> · {a.action}
                    {a.isLate && <span className="ml-2 badge bg-amber-100 text-amber-800 text-[10px]">LATE</span>}
                  </div>
                  <span className="text-slate-400">{new Date(a.punchedAt).toLocaleString('en-IN')}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {can('payroll:manage')&&['hr','billing'].includes(tab)&&<section className="card inset">
        <h2>Payroll review</h2><p>Record approvals and completed payments here. This does not transfer money.</p>
        {(review.isError||payroll.isError)&&<p role="alert">Unable to update payroll. Check the record and try again.</p>}
        {payroll.data?.length===0&&<p className="empty">No payroll records.</p>}
        {payroll.data?.map(p=>{
          const status=({DRAFT:'VERIFIED',VERIFIED:'APPROVED',APPROVED:'PAID',PAID:''})[p.status];
          return <div key={p.id} className="line flex-wrap"><b>{p.employee.user.fullName} · {p.periodMonth}</b>{formatINR(p.netMinor)} · {p.status}
            {status&&<button className="btn-secondary" disabled={review.isPending} onClick={()=>{if(confirm('Change payroll for '+p.employee.user.fullName+' ('+p.periodMonth+') to '+status+'?'))review.mutate({id:p.id,status})}}>{status==='PAID'?'Mark paid':status==='APPROVED'?'Approve':'Verify'}</button>}</div>
        })}
      </section>}
      {staffTab&&<section className="card inset stack">
        <h2>Leave requests</h2>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={e=>{
          e.preventDefault(); const form=e.currentTarget;
          leave.mutate({body:Object.fromEntries(new FormData(form))},{onSuccess:()=>form.reset()});
        }}>
          <label>Leave type<input className="input" required name="leaveType"/></label>
          <label>Reason<input className="input" required name="reason"/></label>
          <label>From<input type="date" className="input" required name="startDate" onChange={e=>{const end=e.currentTarget.form?.elements.namedItem('endDate') as HTMLInputElement;end.min=e.target.value}}/></label>
          <label>Through<input type="date" className="input" required name="endDate"/></label>
          <button disabled={leave.isPending} className="btn-primary">Request leave</button>
        </form>
        {(leave.isError||leaves.isError)&&<p role="alert">Leave request unavailable. Try again.</p>}
        {leaves.data?.length===0&&<p className="empty">No leave requests.</p>}
        {leaves.data?.map(l=><div className="line flex-wrap" key={l.id}><div><b>{l.employee.user.fullName} · {l.leaveType}</b><p>{l.startDate.slice(0,10)} – {l.endDate.slice(0,10)} · {l.reason}</p></div><span className="chip">{l.status}</span>
          {can('hr:employees')&&l.employeeId!==user?.employeeId&&l.status==='PENDING'&&['APPROVED','REJECTED'].map(status=><button className="btn-secondary" key={status} disabled={leave.isPending} onClick={()=>leave.mutate({id:l.id,body:{status}})}>{status==='APPROVED'?'Approve':'Reject'}</button>)}</div>)}
      </section>}
      {tab === 'tasks' && (
        <div className="card p-5 space-y-4">
          <div className="flex gap-2">
            <input value={newTaskTitle} onChange={(e) => setNewTaskTitle(e.target.value)} placeholder="Assign a new operational task..." className="input text-xs" />
            <button disabled={!newTaskTitle.trim()} onClick={() => createTask.mutate()} className="btn-primary shrink-0 text-xs">Add Task</button>
          </div>
          <div className="space-y-2 text-xs">
            {tasks.map((t) => (
              <div key={t.id} className="flex items-center justify-between rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                <div>
                  <span className="font-semibold">{t.title}</span>{t.description && <p className="whitespace-pre-wrap">{t.description}</p>}
                  <span className="ml-2 badge bg-slate-200/70 text-slate-700 text-[10px]">{t.priority}</span>
                  {t.isClinical && <span className="ml-1 badge bg-rose-100 text-rose-700 text-[10px]">CLINICAL</span>}
                </div>
                {t.status !== 'COMPLETED' ? (
                  <button onClick={() => completeTask.mutate(t.id)} className="btn-secondary py-1 px-2.5 text-[11px]">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Complete
                  </button>
                ) : (
                  <span className="badge bg-emerald-100 text-emerald-800">DONE</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'extended' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="card p-5">
            <h2 className="text-sm font-bold">Medical Equipment Status</h2>
            <div className="mt-3 space-y-2 text-xs">
              {(extended?.equipment || []).map((eq) => (
                <div key={eq.id} className="flex items-center justify-between rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                  <div><span className="font-mono font-bold">{eq.assetCode}</span> · {eq.name} ({eq.location})</div>
                  <span className={`badge ${eq.status === 'OPERATIONAL' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>{eq.status}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="card p-5">
            <h2 className="text-sm font-bold">Blood Bank Units</h2>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              {(extended?.bloodUnits || []).map((b) => (
                <div key={b.id} className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-rose-900">
                  <span className="font-bold">{b.bloodGroup}</span> · {b.component} ({b.unitCode})
                </div>
              ))}
            </div>
          </div>
          <div className="card p-5">
            <h2 className="text-sm font-bold">Ambulance Dispatch Queue</h2>
            <div className="mt-3 space-y-2 text-xs">
              {(extended?.ambulanceRequests || []).length === 0 ? <div className="text-slate-400">No ambulance requests.</div> : extended?.ambulanceRequests.map((r) => (
                <div key={r.id} className="flex justify-between rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
                  <span><strong>{r.requestCode}</strong> · {r.callerName}</span>
                  <span className="badge bg-rose-100 text-rose-800">{r.severity} · {r.status}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="card p-5">
            <h2 className="text-sm font-bold">Security Audit Log (Latest)</h2>
            <div className="mt-3 max-h-56 space-y-1.5 overflow-y-auto text-[11px]">
              {auditLogs.slice(0, 20).map((l) => (
                <div key={l.id} className="flex justify-between border-b border-slate-100 py-1.5 dark:border-slate-800">
                  <span><strong>{l.action}</strong> ({l.entityType}) · {l.actorRole}</span>
                  <span className="text-slate-400">{new Date(l.createdAt).toLocaleTimeString('en-IN')}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function OperationsPage() {
  return (
    <DashboardShell>
      <Suspense fallback={<div className="p-6 text-sm text-slate-500">Loading operations module...</div>}>
        <OperationsContent />
      </Suspense>
    </DashboardShell>
  );
}
