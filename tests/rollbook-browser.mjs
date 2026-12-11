// Run after `npm run build`. CHROMIUM_PATH selects a local Chromium binary.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';

const require = createRequire(path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES || path.resolve('node_modules'), '__test.cjs'));
const { chromium } = require('playwright');
const port = process.env.TEST_PORT || '4194';
const base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['scripts/serve.mjs'], { env:{...process.env,PORT:port}, stdio:'ignore' });
let browser;
try {
  for (let i=0;i<100;i++) {
    try { if ((await fetch(base)).ok) break; } catch {}
    if (i===99) throw new Error('Test server did not start');
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  browser = await chromium.launch({ executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless:true, args:['--no-sandbox','--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  for (const [name,viewport] of Object.entries({ desktop:{width:1366,height:768}, mobile:{width:390,height:844} })) {
    const page=await browser.newPage({viewport,reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('response',response=>{if(response.status()>=400)errors.push(`${response.status()} ${response.url()}`);});
    await page.goto(base);
    await page.waitForFunction(()=>window.handbell);
    await page.locator('#rollbook-open').click();
    assert.equal(await page.locator('#rollbook-dialog').evaluate(el=>el.open),true);
    assert.equal(await page.locator('.rollbook-section').count(),12);
    assert.equal(await page.locator('.rollbook-image').count(),13);
    const broken=await page.locator('.rollbook-image').evaluateAll(async images=>{
      const checks=await Promise.all(images.map(async image=>{try {const result=await fetch(image.src); return result.ok ? null : image.src;}catch {return image.src;}}));
      return checks.filter(Boolean);
    });
    assert.deepEqual(broken,[],'All guide illustrations must load');
    const initial=await page.evaluate(()=>window.handbell.state.current);
    await page.keyboard.press('5');
    assert.equal(await page.evaluate(()=>window.handbell.state.current),initial,'Guide must isolate app keyboard shortcuts');
    await page.locator('[data-rollbook-target="step-5"]').click();
    await page.waitForTimeout(300);
    const relativeTop=await page.evaluate(()=>document.querySelector('#rollbook-step-5').getBoundingClientRect().top-document.querySelector('#rollbook-scroll').getBoundingClientRect().top);
    assert(relativeTop>=-2 && relativeTop<40,`Table of contents alignment: ${relativeTop}`);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'No horizontal page overflow');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#rollbook-dialog').evaluate(el=>el.open),false);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'rollbook-open');
    await page.locator('#fullscreen').click();
    await page.waitForTimeout(250);
    assert.equal(await page.evaluate(()=>Boolean(document.fullscreenElement)||document.querySelector('#app').classList.contains('expanded')),true);
    await page.locator('#rollbook-open').click();
    assert.equal(await page.locator('#rollbook-dialog').isVisible(),true,'Guide visible in fullscreen');
    await page.locator('#rollbook-close').click();
    assert.equal(await page.locator('#rollbook-dialog').evaluate(el=>el.open),false);
    assert.deepEqual(errors,[]);
    await page.close();
    console.log(`PASS rollbook ${name}`);
  }
} finally {
  await browser?.close();
  server.kill();
}
