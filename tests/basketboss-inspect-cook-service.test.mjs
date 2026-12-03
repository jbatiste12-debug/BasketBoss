import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {inspectCookService,requireCookInspectEnvironment,sanitizeCookTailEvent,validateCookTailURL,cookInspectionFailure,COOK_INSPECT_LIMITS,inspectAppleVerifierHealth} from '../scripts/inspect-cook-service.mjs';

const COMMIT='a'.repeat(40),DEPLOYMENT='11111111-1111-4111-8111-111111111111',TAIL='22222222-2222-4222-8222-222222222222';
const PRIVATE='PRIVATE_FIXTURE_MUST_NEVER_APPEAR';
const ENV={GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'jbatiste12-debug/BasketBoss',GITHUB_REF:'refs/heads/main',GITHUB_SHA:COMMIT,CLOUDFLARE_ACCOUNT_ID:'b'.repeat(32),CLOUDFLARE_API_TOKEN:'TOKEN_'+PRIVATE.repeat(2)};
const diagnostic=(patch={})=>'BB_COOK_DIAGNOSTIC '+JSON.stringify({stage:'provider_request',code:'BB_COOK_PROVIDER_ACCESS',status:502,...patch});
const trace=(patch={})=>({event:{request:{url:'https://old-canonical.pages.dev/api/tts?private='+PRIVATE,headers:{Origin:'capacitor://localhost',Authorization:PRIVATE,Cookie:PRIVATE},body:PRIVATE},response:{status:502,headers:{secret:PRIVATE}}},outcome:'exception',logs:[{level:'warn',message:[diagnostic()]},{level:'error',message:[PRIVATE]}],exceptions:[{name:PRIVATE,message:PRIVATE,stack:PRIVATE}],...patch});
const mealDiagnostic=(patch={})=>'BB_MEAL_DIAGNOSTIC '+JSON.stringify({stage:'provider_request',code:'BB_MEAL_TIMEOUT',status:502,...patch});
const mealTrace=()=>{const value=trace();value.event.request.url='https://basketboss.co.uk/api/bb173/generate?private='+PRIVATE;value.event.request.method='POST';value.logs=[{level:'warn',message:[mealDiagnostic()]}];return value;};

function fixture({projectPatch={},tailId=TAIL,tailURL='wss://tail.developers.workers.dev/capability?token='+PRIVATE,publicResponse,apiResponse,onSocket,autoClose=true,socketFailure=false,deleteFailure=false,schemaColumns=['day_utc','actor','action','used'],schemaFailure=false}={}){
 const calls=[],emitted=[],sockets=[],timers=[];
 const project={name:'basketboss-site',production_branch:'main',domains:['basketboss.co.uk','www.basketboss.co.uk'],
  canonical_deployment:{id:DEPLOYMENT,environment:'production',latest_stage:{name:'deploy',status:'success'},deployment_trigger:{metadata:{commit_hash:COMMIT}}},
  deployment_configs:{production:{compatibility_flags:['nodejs_compat'],compatibility_date:'2026-10-01',env_vars:{BB_PREMIUM_AI_ENABLED:{type:'plain_text',value:'true'},BB_TTS_ENABLED:{type:'plain_text',value:'true'},OPENAI_API_KEY:{type:'secret_text',value:PRIVATE},BB_TTS_DAILY_MISS_CAP:{type:'plain_text',value:'50'},BB_TTS_GLOBAL_DAILY_MISS_CAP:{type:'plain_text',value:'500'}},d1_databases:{BILLING_DB:{id:'33333333-3333-4333-8333-333333333333'}},r2_buckets:{BB_TTS_AUDIO:{name:PRIVATE}}}},...projectPatch};
 const perform=async(address,options)=>{
  const url=new URL(address);calls.push({url,options,emissions:emitted.length});
  if(url.hostname==='api.cloudflare.com'){
   const custom=apiResponse?.(url,options);if(custom!==undefined)return custom;
   if(url.pathname.includes('/d1/database/')){
    assert.equal(options.method,'POST');assert.deepEqual(JSON.parse(options.body),{sql:"SELECT name FROM pragma_table_info('bb_ai_daily_usage')"});
    return Response.json({success:!schemaFailure,result:[{success:true,results:schemaColumns.map(name=>({name}))}]},{status:schemaFailure?403:200});
   }
   if(options.method==='GET')return Response.json({success:true,result:project});
   if(options.method==='POST')return Response.json({success:true,result:{id:tailId,url:tailURL,expires_at:PRIVATE}});
   if(options.method==='DELETE')return Response.json({success:!deleteFailure,result:null,errors:deleteFailure?[{message:PRIVATE}]:[]},{status:deleteFailure?500:200});
   throw Error(PRIVATE);
  }
  if(publicResponse)return publicResponse(url,options);
  const headers={'Access-Control-Allow-Origin':'capacitor://localhost','Access-Control-Allow-Methods':'GET, POST','Access-Control-Allow-Headers':'Authorization, Content-Type'};
  return options.method==='OPTIONS'?new Response(null,{status:204,headers}):Response.json({error:PRIVATE,code:'BB_COOK_AUTH_REQUIRED'},{status:401,headers});
 };
 class Socket extends EventTarget{
  constructor(url,protocol){
   super();if(socketFailure)throw Error(PRIVATE);this.url=url;this.protocol=protocol;this.sent=[];this.closed=false;sockets.push(this);
   queueMicrotask(()=>{this.dispatchEvent(new Event('open'));onSocket?.(this,timers);if(autoClose)setImmediate(()=>this.close());});
  }
  send(value){this.sent.push(value);}
  message(value){this.dispatchEvent(new MessageEvent('message',{data:value}));}
  close(){if(this.closed)return;this.closed=true;this.dispatchEvent(new Event('close'));}
 }
 const options={perform,WebSocket:Socket,emit:value=>emitted.push(value),setTimeout:(callback,milliseconds)=>{const timer={callback,milliseconds,cleared:false};timers.push(timer);return timer;},clearTimeout:timer=>{if(timer)timer.cleared=true;}};
 return {calls,emitted,sockets,timers,project,options,run:mode=>inspectCookService(ENV,{...options,mode})};
}

