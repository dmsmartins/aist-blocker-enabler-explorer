import test from 'node:test';
import assert from 'node:assert/strict';
import './submission.js';
const payload={assessment_id:'abc',company_name:'Empresa',answers:[{maturity_level:0}]};
test('submission sends the explicit payload and requires server receipt',async()=>{
  let request;
  const result=await AssessmentSubmission.submit(payload,async(url,options)=>{request={url,options};return Response.json({saved:true,assessment_id:'abc'});});
  assert.equal(result.saved,true);assert.match(request.url,/\/assessment$/);assert.deepEqual(JSON.parse(request.options.body),payload);
  await assert.rejects(AssessmentSubmission.submit(payload,async()=>Response.json({saved:false,assessment_id:'abc'})));
  await assert.rejects(AssessmentSubmission.submit(payload,async()=>Response.json({saved:true,assessment_id:'other'})));
  await assert.rejects(AssessmentSubmission.submit(payload,async()=>Response.json({error:'Store unavailable'},{status:503})),/Store unavailable/);
  await assert.rejects(AssessmentSubmission.submit(payload,async()=>{throw new Error('offline');}),/offline/);
});
