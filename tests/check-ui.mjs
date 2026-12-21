// Run from the repository root after a non-demo build and the screenshot suite.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import sharp from 'sharp';

const build=process.argv[2] || 'apps/web/.next-e2e';
const chunks=join(build,'static','chunks');
const scripts=readdirSync(chunks,{recursive:true}).filter(f=>f.endsWith('.js'));
assert(scripts.length>0);
for(const file of scripts){
  const content=readFileSync(join(chunks,file),'utf8');
  assert(!content.includes('Demo@12345')&&!content.includes('Synthetic Demo Accounts')&&!content.includes('@niramaya.demo'),'Demo strings present in '+file);
}
console.log('PASS',scripts.length,'client scripts without demo login strings');
for(const name of ['inter','devanagari']){
  assert.equal(readFileSync('apps/web/public/fonts/'+name+'.woff2').toString('ascii',0,4),'wOF2');
}
const screens='docs/screens';
const before=readdirSync(join(screens,'before')).filter(f=>f.endsWith('.jpg'));
const after=readdirSync(join(screens,'after'));
assert.equal(before.length,27);
for(const file of before){
  assert(after.includes(file)&&after.includes(file.replace('.jpg','-dark.jpg')),file);
  const old=await sharp(join(screens,'before',file)).metadata();
  const current=await sharp(join(screens,'after',file)).metadata();
  assert.equal(current.width,old.width,file);
}
for(const file of after.filter(f=>f.endsWith('.jpg'))){
  const info=await sharp(join(screens,'after',file)).metadata();
  assert.equal(info.width,Number(file.match(/-(390|768)\.jpg$/)?.[1]||1280),file);
}
for(const [,file] of readFileSync('docs/UI_REVIEW.md','utf8').matchAll(/screens\/after\/([\w-]+\.jpg)/g)){
  assert(after.includes(file),'Missing '+file);
}
console.log('PASS local fonts and',before.length,'matching before and after pairs,',after.length,'after captures');

