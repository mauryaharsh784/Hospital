import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {setTimeout as pause} from 'node:timers/promises';
import {PrismaClient} from '@prisma/client';
const messages=[];
const password='Synthetic123';
const mail=createServer(async(req,res)=>{
  let raw='';
  for await(const part of req)raw+=part;
  messages.push(JSON.parse(raw));
  res.writeHead(202);res.end();
});
export async function start(){
  await new Promise(resolve=>mail.listen(4411,'127.0.0.1',resolve));
  mail.unref();
}
export async function message(to){
  for(let i=0;i<60;i++){
    const index=messages.findIndex(m=>m.to===to);
    if(index>=0)return messages.splice(index,1)[0].text;
    await pause(50);
  }
  throw Error('Missing local test message');
}
export async function otp(api,identifier,purpose='REGISTER'){
  await api(null,'auth/codes',{identifier,purpose});
  return (await message(identifier)).match(/\d{8}/)[0];
}
export async function exercise(api,sessions,registered){
  const db=new PrismaClient();
  try{
    const profile={email:'onboard@example.org',fullName:'Synthetic Invite',phone:'9000099201'};
    const patient='9000000012';
    const setup={...profile,password,department:'QA Medicine',qualification:'QA',specialization:'QA',registrationNumber:'QA199',secret:process.env.HOSPITAL_SETUP_SECRET};
    await api(null,'auth/setup',{...setup,secret:'wrong'},403);
    await api(null,'auth/setup',setup,409);
    await api('patient','auth/staff',undefined,403);
    const dir=await api('owner','auth/staff');
    const input={...profile,role:'DOCTOR',departmentId:dir.departments[0].id};
    await api(null,'auth/invitations',input,401);
    await api('hr','auth/invitations',input,403);
    await api('owner','auth/invitations',{...input,role:'CHIEF_DOCTOR_OWNER'},400);
    const invitation=await api('owner','auth/invitations',input);
    const token=(await message(profile.email)).split('#')[1];
    await api('owner','auth/invitations',input,429);
    await db.staffInvitation.update({where:{id:invitation.id},data:{expiresAt:new Date(0)}});
    const doc=Buffer.from('%PDF-1.4\nSynthetic fixture\n%%EOF').toString('base64');
    const app={token,password,qualification:'MD',specialization:'Internal Medicine',registrationNumber:'QA-123456',document:doc};
    await api(null,'auth/accept-invitation',app,400);
    await api('owner','auth/invitations',input);
    const next=(await message(profile.email)).split('#')[1];
    await api(null,'auth/accept-invitation',app,400);
    app.token=next;
    await api(null,'auth/accept-invitation',{...app,role:'CHIEF_DOCTOR_OWNER'},400);
    await api(null,'auth/accept-invitation',{...app,document:''},400);
    await api(null,'auth/accept-invitation',app);
    await api(null,'auth/accept-invitation',app,400);
    const credentials={identifier:profile.email,password};
    await api(null,'auth/login',credentials,401);
    await api('nurse','auth/documents/'+invitation.id,undefined,403);
    assert.equal((await api('owner','auth/documents/'+invitation.id)).document,doc);
    const route='auth/applications/'+invitation.id;
    await api('doctor',route,{decision:'APPROVE'},403);
    const approved=await api('owner',route,{decision:'APPROVE'});
    await api('owner',route,{decision:'APPROVE'},409);
    sessions.employee=await api(null,'auth/login',credentials);
    assert(sessions.employee.user.doctorId);
    const update={role:'DOCTOR',departmentId:dir.departments[1].id,fullName:'Dr QA',designation:'Consultant',qualification:'MD',deniedPermissions:['patients:read'],active:false};
    const path='auth/staff/'+approved.employeeId;
    await api('hr',path,update,403,'PATCH');
    await api('owner',path,{...update,role:'CHIEF_DOCTOR_OWNER'},400,'PATCH');
    await api('owner',path,update,200,'PATCH');
    await api('employee','auth/me',undefined,401);
    await api(null,'auth/login',credentials,401);
    await api('owner',path,{...update,active:true},200,'PATCH');
    await api(null,'auth/refresh',{refreshToken:sessions.employee.refreshToken},401);
    sessions.employee=await api(null,'auth/login',{...credentials,identifier:profile.phone});
    await api('employee','patients',undefined,403);
    const reject=await api('owner','auth/invitations',{...input,email:'declined@example.org',phone:'9000099202',role:'NURSE'});
    await api('owner','auth/applications/'+reject.id,{decision:'REJECT'});
    await api('owner','auth/applications/'+reject.id,{decision:'APPROVE'},409);
    const code=await otp(api,profile.email,'RESET');
    await api(null,'auth/codes',{identifier:profile.email,purpose:'RESET'},429);
    const recovery={identifier:profile.email,password:'ChangedTesting42',code};
    await api(null,'auth/reset-password',{...recovery,password:'12345678'},400);
    await api(null,'auth/reset-password',{...recovery,code:'00000000'},400);
    await api(null,'auth/reset-password',recovery);
    await api(null,'auth/reset-password',recovery,400);
    await api('employee','auth/me',undefined,401);
    await api(null,'auth/login',credentials,401);
    sessions.employee=await api(null,'auth/login',{identifier:profile.email,password:recovery.password});
    await api('employee','auth/change-password',{current:'wrong',password},400);
    await api('employee','auth/change-password',{current:recovery.password,password});
    await api('employee','auth/me',undefined,401);
    await api(null,'auth/login',credentials);
    assert.equal(registered.user.role,'PATIENT');
    const expired=await otp(api,patient,'RESET');
    await db.authChallenge.update({where:{key:'RESET:'+patient},data:{expiresAt:new Date(0)}});
    await api(null,'auth/reset-password',{identifier:patient,password,code:expired},400);
    await api(null,'auth/register',{fullName:'Invalid Role',identifier:patient,phone:patient,password,code:expired,role:'DOCTOR'},400);
    const unknown=await api(null,'auth/codes',{identifier:'missing@example.org',purpose:'RESET'});
    assert(unknown.message.includes('not confirmed'));
    const attemptTarget='attempts@example.org';
    const valid=await otp(api,attemptTarget);
    const entry={identifier:attemptTarget,email:attemptTarget,fullName:'Rate Test',phone:'9000066229',password};
    for(let i=0;i<5;i++)await api(null,'auth/register',{...entry,code:'00000000'},400);
    await api(null,'auth/register',{...entry,code:valid},400);
    assert.equal(await db.user.count({where:{email:attemptTarget}}),0);
    assert(await db.auditLog.count({where:{action:'PASSWORD_RESET'}}));
    console.log('PASS invitations, documents, approval, role restrictions, activation, recovery, session revocation and audit');
  }finally{await db.$disconnect()}
}
