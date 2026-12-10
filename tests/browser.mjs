import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const require = createRequire(path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES || path.resolve('node_modules'), '__test.cjs'));
const { chromium } = require('playwright');
const port = process.env.TEST_PORT || '4189';
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env:{...process.env,PORT:port}, stdio:'ignore' });
const base = 'http://127.0.0.1:' + port;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless:true, args:['--no-sandbox','--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const results = [];
const evidence = 'docs/evidence';
await mkdir(evidence,{recursive:true});
const errors = [];
async function check(id, callback) {
  try { await callback(); results.push({id,result:'pass'}); console.log('PASS',id); }
  catch(e) { results.push({id,result:'fail',detail:e.message}); console.error('FAIL',id,e.message); }
}
const state = p => p.evaluate(() => window.handbell.state);
const wait = (p,status,current) => p.waitForFunction(([status,current]) => window.handbell?.state.status === status && (current===undefined || window.handbell.state.current===current),[status,current],{timeout:22000});
const clickStep = (p,id) => p.locator('[data-step="'+id+'"]').click();
const getDiag = p => p.evaluate(() => window.handbell.diagnostics);
const snap = (p,name) => p.screenshot({path:evidence+'/'+name+'.png',animations:'disabled'});
let p;
try {
  for(let i=0;i<60;i++){try{if((await fetch(base)).ok)break}catch{} await new Promise(r=>setTimeout(r,100))}
  p = await browser.newPage({ viewport:{width:1366,height:768},reducedMotion:'reduce' });
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(base);
  await p.waitForFunction(()=>window.handbell && document.querySelector('#fallback-view')?.children.length>0);
  await check('T01',async()=>{
    await p.locator('[data-mode="demo"]').click(); await p.locator('#start').click();
    await wait(p,'complete',7); const s=await state(p); assert.equal(s.elapsed,1400); assert.equal(s.strikeSerial,1);
  });
  await check('T02',async()=>{
    await p.locator('#reset').click(); await p.keyboard.press('7');
    await p.waitForFunction(()=>window.handbell.state.current===2);
    assert.match(await p.locator('#stage-title').innerText(),/2번/);
    assert.match(await p.locator('#target-label').innerText(),/7/);
    await wait(p,'complete',7);
    const d=await getDiag(p);
    const steps=d.events.filter(e=>e.type==='step'&&e.execution===d.events.filter(e=>e.type==='step').at(-1).execution);
    assert.deepEqual(steps.map(e=>e.id),[1,2,3,4,5,6,7]);
  });
  await check('T03',async()=>{
    const before=await state(p); await p.locator('#replay').click(); await wait(p,'complete',7);
    assert.equal((await state(p)).strikeSerial,before.strikeSerial);
  });
  await check('T04',async()=>{
    await p.locator('[data-view="side"]').click(); await clickStep(p,3); await wait(p,'teacherWait',3);
    await snap(p,'fallback-03-side');
    await clickStep(p,7); await wait(p,'complete',7);
    assert.equal(await p.locator('[data-view="side"]').getAttribute('aria-pressed'),'true');
    await snap(p,'fallback-07-side');
  });
  await check('T05',async()=>{
    await clickStep(p,4); await wait(p,'teacherWait',4);
    const before=await state(p); await p.locator('#next').click(); await wait(p,'teacherWait',5);
    await p.locator('#replay').click(); await wait(p,'teacherWait',5);
    assert.equal((await state(p)).strikeSerial,before.strikeSerial+2);
    await snap(p,'fallback-05');
  });
  await check('T06',async()=>{
    const before=await getDiag(p); await p.locator('#speed').selectOption('0.5'); await p.locator('#replay').click(); await wait(p,'teacherWait',5);
    const after=await getDiag(p); assert.equal(after.strikeSignals,before.strikeSignals+1);
    assert.deepEqual(after.events.filter(e=>e.type==='strike').at(-1).hands,['L','R']);
    assert.equal(after.voices,before.voices+2);
    await p.locator('#speed').selectOption('1');
  });
  await check('T07',async()=>{
    await p.locator('#speed').selectOption('0.25');
    const before=await state(p); await p.locator('#replay').click();
    await p.locator('#pause').click(); await wait(p,'paused',5);
    await p.locator('#pause').click(); await wait(p,'teacherWait',5);
    assert.equal((await state(p)).strikeSerial,before.strikeSerial+1);
    await p.locator('#speed').selectOption('1');
  });
  await check('T08',async()=>{
    await p.locator('#reset').click(); await p.keyboard.press('q'); await wait(p,'teacherWait',1);
    assert.deepEqual((await state(p)).arms.R.held,false);
    await p.keyboard.press('7'); await wait(p,'complete',7);
    assert.equal((await state(p)).arms.R.held,true);
    const before=await getDiag(p); await p.keyboard.press('t'); await wait(p,'teacherWait',5);
    const after=await getDiag(p); assert.deepEqual(after.events.filter(e=>e.type==='strike').at(-1).hands,['L']); assert.equal(after.voices,before.voices+1);
  });
  await check('T09',async()=>{
    await clickStep(p,7); await p.keyboard.press('0'); await wait(p,'ready',0);
    const s=await state(p); assert.equal(s.arms.L.held,false);assert.equal(s.arms.R.held,false);
  });
  await check('T10-T11 browser',async()=>{
    await p.locator('[data-mode="solo"]').click(); await p.locator('#wait-seconds').selectOption('2'); await p.locator('#start').click();
    await wait(p,'personalWait',1);
    await p.locator('#pause').click(); const remaining=(await state(p)).remaining;
    await p.waitForTimeout(250); assert.equal((await state(p)).remaining,remaining);
    await p.locator('#pause').click(); await wait(p,'personalWait',2);
    // Dispatch the platform lifecycle event with hidden state provided by browser harness.
    await p.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});
    await wait(p,'paused',2);
    await p.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));});
    await p.waitForTimeout(150); assert.equal((await state(p)).status,'paused');
    await p.locator('#pause').click(); await wait(p,'complete',7);
  });
  await check('T12',async()=>{
    await p.locator('#sound').uncheck(); const before=await getDiag(p); await clickStep(p,5); await wait(p,'teacherWait',5);
    const after=await getDiag(p); assert.equal(after.voices,before.voices); assert.equal(after.strikeSignals,before.strikeSignals+1);
    await p.locator('#sound').check(); assert.equal((await getDiag(p)).voices,after.voices);
  });
  await check('T14',async()=>{
    const groups=[['1','2','3','4','5','6','7'],['q','w','e','r','t','y','u'],['a','s','d','f','g','h','j']];
    for(const [i,keys] of groups.entries())for(const [j,key] of keys.entries()){
      // Focus the main stage, rather than the last form select.
      await p.locator('#reset').click();
      await p.keyboard.press(key);
      const s=await state(p);assert.equal(s.hand,['both','L','R'][i]);assert.equal(s.target,j+1);
    }
    await p.keyboard.press('0'); await wait(p,'ready',0);
    await p.locator('#speed').focus(); await p.keyboard.press('5'); assert.equal((await state(p)).current,0);
  });
  await check('T15',async()=>{
    await p.locator('#reset').click(); await p.locator('#fullscreen').click();
    await p.waitForFunction(()=>document.querySelector('#fullscreen').getAttribute('aria-pressed')==='true');
    await p.locator('#fullscreen').click(); await p.waitForFunction(()=>document.querySelector('#fullscreen').getAttribute('aria-pressed')==='false');
    await p.evaluate(()=>{document.getElementById('app').requestFullscreen=undefined;});
    await p.locator('#fullscreen').click(); assert.equal(await p.locator('#app').evaluate(el=>el.classList.contains('expanded')),true);
    await p.keyboard.press('Escape'); assert.equal(await p.locator('#app').evaluate(el=>el.classList.contains('expanded')),false);
  });
  await check('T18',async()=>{
    await p.locator('#reduced-motion').check(); await p.locator('#sound').uncheck(); await p.locator('#captions').uncheck();
    await p.locator('#reset').click(); await p.keyboard.press('3'); await wait(p,'teacherWait',3);
    assert.equal(await p.locator('#stage-title').innerText(),'3번');
    assert.equal(await p.locator('#stage-cue').innerText(),'');
    await p.locator('#captions').check();
  });
  await check('T19 responsive',async()=>{
    for(const [width,height] of [[1920,1080],[1366,768],[768,1024],[390,844],[360,640]]){
      await p.setViewportSize({width,height}); await p.waitForTimeout(150);
      const overflow=await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
      assert.equal(overflow,false,'horizontal overflow at '+width);
    }
    await p.setViewportSize({width:390,height:844}); await snap(p,'mobile-fallback');
  });

  const g = await browser.newPage({ viewport:{width:1366,height:768},reducedMotion:'no-preference' });
  g.on('pageerror',e=>errors.push(e.message));
  await g.goto(base);
  await g.waitForFunction(()=>window.handbell?.graphicsReady,{},{timeout:30000});
  await check('T13 3D',async()=>{
    await snap(g,'desktop-ready-3d');
    await g.locator('[data-view="side"]').click(); await clickStep(g,3); await wait(g,'teacherWait',3); await snap(g,'3d-03-side');
    await clickStep(g,7); await wait(g,'complete',7); await snap(g,'3d-07-side');
    await clickStep(g,5); await wait(g,'teacherWait',5); await snap(g,'3d-05-wrist');
    assert.equal(await g.locator('#inset-wrap').isVisible(),true);
    await g.setViewportSize({width:390,height:844}); await g.waitForTimeout(500); await snap(g,'mobile-3d');
    assert.equal(await g.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  });
  await check('T17 initial WebGL failure',async()=>{
    const f=await browser.newPage({viewport:{width:900,height:780}});
    await f.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return String(type).includes('webgl')?null:original.call(this,type,...args)};});
    await f.goto(base); await f.waitForFunction(()=>window.handbell?.diagnostics.sceneStatus==='fallback');
    await f.locator('[data-mode="demo"]').click(); await f.locator('#start').click(); await wait(f,'complete',7);
    assert.equal(await f.locator('#fallback-view').isVisible(),true); await snap(f,'webgl-fallback'); await f.close();
  });
  await g.close(); await p.close();
} catch(e){results.push({id:'harness',result:'fail',detail:String(e)}); console.error(e)}
finally {
  await writeFile('docs/browser-results.json',JSON.stringify({browser:'Chromium headless (SwiftShader)',results,errors},null,2));
  await browser.close(); server.kill();
}
if(results.some(x=>x.result==='fail')||errors.length)process.exitCode=1;