test('only this repository main Actions environment and bounded token/account types can inspect',async()=>{
 for(const patch of [{GITHUB_ACTIONS:'false'},{GITHUB_REPOSITORY:'other/repository'},{GITHUB_REF:'refs/heads/feature'},{GITHUB_SHA:'bad'},{CLOUDFLARE_ACCOUNT_ID:'../other'},{CLOUDFLARE_API_TOKEN:''},{CLOUDFLARE_API_TOKEN:{value:PRIVATE}},{CLOUDFLARE_API_TOKEN:'x'.repeat(300)}]){
  let requests=0;
  await assert.rejects(()=>inspectCookService({...ENV,...patch},{mode:'probe',perform:async()=>{requests++;throw Error(PRIVATE);}}),error=>['INSPECT_ENVIRONMENT','INSPECT_CREDENTIALS'].includes(error.code));
  assert.equal(requests,0);
 }
 assert.throws(()=>requireCookInspectEnvironment(ENV,'write'),{code:'INSPECT_MODE'});
});

test('public probes run and emit before Cloudflare metadata, never authenticate or request AI',async()=>{
 const h=fixture(),result=await h.run('probe');
 assert.deepEqual(result,{mode:'probe',matchingSha:true,probes:16});
 const publicCalls=h.calls.filter(call=>call.url.hostname!=='api.cloudflare.com');
 assert.equal(publicCalls.length,16);
 assert.deepEqual(new Set(publicCalls.map(call=>call.url.origin)),new Set(['https://basketboss.co.uk','https://www.basketboss.co.uk']));
 for(const {url,options}of publicCalls){
  assert.equal(options.redirect,'manual');assert.equal(options.credentials,'omit');assert.equal(options.headers.Origin,'capacitor://localhost');
  assert.equal(Object.keys(options.headers).some(key=>key.toLowerCase()==='authorization'),false);
  assert.equal(url.search,'');assert.ok(['/api/tts','/api/cook-assistant','/api/bb173/generate','/api/bb173/status'].includes(url.pathname));
  if(options.method==='POST'){assert.ok(['/api/cook-assistant','/api/bb173/generate'].includes(url.pathname));assert.equal(options.body,'{}');}
  else assert.ok(['GET','OPTIONS'].includes(options.method));
 }
 const apiCalls=h.calls.filter(call=>call.url.hostname==='api.cloudflare.com');
 assert.equal(apiCalls.length,2);assert.equal(apiCalls[0].options.method,'GET');assert.equal(apiCalls[0].emissions,16);
 assert.equal(apiCalls[0].options.headers.Authorization,'Bearer '+ENV.CLOUDFLARE_API_TOKEN);
 assert.equal(h.sockets.length,0);assert.equal(h.emitted.filter(value=>value.kind==='probe').length,16);
 assert.deepEqual(h.emitted.find(value=>value.kind==='configuration'),{kind:'configuration',matchingSha:true,canonicalProductionReady:true,configuration:{aiEnabled:true,ttsEnabled:true,nodeCompatibilityEnabled:true,nodeCryptoCompatible:true,nodeCompatibilityExplicit:true,compatibilityDate:'2026-10-01',providerSecretBound:true,billingDatabaseBound:true,ttsStorageBound:true,ttsCapsReady:true}});
 assert.deepEqual(h.emitted.at(-1),{kind:'schema',schemaInspectionAvailable:true,quotaSchemaReady:true});
 assert.equal(h.emitted.filter(value=>value.kind==='probe').every(value=>value.nativeCors),true);
 assert.doesNotMatch(JSON.stringify(h.emitted),new RegExp(PRIVATE));
});

test('redirects, non-JSON responses and untrusted public codes are reported without following or exposing them',async()=>{
 const h=fixture({publicResponse:(url,options)=>{
  if(url.hostname.startsWith('www.'))return new Response(PRIVATE,{status:301,headers:{Location:'https://attacker.invalid/'+PRIVATE,'Content-Type':'text/html; private='+PRIVATE}});
  return Response.json({code:PRIVATE,error:PRIVATE},{status:503,headers:{'Access-Control-Allow-Origin':'null','Access-Control-Allow-Credentials':'true'}});
 }});
 await h.run('probe');
 const probes=h.emitted.filter(value=>value.kind==='probe');
 assert.equal(probes.filter(value=>value.status===301&&value.contentType==='text/html').length,8);
 assert.equal(probes.every(value=>value.nativeCors===false&&value.code===null),true);
 assert.doesNotMatch(JSON.stringify(h.emitted),new RegExp(PRIVATE));
 assert.equal(h.calls.filter(call=>call.url.hostname==='attacker.invalid').length,0);
});

