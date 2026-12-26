import os,time,sys
from selenium import webdriver
from selenium.webdriver.common.by import By
os.makedirs('shots',exist_ok=True)
open('Report.pdf','w').write('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF')
o=webdriver.FirefoxOptions();o.add_argument('-headless');U='11111111-2222-4333-8444-555555555555';o.set_preference('extensions.webextensions.uuids','{"extension@huntpdf.com":"%s"}'%U)
from selenium.webdriver.firefox.service import Service
d=webdriver.Firefox(options=o,service=Service(service_args=['--allow-system-access']));bad=0
def ok(n,c,x=''):
    global bad;print('PASS' if c else 'FAIL','firefox',n,x);bad+=not c
print('version',d.capabilities['browserVersion']);i=d.install_addon(os.path.abspath('huntpdf-firefox-1.1.0.zip'),temporary=True);ok('extension loads',i=='extension@huntpdf.com',i);time.sleep(5)
def urls():
    r=[]
    for h in d.window_handles:d.switch_to.window(h);r.append(d.current_url)
    return r
ok('welcome page opened',any('browser-extension' in u for u in urls()))
d.switch_to.new_window('tab')
with d.context(d.CONTEXT_CHROME):
    d.execute_script("const u=arguments[0],w=Services.wm.getMostRecentWindow('navigator:browser');w.gBrowser.selectedTab=w.gBrowser.addTab(u,{triggeringPrincipal:Services.scriptSecurityManager.getSystemPrincipal()})",f'moz-extension://{U}/popup.html')
time.sleep(3)
for h in d.window_handles:
    d.switch_to.window(h)
    if d.current_url.endswith('popup.html'):break
d.find_element(By.CSS_SELECTOR,'.pick').click();time.sleep(2);us=urls();ok('choose opens the page in a tab',any(u.endswith('popup.html#file') for u in us),str(us))
for h in d.window_handles:
    d.switch_to.window(h)
    if d.current_url.endswith('#file'):break
time.sleep(1);d.execute_script("document.querySelector('input[type=file]').hidden=false");d.find_element(By.CSS_SELECTOR,'input[type=file]').send_keys(os.path.abspath('Report.pdf'));time.sleep(1);t=d.find_elements(By.CSS_SELECTOR,'.now .tile');ok('tools for the file',len(t)==12,len(t));d.save_screenshot('shots/firefox-window.png')
n=set(d.window_handles);t[0].click();time.sleep(14);new=[h for h in d.window_handles if h not in n];ok('tool opened',len(new)>0)
if new:
    d.switch_to.window(new[-1]);got=d.execute_async_script("const cb=arguments[arguments.length-1];(new Promise(r=>{const o=indexedDB.open('hp-handoff',1);o.onsuccess=()=>{try{const g=o.result.transaction('f').objectStore('f').get('next');g.onsuccess=()=>r(g.result?g.result.files[0].name+' '+g.result.to:'empty')}catch(e){r('none '+e.message)}};o.onerror=()=>r('err')})).then(cb)");ok('the file is handed to huntpdf.com',got=='Report.pdf /compress-pdf',got);d.save_screenshot('shots/firefox-tool.png')
d.quit();sys.exit(1 if bad else 0)
