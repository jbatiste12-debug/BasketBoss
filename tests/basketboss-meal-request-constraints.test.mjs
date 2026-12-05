import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {geminiRequest,onRequest,RECIPE_SCHEMA,SCAN_SCHEMA,RECEIPT_PRICES_SCHEMA,RECEIPT_INVENTORY_SCHEMA,GEMINI_URL} from '../functions/api/bb173/[action].js';

const input=(ingredients,mode='only_have')=>({ingredients,mode,servings:4});
const recipe=(name='Noodles')=>({title:'A simple meal',summary:'Prepare the selected foods.',servings:4,prepMinutes:5,cookMinutes:10,
 ingredients:[{name,quantity:'200 g',fromHome:true}],extraIngredients:[],steps:['Prepare the food according to its packaging.'],
 allergens:[],safetyNotes:['Check ingredient labels and safe cooking.']});

test('photo meal requests bind provider food labels to reviewed names without splitting compound foods',()=>{
 const selected=['Baked Beans','Rice Noodles','Canned Tomatoes','Curry Sauce','Cooked chicken'];
 const request=geminiRequest('generate',input(selected));
 const item=request.schema.properties.ingredients.items;
 assert.deepEqual(item.properties.name.enum,[...selected,'Water']);
 assert.equal(request.schema.properties.extraIngredients.maxItems,'0');
 assert.deepEqual(request.schema.required,RECIPE_SCHEMA.required);
 assert.deepEqual(item.required,['name','quantity','fromHome']);
 assert.equal(item.properties.fromHome.type,'BOOLEAN');
 assert.equal(Object.hasOwn(item.properties.fromHome,'enum'),false,'Boolean enum is not part of the provider Schema contract');
 assert.equal(Object.hasOwn(item.properties.fromHome,'const'),false);
 assert.match(request.parts[0].text,/Every ingredient entry must have fromHome:true/);
 assert.match(request.parts[0].text,/extraIngredients must be the empty array \[\]/);
 assert.match(request.parts[0].text,/Do not split a selected sauce, seasoning mix or other compound food/);
 assert.equal(request.maxOutputTokens,1550);
});

test('only-have schema names stay isolated across requests and never mutate the shared recipe schema',()=>{
 const baseline=structuredClone(RECIPE_SCHEMA),selected=['Water','Rice','Rice'];
 const first=geminiRequest('generate',input(selected));
 const second=geminiRequest('generate',input(['Chicken stock']));
 assert.deepEqual(first.schema.properties.ingredients.items.properties.name.enum,['Water','Rice']);
 assert.deepEqual(second.schema.properties.ingredients.items.properties.name.enum,['Chicken stock','Water']);
 first.schema.properties.ingredients.items.properties.name.enum.push('Salt');
 assert.deepEqual(second.schema.properties.ingredients.items.properties.name.enum,['Chicken stock','Water']);
 assert.deepEqual(RECIPE_SCHEMA,baseline);
 assert.deepEqual(selected,['Water','Rice','Rice'],'request preparation must not edit the selected foods');
});

test('two-extra mode retains its unconstrained shared schema after only-have requests',()=>{
 geminiRequest('generate',input(['Noodles','Curry Sauce']));
 const request=geminiRequest('generate',input(['Rice'],'up_to_two'));
 assert.equal(request.schema,RECIPE_SCHEMA);
 assert.equal(Object.hasOwn(request.schema.properties.ingredients.items.properties.name,'enum'),false);
 assert.equal(Object.hasOwn(request.schema.properties.extraIngredients,'maxItems'),false);
 assert.match(request.parts[0].text,/no more than 2 extra purchased ingredients/);
 assert.match(request.parts[0].text,/Mark purchased items with fromHome:false/);
 assert.doesNotMatch(request.parts[0].text,/Every ingredient entry must have fromHome:true/);
});

test('photo and receipt scan requests do not inherit recipe ownership constraints',()=>{
 const requests=[
  [{mimeType:'image/png',imageBase64:'synthetic-photo'},SCAN_SCHEMA,950],
  [{scanKind:'receipt_prices',mimeType:'image/png',imageBase64:'synthetic-photo',expectedCurrency:'GBP',items:[]},RECEIPT_PRICES_SCHEMA,2200],
  [{scanKind:'receipt_inventory',mimeType:'image/png',imageBase64:'synthetic-photo',expectedCurrency:'GBP'},RECEIPT_INVENTORY_SCHEMA,24000]
 ];
 const before=requests.map(([body])=>structuredClone(geminiRequest('scan',body)));
 geminiRequest('generate',input(['Water','Cooked chicken']));
 for(const [index,[body,schema,limit]]of requests.entries()){
  const after=geminiRequest('scan',body);
  assert.equal(after.schema,schema);
  assert.equal(after.maxOutputTokens,limit);
  assert.deepEqual(after,before[index]);
  assert.deepEqual(after.parts.at(-1),{inline_data:{mime_type:'image/png',data:'synthetic-photo'}});
 }
});

