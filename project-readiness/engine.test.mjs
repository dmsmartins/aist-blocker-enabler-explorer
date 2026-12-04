import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evidenceStatus,evaluateBlocker,evaluateDependencies,evaluateGate} from './engine.mjs';

const required={level:2};
const binding={assessmentId:'assessment-1',blockerId:1024,observed:2,criteriaVersion:'v1',evidenceRevision:'r1'};
const review={...binding,status:'Accepted',sufficient:true,reviewer:'Reviewer',reviewDate:'2026-12-04'};
test('maturity and evidence states preserve missing values and valid zero',()=>{
  assert.equal(evaluateBlocker({required,observed:2,evidence:'Accepted'}).status,'Mitigated');
  assert.equal(evaluateBlocker({required,observed:2,evidence:'Pending review'}).status,'Pending verification');
  assert.deepEqual(evaluateBlocker({required,observed:0,evidence:'Accepted'}),{status:'Insufficiently mitigated',gap:2});
  assert.equal(evaluateBlocker({required,observed:null}).status,'Not assessed');
  assert.equal(evaluateBlocker({required,applicable:false,naReason:'Out of scope'}).status,'Not applicable');
  assert.equal(evaluateBlocker({required,applicable:false}).status,'Not assessed');
  assert.equal(evaluateBlocker({required:null}).status,'Not required for gate');
});
test('a set review must be bound to the current maturity, criteria and evidence revision',()=>{
  assert.equal(evidenceStatus({...binding,review}),'Accepted');
  assert.equal(evidenceStatus({...binding,observed:3,review}),'Review required');
  assert.equal(evidenceStatus({...binding,evidenceRevision:'r2',review}),'Review required');
  assert.equal(evidenceStatus({...binding,criteriaVersion:'v2',review}),'Review required');
  assert.equal(evidenceStatus({...binding,review:{...review,sufficient:false}}),'Review required');
});
test('direct dependencies do not recursively propagate through cycles',()=>{
  const cyclic=[{id:'a-b'},{id:'b-a'}];
  assert.equal(evaluateDependencies(cyclic,{'a-b':{status:'outstanding'},'b-a':{status:'satisfied'}}),'Outstanding dependencies');
  assert.equal(evaluateDependencies(cyclic,{'a-b':{status:'satisfied'}}),'Dependencies not assessed');
  assert.equal(evaluateDependencies([],{}),'No relevant dependencies');
});
test('gate precedence and accepted exceptions are explicit',()=>{
  const e={issueId:'x',accepted:true,decisionMaker:'A',date:'2026-12-04',rationale:'Limited scope'};
  assert.equal(evaluateGate([{id:'x',mandatory:true,state:'met'}]),'Ready');
  assert.equal(evaluateGate([{id:'x',mandatory:true,state:'failed'},{id:'y',mandatory:true,state:'unknown'}]),'Not ready');
  assert.equal(evaluateGate([{id:'x',mandatory:true,state:'failed',exception:e}]),'Conditionally ready');
  assert.equal(evaluateGate([{id:'x',mandatory:true,state:'failed',exception:e},{id:'y',mandatory:true,state:'unknown'}]),'Insufficient information');
  assert.equal(evaluateGate([{id:'x',mandatory:true,state:'failed',exception:{...e,rationale:''}}]),'Not ready');
  assert.equal(evaluateGate([]),'Insufficient information');
});

