import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url),ROOT=fileURLToPath(new URL('..',import.meta.url));
const captureBefore=process.env.BB_ADD_FOOD_CAPTURE_BEFORE==='1';
const baselineDirectory=process.env.BB_ADD_FOOD_BASELINE_DIR;
const output=process.env.BB_ADD_FOOD_SCREENSHOTS||path.join(os.tmpdir(),'BasketBoss-Add-Food-20261116');
let chromium,browser;
try{({chromium}=require(process.env.BB_PLAYWRIGHT_MODULE||'playwright'));}catch{}
before(async()=>{if(chromium)browser=await chromium.launch({headless:true,executablePath:process.env.BB_CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});});
after(async()=>{await browser?.close();});
const skip=!chromium?'Set BB_PLAYWRIGHT_MODULE to run real-app browser checks':false;

// Only the disposable browser context is seeded. Every control, calculation
// and save below uses the real generated app and its existing editor handlers.
async function fixture(width=390,{qty=500,pack=1000,buffer=0,unknown=false,reducedMotion='reduce'}={}){
 const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',reducedMotion}),page=await context.newPage(),errors=[];
 page.setDefaultTimeout(12000);page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.dismiss());
 const baseline=captureBefore?await fs.readFile('/tmp/basketboss-add-food-before-app.html'):null;
 await context.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(!['basketboss.co.uk','www.basketboss.co.uk'].includes(url.hostname))return route.fulfill({status:200,body:''});
  if(url.pathname.startsWith('/api/'))return route.fulfill({status:401,contentType:'application/json',body:'{"authenticated":false,"error":"sign_in_required"}'});
  let name=decodeURIComponent(url.pathname).replace(/^\//,'');
  const app=['app','app/','app.html','index.html','index',''].includes(name);
  if(app)name='pwa700/app.html';
  if(name.includes('..'))return route.fulfill({status:404,body:''});
  const source=baselineDirectory&&['bb-pantry-inline.js','bb-pantry-inline.css','bb-pantry-add-amount-presentation.js','bb-pantry-stock-levels-ui.js'].includes(name)?path.join(baselineDirectory,name):path.join(ROOT,name);
  let body;try{body=app&&baseline?baseline:await fs.readFile(source);}catch{return route.fulfill({status:404,body:''});}
  const types={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml'};
  return route.fulfill({status:200,contentType:types[path.extname(name)]||'application/octet-stream',body});
 });
 await context.addInitScript(()=>{
  localStorage.setItem('bb_onboarding_fresh_once_20261028_v1',JSON.stringify({step:10,complete:true,started:false,partnerStepV2:true,house:'3–4 people',region:'Guernsey',goals:[],diets:[]}));
  localStorage.setItem('basketboss_321_unified_state_v1',JSON.stringify({version:2,planned:[{recipeId:'veggie-fried-rice',day:'Monday',servings:4}],plannedBreakfasts:[],plannedDesserts:[],servings:4,feedingSet:true,pantry:{}}));
  localStorage.setItem('basketboss_321_features_v1',JSON.stringify({version:1,essentials:[]}));localStorage.setItem('basketboss_321_v7_market','Guernsey');
  sessionStorage.setItem('basketboss_welcome_splash_seen_v1','1');
 });
 await page.goto('https://basketboss.co.uk/app',{waitUntil:'domcontentloaded'});
 await page.locator('#bbPrimaryNavigation [data-bb-nav-item="kitchen"]').click();
 await page.waitForFunction(()=>window.BBPantryEditor?.isCurrent?.());
 await page.evaluate(async({qty,unknown})=>{
  const added=unknown?{ok:!!BBPantryEditor.select('Rice','cupboard',{unit:'g'})}:BBPantryEditor.add({name:'Rice',loc:'cupboard',qty,unit:'g'});if(!added?.ok)throw Error(added?.message||'seed');await BBPantryEditor.flush();
 },{qty,unknown});
 // A durable save can run the existing canonical-alias refresh and rebuild the editor.
 await page.waitForFunction(()=>window.BBPantryEditor?.isCurrent?.());
 const key=await page.evaluate(async({pack,buffer,unknown})=>{
  const row=BBPantryEditor.list().find(row=>BBHomeHost.id(row.name,'')===BBHomeHost.id('Rice',''));
  if(!unknown){const changed=BBPantryEditor.update(row.key,{packQuantity:pack,packUnit:'g',extraBuffer:buffer});if(!changed?.ok)throw Error(changed?.message||'capacity');await BBPantryEditor.flush();}return row.key;
 },{qty,pack,buffer,unknown});
 const panel=page.locator('#bbpi-current-editor');
 const snapshot=()=>page.evaluate(key=>{const keys=BBHomeHost.keys();return {row:BBPantryEditor.read(key),stock:localStorage.getItem(keys.stock),inventory:localStorage.getItem(keys.inventory)};},key);
 const open=async()=>{
  await page.locator('[role="tab"][data-bbpi-storage="cupboard"]').click();await page.locator('.bbpi-add-food:visible').click();await panel.waitFor();
  await panel.getByLabel('Food name',{exact:true}).fill('Rice');await panel.getByLabel('Food name',{exact:true}).press('Tab');
  if(!captureBefore)await panel.locator('.bbpa-amount').waitFor({state:'attached'});
 };
 const capture=async name=>{await fs.mkdir(output,{recursive:true});await page.screenshot({path:path.join(output,name+'.png'),animations:'disabled'});};
 return {context,page,errors,key,panel,snapshot,open,capture};
}

