import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright-core');

const browser = await chromium.launch({channel:'chrome',headless:true});
try {
  const page = await browser.newPage({baseURL:'http://127.0.0.1:3300'});
  page.setDefaultTimeout(18000);
  page.setDefaultNavigationTimeout(25000);
  const errors = [];
  const phase=process.env.NCH_CAPTURE;
  let passedLayouts=0;
  const capture=async name=>{
    if(!phase)return;
    console.log('Inspecting',name);
    await page.waitForLoadState('networkidle');
    await page.evaluate(async()=>{await document.fonts.ready});
    await page.waitForTimeout(320);
    const shot=(file,fullPage=true)=>page.screenshot({path:'docs/screens/'+phase+'/'+file+'.jpg',quality:82,fullPage,animations:'disabled'});
    await shot(name);
    if(phase!=='after')return;
    if(name==='home'){
      const toggle=page.getByLabel('Toggle language');
      await toggle.click();
      await page.getByText(/आपकी देखभाल/).first().waitFor();
      await page.evaluate(async()=>{await document.fonts.ready});
      assert(await page.evaluate(()=>document.fonts.check('16px Noto','आपकी')));
      await shot('hindi',false);
      await toggle.click();
    }
    if(name==='login'){
      assert(!(await page.getByText('Synthetic Demo Accounts').count()));
      await page.getByText('Show password').click();
      assert.equal(await page.getByPlaceholder('Enter password').getAttribute('type'),'text');
      await page.getByText('Hide password').click();
      await page.getByRole('button',{name:'Patient Sign Up'}).click();
      await shot('register');
      await page.getByRole('button',{name:'Sign In',exact:true}).first().click();
    }
    if(['owner','doctor'].includes(name)){
      if(!(await page.getByText('Connected',{exact:true}).isVisible()))errors.push('Socket not connected '+name);
    }
    for(const width of [1920,1440,1280,768,390,320]){
      await page.setViewportSize({width,height:900});
      await page.waitForTimeout(80);
      const issues=await page.evaluate(()=>{
        if(document.documentElement.scrollWidth<=innerWidth)return null;
        return [...document.querySelectorAll('body *')].filter(el=>el.getBoundingClientRect().right>innerWidth+1).slice(0,5).map(el=>[el.tagName,String(el.className).slice(0,48)]);
      });
      if(issues){console.log('Overflow',name,width,issues);errors.push(name+' '+width)}
      else passedLayouts++;
      if([390,768].includes(width)&&['doctor','home','consult','management','login','patients','wards','attendance','patient'].includes(name))await shot(name+'-'+width,false);
    }
    await page.setViewportSize({width:1280,height:900});
    await page.evaluate(()=>document.documentElement.classList.add('dark'));
    await page.waitForTimeout(180);
    await shot(name+'-dark',false);
    await page.evaluate(()=>document.documentElement.classList.remove('dark'));
    if(name==='owner'){
      await page.getByRole('button',{name:'Settings',exact:true}).click();
      const dialog=page.getByRole('dialog',{name:'Workspace settings'});
      await dialog.waitFor();
      await dialog.getByRole('button',{name:/Dark mode/}).click();
      assert(await page.evaluate(()=>document.documentElement.classList.contains('dark')));
      await shot('settings',false);
      await dialog.getByRole('button',{name:/Dark mode/}).click();
      await page.keyboard.press('Escape');
      assert(!await dialog.isVisible());
    }
    if(name==='home'){
      await page.setViewportSize({width:320,height:844});
      await page.getByLabel('Toggle navigation menu').click();
      assert(await page.locator('header').getByRole('link',{name:'Emergency',exact:true}).isVisible());
      await page.getByLabel('Toggle navigation menu').click();
      await page.setViewportSize({width:1280,height:900});
    }
    if(name==='consult') {
      for(const label of ['BP (mmHg)','Pulse (bpm)','Temp (°C)','SpO2 (%)'])assert(await page.getByLabel(label).isVisible());
    }
    if(name==='hr-panel'){
      const filter=page.getByLabel('Find employee');
      await filter.fill('No matching synthetic employee');
      assert.equal(await page.locator('tbody tr').count(),0);
      await filter.clear();
      await page.getByText('Payroll review').waitFor();
      await page.getByText('Leave requests',{exact:true}).waitFor();
    }
    if(name==='management'){
      const period=page.getByLabel('History period');
      await period.selectOption('14');
      assert.equal(await period.inputValue(),'14');
      await period.selectOption('7');
    }
    if(name==='doctor'){
      await page.getByRole('button',{name:'Waiting',exact:true}).click();
      assert.equal(await page.getByRole('button',{name:'Waiting',exact:true}).getAttribute('aria-pressed'),'true');
      await page.getByRole('button',{name:'All',exact:true}).click();
    }
    if(name==='patients'){
      await page.locator('tbody button').first().click();
      await page.getByRole('dialog',{name:'Patient record'}).locator('h2').waitFor();
      await shot('record',false);
      await page.keyboard.press('Escape');
      assert(!await page.getByRole('dialog',{name:'Patient record'}).isVisible());
    }
    if(name==='wards') {
      await page.getByLabel('Ward',{exact:true}).selectOption({index:1});
      await page.getByLabel('Ward',{exact:true}).selectOption({index:0});
    }
  };
  page.on('pageerror', err => errors.push(err.message));
  page.on('response', res => {
    if (res.status() >= 400) errors.push(res.status()+' '+new URL(res.url()).pathname);
  });
  for (const path of ['/','/live-queue','/queue-display','/book']) {
    await page.goto(path,{waitUntil:'networkidle'});
    await capture(path.slice(1)||"home");
    assert((await page.locator('body').innerText()).trim().length > 10,path);
  }
  for (const role of ['owner','doctor','reception','nurse','pharmacy','lab','radiology','accountant','hr','inventory','patient']) {
    await page.goto('/login');
    if(role==='owner')await capture('login');
    await page.locator('form input').first().fill(role+'@niramaya.demo');
    await page.getByPlaceholder('Enter password').fill(process.env.DEMO_SEED_PASSWORD);
    await page.locator('button[type=submit]').click();
    await page.waitForURL(role === 'patient' ? '**/patient' : '**/dashboard**');
    await page.waitForLoadState('networkidle');
    if(!['pharmacy','lab','radiology'].includes(role))await capture(role);
    if (role === 'owner') {
      await page.getByText('Switch to Management').click();
      await capture('management');
      await page.getByText('Switch to Clinical').click();
      await page.keyboard.press('Control+k');
      assert(await page.locator('#dashboard-search').evaluate(el => el === document.activeElement));
      await page.keyboard.press('Alt+w');
      await page.getByText('Switch to Clinical').waitFor();
      await page.keyboard.press('Alt+w');
      await page.getByText('Switch to Management').waitFor();
      for (const path of ['patients','wards','operations']) {
        await page.goto('/dashboard/'+path,{waitUntil:'networkidle'});
        await capture(path);
        assert(page.url().endsWith(path));
      }
      if(phase)for(const tab of ['hr','billing','tasks','extended','lab']) {
        await page.goto('/dashboard/operations?tab='+tab,{waitUntil:'networkidle'});
        await capture(tab+'-panel');
      }
      await page.goto('/dashboard/operations?tab=qr',{waitUntil:'networkidle'});
      await capture('attendance');
      for (const width of [1440,768,390]) {
        await page.setViewportSize({width,height:900});
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Attendance overflow at '+width);
      }
      await page.getByText('Display rotating station code').click();
      await page.locator('svg[role="img"], svg:has(title)').first().waitFor({timeout:10000});
      // Render the actual station QR through a synthetic video track. No hardware is accessed.
      await page.evaluate(async()=>{
        const svg = document.querySelector('svg:has(title)').cloneNode(true);
        svg.setAttribute('xmlns','http://www.w3.org/2000/svg');
        const image = new Image();
        image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg.outerHTML);
        await image.decode();
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=720;
        const ctx=canvas.getContext('2d');
        const stream = canvas.captureStream(10);
        const timer=setInterval(()=>ctx.drawImage(image,0,0,720,720),100);
        navigator.mediaDevices.getUserMedia=async()=>stream;
        window.testCamera={stream,timer};
      });
      await page.getByText('Close station').click();
      await page.getByText('Scan to check in').click();
      await page.getByText('Checked in successfully.').waitFor({timeout:15000});
      assert(await page.evaluate(()=>{
        clearInterval(window.testCamera.timer);
        navigator.mediaDevices.getUserMedia=async()=>{throw Error('blocked')};
        return window.testCamera.stream.getTracks().every(t=>t.readyState==='ended');
      }));
      await page.getByText('Scan to check out').click();
      await page.getByText(/Camera unavailable/).waitFor();
      await page.setViewportSize({width:1280,height:900});
      console.log('PASS QR video decode, punch, camera cleanup, denial and three widths');
    } else if (role === 'doctor') {
      await page.goto('/dashboard/consult/'+process.env.QA_APPOINTMENT,{waitUntil:'networkidle'});
      await capture('consult');
      const diagnosis = page.getByPlaceholder('Working Diagnosis');
      await diagnosis.fill('Synthetic test note');
      await page.getByText('Draft saved & versioned.').waitFor({timeout:10000});
      await page.reload({waitUntil:'networkidle'});
      assert.equal(await diagnosis.inputValue(),'Synthetic test note');
    } else if (role === 'reception' && phase==='after') {
      const tv=await browser.newPage({baseURL:'http://127.0.0.1:3300'});
      try {
        await tv.goto('/queue-display',{waitUntil:'networkidle',timeout:20000});
        await tv.getByText('LIVE',{exact:true}).waitFor({timeout:8000});
        const row=page.locator('.queue-row').filter({has:page.getByRole('button',{name:'Call',exact:true})}).first();
        const token=await row.locator('.number').evaluate(el=>el.firstChild.textContent);
        await tv.locator('section').last().getByText(token,{exact:true}).waitFor({timeout:5000});
        await row.getByRole('button',{name:'Call',exact:true}).click();
        await tv.locator('section').first().getByText(token,{exact:true}).waitFor({timeout:7000});
        console.log('PASS reception call appeared on separate waiting-room display');
      } finally {await tv.close()}
    } else if (role === 'nurse') {
      await page.getByText(/medication reminders due/).waitFor({timeout:8000});
      await page.getByRole('button',{name:'Notifications'}).click();
      await page.getByText('Shift assignment').first().waitFor();
      if(phase==='after')await page.screenshot({path:'docs/screens/after/notifications.jpg',quality:82});
      const read = page.waitForResponse(r=>r.url().endsWith('/read'));
      await page.getByText('Mark read').first().click();
      assert.equal((await read).status(),200);
    } else if (role === 'patient') {
      await page.setViewportSize({width:390,height:844});
      await page.locator('svg:has(title:text("Patient reference"))').waitFor({timeout:8000});
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    } else if (['pharmacy','lab','radiology'].includes(role)) {
      await page.waitForURL('**/dashboard/operations?tab=*');
      await capture(role);
      const submit = async (label,suffix) => {
        const response = page.waitForResponse(r=>r.request().method()!=='OPTIONS' && r.url().endsWith(suffix),{timeout:12000});
        await page.getByRole('button',{name:label}).first().click();
        assert((await response).ok(),label);
      };
      if(role==='pharmacy'){
        await page.locator('select:has(option:text("Choose batch"))').first().selectOption({index:1});
        await submit('Confirm dispensing','/dispense');
      } else if(role==='lab'){
        await page.locator('input[name=result0]').first().fill('Synthetic result');
        await page.locator('textarea[name=summary]').first().fill('Synthetic summary');
        await submit('Save report draft','/draft-report');
      } else {
        await page.locator('textarea[name=reportText]').first().fill('Synthetic finding');
        await page.locator('textarea[name=impression]').first().fill('Synthetic impression');
        await submit('Verify report','/report');
      }
    }
    console.log('Chrome',role,page.url().split('/').slice(3,5).join('/'));
    await page.context().clearCookies();
    await page.evaluate(() => localStorage.clear());
  }
  if(phase==='after')console.log('Passed width checks',passedLayouts);
  assert.deepEqual(errors,[]);
  await (await import('./access-browser.mjs')).checkAccess(browser);
  await (await import('./hospital-browser.mjs')).checkHospitals(browser);
  console.log('PASS Chrome public pages, owner workspaces, staff navigation and mobile patient portal');
} finally { await browser.close(); }

