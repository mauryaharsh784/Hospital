import assert from 'node:assert/strict';
import { io } from 'socket.io-client';
import { randomUUID, createHmac } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';

assert.match(process.env.DATABASE_URL || '', /@127\.0\.0\.1:55436\/test[a-f0-9]{32}$/, 'Requires isolated test runner');
const origin = 'http://127.0.0.1:4410';
const sessions = {};
let calls = 0;
const passed = [];
async function api(role, path, body, expected, method = body ? 'POST' : 'GET', extra = {}) {
  const headers = { 'Content-Type': 'application/json', ...extra };
  if (role) headers.Authorization = 'Bearer ' + sessions[role].accessToken;
  const res = await fetch(origin + '/api/v1/' + path, {
    headers, method, body: JSON.stringify(body), signal: AbortSignal.timeout(10000)
  });
  const data = await res.json();
  assert(expected ? res.status === expected : res.ok,
    [role, method, path, res.status, data?.message].join(' '));
  calls++;
  if (res.ok) passed.push(method.toLowerCase()+' /api/v1/'+path.split('?')[0]);
  return data;
}

import {start as startInbox,otp,exercise} from './onboarding.mjs';
await startInbox();
const roles = {
  owner: 'operations/command-center', doctor: 'queue/stats/clinical',
  reception: 'patients', nurse: 'inpatient/mar', pharmacy: 'pharmacy/orders',
  lab: 'diagnostics/lab/orders', radiology: 'diagnostics/radiology/orders',
  accountant: 'billing/summary', hr: 'hr/employees', inventory: 'pharmacy/inventory',
  patient: 'patients/me/profile'
};
for (const [role, route] of Object.entries(roles)) {
  sessions[role] = await api(null, 'auth/login', {
    identifier: role + '@niramaya.demo', password: process.env.DEMO_SEED_PASSWORD
  });
  await api(role, route);
}
assert.equal(new Set(Object.values(sessions).map(s => s.user.role)).size, 11);
await api(null, 'patients', undefined, 401);
for (const route of ['patients','operations/command-center','diagnostics/lab/orders',
  'diagnostics/radiology/orders','inpatient/floor-map','hr/payroll','operations/audit-logs']) {
  await api('patient', route, undefined, 403);
}
for (const route of ['queue/appointments','billing/invoices']) await api('hr', route, undefined, 403);
const { patientId } = sessions.patient.user;
const { doctorId } = sessions.doctor.user;
const other = (await api('reception', 'patients')).items.find(p => p.id !== patientId);
await api('patient', 'patients/' + other.id, undefined, 403);
const refresh = { refreshToken: sessions.hr.refreshToken };
const attempts = await Promise.allSettled([1,2].map(() => api(null, 'auth/refresh', refresh)));
assert.equal(attempts.filter(a => a.value).length,1);
assert.match(attempts.find(a => a.reason).reason.message, /401/);
const rotated = attempts.find(a => a.value).value;
await api(null, 'auth/refresh', refresh, 401);
await api('hr', 'auth/logout', { refreshToken: rotated.refreshToken });
await api(null, 'auth/refresh', { refreshToken: rotated.refreshToken }, 401);
console.log('PASS roles, ownership and session rotation');
for (const path of ['departments','doctors','packages','faqs','testimonials','queue']) {
  const result = await api(null,'public/'+path);
  assert(!JSON.stringify(result).includes('salaryMinor'));
  if (path === 'queue') {
    const token = result.items[0].tokenCode;
    assert.equal((await api(null,'public/queue/track/'+token)).tokenCode,token);
  }
}
await api(null,'public/ambulance',{callerName:'Synthetic',callerPhone:'9000000011',pickupAddress:'Test'});
await api(null,'public/feedback',{name:'Demo',rating:5,message:'Synthetic'});
await api('doctor','auth/me');
const verification=await otp(api,'9000000012');
const [registered,walkIn] = await Promise.all([
  api(null,'auth/register',{fullName:'Test A',code:verification,identifier:'9000000012',phone:'9000000012',password:'Synthetic123'}),
  api('reception','patients',{fullName:'Test B',phone:'9000000013'})
]);
assert.notEqual(registered.user.patientMrn,walkIn.mrn);
await api('doctor','patients/'+walkIn.id);
await api('patient','patients/'+patientId+'/consent',{scope:'QA',granted:true},200,'PUT');
await api('doctor','queue/doctors/'+doctorId+'/break',{onBreak:false},200,'PATCH');
assert((await api('doctor','clinical/draft-assist',{rawNotes:'Synthetic'})).requiresClinicianApproval);
await api('inventory','pharmacy/suppliers');

