import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../assessment-preview/model.js';
import {evaluateBlocker,evaluateDependencies,evaluateGate,requirementForGate,evidenceSignature,assessmentSignature,assessProjectGate as assess} from './engine.mjs';

const data=JSON.parse(fs.readFileSync(new URL('../data/stage-gate-readiness.json',import.meta.url)));
const publishedExplorer=new URL('../published/data/explorer-data.json',import.meta.url);
const publishedGuidance=new URL('../published/data/stage-gate-guidance.json',import.meta.url);
const explorer=JSON.parse(fs.readFileSync(fs.existsSync(publishedExplorer)?publishedExplorer:new URL('../data/explorer-data.json',import.meta.url)));
const guidance=JSON.parse(fs.readFileSync(fs.existsSync(publishedGuidance)?publishedGuidance:new URL('../data/stage-gate-guidance.json',import.meta.url)));
const sources={explorer,guidance};
const assessProjectGate=(d,a,g,r={})=>assess(d,a,g,r,sources);
const projectQuestions=data.requirements.map(q=>({questionId:q.questionId,blockerId:q.blockerId}));
const gate='G2', assessmentId='demo-assessment';
function fixture(){
 const assessment={assessment_id:assessmentId,assessment_type:'project',mode:'expert',questionnaire_version:data.projectQuestionnaireVersion,
   catalog_version:data.compatibleCatalogueVersions[0],answers:projectQuestions.map(q=>({question_id:q.questionId,blocker_ids:[q.blockerId],maturity_level:3,response_state:'rated'}))};
 const ctx={assessmentId,assessmentRevision:assessmentSignature(assessment),gateId:gate,methodologyRevision:data.methodology.revision};
 const record={evidenceRecords:[],evidenceSetReviews:{},dependencyReviews:{},actionReviews:{},exceptions:{}};
 for(const q of projectQuestions){
  const req=requirementForGate(data.requirements,q.blockerId,gate); if(!req) continue;
  const e={id:`e-${q.blockerId}`,assessmentId,blockerId:q.blockerId,title:'Demo',reference:'demo:record',description:'Synthetic',maturityLevelSupported:3,status:'Accepted',reviewer:'Reviewer',reviewDate:'2026-12-04'};
  record.evidenceRecords.push(e);
  record.evidenceSetReviews[q.blockerId]={status:'Accepted',sufficient:true,reviewer:'Reviewer',reviewDate:'2026-12-04',assessmentId,assessmentRevision:ctx.assessmentRevision,blockerId:q.blockerId,observed:3,requiredLevel:req.level,criteriaVersion:data.projectQuestionnaireVersion,methodologyRevision:data.methodology.revision,evidenceSignature:evidenceSignature([e])};
 }
 for(const e of explorer.blockerDependencies) record.dependencyReviews[e.id]={...ctx,status:'satisfied',blocking:true};
 const gd=guidance.stageGates.find(x=>x.gate_id===gate);
 for(let i=1;i<=3;i++) record.actionReviews[gd[`action_${i}_id`]]={...ctx,state:'met'};
 return {assessment,record,ctx};
}
function answer(assessment,blockerId){return assessment.answers.find(x=>x.blocker_ids[0]===blockerId);}
function rebind(f){const rev=assessmentSignature(f.assessment);f.ctx.assessmentRevision=rev;for(const group of [f.record.evidenceSetReviews,f.record.dependencyReviews,f.record.actionReviews]) for(const r of Object.values(group)) r.assessmentRevision=rev;}
function exception(id,f){return {...f.ctx,issueId:id,accepted:true,decisionMaker:'Manager',date:'2026-12-04',rationale:'Documented exception'};}

