const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const out=process.env.SEA_TEST_OUTPUT||'/workspace/outputs/little-sea-toss-ux';
const web=process.env.SEA_TEST_URL||'http://127.0.0.1:5173';
const nativeDir=process.env.SEA_TEST_NATIVE_DIR||path.resolve(__dirname,'../../apps-in-toss/dist');
fs.mkdirSync(out,{recursive:true});
const report={checkedAt:new Date().toISOString(),nativeEntry:'actual Vite production bundle, installed Toss SDK with simulated @webview-bridge transport',media:'mock play/pause/failure; no physical audio or screen lock claim',gameApis:'all mocked, public network blocked',checks:[],screenshots:[],errors:[]};
function pass(s){report.checks.push(s);console.log('PASS',s)}
async function capture(p,name){await p.screenshot({path:path.join(out,name+'.png')});report.screenshots.push(name+'.png')}
async function serve(){
 const index=path.join(nativeDir,'index.html');assert.ok(fs.existsSync(index),'Build native bundle before running QA');
 const builtAt=fs.statSync(index).mtimeMs;for(const f of ['components/sea-asmr.tsx','components/beach-player.tsx','app/sea-rest.css'])assert.ok(builtAt>=fs.statSync(path.resolve(__dirname,'../..',f)).mtimeMs,`Native bundle is stale: rebuild after ${f}`);
 report.nativeBuiltAt=new Date(builtAt).toISOString();report.nativeAsset=(fs.readFileSync(index,'utf8').match(/src="([^"]+\.js)"/)||[])[1];
 const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.mp3':'audio/mpeg','.woff2':'font/woff2'};
 const s=http.createServer((req,res)=>{let f=path.resolve(nativeDir,'.'+decodeURIComponent(new URL(req.url,'http://fixture').pathname));if(!f.startsWith(nativeDir+path.sep)&&f!==nativeDir){res.writeHead(403);res.end();return}if(!fs.existsSync(f)||!fs.statSync(f).isFile())f=path.join(nativeDir,'index.html');res.setHeader('Content-Type',mime[path.extname(f)]||'application/octet-stream');fs.createReadStream(f).pipe(res)});
 await new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',resolve)});return{server:s,url:`http://127.0.0.1:${s.address().port}`};
}
async function fixture(context,{native=false,fresh=false}={}){
 await context.addInitScript(({native,fresh})=>{
  if(!sessionStorage.getItem('ux-fixture-seeded')){
   sessionStorage.setItem('ux-fixture-seeded','1');
   if(!fresh)localStorage.setItem('little-sea-onboarding-v3',JSON.stringify({status:'completed'}));
   localStorage.setItem('little-sea-auto-weather-v1',JSON.stringify({mode:'manual',region:'seoul'}));
   localStorage.setItem('little-sea-preferences-v1',JSON.stringify({view:'dream',mood:'day',volume:.42}));
   localStorage.setItem('little-sea-rest-preferences-v1',JSON.stringify({choice:'waves',minutes:15,night:true}));
   localStorage.setItem('little-sea-entry-v1',JSON.stringify({lastMode:'game',restoreLastMode:true}));
   localStorage.setItem('little-sea-letters-v1',JSON.stringify([{date:'2026-11-18',index:0,designId:0,title:'간직한 제목',text:'다시 읽을 편지'}]));
   localStorage.setItem('little-sea-exploration-v2',JSON.stringify({raftOwned:true,raftEquipped:false,earnedAmulet:true,giftAmulet:true}));
   localStorage.setItem('ux-unknown-user-key','keep-me');
  }
  window.__offset=0;window.__hidden=false;window.__plays=0;window.__rejectAudio=false;window.__bridgeCalls=[];window.__hostSubscriptions=[];window.__nativeStore={};
  const now=Date.now;Date.now=()=>now()+window.__offset;
  Object.defineProperty(document,'hidden',{configurable:true,get:()=>window.__hidden});
  Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>window.__hidden?'hidden':'visible'});
  HTMLMediaElement.prototype.play=function(){window.__plays++;if(window.__rejectAudio)return Promise.reject(new Error('fixture media unavailable'));Object.defineProperty(this,'paused',{configurable:true,value:false});if(window.__holdAudio)return new Promise(resolve=>window.__resolveAudio=resolve);return Promise.resolve()};
  HTMLMediaElement.prototype.pause=function(){Object.defineProperty(this,'paused',{configurable:true,value:true});this.dispatchEvent(new Event('pause'))};
  navigator.sendBeacon=()=>true;
  if(native){
   window.__bridgeMethods__=['getStorageItem','setStorageItem','getAnonymousKey','__subscribeAppEvent','__unsubscribeAppEvent','closeView'];
   window.__appsInTossConstants={safeAreaInsets:{top:0,right:0,bottom:0,left:0},platformOS:'android',tossAppVersion:'5.300.0',schemeUri:'intoss://little-sea/',environment:'toss'};
   window.ReactNativeWebView={postMessage(raw){const m=JSON.parse(raw);if(m.type!=='bridge')return;const{method,eventId,args}=m.body;window.__bridgeCalls.push(method);let value;
    if(method==='getStorageItem')value=window.__nativeStore[args[0].key]??null;
    if(method==='setStorageItem'){window.__nativeStore[args[0].key]=args[0].value;value=null}
    if(method==='getAnonymousKey')value={type:'HASH',hash:'fixture-anonymous-key'};
    if(method==='__subscribeAppEvent'){window.__hostSubscriptions.push({...args[0],bridgeId:m.bridgeId});value=null}
    queueMicrotask(()=>window.nativeEmitterMap[m.bridgeId].emit(`${method}-${eventId}`,value));
   }};
   window.__sendNativeBack=()=>{const sub=window.__hostSubscriptions.find(s=>s.method==='backEvent');if(!sub)throw Error('No real SDK backEvent subscription');window.nativeEmitterMap[sub.bridgeId].emit('postMessage/appsInTossEvent',{subscriptionId:sub.subscriptionId,kind:'event',payload:null})};
  }
 },{native,fresh});
 await context.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.pathname.startsWith('/api/')){
   if(u.pathname==='/api/session')return route.fulfill({json:{id:'11111111-1111-4111-8111-111111111111',token:'a'.repeat(64),expiresAt:Date.now()+7200000}});
   if(u.pathname==='/api/presence')return route.fulfill({json:{count:1,selfId:'a'.repeat(24),peers:[],seats:[],selfSeat:null,fireSeats:[],selfFireSeat:null,serverNow:Date.now(),boat:null,campfire:{lit:false,updated:0},angling:{fishCount:0,castReadyAt:null,fishReadyAt:null},sharedCooking:{potatoes:0,fish:0}}});
   return route.fulfill({status:503,json:{error:'isolated UX fixture'}});
  }
  if(u.hostname==='127.0.0.1'||u.hostname==='localhost')return route.continue();
  if(u.protocol==='data:'||u.protocol==='blob:')return route.continue();
  return route.abort('blockedbyclient');
 });
}
async function context(browser,native,viewport={width:390,height:844},fresh=false){const c=await browser.newContext({viewport,isMobile:true,hasTouch:true,reducedMotion:'reduce'});await fixture(c,{native,fresh});const p=await c.newPage();p.on('pageerror',e=>report.errors.push(e.message));p.setDefaultTimeout(10000);return{c,p}}
const state=p=>p.locator('.rest-playback-state:visible');
const dark=p=>p.getByRole('region',{name:'어두운 휴식 화면',exact:true});
async function assertState(p,value,text){await p.waitForFunction(v=>{const s=Array.from(document.querySelectorAll('.rest-playback-state')).filter(el=>el.getClientRects().length);return s.length>0&&s.every(el=>el.dataset.playbackState===v)},value);if(text)assert.ok((await state(p).allTextContents()).every(s=>s.includes(text)))}
async function fits(p,locator,bottom){const r=await locator.boundingBox();assert.ok(r&&r.y>=0&&r.y+r.height<=bottom+.6,JSON.stringify({r,bottom}));assert.ok(r.x>=0&&r.x+r.width<=p.viewportSize().width+.6,JSON.stringify(r))}
async function hidden(p,value){await p.evaluate(v=>{window.__hidden=v;document.dispatchEvent(new Event('visibilitychange'))},value)}
async function retained(p){assert.equal(await p.evaluate(()=>localStorage.getItem('ux-unknown-user-key')),'keep-me');assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('little-sea-exploration-v2')).raftOwned),true);assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('little-sea-letters-v1'))[0].text),'다시 읽을 편지')}
(async()=>{let browser,server;try{
 const served=await serve();server=served.server;
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-webgl']});
 // Actual Toss entry and installed SDK, without replacing the application's host adapter.
 const{c,p}=await context(browser,true);await p.goto(served.url);await p.locator('main.sea').waitFor();
 await p.waitForFunction(()=>window.__hostSubscriptions.some(s=>s.method==='backEvent'));assert.ok(await p.evaluate(()=>window.__bridgeCalls.includes('getStorageItem')));
 assert.equal(await p.locator('.sea-game-actions').getByRole('button',{name:'앉기',exact:true}).count(),1);
 assert.equal(await p.locator('.sea-mode-bar').getByRole('button',{name:'오늘은 쉬기',exact:true}).count(),1);
 assert.equal(await p.locator('.sea-game-actions').getByRole('button',{name:'쉬기',exact:true}).count(),0);
 await capture(p,'native-game-sit-390');pass('actual native entry: 앉기 is distinct from 오늘은 쉬기; real SDK Back subscription established');
 await p.locator('.sea-mode-bar [data-sea-tab=asmr]').click();await p.locator('.rest-player').waitFor();await assertState(p,'off','소리가 꺼져 있어요.');
 await p.locator('.rest-native-notice').waitFor();assert.equal(await p.evaluate(()=>window.__plays),0);
 await capture(p,'native-rest-firstplay-390');
 await p.getByRole('button',{name:'화면 어둡게',exact:true}).click();await dark(p).waitFor();await assertState(p,'off','소리가 꺼져 있어요.');assert.equal(await p.evaluate(()=>window.__plays),0);
 assert.equal(await p.locator('.rest-page').getAttribute('inert'),'');assert.equal(await p.locator('.rest-page').getAttribute('aria-hidden'),'true');assert.equal(await p.locator('.sea-mode-bar:visible').count(),0);
 await p.waitForFunction(()=>document.querySelector('.rest-dark-screen')?.contains(document.activeElement));await p.keyboard.press('Tab');assert.ok(await dark(p).evaluate(el=>el.contains(document.activeElement)));await p.keyboard.press('Shift+Tab');assert.ok(await dark(p).evaluate(el=>el.contains(document.activeElement)));
 await capture(p,'native-dark-off-390');pass('dim before playback stays silent, declares off, hides/inerts underlying UI and keeps keyboard focus visible');
 await p.evaluate(()=>window.__holdAudio=true);await dark(p).getByRole('button',{name:'소리 켜고 쉬기',exact:true}).click();await assertState(p,'starting','소리를 준비하고 있어요.');await dark(p).getByRole('button',{name:'소리 준비 취소',exact:true}).click();await assertState(p,'off');await p.evaluate(()=>{window.__holdAudio=false;window.__resolveAudio?.()});await p.waitForTimeout(200);await assertState(p,'off');pass('pending audio is declared starting and cancellation remains off after delayed play promise resolves');
 await dark(p).getByRole('button',{name:'소리 켜고 쉬기',exact:true}).click();await assertState(p,'playing','소리가 재생 중이에요.');assert.ok(await p.evaluate(()=>window.__plays)>0);
 await capture(p,'native-dark-playing-390');await dark(p).getByRole('button',{name:'소리 잠시 멈추기',exact:true}).click();await assertState(p,'off');
 await p.evaluate(()=>window.__sendNativeBack());await dark(p).waitFor({state:'hidden'});assert.equal(await p.locator('.rest-page').getAttribute('inert'),null);assert.equal(await p.getByRole('button',{name:'화면 어둡게',exact:true}).evaluate(el=>document.activeElement===el),true);
 pass('explicit dark-screen play/pause works; actual SDK simulated Back brightens and restores focus instead of leaving the app');
 // 0% is playing-but-muted, never claimed to be audible.
 await p.getByRole('slider',{name:'ASMR 소리 크기'}).fill('0');await p.getByRole('button',{name:'소리 켜고 쉬기',exact:true}).click();await assertState(p,'muted','음량이 0%');await p.getByRole('button',{name:'화면 어둡게',exact:true}).click();await assertState(p,'muted','음량이 0%');await capture(p,'native-dark-muted-390');
 await p.keyboard.press('Escape');await dark(p).waitFor({state:'hidden'});await p.getByRole('button',{name:'소리 잠시 멈추기',exact:true}).click();await p.getByRole('slider',{name:'ASMR 소리 크기'}).fill('0.42');pass('0% is labelled muted on both bright and dark screens; Escape restores bright controls');
 // Timer expires while dark; no hidden playback or stale playing claim.
 await p.getByRole('button',{name:'소리 켜고 쉬기',exact:true}).click();await assertState(p,'playing');await p.getByRole('button',{name:'화면 어둡게',exact:true}).click();await p.evaluate(()=>window.__offset=16*60000);await assertState(p,'finished','타이머가 끝나 소리가 멈췄어요.');await capture(p,'native-dark-timer-finished-390');
 await p.getByRole('button',{name:'화면 밝히기',exact:true}).click();await assertState(p,'finished');pass('timer expiry updates bright/dark status to finished and leaves explicit restart available');
 // Errors remain readable while dimmed; retry needs a new user press.
 await p.getByRole('button',{name:'화면 어둡게',exact:true}).click();await p.evaluate(()=>window.__rejectAudio=true);await dark(p).getByRole('button',{name:'소리 켜고 쉬기',exact:true}).click();await dark(p).getByRole('alert').waitFor();await assertState(p,'off');assert.equal(await dark(p).locator('.rest-timer-status').filter({hasText:/약/}).count(),0,'off/error must not claim a pending fade');await capture(p,'native-dark-media-error-390');assert.ok((await dark(p).getByRole('alert').innerText()).length>5);
 await p.evaluate(()=>window.__rejectAudio=false);await dark(p).getByRole('button',{name:'소리 켜고 쉬기',exact:true}).click();await assertState(p,'playing');await dark(p).getByRole('alert').waitFor({state:'hidden'});pass('simulated media failure stays off, exposes an alert on dark screen, and recovers on explicit retry');
 await p.getByRole('button',{name:'화면 밝히기',exact:true}).click();await hidden(p,true);await assertState(p,'off');await hidden(p,false);await assertState(p,'playing');await p.getByRole('button',{name:'소리 잠시 멈추기',exact:true}).click();await hidden(p,true);await hidden(p,false);await assertState(p,'off');await retained(p);pass('native visibility pause/resume and deliberate pause retention; letters, owned raft and unknown data preserved');
 // Revisit keeps mode and preferences but never starts sound automatically.
 await p.goto(served.url);await p.locator('.rest-player').waitFor();await assertState(p,'off');assert.equal(await p.evaluate(()=>window.__plays),0);await retained(p);await c.close();pass('native revisit restores last rest mode and stored preferences without autoplay or data loss');
 for(const viewport of[{width:320,height:568},{width:390,height:844}]){const{c,p}=await context(browser,true,viewport);await p.goto(served.url+'/#asmr');await p.locator('.rest-player').waitFor();await p.locator('.asmr-scene-rest').evaluate(img=>img.decode());const bar=await p.locator('.sea-mode-bar').boundingBox();await fits(p,p.locator('.asmr-scene'),bar.y-6);await fits(p,p.getByRole('button',{name:'소리 켜고 쉬기',exact:true}),bar.y-6);await fits(p,p.getByRole('button',{name:'화면 어둡게',exact:true}),bar.y-6);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await capture(p,`native-rest-${viewport.width}`);await p.getByRole('button',{name:'화면 어둡게',exact:true}).click();await fits(p,dark(p).getByRole('button',{name:'소리 켜고 쉬기',exact:true}),viewport.height);await fits(p,p.getByRole('button',{name:'화면 밝히기',exact:true}),viewport.height);await capture(p,`native-dark-${viewport.width}`);await c.close();pass(`${viewport.width}x${viewport.height}: art, primary player and dim control above bar; dark controls visible; no horizontal overflow`)}
 // Fresh first visitor is still offered two immediate paths; help page is optional.
 const first=await context(browser,true,{width:320,height:568},true);await first.p.goto(served.url);const intro=first.p.locator('dialog.sea-onboarding[open]');await intro.waitFor();await fits(first.p,intro.getByRole('button',{name:'게임 플레이하기',exact:true}),568);await fits(first.p,intro.getByRole('button',{name:'오늘은 쉬기',exact:true}),568);await intro.getByRole('button',{name:'오늘은 쉬기',exact:true}).click();await first.p.locator('.rest-player').waitFor();assert.equal(await first.p.evaluate(()=>window.__plays),0);await first.c.close();pass('first native visitor can directly choose rest at 320x568 without help step or automatic audio');
 const publicWeb=await context(browser,false);await publicWeb.p.goto(web+'/#asmr');await publicWeb.p.locator('.rest-player').waitFor();assert.equal(await publicWeb.p.locator('.rest-native-notice').count(),0);await publicWeb.p.getByRole('button',{name:'화면 어둡게',exact:true}).click();assert.equal(await publicWeb.p.locator('.rest-native-dim-notice').count(),0);await assertState(publicWeb.p,'off');await publicWeb.p.getByRole('button',{name:'화면 밝히기',exact:true}).click();await publicWeb.p.getByRole('button',{name:'소리 켜고 쉬기',exact:true}).click();await assertState(publicWeb.p,'playing');await hidden(publicWeb.p,true);await assertState(publicWeb.p,'playing');await hidden(publicWeb.p,false);await retained(publicWeb.p);await capture(publicWeb.p,'web-rest-no-native-notice-390');await publicWeb.c.close();pass('web has no Toss-only notice and retains its existing continue-while-hidden audio policy');
 assert.deepEqual(report.errors,[]);pass('zero uncaught JavaScript errors');
}catch(e){report.failure=e.stack;throw e}finally{await browser?.close();if(server)await new Promise(r=>server.close(r));fs.writeFileSync(path.join(out,'browser-report.json'),JSON.stringify(report,null,2)+'\n')}})().catch(e=>{console.error(e);process.exit(1)});
