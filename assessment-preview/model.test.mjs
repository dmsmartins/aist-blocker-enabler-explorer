import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import './model.js';
const M=globalThis.AssessmentPreview;
const c=JSON.parse(readFileSync(new URL('../data/explorer_catalog.json',import.meta.url)));
const q=c.questionnaires.find(q=>q.assessment_type==='company'&&q.mode==='quick');
const session=()=>M.create(c,q,'test','2026-10-19T12:00:00Z');
function answer(s,index,score,weight=1){Object.assign(s.answers[q.questions[index].question_id],{score,applicability:'applicable',evidence:'Recorded evidence',effective_weight:weight});}
test('catalogue validates all four sets and rejects invalid IDs and duplicated pairs',()=>{
  assert.equal(M.validate(c),c);
  for(const mutate of [x=>x.blockers[1].blocker_id=x.blockers[0].blocker_id,x=>x.question_blocker[0].blocker_id=99999,x=>x.questionnaires[0].questions[0].blocker_ids.push(1114),x=>x.blocker_dependencies[0].depends_on_blocker_id=99999,x=>x.questionnaires[0].questions[0].rubric_3='']){const bad=structuredClone(c);mutate(bad);assert.throws(()=>M.validate(bad));}
});
test('blank, unsupported and fractional responses never enter scoring',()=>{const s=session();assert.equal(M.report(c,s).maturity_percent,null);answer(s,0,4);s.answers[q.questions[0].question_id].evidence='  ';assert.equal(M.report(c,s).denominator,0);answer(s,0,1.5);assert.equal(M.report(c,s).counts.invalid,1);assert.equal(M.report(c,s).maturity_percent,null);});
test('zero with evidence and weight two scores zero with denominator eight',()=>{const s=session();answer(s,0,0,2);const r=M.report(c,s);assert.equal(r.numerator,0);assert.equal(r.denominator,8);assert.equal(r.maturity_percent,0);});
test('weighted 4 x 2 plus 2 x 1 is 83.333 percent',()=>{const s=session();answer(s,0,4,2);answer(s,1,2,1);assert.ok(Math.abs(M.report(c,s).maturity_percent-83.33333333333333)<1e-9);});
test('invalid weights rejected during import, never silently scored',()=>{for(const weight of [-1,NaN,Infinity,'1']){const s=session();answer(s,0,4,weight);assert.throws(()=>M.validateAssessment(c,s));assert.equal(M.report(c,s).denominator,0);}});
test('N/A requires reason and confirmation of every Quick blocker',()=>{const s=session(),a=s.answers[q.questions[0].question_id];a.applicability='not_applicable';assert.equal(M.report(c,s).counts.na_reason_missing,1);a.na_reason='Outside the named units';assert.equal(M.report(c,s).counts.na_reason_missing,1);a.all_blockers_not_applicable=true;assert.equal(M.report(c,s).counts.not_applicable,1);assert.equal(M.report(c,s).completion,1/q.questions.length);});
test('zero weights count toward completion and gaps without a score or closure',()=>{const s=session();answer(s,0,0,0);const r=M.report(c,s);assert.equal(r.maturity_percent,null);assert.equal(r.completion,1/q.questions.length);assert.ok(r.recommendations.length);assert.ok(r.recommendations.every(e=>e.priority===0));assert.ok(r.blockers.every(b=>b.operational_status==='not_reviewed'));});
test('Quick allocation sums to question weight and preserves individual origin',()=>{const s=session();answer(s,0,2);const bs=M.report(c,s).blockers.filter(b=>q.questions[0].blocker_ids.includes(b.blocker_id));assert.equal(bs.reduce((sum,b)=>sum+b.allocated_weight,0),1);assert.ok(bs.every(b=>b.score_origin==='quick_individual'&&b.score===2));});
test('shared enablers are unique and duplicated map lines do not inflate priority',()=>{const s=session();answer(s,0,1);answer(s,1,2);const before=M.report(c,s);assert.equal(new Set(before.recommendations.map(e=>e.enabler_id)).size,before.recommendations.length);const copy=structuredClone(c);copy.blocker_enabler_relationships.push({...copy.blocker_enabler_relationships.find(e=>e.blocker_id===1114),relationship_id:999});const after=M.report(copy,s);assert.deepEqual(after.recommendations.map(e=>e.priority),before.recommendations.map(e=>e.priority));});
test('no response is an evaluation action, not a presumed gap',()=>{const r=M.report(c,session());assert.equal(r.recommendations.length,0);assert.ok(r.groups.every(g=>g.percent===null&&g.partial));});
test('all N/A has completion without score and excludes coverage denominators',()=>{const s=session();for(const a of Object.values(s.answers))Object.assign(a,{applicability:'not_applicable',na_reason:'Entire evaluation outside scope',all_blockers_not_applicable:true});const r=M.report(c,s);assert.equal(r.completion,1);assert.equal(r.maturity_percent,null);assert.ok(r.groups.every(g=>g.applicable===0));});
test('independent Expert run has no copied answers and modified snapshots reject import',()=>{const expert=c.questionnaires.find(q=>q.assessment_type==='company'&&q.mode==='expert');const s=M.create(c,expert,'expert','2026-10-19T12:00:00Z');assert.ok(Object.values(s.answers).every(a=>a.score===null));M.validateAssessment(c,s);s.questionnaire_snapshot.questions[0].rubric_0='Changed';assert.throws(()=>M.validateAssessment(c,s));});
test('downloaded assessment restores exactly against its frozen catalogue',()=>{const s=session();answer(s,0,3);s.answers[q.questions[0].question_id].review_comment='Clarify criterion';const restored=JSON.parse(JSON.stringify({catalog:c,session:s}));M.validate(restored.catalog);M.validateAssessment(restored.catalog,restored.session);assert.deepEqual(M.report(restored.catalog,restored.session),M.report(c,s));});

