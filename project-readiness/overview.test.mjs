import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planNextSteps} from './overview.mjs';

const explorer={blockers:[{id:1,title:'Ownership',code:'B1'},{id:2,title:'Data',code:'B2'}],blockerDependencies:[{id:7,blockerId:1},{id:8,blockerId:2}]};
const issue=(id,state,exception)=>({id,mandatory:true,state,exception});
const base=()=>({blockers:[{blockerId:1,mitigationStatus:'Pending verification'},{blockerId:2,mitigationStatus:'Not assessed'}],additionalActions:[{id:'G2-A1',text:'Verify design'}],issues:[]});

test('missing assessment does not fabricate readiness',()=>{
  assert.deepEqual(planNextSteps(null,explorer).items,[]);
});
test('failed dependency is prioritised and grouped with its blocker',()=>{
  const r=base();r.issues=[issue('blocker:1','unknown'),issue('dependency:7','failed'),issue('blocker:2','unknown')];
  const p=planNextSteps(r,explorer);
  assert.equal(p.items.length,2);
  assert.equal(p.items[0].prompt,'Review blocking dependency');
  assert.equal(p.items[0].section,'dependencies');
  assert.equal(p.failed,1);assert.equal(p.unknown,2);
});
test('maturity failure, evidence and unassessed data have different next steps',()=>{
  let r=base();r.issues=[issue('blocker:1','failed'),issue('blocker:2','unknown')];
  let p=planNextSteps(r,explorer);assert.equal(p.items[0].prompt,'Improve maturity');
  r=base();r.issues=[issue('blocker:1','unknown')];p=planNextSteps(r,explorer);
  assert.equal(p.items[0].prompt,'Validate evidence');assert.equal(p.items[0].section,'evidence');
  r=base();r.issues=[issue('blocker:2','unknown')];p=planNextSteps(r,explorer);
  assert.equal(p.items[0].prompt,'Complete assessment');
});
test('exceptions are counted and not presented as unresolved',()=>{
  const r=base();r.issues=[issue('blocker:1','failed',{accepted:true}),issue('action:G2-A1','unknown')];
  const p=planNextSteps(r,explorer);assert.equal(p.exceptions,1);assert.equal(p.items.length,1);assert.equal(p.items[0].kind,'action');
});
test('more than five items remain available rather than silently discarded',()=>{
  const r=base();r.issues=Array.from({length:8},(_,i)=>issue('action:G'+i,'unknown'));
  r.additionalActions=Array.from({length:8},(_,i)=>({id:'G'+i,text:'Gate task '+i}));
  const p=planNextSteps(r,explorer);assert.equal(p.visible.length,5);assert.equal(p.hidden.length,3);assert.equal(p.items.length,8);
});
test('not applicable mandatory requirement remains visible for an exception',()=>{
 const r=base();r.blockers[0].mitigationStatus='Not applicable';r.issues=[issue('blocker:1','unknown')];
 const p=planNextSteps(r,explorer);assert.equal(p.items[0].prompt,'Review applicability');assert.equal(p.items[0].section,'exception');
});