test('generation public probes accept meal references only on the exact generation route',async()=>{
 const h=fixture({publicResponse:(url,options)=>options.method==='OPTIONS'?new Response(null,{status:204}):Response.json({code:url.hostname.startsWith('www.')?'BB_COOK_PROVIDER_ACCESS':'BB_MEAL_SERVICE_FAILURE',private:PRIVATE},{status:503})});
 await h.run('probe');
 const values=h.emitted.filter(value=>value.kind==='probe'&&value.method!=='OPTIONS');
 assert.equal(values.find(value=>value.host==='apex'&&value.route==='/api/bb173/generate').code,'BB_MEAL_SERVICE_FAILURE');
 assert.equal(values.find(value=>value.host==='www'&&value.route==='/api/bb173/generate').code,null);
 assert.equal(values.filter(value=>value.host==='apex'&&value.route!=='/api/bb173/generate').every(value=>value.code===null),true);
 assert.equal(values.filter(value=>value.host==='www'&&['/api/tts','/api/cook-assistant'].includes(value.route)).every(value=>value.code==='BB_COOK_PROVIDER_ACCESS'),true);
 assert.equal(values.filter(value=>value.route==='/api/bb173/status').every(value=>value.code===null),true);
 assert.doesNotMatch(JSON.stringify(h.emitted),new RegExp(PRIVATE));
});

test('preflight requires the actual native request method and authorization header allowance',async()=>{
 const h=fixture({publicResponse:(_url,options)=>new Response(null,{status:options.method==='OPTIONS'?204:401,headers:{'Access-Control-Allow-Origin':'capacitor://localhost','Access-Control-Allow-Methods':'GET','Access-Control-Allow-Headers':'content-type'}})});
 await h.run('probe');
 const probes=h.emitted.filter(value=>value.kind==='probe');
 assert.equal(probes.filter(value=>value.method==='OPTIONS').every(value=>!value.nativeCors),true);
 assert.equal(probes.filter(value=>value.method!=='OPTIONS').every(value=>value.nativeCors),true);
});

test('availability GET and its GET preflight expose metadata only and never read the response body',async()=>{
 let bodyReads=0,bodyCancels=0;
 const h=fixture({publicResponse:(url,options)=>{
  if(url.pathname!=='/api/bb173/status')return new Response(null,{status:401,headers:{'Access-Control-Allow-Origin':'capacitor://localhost','Access-Control-Allow-Methods':'GET','Access-Control-Allow-Headers':'Authorization'}});
  assert.equal(options.headers.Authorization,undefined);assert.equal(options.body,undefined);
  if(options.method==='OPTIONS'){
   assert.equal(options.headers['Access-Control-Request-Method'],'GET');
   assert.equal(options.headers['Access-Control-Request-Headers'],'authorization');
  }else assert.equal(options.method,'GET');
  return {status:options.method==='OPTIONS'?204:200,headers:new Headers({'Content-Type':'application/json','Access-Control-Allow-Origin':'capacitor://localhost','Access-Control-Allow-Methods':'GET','Access-Control-Allow-Headers':'Authorization'}),
   body:{getReader(){bodyReads++;throw Error(PRIVATE);},async cancel(){bodyCancels++;}}};
 }});
 await h.run('probe');
 const probes=h.emitted.filter(value=>value.kind==='probe'),availability=probes.filter(value=>value.route==='/api/bb173/status');
 assert.equal(availability.length,4);assert.equal(availability.every(value=>value.nativeCors&&value.code===null),true);
 assert.equal(probes.filter(value=>value.method==='OPTIONS'&&value.route!=='/api/bb173/status').every(value=>!value.nativeCors),true,'a GET-only allowance cannot authorize the existing POST preflights');
 assert.equal(bodyReads,0);assert.equal(bodyCancels,4);assert.doesNotMatch(JSON.stringify(h.emitted),new RegExp(PRIVATE));
});

test('fixed quota schema metadata reports only compatibility booleans and cannot block a tail',async()=>{
 for(const options of [{schemaColumns:['actor','action',PRIVATE]},{schemaFailure:true}]){
  const h=fixture(options);await h.run('tail');
  const schema=h.emitted.find(value=>value.kind==='schema');
  assert.equal(schema.quotaSchemaReady,false);assert.equal(schema.schemaInspectionAvailable,!options.schemaFailure);
  assert.equal(h.sockets.length,1);assert.equal(h.calls.at(-1).options.method,'DELETE');
  assert.doesNotMatch(JSON.stringify(h.emitted),new RegExp(PRIVATE));
 }
});

test('project identity and successful canonical production deployment are required, while older SHA is honestly reported',async()=>{
 for(const projectPatch of [{name:'other'},{production_branch:'feature'},{domains:['attacker.invalid']},{canonical_deployment:null},{canonical_deployment:{id:DEPLOYMENT,environment:'preview',latest_stage:{name:'deploy',status:'success'}}}]){
  const h=fixture({projectPatch});await assert.rejects(()=>h.run('tail'),error=>['INSPECT_PROJECT','INSPECT_DEPLOYMENT'].includes(error.code));
  assert.equal(h.calls.some(call=>call.options.method==='POST'&&call.url.hostname==='api.cloudflare.com'),false);
  assert.equal(h.emitted.filter(value=>value.kind==='probe').length,16,'even a metadata failure preserves HTTP evidence');
 }
 const h=fixture();h.project.canonical_deployment.deployment_trigger.metadata.commit_hash='c'.repeat(40);
 assert.equal((await h.run('probe')).matchingSha,false);assert.equal(h.emitted.find(value=>value.kind==='configuration').matchingSha,false);
});