const socket = io(origin + '/realtime', { transports: ['websocket'], reconnection: false });
const events = [];
try {
  await new Promise((resolve,reject) => {
    const timer = setTimeout(() => reject(Error('socket timeout')), 7000);
    socket.once('connection.ready', () => { clearTimeout(timer); resolve(); });
    socket.once('connect_error', reject);
  });
  socket.onAny((name, event) => events.push(event));
  const scheduledDate = '2031-01-10';
  const book = slotTime => api('patient','queue/appointments',{ doctorId, scheduledDate, slotTime });
  const bookings = await Promise.all(['09:00','09:30'].map(book));
  const check = b => api('reception','queue/appointments/' + b.id + '/check-in',{});
  const tokens = await Promise.all(bookings.map(check));
  assert.equal(new Set(tokens.map(t => t.sequenceNumber)).size,2);
  assert.equal((await check(bookings[0])).id,tokens[0].id);
  await api('doctor','queue/tokens/'+tokens[0].id+'/status',{status:'CALLED'},200,'PATCH');
  await api('patient','queue/appointments/' + bookings[1].id + '/cancel',{});
  const workspace = await api('doctor','clinical/workspace/' + bookings[0].id);
  const consultationId = workspace.consultation.id;
  const consult = 'clinical/consultations/' + consultationId;
  await api('doctor',consult + '/draft',{ diagnosis: 'Synthetic QA' },200,'PUT');
  await api('nurse','clinical/patients/' + patientId + '/vitals',{ consultationId, pulseBpm: 75 });
  const medicine = workspace.medicines.find(m => m.availableQty > 0);
  const rx = await api('doctor','clinical/prescriptions/approve',{ consultationId, items: [{
    medicineId: medicine.id, medicineName: medicine.name, quantity: 1,
    dosage: 'demo', frequency: 'demo', duration: 'demo'
  }] });
  const order = (await api('pharmacy','pharmacy/orders')).find(o => o.prescriptionId === rx.id);
  const stock = async () => (await api('inventory','pharmacy/inventory')).medicines
    .find(m => m.id === medicine.id).batches.find(b => b.quantityOnHand && Date.parse(b.expiryDate) > Date.now());
  const batch = await stock();
  const dispense = 'pharmacy/orders/' + order.id + '/dispense';
  await api('pharmacy',dispense,{ allocations: [] },400);
  const allocate = quantity => ({ allocations: [{ batchId: batch.id, quantity }] });
  await api('pharmacy',dispense,allocate(batch.quantityOnHand + 1),409);
  await api('pharmacy',dispense,allocate(1));
  await api('pharmacy',dispense,allocate(1),409);
  assert.equal((await stock()).quantityOnHand,batch.quantityOnHand - 1);
  const lab = 'diagnostics/lab/';
  const test = (await api('doctor',lab+'catalog'))[0];
  const request = await api('doctor',lab+'orders',{ patientId, consultationId, testIds: [test.id] });
  const path = lab+'orders/'+request.id;
  await api('lab',path+'/draft-report',{summary:'Too early', findings:[]},400);
  await api('lab',path+'/collect',{});
  await api('lab',path+'/collect',{},400);
  const report = await api('lab',path+'/draft-report',{ summary: 'Synthetic', findings: [] });
  const reports = async () => (await api('patient','patients/me/profile')).labOrders.find(o => o.id === request.id).reports;
  assert.equal((await reports()).length,0);
  const verify = lab+'reports/'+report.id+'/verify';
  await api('lab',verify,{ releaseToPatient:true },403);
  await api('doctor',verify,{ releaseToPatient:true });
  await api('doctor',verify,{ releaseToPatient:false },400);
  assert.equal((await reports())[0].id,report.id);
  const rad = await api('doctor','diagnostics/radiology/orders',{ patientId, consultationId, modality:'CT', bodyPart:'demo' });
  await api('radiology','diagnostics/radiology/orders/'+rad.id+'/report',{ reportText:'Demo', impression:'Demo' },200,'PUT');
  await api('doctor',consult+'/complete',{});
  await api('doctor',consult+'/draft',{ diagnosis:'Overwritten' },400,'PUT');
  await delay(150);
  assert(events.length >= 5);
  for (const {payload} of events) {
    assert(payload.tokenCode);
    assert(Object.keys(payload).every(k => ['tokenCode','doctorId','departmentName','status','estimatedWaitMinutes'].includes(k)));
  }
  console.log('PASS queue, socket privacy, consultation, pharmacy, diagnostics');
  const latency = [];
  const timed = await book('11:00');
  const timedToken = await check(timed);
  for (let i=0; i<10; i++) {
    const status = i%2 ? 'MISSED' : 'CALLED';
    const start = performance.now();
    const received = new Promise((resolve,reject) => {
      const timer = setTimeout(() => reject(Error('No token update received')),3000);
      socket.once('queue.token_updated', event => {
        clearTimeout(timer);
        resolve({event,elapsed:performance.now()-start});
      });
    });
    const [{event,elapsed}] = await Promise.all([received,
      api('doctor','queue/tokens/'+timedToken.id+'/status',{status},200,'PATCH')]);
    assert.equal(event.payload.status,status);
    assert.equal(event.payload.tokenCode,timedToken.tokenCode);
    latency.push(elapsed);
  }
  console.log('Local request-to-socket maximum',Math.max(...latency).toFixed(1),'ms over 10 transitions');
} finally { socket.disconnect(); }

