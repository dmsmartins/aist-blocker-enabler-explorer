import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../assessment-preview/model.js';
import {newProject,attachAssessment,currentSnapshot,editRecord,exportProject,importProject} from './project-model.mjs';
const read=p=>JSON.parse(fs.readFileSync(new URL(p,import.meta.url)));
const data=read('../data/stage-gate-readiness.json'),catalog=read('../data/explorer_catalog.json');
const sources={explorer:read('../data/explorer-data.json'),guidance:read('../data/stage-gate-guidance.json')};
const now='2026-12-04T12:00:00.000Z';
function assessment(){const q=catalog.questionnaires.find(q=>q.assessment_type==='project'&&q.mode==='expert');return AssessmentPreview.exportAnswers(catalog,AssessmentPreview.create(catalog,q,'a-1',now),now);}
function project(){return newProject({name:'Test',companyName:'Fictional',type:'AI',currentGate:'G2'},'p-1',now);}
test('requires project identity and validates assessment type before attaching',()=>{
 assert.throws(()=>newProject({name:'',companyName:'C',type:'AI',currentGate:'G0'},'p',now));
 const p=project(),a=assessment();a.mode='quick';assert.throws(()=>attachAssessment(p,a,'s-1',now,data,sources));assert.equal(p.assessments.length,0);
});
test('keeps distinct revisions under the same assessment UUID and does not duplicate identical snapshots',()=>{
 const p=project(),a=assessment();assert.equal(attachAssessment(p,a,'s-1',now,data,sources).created,true);
 assert.equal(attachAssessment(p,a,'unused',now,data,sources).created,false);
 a.answers[0].maturity_level=2;a.answers[0].response_state='rated';
 assert.equal(attachAssessment(p,a,'s-2',now,data,sources).created,true);
 assert.equal(p.assessments.length,2);assert.equal(currentSnapshot(p).id,'s-2');
 assert.equal(p.assessments[0].assessment.answers[0].maturity_level,null);
});
test('project export/import retains reviews and copies an existing project without overwriting it',()=>{
 const p=project(),a=assessment();attachAssessment(p,a,'s-1',now,data,sources);const r=editRecord(currentSnapshot(p),'G2');
 r.evidenceRecords.push({id:'e1',projectId:'p-1',assessmentId:'a-1',blockerId:a.answers[0].blocker_ids[0],title:'Reference',reference:'internal:1',status:'Pending review',maturityLevelSupported:2});
 p.gateDecisions.push({id:'d1',gateId:'G2',decision:'Deferred'});
 const json=JSON.parse(JSON.stringify(exportProject(p)));const imported=importProject(json,new Set(['p-1']),'p-2',now,data,sources);
 assert.equal(imported.copied,true);assert.equal(imported.project.id,'p-2');assert.equal(p.id,'p-1');
 assert.equal(imported.project.assessments[0].recordsByGate.G2.evidenceRecords[0].projectId,'p-2');assert.equal(imported.project.gateDecisions.length,1);
});
test('rejects a tampered snapshot and leaves the original unchanged',()=>{
 const p=project();attachAssessment(p,assessment(),'s-1',now,data,sources);const json=exportProject(p);json.project.assessments[0].assessment.answers[0].maturity_level=4;
 assert.throws(()=>importProject(json,new Set(),'p-2',now,data,sources),/snapshot/);assert.equal(p.assessments[0].assessment.answers[0].maturity_level,null);
});