test('tail sanitizer retains route/status/outcome and exact diagnostic categories, never raw request or errors',()=>{
 const event=trace();event.logs.push(
  {level:'warn',message:[diagnostic({private:PRIVATE}),diagnostic({stage:PRIVATE}),diagnostic({code:PRIVATE}),diagnostic({status:399}),PRIVATE]},
  {level:'debug',message:[diagnostic()]},{level:'warn',message:['BB_COOK_DIAGNOSTIC invalid '+PRIVATE]});
 assert.deepEqual(sanitizeCookTailEvent(event),{route:'/api/tts',status:502,outcome:'exception',originKind:'native',diagnostics:[{stage:'provider_request',code:'BB_COOK_PROVIDER_ACCESS',status:502}]});
 assert.doesNotMatch(JSON.stringify(sanitizeCookTailEvent(event)),new RegExp(PRIVATE));
 assert.equal(sanitizeCookTailEvent(trace({event:{request:{url:'https://basketboss.co.uk/api/receipt?'+PRIVATE}}})),null);
 assert.equal(sanitizeCookTailEvent(trace({event:{request:{url:PRIVATE}}})),null);
 assert.equal(sanitizeCookTailEvent(null),null);
 const unknown=trace({outcome:PRIVATE,event:{request:{url:'https://pages-alias.pages.dev/api/cook-assistant'},response:{status:600}}});
 assert.deepEqual(sanitizeCookTailEvent(unknown),{route:'/api/cook-assistant',status:null,outcome:'unknown',originKind:'missing',diagnostics:[{stage:'provider_request',code:'BB_COOK_PROVIDER_ACCESS',status:502}]});
});

test('generation tail accepts only its own exact prefix, stages and codes without extra fields',()=>{
 const value=mealTrace();
 value.logs.push({level:'warn',message:[mealDiagnostic({private:PRIVATE}),mealDiagnostic({stage:PRIVATE}),mealDiagnostic({code:PRIVATE}),mealDiagnostic({status:399}),mealDiagnostic({status:600}),mealDiagnostic({status:'502'}),mealDiagnostic({stage:'provider_audio'}),mealDiagnostic({code:'BB_COOK_PROVIDER_ACCESS'}),diagnostic(),PRIVATE,'BB_MEAL_DIAGNOSTIC invalid '+PRIVATE]},
  {level:'error',message:[mealDiagnostic()]},{level:'debug',message:[mealDiagnostic()]});
 assert.deepEqual(sanitizeCookTailEvent(value),{route:'/api/bb173/generate',method:'POST',status:502,outcome:'exception',originKind:'native',diagnostics:[{stage:'provider_request',code:'BB_MEAL_TIMEOUT',status:502}]});
 assert.doesNotMatch(JSON.stringify(sanitizeCookTailEvent(value)),new RegExp(PRIVATE));
 const cook=trace();cook.logs=[{level:'warn',message:[mealDiagnostic()]}];
 assert.deepEqual(sanitizeCookTailEvent(cook).diagnostics,[],'meal diagnostics never enter the legacy Cook contract');
 for(const route of ['/api/bb173/scan','/api/bb173/meal-image','/api/bb173/generate/','/api/bb173/%67enerate','/api/bb173/generate-private']){
  const unrelated=mealTrace();unrelated.event.request.url='https://basketboss.co.uk'+route+'?token='+PRIVATE;
  assert.equal(sanitizeCookTailEvent(unrelated),null,route);
 }
});

test('recipe validation diagnostics expose only fixed reasons and retain all redaction boundaries',()=>{
 const stages=['validation_structure','validation_servings','validation_timing','validation_method',
  'validation_dietary','validation_extras_limit','validation_ownership','validation_extras_consistency'];
 for(const stage of stages){
  const value=mealTrace();
  value.logs=[{level:'warn',message:[mealDiagnostic({stage,code:'BB_MEAL_RESPONSE_INVALID'}),
   mealDiagnostic({stage,code:'BB_MEAL_RESPONSE_INVALID',recipe:PRIVATE}),
   mealDiagnostic({stage:stage+PRIVATE,code:'BB_MEAL_RESPONSE_INVALID'}),
   mealDiagnostic({stage:'validation_'+PRIVATE,code:'BB_MEAL_RESPONSE_INVALID'})]}];
  const sanitized=sanitizeCookTailEvent(value);
  assert.deepEqual(sanitized.diagnostics,[{stage,code:'BB_MEAL_RESPONSE_INVALID',status:502}]);
  assert.doesNotMatch(JSON.stringify(sanitized),new RegExp(PRIVATE));
  const status=mealTrace();status.event.request.url='https://basketboss.co.uk/api/bb173/status';status.logs=value.logs;
  assert.deepEqual(sanitizeCookTailEvent(status).diagnostics,[],'availability still discards all diagnostic content');
 }
});