const bedId = (await api('nurse','inpatient/floor-map')).wards.flatMap(w => w.beds).find(b => b.status === 'AVAILABLE').id;
const admit = id => api('doctor','inpatient/admissions',{ patientId:id, doctorId, bedId, reason:'Test' });
const admissions = await Promise.allSettled([admit(patientId),admit(other.id)]);
assert.equal(admissions.filter(a => a.status === 'fulfilled').length,1);
assert.match(admissions.find(a => a.status === 'rejected').reason.message,/409/);
await api('nurse','inpatient/beds/'+bedId+'/status',{status:'AVAILABLE'},409,'PATCH');
const discharge = 'inpatient/admissions/'+admissions.find(a => a.value).value.id+'/discharge';
await api('doctor',discharge,{ dischargeDraft:'Synthetic' });
await api('doctor',discharge,{ dischargeDraft:'Overwrite' },409);
const baselineCollections=(await api('accountant','billing/summary')).totalCollectedMinor;
const invoice = await api('accountant','billing/invoices',{ patientId, items:[
  {departmentTag:'OPD',description:'Synthetic',quantity:2,unitPriceMinor:125}
] });
assert.equal(invoice.totalMinor,250);
const payment = { invoiceId:invoice.id, amountMinor:200, method:'CASH', idempotencyKey:randomUUID() };
const pay = () => api('accountant','billing/payments',payment);
const [a,b] = await Promise.all([pay(),pay()]);
assert.equal(a.id,b.id);
await api('accountant','billing/payments',{ ...payment, amountMinor:1 },400);
await api('accountant','billing/payments',{ ...payment, idempotencyKey:randomUUID() },400);
await api('accountant','billing/payments/'+a.id+'/refund',{amountMinor:50,reason:'Demo'});
assert.equal((await api('patient','billing/invoices')).find(i => i.id === invoice.id).paidMinor,150);
await api('nurse','hr/attendance/challenge',{},403);
assert.equal((await api('accountant','billing/summary')).totalCollectedMinor,baselineCollections+150);
assert.equal((await api('owner','operations/command-center')).revenueMinor,baselineCollections+150);
const challenge = await api('hr','hr/attendance/challenge',{stationId:'TEST'});
const punch = { challenge:JSON.parse(challenge.qrToken), action:'CHECK_IN' };
await api('nurse','hr/attendance/punch',punch);
await api('doctor','hr/attendance/punch',punch,409);
assert.equal((await api('doctor','hr/attendance')).length,0);
const invalid = await api('hr','hr/attendance/challenge',{stationId:'TEST'});
await api('doctor','hr/attendance/punch',{action:'CHECK_OUT',challenge:invalid},409);
assert.equal((await api('owner','operations/command-center')).nursesOnDuty,1);
for(const action of ['BREAK_START','BREAK_END','CHECK_OUT']){
  const code=await api('hr','hr/attendance/challenge',{stationId:'TEST'});
  const log=await api('nurse','hr/attendance/punch',{action,challenge:code});
  if(action==='CHECK_OUT') assert(Number.isInteger(log.workingMinutes));
}
assert.equal((await api('owner','operations/command-center')).nursesOnDuty,0);
const shifts = await api('hr','hr/shifts');
const roster = await api('hr','hr/employees');
const staff = roster.find(e=>e.id===sessions.nurse.user.employeeId);
assert.equal(staff.attendance[0].action,'CHECK_OUT');
const shift = shifts.find(s=>s.id!==staff.shiftId) || shifts[0];
await api('nurse','hr/employees/'+staff.id+'/shift',{shiftId:shift.id},403,'PATCH');
await api('hr','hr/employees/'+staff.id+'/shift',{shiftId:shift.id},200,'PATCH');
assert((await api('nurse','operations/notifications')).some(n=>n.title==='Shift assignment'));
const task = await api('owner','operations/tasks',{title:'Synthetic QA'});
await api('owner','operations/tasks/'+task.id+'/status',{ status:'COMPLETED' },200,'PATCH');
await api('hr','operations/tasks',{title:'Test',isClinical:true},403);
await api('owner','operations/tasks');
await api('owner','operations/extended');
await api('owner','operations/search?q=Test');
await api('hr','operations/audit-logs');
const {employeeId,id:userId} = sessions.nurse.user;
const leave = await api('nurse','hr/leaves',{ leaveType:'CASUAL',startDate:'2031-02-01',endDate:'2031-02-02',reason:'Synthetic' });
await api('patient','hr/leaves',undefined,403);
assert(!(await api('doctor','hr/leaves')).some(l => l.id === leave.id));
await api('hr','hr/leaves/'+leave.id,{status:'APPROVED'},200,'PATCH');
await api('hr','hr/attendance/correct',{employeeId,workDate:'2031-01-10',action:'CHECK_IN',reason:'QA manual entry'});
await api('hr','hr/attendance');
const db = new PrismaClient();
try {
  const payroll = await db.payrollRecord.create({data:{employeeId,periodMonth:'2031-01',baseMinor:10000,netMinor:10000}});
  await api('hr','hr/payroll');
  const route = 'hr/payroll/'+payroll.id+'/status';
  await api('hr',route,{status:'PAID'},409,'PATCH');
  await api('accountant',route,{status:'VERIFIED'},200,'PATCH');
  await api('owner',route,{status:'APPROVED'},200,'PATCH');
  const notification = await db.notification.create({data:{userId,title:'Test',body:'QA',category:'TEST'}});
  await api('nurse','operations/notifications');
  const markRead = 'operations/notifications/'+notification.id+'/read';
  assert.equal((await api('doctor',markRead,{},200,'PATCH')).count,0);
  assert.equal((await api('nurse',markRead,{},200,'PATCH')).count,1);
  const schedule = await db.medicationSchedule.create({data:{patientId,medicineName:'Test',dosage:'demo',scheduledFor:new Date()}});
  const record = 'inpatient/mar/'+schedule.id+'/record';
  await api('nurse',record,{status:'ADMINISTERED'});
  await api('nurse',record,{status:'ADMINISTERED'},409);
} finally { await db.$disconnect(); }
await api('nurse','inpatient/beds/'+bedId+'/status',{status:'AVAILABLE'},200,'PATCH');
const callback = {invoiceId:invoice.id, amountMinor:100, idempotencyKey:randomUUID(), gatewayRef:'demo'};
await api(null,'billing/webhooks/payment',callback,401);
const signature = createHmac('sha256',process.env.PAYMENT_WEBHOOK_SECRET).update(JSON.stringify(callback)).digest('hex');
await api(null,'billing/webhooks/payment',callback,201,'POST',{'x-webhook-signature':signature});
assert.equal((await api(null,'health')).status,'ok');
const mine = await api('patient','queue/appointments?date=2031-01-10');
assert.equal(mine.length,3);
assert(mine.every(a => a.patientId === patientId));
const stay=await admit(patientId);
const care='inpatient/admissions/'+stay.id+'/care';
await api('nurse',care,{action:'ROUND',notes:'test'},403);
await api('doctor',care,{action:'ROUND',notes:'test'});
await api('nurse',care,{action:'DRAFT',notes:'draft'});
await api('nurse',care,{action:'HANDOVER',notes:'Synthetic handover'});
assert((await api('nurse','operations/tasks')).some(t=>t.description==='Synthetic handover'));
assert(!(await api('hr','operations/tasks')).some(t=>t.isClinical));
const rooms=(await api('doctor','inpatient/floor-map')).wards.flatMap(w=>w.beds);
const admission=rooms.find(b=>b.id===bedId).admissions[0];
assert.equal(admission.wardRounds[0].notes,'test');
assert.equal(admission.dischargeDraft,'draft');
const dest=rooms.find(b=>b.status==='AVAILABLE');
await api('nurse',care,{action:'TRANSFER',bedId:dest.id,notes:'Transfer test'});
await api('nurse',care,{action:'TRANSFER',bedId:dest.id,notes:'Duplicate'},409);
const dose={action:'DOSE',itemId:admission.patient.prescriptions[0].items[0].id,scheduledFor:new Date(Date.now()+3600000).toISOString(),notes:'QA'};
await api('nurse',care,dose,403);
const scheduled=await api('doctor',care,dose);
await api('doctor',care,dose,409);
assert((await api('nurse','inpatient/mar')).some(m=>m.id===scheduled.id));
await api('doctor','inpatient/admissions/'+stay.id+'/discharge',{dischargeDraft:'Approved'});
await api('nurse','inpatient/mar/'+scheduled.id+'/record',{status:'ADMINISTERED'},409);
// Synthetic open items for the browser workflows.
const fixture=await api('patient','queue/appointments',{doctorId,scheduledDate:'2031-01-12',slotTime:'11:30'});
await api('reception','queue/appointments/'+fixture.id+'/check-in',{});
const desk=await api('doctor','clinical/workspace/'+fixture.id);
const uiMed=desk.medicines.find(m=>m.availableQty>1);
await api('doctor','clinical/prescriptions/approve',{consultationId:desk.consultation.id,items:[{
  medicineId:uiMed.id,medicineName:uiMed.name,dosage:'QA',frequency:'QA',duration:'QA',quantity:1
}]});
const labUi=await api('doctor','diagnostics/lab/orders',{patientId,testIds:[desk.labCatalog[0].id]});
await api('lab','diagnostics/lab/orders/'+labUi.id+'/collect',{});
await api('doctor','diagnostics/radiology/orders',{patientId,modality:'QA',bodyPart:'Test'});
const fixtureDb=new PrismaClient();
try {
  await fixtureDb.medicationSchedule.create({data:{patientId,medicineName:'Reminder',dosage:'QA',scheduledFor:new Date()}});
} finally {await fixtureDb.$disconnect();}
// Authenticated clients join both clinical and personal rooms. Each event must arrive once.
const clients=Array.from({length:5},()=>io(origin+'/realtime',{
  auth:{token:sessions.doctor.accessToken},transports:['websocket'],forceNew:true,autoConnect:false
}));
const connect = c=>new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>reject(Error('socket auth timeout')),8000);
  c.once('connection.ready', data=>{clearTimeout(timeout);resolve(data.mode)});
  c.connect();
});
try {
  assert((await Promise.all(clients.map(connect))).every(m=>m==='AUTHENTICATED'));
  clients[0].disconnect();
  assert.equal(await connect(clients[0]),'AUTHENTICATED');
  const messages=clients.map(()=>[]);
  clients.forEach((c,i)=>c.on('appointment.booked',e=>messages[i].push(e.eventId)));
  await Promise.all([1,2,3,4].map(i=>api('patient','queue/appointments',{doctorId,scheduledDate:'2031-02-04',slotTime:'14:0'+i})));
  await delay(400);
  for(const list of messages){assert.equal(list.length,4);assert.equal(new Set(list).size,4);}
  console.log('PASS five authenticated sockets, reconnect, four simultaneous bookings, no duplicates');
} finally {clients.forEach(c=>c.disconnect());}
const burst=await Promise.all(Array.from({length:16},async()=>{
  const start=performance.now();
  await api('doctor','queue/appointments');
  return performance.now()-start;
}));
console.log('Concurrent read burst 16, maximum ms',Math.max(...burst).toFixed(1));
await exercise(api,sessions,registered);
console.log('PASS beds, payments, attendance, tasks');
const times = [];
for (let i=0; i<40; i++) {
  const start = performance.now();
  await api('doctor', i%2 ? 'queue/appointments' : 'queue/stats/clinical');
  times.push(performance.now()-start);
}
const appointment = await api('patient','queue/appointments',{doctorId,scheduledDate:'2031-01-11',slotTime:'10:30'});
await api('reception','queue/appointments/'+appointment.id+'/check-in',{});
console.log(calls,'HTTP checks, local read p95',times.sort((a,b)=>a-b)[37].toFixed(1),'ms');
process.env.QA_APPOINTMENT = appointment.id;
await import('./browser.mjs');


// Let the existing IP code-request budget recover before the independent scenarios.
await delay(61000);
const {hospitals}=await import('./hospitals.mjs');
const expiredDemo=await hospitals(api,sessions);
const {paths} = await api(null,'docs-json');
const routes = Object.entries(paths).flatMap(([path,methods]) => Object.keys(methods).map(m => m+' '+path));
const missing = routes.filter(r => r!=='post /api/v1/auth/setup' && !passed.some(p => new RegExp('^'+r.replace(/\{[^}]+\}/g,'[^/]+')+'$').test(p)));
assert.deepEqual(missing,[]);
assert(routes.includes('post /api/v1/auth/setup'));
console.log('PASS all',routes.length,'OpenAPI operations including isolated setup test');

const cleanupDb=new PrismaClient()
try{
 for(let i=0;i<35;i++){
   const [entry]=await cleanupDb.$queryRaw`SELECT 1 FROM pg_namespace WHERE nspname=${expiredDemo}`
   if(!entry)break
   if(i===34)throw Error('Expired demo schema retained')
   await delay(1000)
 }
 console.log('PASS expired demo schema removed;',calls,'total HTTP checks')
}finally{await cleanupDb.$disconnect()}
