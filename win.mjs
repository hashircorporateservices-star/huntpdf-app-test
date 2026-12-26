import {chromium} from 'playwright';import fs from 'fs';import path from 'path';import {execFileSync,spawn} from 'child_process';
const ch=process.argv[2],ext=path.resolve('ext');fs.mkdirSync('shots',{recursive:true});let bad=0;const ok=(n,c,x='')=>{console.log(c?'PASS':'FAIL',ch,n,x);if(!c)bad++};
const pdf='%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF';fs.writeFileSync('Report.pdf',pdf);
const c=await chromium.launchPersistentContext(path.resolve('prof-'+ch),{channel:ch,headless:false,viewport:null,ignoreDefaultArgs:['--disable-extensions'],args:['--remote-debugging-port=9333',`--load-extension=${ext}`,`--disable-extensions-except=${ext}`]});
console.log(ch,c.browser()?.version?.()||'');
const page=c.pages()[0]||await c.newPage();
let sw=c.serviceWorkers()[0];if(!sw){try{const s=await c.newCDPSession(page);const r=await s.send('Extensions.loadUnpacked',{path:ext});console.log('loadUnpacked',JSON.stringify(r))}catch(e){console.log('loadUnpacked no:',e.message.slice(0,150))}sw=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker',{timeout:15000}).catch(()=>null)}
ok('extension loads',!!sw);if(!sw){await c.close();process.exit(1)}
const id=sw.url().split('/')[2];await page.waitForTimeout(3000);ok('welcome page opened',c.pages().some(p=>p.url().includes('huntpdf.com/browser-extension')));
// window in a tab, live site
const p=await c.newPage();await p.goto(`chrome-extension://${id}/popup.html`);await p.waitForSelector('#list section');await p.setInputFiles('input[type=file]','Report.pdf');ok('tools for the file',await p.locator('.now .tile').count()===12);await p.screenshot({path:`shots/${ch}-window.png`});
const [n]=await Promise.all([c.waitForEvent('page'),p.locator('.now .tile').first().click()]);await n.waitForTimeout(12000);const got=await n.evaluate(()=>new Promise(r=>{const o=indexedDB.open('hp-handoff',1);o.onsuccess=()=>{try{const g=o.result.transaction('f').objectStore('f').get('next');g.onsuccess=()=>r(g.result?g.result.files[0].name+' '+g.result.to:'empty')}catch(e){r('none '+e.message)}};o.onerror=()=>r('err')}));ok("the file is handed to huntpdf.com",got==="Report.pdf /compress-pdf",got);await n.screenshot({path:`shots/${ch}-tool.png`});
// the real small window with the real Windows file dialog
try{
 const v=await (await fetch('http://127.0.0.1:9333/json/version')).json();const ws=new WebSocket(v.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let k=0;const wt=new Map();ws.onmessage=m=>{const j=JSON.parse(m.data);wt.get(j.id)?.(j)};const cmd=(method,params={},sessionId)=>new Promise(r=>{const i=++k;wt.set(i,r);ws.send(JSON.stringify({id:i,method,params,sessionId}))});
 const T=async()=>(await cmd('Target.getTargets',{filter:[{}]})).result.targetInfos;const before=new Set((await T()).map(t=>t.targetId));
 await page.bringToFront();await sw.evaluate(()=>chrome.action.openPopup()).catch(e=>console.log('openPopup',e.message));await page.waitForTimeout(3000);
 const t=(await T()).find(t=>!before.has(t.targetId)&&/popup\.html/.test(t.url));ok('small window opens',!!t,t?.type);
 if(t){const sid=(await cmd('Target.attachToTarget',{targetId:t.targetId,flatten:true})).result.sessionId;const abs=path.resolve('Report.pdf');
  fs.writeFileSync('keys.ps1',`Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing; function S($n){$b=[System.Windows.Forms.SystemInformation]::VirtualScreen; $i=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($i); $g.CopyFromScreen(0,0,0,0,$i.Size); $i.Save("$pwd\\shots\\${ch}-$n.png")}; S 'popup'; Start-Sleep 6; S 'dialog'; [System.Windows.Forms.SendKeys]::SendWait('${abs}'); Start-Sleep 1; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}'); Start-Sleep 3; S 'after'`);
  const ps=spawn('powershell',['-ExecutionPolicy','Bypass','-File','keys.ps1'],{stdio:'inherit'});await new Promise(r=>setTimeout(r,2500));
  cmd('Runtime.evaluate',{expression:"document.querySelector('.pick').click()",userGesture:true},sid);await new Promise(r=>ps.on('exit',r));
  const live=(await T()).some(x=>x.targetId===t.targetId);ok('small window stays open after the file dialog',live);
  if(live){const q=await cmd('Runtime.evaluate',{expression:"document.querySelectorAll('.now .tile').length",returnByValue:true},sid);ok('file arrives through the Windows dialog',q.result?.result?.value===12,JSON.stringify(q.result||q.error))}}
}catch(e){console.log('FAIL popup part:',e.message.slice(0,300));bad++}
await c.close();process.exit(bad?1:0);