test('generation failures before headers retain only outcome and method enums, not exception or body data',()=>{
 for(const outcome of ['canceled','exceededCpu','exceededMemory']){
  const value=mealTrace();delete value.event.response;value.outcome=outcome;value.logs=[{level:'error',message:[PRIVATE]}];
  assert.deepEqual(sanitizeCookTailEvent(value),{route:'/api/bb173/generate',method:'POST',status:null,outcome,originKind:'native',diagnostics:[]});
  assert.doesNotMatch(JSON.stringify(sanitizeCookTailEvent(value)),new RegExp(PRIVATE));
 }
 for(const [method,expected]of [['GET','GET'],['OPTIONS','OPTIONS'],['POST','POST'],['PATCH','other'],[PRIVATE,'other'],[undefined,'other']]){
  const value=mealTrace();value.event.request.method=method;value.outcome=PRIVATE;
  const sanitized=sanitizeCookTailEvent(value);assert.equal(sanitized.method,expected);assert.equal(sanitized.outcome,'unknown');
  assert.doesNotMatch(JSON.stringify(sanitized),new RegExp(PRIVATE));
 }
 const value=mealTrace();value.logs=[{level:'warn',message:Array(70).fill(mealDiagnostic())}];
 assert.equal(sanitizeCookTailEvent(value).diagnostics.length,32);
});

test('availability tail retains only safe metadata and discards all status bodies, headers and log content',()=>{
 const value=mealTrace();value.event.request.url='https://basketboss.co.uk/api/bb173/status?access_token='+PRIVATE;value.event.request.method='GET';
 value.event.response.status=200;value.event.response.body={status:PRIVATE,siteKey:PRIVATE,checks:[PRIVATE]};value.logs.push({level:'warn',message:[diagnostic(),PRIVATE]});value.outcome='ok';
 assert.deepEqual(sanitizeCookTailEvent(value),{route:'/api/bb173/status',method:'GET',status:200,outcome:'ok',originKind:'native',diagnostics:[]});
 assert.doesNotMatch(JSON.stringify(sanitizeCookTailEvent(value)),new RegExp(PRIVATE));
 delete value.event.response;value.outcome='canceled';
 assert.deepEqual(sanitizeCookTailEvent(value),{route:'/api/bb173/status',method:'GET',status:null,outcome:'canceled',originKind:'native',diagnostics:[]});
 value.event.request.url='https://basketboss.co.uk/api/bb173/status/';assert.equal(sanitizeCookTailEvent(value),null);
});

test('generation tail records use the existing bounded listener and always delete the temporary capability',async()=>{
 const h=fixture({onSocket:socket=>socket.message(JSON.stringify(mealTrace()))});
 assert.deepEqual(await h.run('tail'),{mode:'tail',matchingSha:true,received:1,emitted:1,stopReason:'closed'});
 assert.deepEqual(h.emitted.find(value=>value.route==='/api/bb173/generate'&&value.kind===undefined),{route:'/api/bb173/generate',method:'POST',status:502,outcome:'exception',originKind:'native',diagnostics:[{stage:'provider_request',code:'BB_MEAL_TIMEOUT',status:502}]});
 assert.equal(h.calls.at(-1).options.method,'DELETE');assert.equal(h.timers[0].milliseconds,90000);assert.equal(h.timers[0].cleared,true);
 assert.doesNotMatch(JSON.stringify(h.emitted),new RegExp(PRIVATE));
});

test('originKind derives only fixed safe enums from actual case-insensitive request Origin',()=>{
 for(const [headers,expected]of [[{oRiGiN:'capacitor://localhost'},'native'],[{origin:'https://basketboss.co.uk'},'web'],[{Origin:'https://www.basketboss.co.uk'},'web'],[{Origin:'null'},'null'],[{},'missing'],[undefined,'missing'],[{Origin:PRIVATE},'other'],[{Origin:'capacitor://localhost',origin:PRIVATE},'other']]){
  const value=trace();value.event.request.headers=headers;assert.equal(sanitizeCookTailEvent(value).originKind,expected);
 }
});

test('tail uses trace-v1 and debug:false, emits bounded sanitized records, and always deletes its capability',async()=>{
 const h=fixture({onSocket:socket=>socket.message(JSON.stringify(trace()))});
 const result=await h.run('tail');
 assert.deepEqual(result,{mode:'tail',matchingSha:true,received:1,emitted:1,stopReason:'closed'});
 assert.equal(h.sockets[0].protocol,'trace-v1');assert.equal(h.sockets[0].binaryType,'arraybuffer');assert.deepEqual(h.sockets[0].sent,['{"debug":false}']);
 const apiCalls=h.calls.filter(call=>call.url.hostname==='api.cloudflare.com');
 assert.deepEqual(apiCalls.map(call=>call.options.method),['GET','POST','POST','DELETE']);
 assert.equal(apiCalls[2].options.body,'{"filters":[]}');assert.ok(apiCalls[2].url.pathname.endsWith('/deployments/'+DEPLOYMENT+'/tails'));
 assert.ok(apiCalls[3].url.pathname.endsWith('/tails/'+TAIL));assert.equal(apiCalls.every(call=>call.options.redirect==='manual'),true);
 assert.equal(h.timers[0].milliseconds,90000);assert.equal(h.timers[0].cleared,true);
 assert.doesNotMatch(JSON.stringify(h.emitted),new RegExp(PRIVATE));
 assert.equal(h.emitted.findIndex(value=>value.route==='/api/tts'&&value.originKind==='native')>h.emitted.findIndex(value=>value.kind==='tail'),true);
});

