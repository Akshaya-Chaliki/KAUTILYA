/* Capture the real application using disposable synthetic users and isolated state.
 * Run from the repository root: node docs/documentation/tools/capture.cjs
 * Requires installed frontend dependencies, Python backend dependencies and Chrome.
 * No operational databases, credentials, or source files are modified.
 */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { createRequire } = require('node:module');
const { spawn, execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../../..');
const requireFrontend = createRequire(path.join(root, 'frontend/package.json'));
const { chromium } = requireFrontend('@playwright/test');
const out = path.resolve(__dirname, '../images');
const dataOut = path.resolve(__dirname, '../capture');
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(dataOut, { recursive: true });
const state = fs.mkdtempSync(path.join(os.tmpdir(), 'kautilya-documentation-'));
const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1', PYTHONPATH: path.join(root, 'backend'),
  KAUTILYA_AUTH_DIR: state, KAUTILYA_AUTH_DB: path.join(state, 'auth.sqlite3'),
  KAUTILYA_STATE_DB: path.join(state, 'state.sqlite3'), KAUTILYA_FREEZE_DB: path.join(state, 'freeze.sqlite3'),
  KAUTILYA_CERT_DIR: path.join(state, 'certs'), KAUTILYA_DEV_API: 'http://127.0.0.1:8026', KAUTILYA_DEMO_GMAIL: '0' };
