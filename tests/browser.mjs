import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright-core');

const browser = await chromium.launch({channel:'chrome',headless:true});
try {
  const page = await browser.newPage({baseURL:'http://localhost:3000'});
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('response', res => {
    if (res.status() >= 400) errors.push(res.status()+' '+new URL(res.url()).pathname);
  });
  for (const path of ['/','/live-queue','/queue-display','/book']) {
    await page.goto(path,{waitUntil:'networkidle'});
    assert((await page.locator('body').innerText()).trim().length > 10,path);
  }
  for (const role of ['owner','doctor','reception','nurse','pharmacy','lab','radiology','accountant','hr','inventory','patient']) {
    await page.goto('/login');
    await page.getByPlaceholder('owner@niramaya.demo or phone').fill(role+'@niramaya.demo');
    await page.getByPlaceholder('Enter password').fill(process.env.DEMO_SEED_PASSWORD);
    await page.locator('button[type=submit]').click();
    await page.waitForURL(role === 'patient' ? '**/patient' : '**/dashboard**');
    await page.waitForLoadState('networkidle');
    if (role === 'owner') {
      await page.getByText('Switch to Management').click();
      await page.getByText('Switch to Clinical').click();
      await page.keyboard.press('Control+k');
      assert(await page.locator('#dashboard-search').evaluate(el => el === document.activeElement));
      await page.keyboard.press('Alt+w');
      await page.getByText('Switch to Clinical').waitFor();
      await page.keyboard.press('Alt+w');
      await page.getByText('Switch to Management').waitFor();
      for (const path of ['patients','wards','operations']) {
        await page.goto('/dashboard/'+path,{waitUntil:'networkidle'});
        assert(page.url().endsWith(path));
      }
      await page.goto('/dashboard/operations?tab=qr',{waitUntil:'networkidle'});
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
      const diagnosis = page.getByPlaceholder('Working Diagnosis');
      await diagnosis.fill('Synthetic test note');
      await page.getByText('Draft saved & versioned.').waitFor({timeout:10000});
      await page.reload({waitUntil:'networkidle'});
      assert.equal(await diagnosis.inputValue(),'Synthetic test note');
    } else if (role === 'nurse') {
      await page.getByText(/medication reminders due/).waitFor({timeout:8000});
      await page.getByRole('button',{name:'Notifications'}).click();
      await page.getByText('Shift assignment').first().waitFor();
      const read = page.waitForResponse(r=>r.url().endsWith('/read'));
      await page.getByText('Mark read').first().click();
      assert.equal((await read).status(),200);
    } else if (role === 'patient') {
      await page.setViewportSize({width:390,height:844});
      await page.locator('svg:has(title:text("Patient reference"))').waitFor({timeout:8000});
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    } else if (['pharmacy','lab','radiology'].includes(role)) {
      await page.waitForURL('**/dashboard/operations?tab=*');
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
  assert.deepEqual(errors,[]);
  console.log('PASS Chrome public pages, owner workspaces, staff navigation and mobile patient portal');
} finally { await browser.close(); }

