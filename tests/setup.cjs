const assert=require('node:assert/strict');
const {NestFactory}=require('@nestjs/core');
const {AppModule}=require('../apps/api/dist/app.module');
(async()=>{
  assert.match(process.env.DATABASE_URL,/127\.0\.0\.1:55436\/test[a-f0-9]{32}setup$/);
  const app=await NestFactory.create(AppModule,{logger:false});
  const registry=app.get(require('../apps/api/dist/database/workspaces').Workspaces);
  app.use(registry.http.bind(registry));
  await app.listen(0,'127.0.0.1');
  try {
    const url=await app.getUrl();
    const post=(path,data)=>fetch(url+'/auth/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
    const data={secret:process.env.HOSPITAL_SETUP_SECRET,fullName:'QA Owner',email:'setup@example.org',phone:'9000055555',password:'TestSetup12345',department:'General Medicine',qualification:'MD',specialization:'Medicine',registrationNumber:'QA-100'};
    const results=await Promise.all([post('setup',data),post('setup',data)]);
    assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
    const account=await (await post('login',{identifier:data.email,password:data.password})).json();
    assert.equal(account.user.role,'CHIEF_DOCTOR_OWNER');
    assert(account.user.doctorId);
    assert.equal((await post('codes',{identifier:data.email,purpose:'RESET'})).status,503);
    console.log('PASS initial setup, concurrent second owner denied, unconfigured delivery unavailable');
  }finally{await app.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