for (const key of ['KAUTILYA_TOTP_KEY','KAUTILYA_JWT_SECRET','KAUTILYA_TOTP_KEY_FILE','KAUTILYA_JWT_SECRET_FILE']) delete env[key];
const password = 'Docs-' + crypto.randomBytes(16).toString('hex');
env.DOCS_TEMP_PASSWORD = password;
function python(code) { return execFileSync('python', ['-B', '-c', code], { cwd: root, env, windowsHide: true }); }
python(`import os; from pathlib import Path; from kautilya.auth.cli import cmd_init_keys; from kautilya.auth.service import get_auth_service; cmd_init_keys(Path(os.environ['KAUTILYA_AUTH_DIR'])); s=get_auth_service(); [s.create_user(username='docs_'+r,password=os.environ['DOCS_TEMP_PASSWORD'],role=r,display_name=n,badge_id=b) for r,n,b in [('investigator','Documentation Investigator','DOC-INV'),('supervisor','Documentation Supervisor','DOC-SUP'),('viewer','Documentation Reviewer','DOC-VIEW')]]`);
const processes = [];
const manifest = { captured_at: new Date().toISOString(), viewport: { width: 1440, height: 1000 }, data: 'Synthetic documentation session; isolated temporary databases', images: [], errors: [] };
function server(command,args,cwd) {
  const p=spawn(command,args,{cwd,env,windowsHide:true,stdio:['ignore','pipe','pipe']}); processes.push(p);
  p.stderr.on('data', b => { const text=b.toString(); if (/Traceback|Error:/i.test(text)) console.error(text.slice(-1500)); });
  p.stdout.on('data',()=>{}); return p;
}
const pause = ms => new Promise(r=>setTimeout(r,ms));
async function ready(url) { for(let i=0;i<90;i++){try{if((await fetch(url)).ok)return;}catch{}await pause(500);}throw new Error('Server did not become ready: '+url); }
async function capture(page,name,focus) {
  await pause(800);
  if(focus) { for(let n=0;n<3;n++){try{await focus.scrollIntoViewIfNeeded();break;}catch(e){if(n===2)throw e;await pause(800);}} } else await page.locator('main.app-main').evaluate(e=>e.scrollTo(0,0)).catch(()=>{});
  await page.evaluate(()=>document.fonts.ready); await pause(350);
  await page.screenshot({path:path.join(out,name+'.png'),fullPage:false,animations:'disabled'});
  manifest.images.push({file:name+'.png',role:page.docRole||'public',captured_at:new Date().toISOString()});
  console.log('Captured '+name);
}
async function tab(page,label,waitSelector) {
  await page.getByRole('tab',{name:label}).click();
  if(waitSelector) await page.locator(waitSelector).first().waitFor({state:'visible',timeout:30000});
  await pause(450);
}
async function login(page,role,showEnrollment=false) {
  page.docRole=role;
  await page.goto('http://127.0.0.1:5186/?view=login');
  await page.getByTestId('login-username-input').fill('docs_'+role);
  await page.getByTestId('login-password-input').fill(password);
  await page.getByTestId('login-password-submit').click();
  await page.getByTestId('totp-qr-image').waitFor();
  if(showEnrollment) await capture(page,'03-two-factor-enrollment');
  await page.getByTestId('totp-manual-key-btn').click();
  const secret=(await page.getByTestId('totp-manual-key').innerText()).trim();
  const code=python(`import pyotp; print(pyotp.TOTP(${JSON.stringify(secret)}).now())`).toString().trim();
  await page.getByTestId('totp-code-input').fill(code);
  await page.getByTestId('signed-in-role-badge').waitFor({timeout:20000});
}
async function loadDemo(page) {
  await page.getByRole('button',{name:/^Case$/i}).click();
  const response=page.waitForResponse(r=>r.url().endsWith('/cases/presets/demo_case/load')&&r.request().method()==='POST');
  await page.getByTestId('scenario-switch-demo_case').click();
  const meta=await (await response).json();
  await page.getByTestId('kpi-recoverable').waitFor({timeout:30000});
  return meta.case_id;
}
async function api(page,url,method='GET',body) {
  return page.evaluate(async({url,method,body})=>{
    const cookie=document.cookie.split(';').map(s=>s.trim()).find(s=>s.startsWith('kautilya_csrf='));
    const res=await fetch('/api'+url,{method,headers:{'Content-Type':'application/json','X-CSRF-Token':cookie?decodeURIComponent(cookie.split('=').slice(1).join('=')):''},body:body?JSON.stringify(body):undefined});
    if(!res.ok)throw new Error(res.status+' '+await res.text());return res.json();
  },{url,method,body});
}
let browser;
(async()=>{
 try {
  server('python',['-B','-m','uvicorn','kautilya.api.main:app','--host','127.0.0.1','--port','8026'],path.join(root,'backend'));
  server(process.execPath,[path.join(root,'frontend/node_modules/vite/bin/vite.js'),'--host','127.0.0.1','--port','5186','--strictPort'],path.join(root,'frontend'));
  await Promise.all([ready('http://127.0.0.1:8026/health'),ready('http://127.0.0.1:5186')]);
  browser=await chromium.launch({channel:'chrome',headless:true});
  const context=await browser.newContext({viewport:manifest.viewport,deviceScaleFactor:1,reducedMotion:'reduce',acceptDownloads:true});
  const page=await context.newPage(); page.setDefaultTimeout(15000);
  page.on('pageerror',e=>manifest.errors.push(e.message));
  await page.goto('http://127.0.0.1:5186');await page.getByTestId('hero-page').waitFor();await capture(page,'01-landing');
  await page.getByTestId('hero-enter-btn').click();await page.getByTestId('login-page').waitFor();await capture(page,'02-login');
  await login(page,'investigator',true);await capture(page,'04-cases-intake');
  await page.getByTestId('import-case-tile').click();await capture(page,'05-import-records');await page.keyboard.press('Escape');
  if(await page.getByRole('button',{name:/^Close$/i}).isVisible().catch(()=>false))await page.getByRole('button',{name:/^Close$/i}).click();
  const caseId=await loadDemo(page);manifest.case_id=caseId;
  const facts={};for(const [key,url] of Object.entries({alerts:'/alerts',graph:'/graph',freeze:'/freeze-list',attribution:'/attribution',replay:'/replay',agents:'/agents',legal:'/legal'})){
    try{facts[key]=await api(page,'/cases/'+caseId+url);}catch(e){console.log('Optional facts '+key+': '+e.message.slice(0,120));}
  }
  fs.writeFileSync(path.join(dataOut,'demo-facts.json'),JSON.stringify(facts,null,2));
  await capture(page,'06-alert-queue');
  await tab(page,/Money-flow graph/i,'[data-testid="cytoscape-canvas"]');await capture(page,'07-money-flow');
  await tab(page,/Fund-trail replay/i);await capture(page,'08-fund-replay');
  await tab(page,/Timeline/i);await capture(page,'09-network-timeline');
  await tab(page,/Geo-flow map/i);await capture(page,'10-geographic-view');
  await tab(page,/Kautilya Nexus/i,'[data-testid="nexus-run-scan-btn"]');await page.getByTestId('nexus-run-scan-btn').click();
  await page.getByTestId('nexus-kpi-matches').waitFor({timeout:60000});await capture(page,'11-nexus-correlation');
  await capture(page,'12-nexus-advisory',page.getByTestId('nexus-advisory-card'));
  await tab(page,/Copilot/i);await page.getByRole('button',{name:/Run query/i}).click();await page.getByTestId('copilot-result-card').waitFor();await capture(page,'13-copilot');
  await tab(page,/Legal RAG/i);await page.getByTestId('legal-hit-0').waitFor();await page.getByTestId('legal-hit-0').click();await capture(page,'14-legal-references');
  await tab(page,/Crypto watchlist/i);await page.getByTestId('crypto-kpi-matches').waitFor();await capture(page,'15-crypto-watchlist');
  await tab(page,/Refund shares/i);await page.getByTestId('attribution-total-loss').waitFor();await capture(page,'16-refund-attribution');
  await tab(page,/Checks & approvals/i);await capture(page,'17-agent-workflow');
  await tab(page,/Evidence & audit/i);await page.getByTestId('evidence-chain-status').waitFor();await capture(page,'18-evidence-audit');
  await tab(page,/Freeze accounts/i);await page.getByTestId('mc-submit-form').waitFor();await capture(page,'19-freeze-proposal');
  await page.getByTestId('mc-note-input').fill('SYNTHETIC DOCUMENTATION CASE: review the supplied transaction trail, attribution and sealed evidence before any approval.');
  await page.getByTestId('mc-submit-btn').click();await page.getByTestId('mc-selected-status').filter({hasText:'SUBMITTED'}).waitFor();
  const requestId=(await page.locator('[data-testid^="mc-request-card-"]').first().getAttribute('data-testid')).replace('mc-request-card-','');manifest.request_id=requestId;
  await capture(page,'20-submitted-request',page.getByTestId('mc-selected-status'));
  const supContext=await browser.newContext({viewport:manifest.viewport,deviceScaleFactor:1,reducedMotion:'reduce',acceptDownloads:true});
  const sup=await supContext.newPage();sup.setDefaultTimeout(20000);sup.on('pageerror',e=>manifest.errors.push(e.message));
  await login(sup,'supervisor');await sup.getByTestId('supervisor-dashboard').waitFor();await capture(sup,'21-supervisor-dashboard');
  await sup.route('**/api/cases/*/dispatch/outbox', async route => {
    const res = await route.fetch();
    const data = await res.json();
    data.gmail_eligible = false;
    await route.fulfill({ response: res, json: data });
  });
  await loadDemo(sup);await tab(sup,/Freeze accounts/i);await sup.getByTestId('mc-request-card-'+requestId).click();
  await capture(sup,'22-supervisor-review',sup.getByTestId('mc-snapshot-box'));
  await sup.getByRole('button',{name:/Verify & approve/i}).click();
  await sup.getByTestId('mc-selected-status').filter({hasText:'DISPATCHED'}).waitFor({timeout:60000});
  await capture(sup,'23-signed-dispatched',sup.getByTestId('mc-signed-letters-list'));
  await sup.getByTestId('open-dispatch-Bharat Nagarik Bank').click();await sup.getByTestId('freeze-letter-modal').waitFor();await capture(sup,'24-signed-letter-preview');
  await sup.getByRole('button',{name:/^Close$/i}).click();
  const [download]=await Promise.all([sup.waitForEvent('download'),sup.locator('[data-testid^="mc-download-letter-"]').first().click()]);
  await download.saveAs(path.join(dataOut,'synthetic-signed-freeze-letter.pdf'));
  await capture(sup,'25-bank-confirmation',sup.getByTestId('bank-confirmation-form'));
  const pdf=python("import io,sys; from reportlab.pdfgen.canvas import Canvas; b=io.BytesIO(); c=Canvas(b); c.drawString(50,750,'SYNTHETIC DOCUMENTATION ACKNOWLEDGMENT - NOT A REAL BANK HOLD'); c.save(); sys.stdout.buffer.write(b.getvalue())");
  await sup.getByTestId('bank-confirm-reference-input').fill('DOCS-SYNTHETIC-ACK-001');await sup.getByTestId('bank-confirm-amount-Z').fill('350000');
  await sup.getByTestId('bank-confirm-pdf-input').setInputFiles({name:'synthetic-bank-ack.pdf',mimeType:'application/pdf',buffer:pdf});
  await sup.getByTestId('bank-confirm-submit-btn').click();await sup.getByTestId('mc-selected-status').filter({hasText:'HOLD_ACTIVE'}).waitFor();
  await capture(sup,'26-confirmed-hold',sup.getByTestId('mc-hold-confirmed-banner'));
  await tab(sup,/Freeze accounts/i);await sup.getByRole('tab',{name:'What-if',exact:true}).click();const whatif=sup.getByTestId('whatif-peak-chart');await capture(sup,'27-what-if',whatif);
  await tab(sup,/Evidence & audit/i);await sup.getByTestId('load-sources-btn').click();await pause(500);await capture(sup,'28-original-sources',sup.getByTestId('source-documents-panel'));
  await sup.getByTestId('user-menu-trigger').click();await sup.getByTestId('theme-option-dark').click();await sup.keyboard.press('Escape');await capture(sup,'29-dark-theme');
  const viewerContext=await browser.newContext({viewport:manifest.viewport,reducedMotion:'reduce'});const viewer=await viewerContext.newPage();await login(viewer,'viewer');await loadDemo(viewer);await capture(viewer,'30-viewer-role');
  await page.keyboard.press('Control+k');await capture(page,'31-command-palette');await page.keyboard.press('Escape');
 } catch(e) { manifest.errors.push(e.stack);console.error(e.stack);process.exitCode=1; }
 finally {
  fs.writeFileSync(path.join(dataOut,'manifest.json'),JSON.stringify(manifest,null,2));
  if(browser)await browser.close();for(const p of processes)p.kill();
  console.log('Saved '+manifest.images.length+' screenshots. Isolated session: '+state);
 }
})();