test('answer export contains maturity responses and excludes question ratings',()=>{const s=session();answer(s,0,3);s.answers[q.questions[0].question_id].review_comment='Private feedback';s.answers[q.questions[1].question_id].response_state='dont_know';const x=M.exportAnswers(c,s,'2026-11-23');assert.equal(x.answers[0].maturity_level,3);assert.equal(x.answers[0].question,q.questions[0].text);assert.equal(x.answers[1].response_state,'dont_know');assert.ok(!JSON.stringify(x).includes('Private feedback'));assert.ok(!JSON.stringify(x).includes('relevance'));assert.equal(x.answers.length,q.questions.length);});
test('completion requires a response to every question',()=>{const s=session();s.scoring_basis='self_report_preview';assert.throws(()=>M.completeAssessment(s,M.report(c,s),'2026-11-23'));for(const a of Object.values(s.answers))Object.assign(a,{score:2,applicability:'applicable',response_state:'rated'});M.completeAssessment(s,M.report(c,s),'2026-11-23');assert.equal(s.completed_at,'2026-11-23');});

test('partial maturity JSON round-trip preserves zero, unknown, N/A, notes and current question',()=>{
  const s=session();s.scoring_basis='self_report_preview';s.assessment_name='Partial assessment';s.current_step=3;
  const [a,b,d,e]=q.questions.map(question=>s.answers[question.question_id]);
  Object.assign(a,{score:0,applicability:'applicable',response_state:'rated',evidence:'Partial evidence',review_comment:'Excluded feedback'});
  Object.assign(b,{response_state:'dont_know',evidence:'Need more information'});
  Object.assign(d,{applicability:'not_applicable',response_state:'not_applicable',na_reason:'Out of scope',all_blockers_not_applicable:true});
  e.evidence='Draft note before rating';
  const exported=JSON.parse(JSON.stringify(M.exportAnswers(c,s,'2026-12-02T09:00:00Z')));
  assert.ok(!JSON.stringify(exported).includes('Excluded feedback'));
  const restored=M.restoreAnswers(c,exported,'2026-12-02T10:00:00Z');
  assert.equal(restored.assessment_id,s.assessment_id);
  assert.equal(restored.current_step,3);
  assert.equal(restored.assessment_name,s.assessment_name);
  assert.equal(restored.completed_at,undefined);
  assert.deepEqual(M.exportAnswers(c,restored,'2026-12-02T09:00:00Z').answers,exported.answers);
  assert.equal(M.report(c,restored).maturity_percent,M.report(c,s).maturity_percent);
  assert.equal(M.restoreAnswers(c,exported,'2026-12-02T10:00:00Z','copy').assessment_id,'copy');
});
test('legacy answer exports without recovery metadata remain importable',()=>{
  const s=session();answer(s,0,3);const x=M.exportAnswers(c,s,'2026-11-23');
  delete x.recovery;const restored=M.restoreAnswers(c,x,'2026-12-02T10:00:00Z');
  assert.equal(restored.current_step,1);assert.equal(restored.answers[q.questions[0].question_id].score,3);
});
test('invalid backups fail without modifying trusted catalogue or existing sessions',()=>{
  const s=session(),x=M.exportAnswers(c,s,'2026-12-02T09:00:00Z');
  const before=JSON.stringify(s),catalogBefore=JSON.stringify(c);
  for(const mutate of [v=>v.catalog_version='unknown',v=>v.answers.pop(),v=>v.answers[1].question_id=v.answers[0].question_id,v=>v.answers[0].maturity_level=5,v=>v.answers[0].question='changed',v=>v.answers[0].blocker_ids=[],v=>v.answers[0].response_state='rated']){
    const bad=structuredClone(x);mutate(bad);assert.throws(()=>M.restoreAnswers(c,bad,'2026-12-02T10:00:00Z'));
  }
  assert.equal(JSON.stringify(s),before);assert.equal(JSON.stringify(c),catalogBefore);
});
test('completed maturity export restores completion but a partial file cannot falsely complete',()=>{
  const s=session();s.scoring_basis='self_report_preview';for(const a of Object.values(s.answers))Object.assign(a,{score:2,applicability:'applicable',response_state:'rated'});
  M.completeAssessment(s,M.report(c,s),'2026-12-02T09:00:00Z');
  const x=M.exportAnswers(c,s,'2026-12-02T09:00:00Z');
  assert.equal(M.restoreAnswers(c,x,'2026-12-02T10:00:00Z').completed_at,s.completed_at);
  x.answers[0].maturity_level=null;x.answers[0].response_state='unanswered';
  assert.equal(M.restoreAnswers(c,x,'2026-12-02T10:00:00Z').completed_at,undefined);
});
test('identification round trips with partial and legacy backups',()=>{
  const s=session();s.company_name='Empresa Á';s.assessor_name='Diogo';
  const backup=M.exportAnswers(c,s,'2026-12-02T00:00:00Z');
  const restored=M.restoreAnswers(c,backup,'2026-12-02T00:01:00Z');
  assert.equal(restored.company_name,'Empresa Á');assert.equal(restored.assessor_name,'Diogo');
  delete backup.company_name;delete backup.assessor_name;
  const legacy=M.restoreAnswers(c,backup,'2026-12-02T00:01:00Z');
  assert.equal(legacy.company_name,undefined);assert.equal(legacy.assessor_name,undefined);
});