async function expand(h){
 const amount=h.panel.locator('.bbpa-amount');
 if(!await amount.evaluate(node=>node.open))await amount.locator(':scope>summary').click();
 await h.panel.locator('.bbpi-stock-capacity').first().waitFor();
 return amount;
}
async function chooseCapacity(h,source='saved size'){
 await h.panel.locator('.bbpi-stock-capacity').filter({hasText:source}).first().click();
}
async function exactAmount(h,value){
 await expand(h);const details=h.panel.locator('.bbpi-amount-details');
 if(!await details.evaluate(node=>node.open))await details.locator(':scope>summary').click();
 await h.panel.locator('[data-bbpi-quantity]').fill(value);
}
async function extraPacks(h){
 await expand(h);const more=h.panel.locator('.bbpi-more-options');
 if(!await more.evaluate(node=>node.open))await more.locator(':scope>summary').click();
 return h.panel.getByLabel('Extra unopened packs',{exact:true});
}
async function save(h){await h.panel.getByRole('button',{name:'Done',exact:true}).click();await h.panel.waitFor({state:'detached'});}

if(captureBefore){
 test('capture the original Add food sheet before the presentation loader',{skip},async()=>{
  const h=await fixture();try{
   await h.open();assert.equal(await h.panel.locator('.bbpa-amount').count(),0,'saved baseline has no new presentation');await h.capture('before');assert.deepEqual(h.errors,[]);
  }finally{await h.context.close();}
 });
}else{
 for(const width of [390,320])test('Add food starts collapsed and keeps native autocomplete and original controls at '+width+'px',{skip},async()=>{
  const h=await fixture(width);try{
   const original=await h.snapshot();await h.open();const amount=h.panel.locator('.bbpa-amount'),name=h.panel.getByLabel('Food name',{exact:true});
   assert.equal(await amount.evaluate(node=>node.tagName),'DETAILS');assert.equal(await amount.evaluate(node=>node.open),false);
   assert.equal(await name.getAttribute('list'),'bbpiFoodNames');assert.equal(await name.getAttribute('autocomplete'),'off');
   assert.ok(await h.panel.locator('#bbpiFoodNames option').count()>0,'the original food suggestions remain attached');
   assert.equal(await h.panel.locator('#bbpiFoodNames option[value="Rice"]').count(),1);
   assert.equal(await h.panel.locator('.bbpi-stock-pack-toggle').count(),1,'the original toggle remains mounted');
   assert.equal(await h.panel.locator('.bbpi-stock-pack-toggle').isVisible(),false);
   assert.equal(await h.panel.locator('[data-bbpi-quantity]').isVisible(),false);assert.equal(await h.panel.locator('.bbpi-stock-spares').isVisible(),false);
   assert.equal(await h.panel.getByText("No amount needed. We'll check with you if a meal needs a lot.",{exact:true}).isVisible(),true);
   assert.equal(await h.panel.locator('.bbpa-amount>summary').innerText(),'Add amount (optional)\nPack size or exact weight');
   assert.deepEqual(await h.panel.locator('.bbpi-stock-choice').allTextContents(),['Got it','Running low','Out']);
   const targets=await h.panel.locator('.bbpi-stock-choice,.bbpi-close,.bbpi-done,.bbpa-amount>summary').evaluateAll(nodes=>nodes.map(node=>({label:node.textContent,width:node.getBoundingClientRect().width,height:node.getBoundingClientRect().height})));
   assert.ok(targets.every(rect=>rect.width>=44&&rect.height>=44),'all default controls keep 44px targets: '+JSON.stringify(targets));
   assert.equal(await h.panel.evaluate(node=>node.scrollWidth<=node.clientWidth+1),true);
   await h.capture(width===390?'after':'after-320');
   await h.panel.evaluate(node=>{window.__addFoodControls={name:node.querySelector('.bbpi-name-label input'),quantity:node.querySelector('[data-bbpi-quantity]'),spares:node.querySelector('.bbpi-stock-spares'),portions:[...node.querySelectorAll('.bbpi-stock-portion')]};});
   await expand(h);assert.equal(await h.panel.getByLabel('Extra unopened packs',{exact:true}).count(),1);
   assert.match(await h.panel.locator('.bbpi-stock-spares-label').textContent(),/^Extra unopened packs/,'the original control is retained inside collapsed More options');
   assert.equal(await h.panel.locator('.bbpi-stock-portions').count(),1);assert.equal(await h.panel.locator('.bbpi-stock-portion:visible').count(),3);
   const portionBoxes=await h.panel.locator('.bbpi-stock-portion').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().y));
   assert.ok(portionBoxes.every(y=>Math.abs(y-portionBoxes[0])<2),'Full, Half and Quarter share one row');
   assert.equal(await h.page.evaluate(()=>Object.values(__addFoodControls).flat().every(node=>node.isConnected)),true);
   await extraPacks(h);
   const fixedBefore=await h.panel.locator('.bbpi-editor-heading,.bbpi-done').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().y));
   await h.panel.locator('.bbpi-editor-content').evaluate(node=>node.scrollTop=node.scrollHeight);
   const fixedAfter=await h.panel.locator('.bbpi-editor-heading,.bbpi-done').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().y));
   assert.ok(fixedAfter.every((y,index)=>Math.abs(y-fixedBefore[index])<1),'the body scrolls while the heading and Done retain their space');
   const doneBox=await h.panel.locator('.bbpi-done').boundingBox();assert.ok(doneBox.y>=0&&doneBox.y+doneBox.height<=844,'Done remains in the viewport');
   await h.panel.locator('.bbpi-more-options>summary').click();await h.panel.locator('.bbpi-editor-content').evaluate(node=>node.scrollTop=0);
   assert.deepEqual(await h.snapshot(),original,'opening optional amount controls does not save stock');
   await h.capture(width===390?'after-expanded':'after-expanded-320');
   await amount.locator(':scope>summary').click();assert.equal(await amount.evaluate(node=>node.open),false);
   await h.panel.locator('.bbpi-close').click();assert.deepEqual(await h.snapshot(),original,'collapse and dismiss preserve saved pantry bytes');assert.deepEqual(h.errors,[]);
  }finally{await h.context.close();}
 });

 test('Full, Half, extra unopened packs and exact decimals keep the existing arithmetic',{skip},async()=>{
  const h=await fixture();try{
   const original=await h.snapshot();await h.open();await expand(h);await chooseCapacity(h);
   await h.panel.locator('[data-bbpi-stock-portion="full"]').click();assert.equal(await h.panel.locator('[data-bbpi-quantity]').inputValue(),'1000');
   await h.panel.locator('[data-bbpi-stock-portion="half"]').click();assert.equal(await h.panel.locator('[data-bbpi-quantity]').inputValue(),'500');
   await (await extraPacks(h)).fill('2');assert.equal(await h.panel.locator('[data-bbpi-quantity]').inputValue(),'2500');
   assert.deepEqual(await h.snapshot(),original,'amount choices remain drafts before Done');
   await save(h);let saved=await h.snapshot();assert.equal(saved.row.qty,2500);assert.equal(saved.row.stockLevel.spares,2);assert.equal(saved.row.stockLevel.portion,'half');
   await h.open();await exactAmount(h,'175.25');await save(h);saved=await h.snapshot();assert.equal(saved.row.qty,175.25);assert.equal(saved.row.stockLevel,null);assert.deepEqual(h.errors,[]);
  }finally{await h.context.close();}
 });

 test('Running low keeps Estimated and check-label guidance visible outside Add amount',{skip},async()=>{
  const h=await fixture();try{
   await h.open();await h.panel.locator('[data-bbpi-stock-level="low"]').click();assert.equal(await h.panel.locator('.bbpa-amount').evaluate(node=>node.open),false);assert.equal(await h.panel.locator('[data-bbpi-quantity]').inputValue(),'250','the saved 1kg pack supplies Low without another confirmation');await expand(h);await chooseCapacity(h,'suggested');
   const explanation=h.panel.locator('.bbpi-stock-explanation');assert.match(await explanation.innerText(),/Estimated/);assert.match(await explanation.innerText(),/check the label/i);
   const amount=h.panel.locator('.bbpa-amount');await amount.locator(':scope>summary').click();assert.equal(await amount.evaluate(node=>node.open),false);
   assert.equal(await h.panel.locator('.bbpa-estimated').isVisible(),true);assert.equal(await explanation.isVisible(),false);assert.match(await h.panel.locator('.bbpa-helper').innerText(),/Estimated.*check the label/i);await save(h);const saved=await h.snapshot();assert.equal(saved.row.stockLevel.estimated,true);assert.equal(saved.row.stockLevel.capacityEstimated,true);assert.equal(saved.row.qty,saved.row.stockLevel.capacity*.25);assert.deepEqual(h.errors,[]);
  }finally{await h.context.close();}
 });

 test('Out with zero shows None at home while Out with unopened packs keeps a positive balance',{skip},async()=>{
  const h=await fixture();try{
   const original=await h.snapshot();await h.open();await h.panel.locator('[data-bbpi-stock-level="out"]').click();
   assert.equal(await h.panel.locator('[data-bbpi-quantity]').inputValue(),'0');assert.equal(await h.panel.getByText('None at home',{exact:true}).isVisible(),true);
   assert.equal(await h.panel.locator('.bbpa-amount').isVisible(),false);assert.equal(await h.panel.locator('[data-bbpi-quantity]').isVisible(),false);
   await h.capture('after-out');assert.deepEqual(await h.snapshot(),original);await h.panel.locator('.bbpi-close').click();
   await h.open();await expand(h);await chooseCapacity(h);await h.panel.locator('[data-bbpi-stock-portion="full"]').click();
   await (await extraPacks(h)).fill('1');await h.panel.locator('[data-bbpi-stock-level="out"]').click();
   assert.equal(await h.panel.locator('[data-bbpi-quantity]').inputValue(),'1000');assert.equal(await h.panel.getByText('None at home',{exact:true}).isVisible(),false);
   assert.equal(await h.panel.getByText('Opened pack finished · 1 unopened pack left',{exact:true}).isVisible(),true);
   assert.equal(await h.panel.locator('.bbpa-amount').evaluate(node=>node.open),false,'applied Out keeps amount controls collapsed even when unopened packs remain');
   assert.equal(await h.panel.locator('[data-bbpi-quantity]').isVisible(),false);assert.equal(await h.panel.locator('.bbpi-stock-spares').isVisible(),false);
   await h.capture('after-out-with-unopened-pack');await save(h);const saved=await h.snapshot();assert.equal(saved.row.qty,1000);assert.equal(saved.row.stockLevel.portion,'out');assert.equal(saved.row.stockLevel.spares,1);assert.deepEqual(h.errors,[]);
   await h.open();await expand(h);assert.equal(await h.panel.getByLabel('Extra unopened packs',{exact:true}).inputValue(),'1','autocomplete restores the saved unopened pack count');
   await h.panel.locator('[data-bbpi-stock-level="out"]').tap();assert.equal(await h.panel.locator('[data-bbpi-quantity]').inputValue(),'1000','Out cannot erase an unconfirmed unopened pack');
   await save(h);assert.equal((await h.snapshot()).row.stockLevel.spares,1,'saved unopened packs need no repeated pack-size interrogation');
  }finally{await h.context.close();}
 });

 test('a hidden invalid extra-pack count reveals the native disclosures and receives focus without saving',{skip},async()=>{
  const h=await fixture();try{
   const original=await h.snapshot();await h.open();await expand(h);await chooseCapacity(h);await h.panel.locator('[data-bbpi-stock-portion="half"]').click();
   const spares=await extraPacks(h),amount=h.panel.locator('.bbpa-amount');await spares.fill('-1');await amount.locator(':scope>summary').click();
   assert.equal(await amount.evaluate(node=>node.open),false);await h.panel.getByRole('button',{name:'Done',exact:true}).click();
   assert.equal(await amount.evaluate(node=>node.open),true);assert.equal(await spares.isVisible(),true);assert.equal(await spares.evaluate(node=>node===document.activeElement),true);
   assert.match(await h.panel.innerText(),/whole number|spare packs/i);assert.deepEqual(await h.snapshot(),original,'invalid hidden inputs cannot save an earlier draft');
   await h.panel.locator('.bbpi-close').click();assert.deepEqual(await h.snapshot(),original);assert.deepEqual(h.errors,[]);
  }finally{await h.context.close();}
 });

 test('Got it saves an existing unknown amount and keeps its full gap with a Check stock prompt',{skip},async()=>{
  const h=await fixture(390,{unknown:true});try{
   const original=await h.snapshot();assert.equal(original.row.qty,null);await h.open();
   const amount=h.panel.locator('.bbpa-amount'),quantity=h.panel.locator('[data-bbpi-quantity]');assert.equal(await amount.evaluate(node=>node.open),false);
   await h.panel.locator('[data-bbpi-stock-level="got"]').click();assert.equal(await amount.evaluate(node=>node.open),false);
   assert.equal(await quantity.inputValue(),'');assert.deepEqual(await h.snapshot(),original,'Got it alone supplies no unknown stock');
   await save(h);const saved=await h.snapshot();assert.equal(saved.row.qty,null);assert.ok(saved.row.unroundedShortfall>0);assert.equal(saved.row.unroundedShortfall,original.row.unroundedShortfall);assert.equal(saved.stock,original.stock);
   await h.page.locator('#bbPrimaryNavigation [data-bb-nav-item="shop"]').click();
   await h.page.locator('.bbpi-stock-shop-check').waitFor();assert.match(await h.page.locator('.bbpi-stock-shop-check').innerText(),/Rice · Check amount/);assert.equal(await h.page.getByRole('button',{name:'Check stock',exact:true}).isVisible(),true);assert.deepEqual(h.errors,[]);
  }finally{await h.context.close();}
 });

 test('a genuinely new Got it quick-add saves unknown once despite duplicate Done taps',{skip},async()=>{
  const h=await fixture();try{
   await h.page.evaluate(async key=>{BBPantryEditor.remove(key);await BBPantryEditor.flush();},h.key);
   const original=await h.snapshot();await h.page.locator('[data-bbpi-quick-add="Pasta"]').click();await h.panel.waitFor();
   await h.panel.locator('[data-bbpi-stock-level="got"]').tap();assert.equal(await h.panel.locator('.bbpa-amount').evaluate(node=>node.open),false);
   assert.equal(await h.panel.locator('[data-bbpi-quantity]').inputValue(),'');
   await h.panel.locator('.bbpi-done').evaluate(node=>{node.click();node.click();});await h.panel.waitFor({state:'detached'});
   const saved=await h.page.evaluate(()=>BBPantryEditor.list().filter(row=>row.name==='Pasta'));
   assert.equal(saved.length,1);assert.equal(saved[0].qty,null);assert.equal((await h.snapshot()).stock,original.stock);assert.deepEqual(h.errors,[]);
  }finally{await h.context.close();}
 });

 test('Got it keeps an existing exact measured balance when amount controls stay closed',{skip},async()=>{
  const h=await fixture(390,{qty:250.125});try{
   const original=await h.snapshot();await h.open();await h.panel.locator('[data-bbpi-stock-level="got"]').tap();
   assert.equal(await h.panel.locator('.bbpa-amount').evaluate(node=>node.open),false);await save(h);
   const saved=await h.snapshot();assert.equal(saved.row.qty,original.row.qty);assert.equal(saved.row.qty,250.125);assert.equal(saved.stock,original.stock);assert.equal(saved.row.unroundedShortfall,original.row.unroundedShortfall);assert.deepEqual(h.errors,[]);
  }finally{await h.context.close();}
 });

 test('clearing a known amount still asks for review and leaves the saved stock intact',{skip},async()=>{
  const h=await fixture();try{
   const original=await h.snapshot();await h.open();await exactAmount(h,'');
   await h.panel.getByRole('button',{name:'Done',exact:true}).tap();assert.equal(await h.panel.isVisible(),true);assert.deepEqual(await h.snapshot(),original);assert.match(await h.panel.innerText(),/Enter how much you have/);assert.deepEqual(h.errors,[]);
  }finally{await h.context.close();}
 });

 test('unknown stock cannot silently discard an edited shopping buffer',{skip},async()=>{
  const h=await fixture(390,{unknown:true});try{
   const original=await h.snapshot();await h.open();await expand(h);await h.panel.locator('.bbpi-more-options>summary').click();await h.panel.locator('[data-bbpi-buffer]').fill('20');
   await h.panel.getByRole('button',{name:'Done',exact:true}).tap();assert.equal(await h.panel.isVisible(),true);assert.deepEqual(await h.snapshot(),original);assert.match(await h.panel.innerText(),/Enter how much you have/);assert.deepEqual(h.errors,[]);
  }finally{await h.context.close();}
 });

 test('a keyboard-sized viewport keeps the header and Done visible while complete amount controls scroll',{skip},async()=>{
  const h=await fixture();try{
   await h.open();await h.page.setViewportSize({width:390,height:480});await expand(h);
   const fixed=h.panel.locator('.bbpi-editor-heading,.bbpi-done');
   const before=await fixed.evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return {y:r.y,bottom:r.bottom};}));
   assert.ok(before.every(rect=>rect.y>=0&&rect.bottom<=481),'header and Done remain visible above a keyboard');
   await exactAmount(h,'250');await h.panel.locator('[data-bbpi-quantity]').scrollIntoViewIfNeeded();
   const geometry=await h.panel.evaluate(node=>{const body=node.querySelector('.bbpi-editor-content'),quantity=node.querySelector('[data-bbpi-quantity]'),amount=node.querySelector('.bbpa-amount');return {body:body.getBoundingClientRect().toJSON(),quantity:quantity.getBoundingClientRect().toJSON(),overflow:getComputedStyle(body).overflowY,position:getComputedStyle(node.querySelector('.bbpa-amount-scroll')).position,amountHeight:amount.getBoundingClientRect().height};});
   assert.equal(geometry.overflow,'auto');assert.equal(geometry.position,'static');assert.ok(geometry.quantity.height>=44);assert.ok(geometry.quantity.top>=geometry.body.top&&geometry.quantity.bottom<=geometry.body.bottom+1,'the full numeric input fits the scroller rather than a clipped accordion strip');
   await h.panel.locator('.bbpi-editor-content').evaluate(node=>node.scrollTop=node.scrollHeight);
   const after=await fixed.evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().y));assert.ok(after.every((y,i)=>Math.abs(y-before[i].y)<1));
   await h.capture('after-keyboard');assert.deepEqual(h.errors,[]);
  }finally{await h.context.close();}
 });

 test('a prefilled quick-add opens in normal motion without focusing hidden amount fields or changing stock',{skip},async()=>{
  const h=await fixture(390,{reducedMotion:'no-preference'});try{
   await h.page.evaluate(async key=>{
    BBPantryEditor.remove(key);await BBPantryEditor.flush();
    window.__pantryOpenFocus=[];
    document.addEventListener('focusin',event=>{
     const panel=event.target.closest?.('#bbpi-current-editor');
     if(panel)window.__pantryOpenFocus.push({type:event.target.type||'',label:event.target.getAttribute('aria-label')});
    });
   },h.key);
   const original=await h.snapshot();
   await h.page.locator('[data-bbpi-quick-add="Pasta"]').click();await h.panel.waitFor();
   const amount=h.panel.locator('.bbpa-amount'),name=h.panel.getByLabel('Food name',{exact:true});
   assert.equal(await name.inputValue(),'Pasta');assert.equal(await amount.evaluate(node=>node.open),false);
   assert.equal(await h.panel.locator('[data-bbpi-quantity]').isVisible(),false);
   const initialFocus=await h.page.evaluate(()=>({
    numberFocused:window.__pantryOpenFocus.some(entry=>entry.type==='number'),
    visible:document.activeElement.getClientRects().length>0,
    inSheet:!!document.activeElement.closest('#bbpi-current-editor'),
    hiddenAmount:!!document.activeElement.closest('.bbpa-amount:not([open])')
   }));
   assert.deepEqual(initialFocus,{numberFocused:false,visible:true,inSheet:true,hiddenAmount:false},'opening must not flash a number keyboard then blur to the page');
   await h.panel.evaluate(node=>{window.__quickAddControls=[node.querySelector('.bbpi-name-label input'),node.querySelector('[data-bbpi-quantity]'),node.querySelector('.bbpi-stock-spares')];});
   const frames=await h.panel.evaluate(async node=>{
    const result=[];for(let i=0;i<4;i++){await new Promise(requestAnimationFrame);const rect=node.getBoundingClientRect();result.push({top:rect.top,bottom:rect.bottom,left:rect.left,width:rect.width});}return result;
   });
   assert.ok(frames.every(rect=>Math.abs(rect.top-frames[0].top)<1&&Math.abs(rect.left-frames[0].left)<1&&rect.width<=390&&rect.bottom<=845),'the sheet settles without jumping between top and bottom');
   await h.page.setViewportSize({width:390,height:520});
   await name.focus();await name.fill('Pasta');
   const keyboardGeometry=await h.panel.boundingBox();
   assert.ok(keyboardGeometry.y>=0&&keyboardGeometry.y+keyboardGeometry.height<=521,'simulated keyboard viewport keeps the sheet in reach');
   assert.equal(await h.page.evaluate(()=>__quickAddControls.every(node=>node.isConnected)),true);
   assert.deepEqual(await h.snapshot(),original,'quick-add and viewport changes remain an unsaved draft');
   await h.page.setViewportSize({width:390,height:844});await h.capture('after-quick-add');
   await h.panel.locator('.bbpi-close').click();assert.deepEqual(await h.snapshot(),original);assert.deepEqual(h.errors,[]);
  }finally{await h.context.close();}
 });

 for(const unknown of [false,true])test('single touch level changes stay acknowledged and in place with '+(unknown?'unknown':'known')+' stock',{skip},async()=>{
  const h=await fixture(390,{unknown,reducedMotion:'no-preference'});try{
   const original=await h.snapshot();await h.open();
   const first=await h.panel.locator('[data-bbpi-stock-level="got"]').boundingBox();
   for(const level of ['low','got','out','got','low','out']){
    await h.panel.locator('[data-bbpi-stock-level="'+level+'"]').tap();
    assert.deepEqual(await h.panel.locator('.bbpi-stock-choice[aria-pressed="true"]').evaluateAll(nodes=>nodes.map(node=>node.dataset.bbpiStockLevel)),[level],'one tap acknowledges the most recent choice');
    const box=await h.panel.locator('[data-bbpi-stock-level="'+level+'"]').boundingBox();
    assert.ok(Math.abs(box.y-first.y)<4,'changing level does not move the selector: '+JSON.stringify({unknown,level,initialY:first.y,currentY:box.y}));
    assert.equal(await h.panel.locator('.bbpi-stock-pending').isVisible(),false,'a normal status change does not require an extra confirmation paragraph');
    assert.equal(await h.panel.locator('.bbpi-stock-explanation').isVisible(),false,'the compact helper replaces duplicate pack instructions');
    if(level==='low')assert.equal(await h.panel.locator('[data-bbpi-quantity]').inputValue(),'250','Low applies one quarter of the saved/default 1kg pack as an absolute draft');
    assert.deepEqual(await h.snapshot(),original,'level taps remain drafts until Done');
   }
   await h.capture(unknown?'after-toggle-unknown':'after-toggle-known');
   await h.panel.locator('[data-bbpi-stock-level="got"]').tap();
   await h.panel.getByRole('button',{name:'Done',exact:true}).tap();
   await h.panel.waitFor({state:'detached'});const saved=await h.snapshot();
   assert.equal(saved.row.qty,original.row.qty,'Got it after an unsaved Out restores the previous balance rather than saving stale zero or inventing a full pack');
   assert.equal(saved.row.unroundedShortfall,original.row.unroundedShortfall);assert.equal(saved.stock,original.stock);assert.deepEqual(h.errors,[]);
  }finally{await h.context.close();}
 });

 test('Got it cancels an unsaved Out while explicit extra packs, units and exact amounts remain editable',{skip},async()=>{
  const h=await fixture(390,{reducedMotion:'no-preference'});try{
   const original=await h.snapshot();await h.open();await expand(h);await chooseCapacity(h);
   await h.panel.locator('[data-bbpi-stock-portion="half"]').tap();
   await h.panel.locator('[data-bbpi-stock-level="out"]').tap();
   await h.panel.locator('[data-bbpi-stock-level="got"]').tap();
   assert.equal(await h.panel.locator('[data-bbpi-quantity]').inputValue(),'500','Got it restores the saved amount and discards the unsaved Out draft');
   const spares=await extraPacks(h);await spares.fill('2');
   assert.equal(await h.panel.locator('[data-bbpi-quantity]').inputValue(),'500','editing extras cannot reapply the old Out portion');
   await h.panel.locator('[data-bbpi-stock-portion="half"]').tap();assert.equal(await h.panel.locator('[data-bbpi-quantity]').inputValue(),'2500','an explicit Half selection includes two full unopened packs');
   assert.deepEqual(await h.snapshot(),original,'extra packs remain an unsaved draft');
   const amount=h.panel.locator('.bbpi-amount-details');if(!await amount.evaluate(node=>node.open))await amount.locator(':scope>summary').click();
   await h.panel.locator('.bbpi-unit-label select').selectOption('kg');assert.equal(await h.panel.locator('[data-bbpi-quantity]').inputValue(),'2.5','a unit-only edit preserves the physical balance');
   assert.deepEqual(await h.snapshot(),original);
   await h.panel.locator('.bbpi-unit-label select').selectOption('g');
   await h.panel.locator('[data-bbpi-quantity]').fill('175.25');
   assert.equal(await h.panel.locator('.bbpi-stock-pending').isVisible(),false,'the exact amount uses one control without extra confirmation');
   await save(h);const saved=await h.snapshot();assert.equal(saved.row.qty,175.25);assert.equal(saved.row.stockLevel,null,'the explicit total replaces the earlier pack estimate');assert.deepEqual(h.errors,[]);
  }finally{await h.context.close();}
 });

 test('the latest requested level owns pack confirmation after an invalid extra-pack count',{skip},async()=>{
  const h=await fixture(390,{reducedMotion:'no-preference'});try{
   const original=await h.snapshot();await h.open();await h.panel.locator('[data-bbpi-stock-level="low"]').tap();await expand(h);
   const spares=await extraPacks(h);await spares.fill('-1');
   await h.panel.locator('[data-bbpi-stock-level="out"]').tap();await spares.fill('2');await chooseCapacity(h);
   assert.equal(await h.panel.locator('[data-bbpi-quantity]').inputValue(),'2000','Out with two full spares must not apply the older Low request');
   assert.equal(await h.panel.locator('.bbpi-stock-pending').isVisible(),false);
   assert.deepEqual(await h.snapshot(),original);await save(h);const saved=await h.snapshot();
   assert.equal(saved.row.qty,2000);assert.equal(saved.row.stockLevel.portion,'out');assert.equal(saved.row.stockLevel.spares,2);assert.deepEqual(h.errors,[]);
  }finally{await h.context.close();}
 });

 test('an unconfirmed Half pack request cannot fall back to the previous Low portion',{skip},async()=>{
  const h=await fixture(390,{reducedMotion:'no-preference'});try{
   const original=await h.snapshot();await h.open();await expand(h);await chooseCapacity(h);
   await h.panel.locator('[data-bbpi-stock-level="low"]').tap();assert.equal(await h.panel.locator('[data-bbpi-quantity]').inputValue(),'250');
   const spares=await extraPacks(h);await spares.fill('-1');
   await h.panel.locator('[data-bbpi-stock-portion="half"]').tap();await spares.fill('2');
   assert.equal(await h.panel.locator('[data-bbpi-quantity]').inputValue(),'250','invalid Half confirmation must not apply the old Low draft with new spares');
   await h.panel.getByRole('button',{name:'Done',exact:true}).tap();assert.equal(await h.panel.isVisible(),true);assert.deepEqual(await h.snapshot(),original);
   await chooseCapacity(h);assert.equal(await h.panel.locator('[data-bbpi-quantity]').inputValue(),'2500');
   await save(h);const saved=await h.snapshot();assert.equal(saved.row.qty,2500);assert.equal(saved.row.stockLevel.portion,'half');assert.equal(saved.row.stockLevel.spares,2);assert.deepEqual(h.errors,[]);
  }finally{await h.context.close();}
 });
}