test('blocker states distinguish zero, missing, not required and N/A',()=>{
 const required={level:2};
 assert.deepEqual(evaluateBlocker({required,observed:0,evidence:'Accepted'}),{status:'Insufficiently mitigated',gap:2});
 assert.equal(evaluateBlocker({required,observed:2,evidence:'Accepted'}).status,'Mitigated');
 assert.equal(evaluateBlocker({required,observed:2,evidence:'Rejected'}).status,'Pending verification');
 assert.equal(evaluateBlocker({required,observed:null}).status,'Not assessed');
 assert.equal(evaluateBlocker({required,applicable:false,naReason:'Out of scope'}).status,'Not applicable');
 assert.equal(evaluateBlocker({required,applicable:false}).status,'Not assessed');
 assert.equal(evaluateBlocker({required:null}).status,'Not required for gate');
});
test('carry-forward does not invent source mappings and can end at a later explicit rule',()=>{
 const r=[{blockerId:1,stageGateId:'G1',level:2,mandatory:true,carryForward:true}, {blockerId:1,stageGateId:'G3',level:1,mandatory:false,carryForward:false}];
 assert.equal(requirementForGate(r,1,'G0'),null);
 assert.equal(requirementForGate(r,1,'G2').carriedFrom,'G1');
 assert.equal(requirementForGate(r,1,'G3').level,1);
 assert.equal(requirementForGate(r,1,'G4'),null);
});
test('fully reviewed demonstration gate is ready and does not create formal approval',()=>{
 const {assessment,record}=fixture();const result=assessProjectGate(data,assessment,gate,record);
 assert.equal(result.readiness,'Ready');assert.equal(result.additionalActions.length,3);assert.equal(result.formalDecision,undefined);
 assert.equal(result.blockers.find(b=>b.blockerId===1024).mitigationStatus,'Mitigated');
});
test('accepted item alone is not enough; changing evidence, score, criteria or methodology invalidates set review',()=>{
 for(const mutate of [
  ({record})=>delete record.evidenceSetReviews[1024],
  ({record})=>record.evidenceRecords.find(x=>x.blockerId===1024).reference='demo:changed',
  ({assessment})=>answer(assessment,1024).maturity_level=2,
  ({record})=>record.evidenceSetReviews[1024].criteriaVersion='stale',
  ({record})=>record.evidenceSetReviews[1024].methodologyRevision='stale',
 ]){
  const f=fixture();mutate(f);let r=assessProjectGate(data,f.assessment,gate,f.record);
  assert.equal(r.blockers.find(b=>b.blockerId===1024).mitigationStatus,'Pending verification');
  assert.equal(r.readiness,'Insufficient information');
 }
});
test('known failure takes precedence over missing evidence and missing gate action',()=>{
 const f=fixture();answer(f.assessment,1024).maturity_level=0;delete f.record.actionReviews['G2-A1'];
 let r=assessProjectGate(data,f.assessment,gate,f.record);
 assert.equal(r.readiness,'Not ready');assert.equal(r.blockers.find(b=>b.blockerId===1024).gap,2);
});
test('not assessed and not applicable require explicit issue-specific exception',()=>{
 const f=fixture(); const a=answer(f.assessment,1024);a.maturity_level=null;a.response_state='not_applicable';a.not_applicable_reason='Outside documented scope';
 rebind(f);
 assert.equal(assessProjectGate(data,f.assessment,gate,f.record).readiness,'Insufficient information');
 f.record.exceptions['blocker:1024']=exception('blocker:1024',f);
 assert.equal(assessProjectGate(data,f.assessment,gate,f.record).readiness,'Conditionally ready');
 f.record.exceptions['blocker:1024'].gateId='G1';
 assert.equal(assessProjectGate(data,f.assessment,gate,f.record).readiness,'Insufficient information');
});
test('dependency failures, formal exceptions and unassessed cycles are handled directly',()=>{
 const f=fixture();const edge=explorer.blockerDependencies.find(e=>e.blockerId===1024);const key=`dependency:${edge.id}`;
 f.record.dependencyReviews[edge.id].status='outstanding';
 assert.equal(assessProjectGate(data,f.assessment,gate,f.record).readiness,'Not ready');
 f.record.exceptions[key]=exception(key,f);
 assert.equal(assessProjectGate(data,f.assessment,gate,f.record).readiness,'Conditionally ready');
 delete f.record.exceptions[key];delete f.record.dependencyReviews[edge.id];
 assert.equal(assessProjectGate(data,f.assessment,gate,f.record).readiness,'Insufficient information');
 assert.equal(evaluateDependencies([{id:'ab'},{id:'ba'}],{ab:{status:'satisfied'},ba:{status:'not_assessed'}}),'Dependencies not assessed');
 assert.equal(evaluateDependencies([{id:'ab'}],{ab:{status:'exception_accepted'}}),'Dependencies not assessed');
});
test('a dependency explicitly classified as blocking prevents progression even for a nonmandatory blocker',()=>{
 const f=fixture();
 const optional=data.requirements.find(r=>!r.mandatory && requirementForGate(data.requirements,r.blockerId,gate) && explorer.blockerDependencies.some(e=>e.blockerId===r.blockerId));
 assert.ok(optional);
 const edge=explorer.blockerDependencies.find(e=>e.blockerId===optional.blockerId);
 f.record.dependencyReviews[edge.id].status='outstanding';
 assert.equal(assessProjectGate(data,f.assessment,gate,f.record).readiness,'Not ready');
 f.record.dependencyReviews[edge.id].blocking=false;
 assert.equal(assessProjectGate(data,f.assessment,gate,f.record).readiness,'Ready');
});
test('requirements change result and old evidence review cannot be reused',()=>{
 const f=fixture(), changed=structuredClone(data);changed.requirements.find(x=>x.blockerId===1024).level=4;changed.methodology.revision='new-revision';
 const r=assessProjectGate(changed,f.assessment,gate,f.record);
 assert.equal(r.blockers.find(b=>b.blockerId===1024).mitigationStatus,'Insufficiently mitigated');assert.equal(r.readiness,'Not ready');
});
test('changing another answer with the same assessment UUID invalidates previous decisions',()=>{
 const f=fixture();answer(f.assessment,1043).evidence='New source note';
 const result=assessProjectGate(data,f.assessment,gate,f.record);
 assert.equal(result.blockers.find(b=>b.blockerId===1024).evidenceStatus,'Review required');
 assert.equal(result.readiness,'Insufficient information');
});
test('JSON round trip works; incompatible project and aggregated mappings are rejected',()=>{
 const f=fixture();const round=JSON.parse(JSON.stringify(f));
 assert.equal(assessProjectGate(data,round.assessment,gate,round.record).readiness,'Ready');
 round.assessment.mode='quick';assert.throws(()=>assessProjectGate(data,round.assessment,gate,round.record),/compatible/);
 round.assessment.mode='expert';round.assessment.answers[0].blocker_ids.push(9999);assert.throws(()=>assessProjectGate(data,round.assessment,gate,round.record),/mapping/);
});
test('consumes an actual Expert Project JSON export from the assessment model',()=>{
 const published=new URL('../published/data/explorer_catalog.json',import.meta.url);
 const catalog=JSON.parse(fs.readFileSync(fs.existsSync(published)?published:new URL('../data/explorer_catalog.json',import.meta.url)));
 const api=globalThis.AssessmentPreview;
 const q=catalog.questionnaires.find(x=>x.assessment_type==='project' && x.mode==='expert');
 const state=api.create(catalog,q,'actual-export-uuid','2026-12-04T12:00:00.000Z');
 state.answers[q.questions[0].question_id].score=2;
 const exported=api.exportAnswers(catalog,state,'2026-12-04T12:01:00.000Z');
 const result=assessProjectGate(data,JSON.parse(JSON.stringify(exported)),'G2',{});
 assert.equal(result.assessmentId,'actual-export-uuid');
 assert.equal(result.readiness,'Insufficient information');
 assert.equal(result.blockers.find(b=>b.questionId===q.questions[0].question_id).observed,2);
});
test('gate precedence and exception trail',()=>{
 assert.equal(evaluateGate([{id:'a',mandatory:true,state:'failed'},{id:'b',mandatory:true,state:'unknown'}]),'Not ready');
 assert.equal(evaluateGate([]),'Insufficient information');
 assert.equal(evaluateGate([{id:'a',mandatory:true,state:'failed',exception:{issueId:'a',accepted:true}}]),'Not ready');
});