function harness(){
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE bb_ai_daily_usage(day_utc TEXT,actor TEXT,action TEXT,used INTEGER,PRIMARY KEY(day_utc,actor,action)); CREATE TABLE bb_account_deletions(actor_hash TEXT PRIMARY KEY);');
 const env={BB_PREMIUM_AI_ENABLED:'true',BB_BILLING_ENABLED:'true',BB_BILLING_MODE:'live',BB_OWNER_USER_ID:'synthetic-owner',
  SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'synthetic-public',GEMINI_API_KEY:'synthetic-provider',
  TURNSTILE_SITE_KEY:'synthetic-site',TURNSTILE_SECRET_KEY:'synthetic-human-check',BB_AI_GLOBAL_DAILY_CAP:'20',
  BILLING_DB:{prepare(sql){return {bind(...args){return {async first(){return db.prepare(sql).get(...args)||null;}};}};}}};
 const previous={fetch:globalThis.fetch,warn:console.warn},calls=[],logs=[];
 let output;
 console.warn=(...parts)=>logs.push(parts.join(' '));
 globalThis.fetch=async(address,options)=>{
  if(String(address).endsWith('/auth/v1/user'))return Response.json({id:'synthetic-owner',email:'owner@example.invalid',email_confirmed_at:'2026-11-01T00:00:00Z'});
  assert.equal(String(address),GEMINI_URL,'all provider requests must use the local mock');
  calls.push(JSON.parse(options.body));
  return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(output)}]}}]});
 };
 return {calls,logs,db,
  async request(body,value){
   output=value;
   const request=new Request('https://basketboss.co.uk/api/bb173/generate',{method:'POST',
    headers:{Origin:'https://basketboss.co.uk','Content-Type':'application/json',Authorization:'Bearer synthetic'},body:JSON.stringify(body)});
   const response=await onRequest({request,env,params:{action:'generate'}});
   return {status:response.status,body:await response.json()};
  },
  restore(){globalThis.fetch=previous.fetch;console.warn=previous.warn;db.close();}
 };
}

test('the guarded route sends the constrained request once and returns a valid recipe without rewriting it',async()=>{
 const h=harness();
 try{
  const body=input(['Noodles','Curry Sauce']),value=recipe();
  value.ingredients.push({name:'Curry Sauce',quantity:'100 g',fromHome:true});
  const result=await h.request(body,value);
  assert.equal(result.status,200);
  assert.deepEqual(result.body.recipe,value);
  assert.equal(h.calls.length,1,'the change must not introduce model retries');
  const config=h.calls[0].generationConfig;
  assert.deepEqual(config.responseSchema.properties.ingredients.items.properties.name.enum,['Noodles','Curry Sauce','Water']);
  assert.equal(config.responseSchema.properties.extraIngredients.maxItems,'0');
  assert.equal(config.maxOutputTokens,1550);
  assert.equal(h.db.prepare('SELECT COUNT(*) AS count FROM bb_ai_daily_usage WHERE used=1').get().count,2,'account and global quota are consumed once');
 }finally{h.restore();}
});

test('provider constraints do not bypass rejection of purchases, extras, food substitutions or zero cooking time',async()=>{
 const h=harness();
 try{
  const falsePurchase=recipe();falsePurchase.ingredients[0].fromHome=false;falsePurchase.extraIngredients=['Noodles'];
  const extraFood=recipe();extraFood.ingredients.push({name:'Salt',quantity:'1 pinch',fromHome:false});extraFood.extraIngredients=['Salt'];
  const zeroCooking={...recipe(),cookMinutes:0};
  for(const [body,value,stage]of [
   [input(['Noodles']),falsePurchase,'validation_extras_limit'],
   [input(['Noodles']),extraFood,'validation_extras_limit'],
   [input(['Chicken stock']),recipe('Chicken'),'validation_ownership'],
   [input(['Cooked chicken']),recipe('Raw chicken'),'validation_ownership'],
   [input(['Noodles']),zeroCooking,'validation_timing']
  ]){
   const previousCalls=h.calls.length;
   const result=await h.request(body,value);
   assert.equal(result.status,502);
   assert.equal(result.body.code,'BB_MEAL_RESPONSE_INVALID');
   assert.equal(result.body.recipe,undefined);
   assert.equal(result.body.mealImage,undefined);
   assert.equal(h.calls.length,previousCalls+1,'a rejected recipe must not trigger another model or picture request');
   assert.match(h.logs.at(-1),new RegExp('"stage":"'+stage+'"'));
  }
 }finally{h.restore();}
});
