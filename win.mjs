import {chromium} from 'playwright';import fs from 'fs';import path from 'path';import {execFileSync,spawn} from 'child_process';
const ch=process.argv[2],ext=path.resolve('ext');fs.mkdirSync('shots',{recursive:true});let bad=0;const ok=(n,c,x='')=>{console.log(c?'PASS':'FAIL',ch,n,x);if(!c)bad++};
const pdf='%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF';fs.writeFileSync('Report.pdf',pdf);
const c=await chromium.launchPersistentContext(path.resolve('prof-'+ch),{channel:ch,headless:false,viewport:null,ignoreDefaultArgs:['--disable-extensions'],args:['--enable-unsafe-extension-debugging',`--load-extension=${ext}`,`--disable-extensions-except=${ext}`]});
console.log(ch,c.browser()?.version?.()||'');
const page=c.pages()[0]||await c.newPage();
let sw=c.serviceWorkers()[0];if(!sw){try{const s=await c.newCDPSession(page);const r=await s.send('Extensions.loadUnpacked',{path:ext});console.log('loadUnpacked',JSON.stringify(r))}catch(e){console.log('loadUnpacked no:',e.message.slice(0,150))}sw=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker',{timeout:15000}).catch(()=>null)}
ok('extension loads',!!sw);if(!sw){await c.close();process.exit(1)}
const id=sw.url().split('/')[2];await page.waitForTimeout(3000);ok('welcome page opened',c.pages().some(p=>p.url().includes('huntpdf.com/browser-extension')));
// window in a tab, live site
const p=await c.newPage();await p.goto(`chrome-extension://${id}/popup.html`);await p.waitForSelector('#list section');await p.setInputFiles('input[type=file]','Report.pdf');ok('tools for the file',await p.locator('.now .tile').count()===12);await p.screenshot({path:`shots/${ch}-window.png`});
const [n]=await Promise.all([c.waitForEvent('page'),p.locator('.now .tile').first().click()]);await n.waitForTimeout(12000);const txt=await n.evaluate(()=>document.body.innerText).catch(()=>'');ok('file is in the live tool',/Report/.test(txt),n.url());await n.screenshot({path:`shots/${ch}-tool.png`});
// the real small window with the real Windows file dialog
try{await page.bringToFront();const wait=c.waitForEvent('page',{timeout:8000}).catch(()=>null);await sw.evaluate(()=>chrome.action.openPopup()).catch(e=>console.log('openPopup',e.message));let pop=await wait||c.pages().find(x=>x.url().endsWith('/popup.html')&&x!==p);
 if(!pop){const b=await c.newCDPSession(page);console.log('no popup page seen')}
 else{await pop.waitForSelector('input[type=file]',{state:'attached'});const abs=path.resolve('Report.pdf');
  fs.writeFileSync('keys.ps1',`Start-Sleep 5; Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing; $b=[System.Windows.Forms.SystemInformation]::VirtualScreen; $i=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($i); $g.CopyFromScreen(0,0,0,0,$i.Size); $i.Save("$pwd\\shots\\${ch}-dialog.png"); [System.Windows.Forms.SendKeys]::SendWait('${abs.replace(/([+^%~(){}[\]])/g,'{$1}')}{ENTER}'); Start-Sleep 3; $g.CopyFromScreen(0,0,0,0,$i.Size); $i.Save("$pwd\\shots\\${ch}-after.png")`);
  const k=spawn('powershell',['-ExecutionPolicy','Bypass','-File','keys.ps1'],{stdio:'inherit'});await pop.evaluate(()=>1);const s=await c.newCDPSession(pop);await s.send('Page.setInterceptFileChooserDialog',{enabled:false}).catch(()=>{});
  await s.send('Runtime.evaluate',{expression:"document.querySelector('.pick').click()",userGesture:true});await new Promise(r=>k.on('exit',r));await page.waitForTimeout(1500);
  const alive=!pop.isClosed();ok('small window stays open after choosing',alive);if(alive){const q=await s.send('Runtime.evaluate',{expression:"document.querySelectorAll('.now .tile').length",returnByValue:true}).catch(e=>e);ok('file arrives through the Windows dialog',q.result?.value===12,JSON.stringify(q.result||q.message))}}
}catch(e){console.log('popup part:',e.message.slice(0,300))}
await c.close();process.exit(bad?1:0);