test('Pages UUID and opaque tail IDs both listen and clean up only their encoded capability path',async()=>{
 for(const tailId of [TAIL,'7d721a2c9fe94a48b73e6bd4e6d9cb84','tail:'+PRIVATE+'+QmFzZTY0==','a'.repeat(256)]){
  const h=fixture({tailId,onSocket:socket=>socket.message(JSON.stringify(trace()))});
  assert.equal((await h.run('tail')).emitted,1);assert.equal(h.sockets.length,1);
  const deleted=h.calls.filter(call=>call.options.method==='DELETE');assert.equal(deleted.length,1);
  assert.equal(deleted[0].url.pathname,'/client/v4/accounts/'+ENV.CLOUDFLARE_ACCOUNT_ID+'/pages/projects/basketboss-site/deployments/'+DEPLOYMENT+'/tails/'+encodeURIComponent(tailId));
  assert.equal(deleted[0].url.search,'');assert.equal(deleted[0].url.hash,'');
  assert.doesNotMatch(JSON.stringify(h.emitted),new RegExp(PRIVATE));assert.equal(JSON.stringify(h.emitted).includes(tailId),false);
 }
});

test('unsafe or unbounded opaque IDs never reach a socket or a DELETE path and expose no descriptor content',async()=>{
 for(const tailId of ['',null,42,{id:PRIVATE},'.','..','../'+PRIVATE,'tail/'+PRIVATE,'tail?token='+PRIVATE,'tail#'+PRIVATE,'%2e%2e','tail\\'+PRIVATE,'tail '+PRIVATE,'tail\n'+PRIVATE,'a'.repeat(257)]){
  const h=fixture({tailId});
  await assert.rejects(()=>h.run('tail'),error=>{assert.deepEqual(cookInspectionFailure(error),{kind:'failure',code:'INSPECT_TAIL_RESPONSE'});assert.doesNotMatch(error.message,new RegExp(PRIVATE));return true;});
  assert.equal(h.sockets.length,0);assert.equal(h.calls.some(call=>call.options.method==='DELETE'),false);assert.doesNotMatch(JSON.stringify(h.emitted),new RegExp(PRIVATE));
 }
});

test('a valid opaque ID is deleted even when its returned URL descriptor is invalid, with all secrets redacted',async()=>{
 const tailId='tail:'+PRIVATE+'+temporary=';
 for(const tailURL of [null,{},PRIVATE,'https://tail.developers.workers.dev/'+PRIVATE,'wss://tail.developers.workers.dev.attacker.invalid/'+PRIVATE]){
  const h=fixture({tailId,tailURL});
  await assert.rejects(()=>h.run('tail'),error=>{assert.deepEqual(cookInspectionFailure(error),{kind:'failure',code:'INSPECT_TAIL_URL'});assert.doesNotMatch(error.message,new RegExp(PRIVATE));return true;});
  assert.equal(h.sockets.length,0);assert.equal(h.calls.at(-1).options.method,'DELETE');assert.ok(h.calls.at(-1).url.pathname.endsWith('/tails/'+encodeURIComponent(tailId)));
  assert.doesNotMatch(JSON.stringify(h.emitted),new RegExp(PRIVATE));
 }
});

test('unsafe tail destinations are rejected without connecting and still deleted',async()=>{
 for(const url of ['https://tail.developers.workers.dev/'+PRIVATE,'wss://tail.developers.workers.dev.attacker.invalid/'+PRIVATE,'wss://attacker.workers.dev/'+PRIVATE,'wss://user:pass@tail.developers.workers.dev/'+PRIVATE,'wss://tail.developers.workers.dev:8443/'+PRIVATE,'wss://tail.developers.workers.dev/path#'+PRIVATE]){
  assert.throws(()=>validateCookTailURL(url),{code:'INSPECT_TAIL_URL'});
  const h=fixture({tailURL:url});await assert.rejects(()=>h.run('tail'),{code:'INSPECT_TAIL_URL'});
  assert.equal(h.sockets.length,0);assert.equal(h.calls.at(-1).options.method,'DELETE');assert.doesNotMatch(JSON.stringify(h.emitted),new RegExp(PRIVATE));
 }
});

test('connection failure still deletes tail and never propagates raw socket exceptions',async()=>{
 const h=fixture({socketFailure:true});await assert.rejects(()=>h.run('tail'),{code:'INSPECT_TAIL_SOCKET'});
 assert.equal(h.calls.at(-1).options.method,'DELETE');assert.equal(h.timers[0].cleared,true);
 const failedDelete=fixture({deleteFailure:true});await assert.rejects(()=>failedDelete.run('tail'),{code:'INSPECT_TAIL_CLEANUP'});
});

test('Cloudflare rejection preserves fixed operation, HTTP status and numeric codes without messages or credentials',async()=>{
 const h=fixture({apiResponse:(url,options)=>{
  if(options.method==='POST'&&url.pathname.endsWith('/tails'))return Response.json({success:false,errors:[
   {code:10000,message:PRIVATE,documentation_url:'https://private.invalid/'+PRIVATE,source:{pointer:PRIVATE}},
   {code:10013,message:PRIVATE},{code:10000,message:PRIVATE},{code:PRIVATE,message:PRIVATE},{code:'10001',message:PRIVATE},
   {code:-1,message:PRIVATE},{code:999999999,message:PRIVATE}
  ],messages:[{code:1234,message:PRIVATE}],result:{url:'wss://private.invalid/'+PRIVATE}},{status:403});
 }});
 let failure;
 try{await h.run('tail');assert.fail('tail creation must fail');}catch(error){failure=cookInspectionFailure(error);}
 assert.deepEqual(failure,{kind:'failure',code:'INSPECT_API',operation:'tail_create',status:403,cloudflareCodes:[10000,10013]});
 assert.doesNotMatch(JSON.stringify(failure),new RegExp(PRIVATE));
 assert.equal(h.sockets.length,0);assert.equal(h.calls.at(-1).options.method,'POST');
 assert.equal(h.emitted.filter(value=>value.kind==='probe').length,16,'HTTP evidence survives a tail permission failure');
});

