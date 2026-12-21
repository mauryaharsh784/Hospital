import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright-core');
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  for(const [path,inject] of [['/',false],['/',true],['/login',true]]){
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    const errors=[];
    page.on('console',msg=>{
      if(msg.type()==='error' && /hydrat|server rendered|fdprocessedid/i.test(msg.text()))errors.push(msg.text().slice(0,150));
    });
    page.on('pageerror',err=>errors.push(err.message));
    if(inject)await page.addInitScript(()=>{
      // Simulate an extension tagging controls as the browser parses the server HTML.
      const processed=new WeakSet();
      const tag=()=>{
        for(const el of document.querySelectorAll('button,input,select,textarea')){
          if(processed.has(el))continue;
          processed.add(el);
          el.setAttribute('fdprocessedid','7s9c48');
          window.tagged=true;
        }
      };
      const observer=new MutationObserver(tag);
      observer.observe(document,{childList:true,subtree:true});
      document.addEventListener('DOMContentLoaded',()=>{tag();observer.disconnect()},{once:true});
    });
    const res=await page.goto('http://localhost:3000'+path,{waitUntil:'networkidle'});
    assert.equal(res.status(),200);
    assert(!(await res.text()).includes('fdprocessedid='));
    if(inject)assert(await page.evaluate(()=>window.tagged));
    if(path==='/'){
      await page.getByRole('button',{name:'Toggle language'}).click();
      await page.waitForFunction(()=>document.documentElement.lang==='hi');
      await page.getByRole('button',{name:'Toggle dark mode'}).click();
      await page.waitForFunction(()=>document.documentElement.classList.contains('dark'));
      await page.setViewportSize({width:390,height:840});
      await page.getByRole('button',{name:'Toggle navigation menu'}).click();
      await page.locator('button[aria-expanded=true]').waitFor();
    }else{
      await page.getByRole('button',{name:'Show password'}).click();
      assert.equal(await page.getByPlaceholder('Enter password').getAttribute('type'),'text');
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',path,inject?'extension simulation':'clean browser');
    await page.close();
  }
}finally{await browser.close()}

