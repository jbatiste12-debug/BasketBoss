import test from 'node:test';
import assert from 'node:assert/strict';
import {validateGeminiResult} from '../functions/api/bb173/[action].js';
import {logMealDiagnostic} from '../bb-server-lib/bb-meal-service-error.js';

const input=()=>({ingredients:['Rice','Carrots'],mode:'only_have',servings:4});
const recipe=()=>({title:'Rice and carrots',summary:'A simple family dinner.',servings:4,prepMinutes:5,cookMinutes:20,
 ingredients:[{name:'Rice',quantity:'250 g',fromHome:true},{name:'Carrots',quantity:'200 g',fromHome:true}],
 steps:['Cook the rice and carrots thoroughly.'],extraIngredients:[],allergens:[],safetyNotes:['Review the ingredients and cooking safety.']});
const privateMarker='PRIVATE_RECIPE_INPUT_MUST_NOT_REACH_DIAGNOSTICS';
const stages=['validation_structure','validation_servings','validation_timing','validation_method',
 'validation_dietary','validation_extras_limit','validation_ownership','validation_extras_consistency'];

test('rejected meals emit one fixed reason without recipe/input data or mutations',()=>{
 const cases=[
  ['validation_structure',value=>{value.title='';}],
  ['validation_servings',value=>{value.servings=2;}],
  ['validation_timing',value=>{value.cookMinutes=0;}],
  ['validation_method',value=>{value.steps=['Method'];}],
  ['validation_dietary',(value,request)=>{request.dietaryPreferences=['vegan'];value.ingredients[0].name='Milk';request.ingredients[0]='Milk';}],
  ['validation_extras_limit',value=>{value.ingredients.push({name:'Salt',quantity:'1 pinch',fromHome:false});value.extraIngredients=['Salt'];}],
  ['validation_ownership',value=>{value.ingredients[0].name='Chicken stock';}],
  ['validation_extras_consistency',(value,request)=>{request.mode='up_to_two';value.ingredients.push({name:'Salt',quantity:'1 pinch',fromHome:false});}]
 ];
 for(const [expected,change]of cases){
  const value=recipe(),request=input(),observed=[];value.summary=privateMarker;change(value,request);
  const before=JSON.stringify({value,request});
  assert.equal(validateGeminiResult('generate',value,request,(...args)=>observed.push(args)),false,expected);
  assert.deepEqual(observed,[[expected]],'only one fixed primitive is passed to the observer');
  assert.doesNotMatch(JSON.stringify(observed),new RegExp(privateMarker));
  assert.equal(JSON.stringify({value,request}),before,'validation does not rewrite data');
 }
});

test('accepted recipes and scan results do not invoke a rejection observer',()=>{
 const observer=()=>assert.fail('an accepted meal or scan must not be reported as a meal rejection');
 assert.equal(validateGeminiResult('generate',recipe(),input(),observer),true);
 assert.equal(validateGeminiResult('scan',{items:[]},{},observer),true);
 assert.equal(validateGeminiResult('scan',null,{},observer),false);
});

test('failing diagnostic observers cannot change rejection or escape asynchronously',async()=>{
 const value={...recipe(),cookMinutes:0};
 const observers=[()=>{throw Error(privateMarker);},()=>Promise.reject(Error(privateMarker)),
  ()=>Object.defineProperty({},'then',{get(){throw Error(privateMarker);}}),null,{},privateMarker];
 for(const observer of observers)assert.equal(validateGeminiResult('generate',value,input(),observer),false);
 await new Promise(resolve=>setImmediate(resolve));
});

test('existing zero-cook, serving, ingredient-identity and extra rules remain enforced',()=>{
 const salad={...recipe(),title:'Tomato salad',ingredients:[{name:'Tomatoes',quantity:'400 g',fromHome:true}],cookMinutes:0};
 const request={...input(),ingredients:['Tomatoes']};
 assert.equal(validateGeminiResult('generate',salad,request),false,'this proposal does not permit a previously rejected zero-cook meal');
 assert.equal(validateGeminiResult('generate',{...salad,cookMinutes:1},request),true);
 assert.equal(validateGeminiResult('generate',{...recipe(),servings:2},input()),false);
 const changedIdentity=recipe();changedIdentity.ingredients[0].name='Chicken';
 assert.equal(validateGeminiResult('generate',changedIdentity,{...input(),ingredients:['Chicken stock','Carrots']}),false);
 const extra=recipe();extra.ingredients.push({name:'Salt',quantity:'1 pinch',fromHome:false});extra.extraIngredients=['Salt'];
 assert.equal(validateGeminiResult('generate',extra,input()),false);
 assert.equal(validateGeminiResult('generate',extra,{...input(),mode:'up_to_two'}),true);
});

test('only the fixed validation stages enter the existing redacted diagnostic format',()=>{
 const previous=console.warn,logged=[];console.warn=(...args)=>logged.push(args.join(' '));
 try{
  for(const stage of stages)assert.equal(logMealDiagnostic(stage,'BB_MEAL_RESPONSE_INVALID',502),true);
  for(const stage of ['validation_'+privateMarker,{},Error(privateMarker),privateMarker])
   assert.equal(logMealDiagnostic(stage,'BB_MEAL_RESPONSE_INVALID',502),false);
  assert.deepEqual(logged,stages.map(stage=>'BB_MEAL_DIAGNOSTIC '+JSON.stringify({stage,code:'BB_MEAL_RESPONSE_INVALID',status:502})));
  assert.doesNotMatch(JSON.stringify(logged),new RegExp(privateMarker));
 }finally{console.warn=previous;}
});