test('non-JSON and network API failures retain only response metadata, and tail cleanup retains its own operation',async()=>{
 for(const [response,expectedStatus]of [[()=>new Response(PRIVATE,{status:502}),502],[()=>{throw Error(PRIVATE);},null]]){
  const h=fixture({apiResponse:(url,options)=>options.method==='POST'&&url.pathname.endsWith('/tails')?response():undefined});
  await assert.rejects(()=>h.run('tail'),error=>{
   assert.deepEqual(cookInspectionFailure(error),{kind:'failure',code:'INSPECT_API',operation:'tail_create',status:expectedStatus,cloudflareCodes:[]});
   assert.doesNotMatch(error.message,new RegExp(PRIVATE));return true;
  });
 }
 const h=fixture({apiResponse:(_url,options)=>options.method==='DELETE'?Response.json({success:false,errors:[{code:10000,message:PRIVATE}]},{status:403}):undefined});
 await assert.rejects(()=>h.run('tail'),error=>{
  assert.deepEqual(cookInspectionFailure(error),{kind:'failure',code:'INSPECT_TAIL_CLEANUP',operation:'tail_delete',status:403,cloudflareCodes:[10000]});return true;
 });
});

test('failure renderer rejects arbitrary operation/exception fields and caps numeric Cloudflare codes',()=>{
 const error={code:'INSPECT_API',operation:'tail_create',status:403,cloudflareCodes:Array.from({length:20},(_,index)=>1000+index),message:PRIVATE,stack:PRIVATE,url:PRIVATE};
 assert.deepEqual(cookInspectionFailure(error),{kind:'failure',code:'INSPECT_API',operation:'tail_create',status:403,cloudflareCodes:[1000,1001,1002,1003,1004,1005,1006,1007]});
 assert.deepEqual(cookInspectionFailure({...error,operation:PRIVATE}),{kind:'failure',code:'INSPECT_API'});
 assert.deepEqual(cookInspectionFailure(Error(PRIVATE)),{kind:'failure',code:'INSPECT_API'});
 assert.doesNotMatch(JSON.stringify(cookInspectionFailure(error)),new RegExp(PRIVATE));
});

test('ninety-second deadline and fifty-frame cap cannot be overridden by caller options',async()=>{
 const timed=fixture({autoClose:false,onSocket:(_socket,timers)=>queueMicrotask(()=>timers[0].callback())});
 assert.equal((await timed.run('tail')).stopReason,'duration');assert.equal(timed.sockets[0].closed,true);
 const capped=fixture({autoClose:false,onSocket:socket=>{for(let index=0;index<70;index++)socket.message(JSON.stringify(trace()));}});
 const result=await capped.run('tail');assert.equal(result.stopReason,'events');assert.equal(result.received,50);assert.equal(result.emitted,50);assert.equal(capped.calls.at(-1).options.method,'DELETE');
 assert.deepEqual(COOK_INSPECT_LIMITS,{durationMs:90000,eventBytes:1048576,events:50});assert.equal(Object.isFrozen(COOK_INSPECT_LIMITS),true);
});

test('oversized UTF-8 and binary frames close immediately, while malformed bounded events expose nothing',async()=>{
 for(const data of ['é'.repeat(524289),new ArrayBuffer(COOK_INSPECT_LIMITS.eventBytes+1)]){
  const h=fixture({autoClose:false,onSocket:socket=>socket.message(data)});
  const result=await h.run('tail');assert.equal(result.stopReason,'oversize');assert.equal(result.emitted,0);assert.equal(h.calls.at(-1).options.method,'DELETE');
 }
 const h=fixture({onSocket:socket=>{socket.message(PRIVATE);socket.message(new TextEncoder().encode(JSON.stringify(trace())).buffer);}});
 const result=await h.run('tail');assert.equal(result.received,2);assert.equal(result.emitted,1);assert.doesNotMatch(JSON.stringify(h.emitted),new RegExp(PRIVATE));
});


test('production Node crypto readiness uses fixed flags/date booleans and never exposes arbitrary config',async()=>{
 for(const [flags,date,enabled,ready]of [[[], '2026-10-01',true,true],[[], '2026-08-03',false,false],[['no_nodejs_compat'], '2026-10-01',false,false],[['nodejs_compat'],'2024-01-01',true,false],[['nodejs_compat'],'2026-10-01',true,true],[['nodejs_compat','no_nodejs_compat_v2'],'2026-10-01',true,false],[['nodejs_compat',PRIVATE],PRIVATE,true,false]]){
  const h=fixture();h.project.deployment_configs.production.compatibility_flags=flags;h.project.deployment_configs.production.compatibility_date=date;await h.run('probe');
  const value=h.emitted.find(row=>row.kind==='configuration');assert.equal(value.configuration.nodeCompatibilityEnabled,enabled);assert.equal(value.configuration.nodeCryptoCompatible,ready);assert.equal(value.configuration.nodeCompatibilityExplicit,flags.includes('nodejs_compat'));assert.equal(value.configuration.compatibilityDate,date===PRIVATE?null:date);assert.doesNotMatch(JSON.stringify(h.emitted),new RegExp(PRIVATE));
 }
});


