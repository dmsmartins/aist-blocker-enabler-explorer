(function(root){
  'use strict';
  const API='https://aist-dependency-votes.diogomsmartins.workers.dev/assessment';
  async function submit(payload,fetcher=fetch){
    const response=await fetcher(API,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(20000)});
    let result;try{result=await response.json();}catch{throw new Error('The server did not confirm the save.');}
    if(!response.ok||result.saved!==true||result.assessment_id!==payload.assessment_id.toLowerCase())throw new Error(result.error||'The server did not confirm the save.');
    return result;
  }
  root.AssessmentSubmission={submit};
})(globalThis);