test('public Apple startup probe sends no account or proof and retains only fixed readiness metadata',async()=>{
 let request;const perform=async(address,options)=>{request={address,options};return Response.json({ready:false,reference:'BB_BETA_APPLE_MODULE_GLOBAL_CONTEXT',error:PRIVATE,proof:PRIVATE},{status:503});};
 const result=await inspectAppleVerifierHealth(perform);assert.deepEqual(result,{kind:'apple_verifier',host:'apex',status:503,ready:false,reference:'BB_BETA_APPLE_MODULE_GLOBAL_CONTEXT'});assert.equal(request.address,'https://basketboss.co.uk/api/apple/verifier-health');assert.equal(request.options.headers.Authorization,undefined);assert.equal(request.options.body,undefined);assert.equal(JSON.stringify(result).includes(PRIVATE),false);
 const healthy=await inspectAppleVerifierHealth(async()=>Response.json({ready:true,private:PRIVATE}));assert.equal(healthy.ready,true);assert.equal(healthy.reference,null);
 const hostile=await inspectAppleVerifierHealth(async()=>Response.json({ready:false,reference:'BB_BETA_APPLE_MODULE_UNKNOWN '+PRIVATE}));assert.equal(hostile.reference,null);
});


test('Apple startup probe preserves extended fixed module failure categories',async()=>{
 for(const cause of['DYNAMIC_IMPORT','UNDEFINED_PROTOTYPE','MISSING_GLOBAL','JSON_IMPORT','TYPE_ERROR']){const reference='BB_BETA_APPLE_MODULE_'+cause;const value=await inspectAppleVerifierHealth(async()=>Response.json({ready:false,reference},{status:503}));assert.equal(value.reference,reference);}
});

test('standalone CLI waits for tail cleanup, flushes output and exits despite a lingering socket handle',()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'bb-inspect-cli-'));
 const preload=path.join(directory,'fixture.mjs'),script=fileURLToPath(new URL('../scripts/inspect-cook-service.mjs',import.meta.url));
 const project={name:'basketboss-site',production_branch:'main',domains:['basketboss.co.uk'],canonical_deployment:{id:DEPLOYMENT,environment:'production',latest_stage:{name:'deploy',status:'success'},deployment_trigger:{metadata:{commit_hash:COMMIT}}},deployment_configs:{production:{}}};
 fs.writeFileSync(preload,`
  import fs from 'node:fs';
  const project=${JSON.stringify(project)};
  globalThis.fetch=async(address,options)=>{
   const url=new URL(address);
   if(url.hostname==='api.cloudflare.com'){
    if(options.method==='GET')return Response.json({success:true,result:project});
    if(options.method==='POST'&&url.pathname.endsWith('/tails'))return Response.json({success:true,result:{id:${JSON.stringify(TAIL)},url:'wss://tail.developers.workers.dev/synthetic'}});
    if(options.method==='DELETE'){
     fs.writeFileSync(process.env.BB_INSPECT_CLI_RECORD,'started');
     await new Promise(resolve=>setTimeout(resolve,50));
     const failed=process.env.BB_INSPECT_CLI_FAIL==='true';
     fs.writeFileSync(process.env.BB_INSPECT_CLI_RECORD,failed?'failed':'finished');
     process.stderr.write('synthetic cleanup finished\\n');
     return Response.json({success:!failed,result:null,errors:failed?[{code:10000,message:${JSON.stringify(PRIVATE)}}]:[]},{status:failed?403:200});
    }
    throw Error('Unexpected synthetic API operation');
   }
   if(!['basketboss.co.uk','www.basketboss.co.uk'].includes(url.hostname))throw Error('External request forbidden');
   const headers={'Access-Control-Allow-Origin':'capacitor://localhost','Access-Control-Allow-Methods':'GET, POST','Access-Control-Allow-Headers':'Authorization, Content-Type'};
   return options.method==='OPTIONS'?new Response(null,{status:204,headers}):Response.json({code:'BB_COOK_AUTH_REQUIRED'},{status:401,headers});
  };
  globalThis.WebSocket=class extends EventTarget{
   constructor(){super();this.lingering=setInterval(()=>{},50);queueMicrotask(()=>{this.dispatchEvent(new Event('open'));setTimeout(()=>this.dispatchEvent(new Event('close')),5);});}
   send(){} close(){}
  };
 `);
 try{
  for(const failed of [false,true]){
   const record=path.join(directory,failed?'failed.txt':'ok.txt');
   const child=spawnSync(process.execPath,['--import',preload,script,'--tail'],{encoding:'utf8',timeout:3000,maxBuffer:1024*1024,env:{...ENV,BB_INSPECT_CLI_RECORD:record,BB_INSPECT_CLI_FAIL:String(failed)}});
   assert.equal(child.error,undefined,'CLI must exit without the test timeout killing it');
   assert.equal(child.signal,null);assert.equal(child.status,failed?1:0);
   assert.equal(fs.readFileSync(record,'utf8'),failed?'failed':'finished','tail deletion must settle before process exit');
   const lines=child.stdout.trim().split('\n').map(line=>JSON.parse(line));
   if(failed)assert.deepEqual(lines.at(-1),{kind:'failure',code:'INSPECT_TAIL_CLEANUP',operation:'tail_delete',status:403,cloudflareCodes:[10000]});
   else assert.deepEqual(lines.at(-1),{kind:'complete',mode:'tail',matchingSha:true,received:0,emitted:0,stopReason:'closed'});
   assert.match(child.stderr,/synthetic cleanup finished\n$/,'stderr must be flushed as well as the final JSON');
   assert.doesNotMatch(child.stdout+child.stderr,new RegExp(PRIVATE));
  }
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});
