(function(root) {
  'use strict';
  const text = v => typeof v === 'string' && v.trim().length > 0;
  const weightOK = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const key = q => [q.questionnaire_version,q.assessment_type,q.mode].join('|');
  const assert = (condition,message) => { if (!condition) throw new Error(message); };
  function validate(c) {
    assert(c?.schema_version === '1.0.0' && text(c.catalog_version), 'Unsupported catalogue.');
    const ids = new Set(c.blockers.map(b=>b.blocker_id));
    const enablers = new Set(c.enablers.map(e=>e.enabler_id));
    assert(ids.size===41 && c.blockers.length===41 && [...ids].every(Number.isInteger),'Invalid blocker IDs.');
    assert(enablers.size===c.enablers.length,'Duplicate enabler IDs.');
    assert(Array.isArray(c.blocker_dependencies) && Array.isArray(c.blocker_enabler_relationships),'Invalid relations.');
    for (const edges of [c.blocker_dependencies,c.blocker_enabler_relationships]) {
      assert(new Set(edges.map(e=>e.relationship_id)).size===edges.length,'Duplicate relationship IDs.');
      for (const e of edges) assert(ids.has(e.blocker_id) && (e.depends_on_blocker_id!==undefined ? ids.has(e.depends_on_blocker_id) : enablers.has(e.enabler_id)), 'Unknown relation endpoint.');
    }
    assert(c.questionnaires.length===4 && new Set(c.questionnaires.map(q=>q.assessment_type+'|'+q.mode)).size===4,'Expected four distinct questionnaires.');
    let total=0;
    for (const q of c.questionnaires) {
      assert(['company','project'].includes(q.assessment_type) && ['quick','expert'].includes(q.mode),'Invalid questionnaire type.');
      assert(q.mode==='expert'?q.questions.length===41:[15,16].includes(q.questions.length),'Unexpected question count.');
      const pairs=c.question_blocker.filter(m=>key(m)===key(q));
      assert(pairs.length===(q.mode==='quick'&&q.questions.length===15?15:41) && new Set(pairs.map(m=>m.blocker_id)).size===pairs.length,'Invalid mapping coverage.');
      const seen=new Set();
      for (const question of q.questions) {
        assert(!seen.has(question.question_id) && text(question.text) && key(question)===key(q),'Invalid question identity.');
        seen.add(question.question_id);
        assert(weightOK(question.default_weight) && [0,1,2,3,4].every(n=>text(question['rubric_'+n])),'Invalid weight or rubric.');
        const mapped=pairs.filter(m=>m.question_id===question.question_id).map(m=>m.blocker_id);
        assert(mapped.length>0 && mapped.length===question.blocker_ids.length && mapped.every(id=>ids.has(id)&&question.blocker_ids.includes(id)), 'Invalid question mapping.');
        assert(q.mode!=='expert'||mapped.length===1,'Expert requires one blocker per question.');
      }
      total+=q.questions.length;
    }
    assert((total===114 && c.question_blocker.length===164)||(total===112 && c.question_blocker.length===112),'Invalid catalogue totals.');
    return c;
  }
  function questionnaire(c,s) {
    const q=c.questionnaires.find(q=>key(q)===s.questionnaire_key);
    assert(q && s.catalog_version===c.catalog_version && s.maps_version===c.maps_version,'Assessment snapshot does not match catalogue.');
    return q;
  }
  function create(c,q,id,now) {
    return {assessment_id:id,entity_id:'',entity_name:'',scope:'',target_scale:'',author:'',assessment_date:now.slice(0,10),created_at:now,updated_at:now,catalog_version:c.catalog_version,maps_version:c.maps_version,questionnaire_key:key(q),assessment_type:q.assessment_type,mode:q.mode,questionnaire_version:q.questionnaire_version,questionnaire_snapshot:structuredClone(q),source_quick_assessment_id:null,answers:Object.fromEntries(q.questions.map(x=>[x.question_id,{score:null,applicability:'undecided',evidence:'',na_reason:'',all_blockers_not_applicable:false,effective_weight:x.default_weight,review_comment:'',author:'',updated_at:now}])),current_step:0};
  }
  function defaultName(s) {
    return `${s.assessment_type==='company'?'Company':'Project'} · ${s.mode==='quick'?'Quick':'Expert'} — ${(s.created_at||s.assessment_date||'').slice(0,10)}`;
  }
  function continueExpert(c, prior, id, now) {
    const quick = questionnaire(c, prior);
    assert(quick.mode === 'quick' && quick.questions.length === 15, 'This quick assessment cannot be continued automatically.');
    const expert = c.questionnaires.find(q => q.assessment_type === quick.assessment_type && q.mode === 'expert');
    assert(expert, 'Full questionnaire not found.');
    const next = create(c, expert, id, now);
    for (const q of quick.questions) {
      assert(next.answers[q.question_id], 'Quick question is not present in the full questionnaire.');
      next.answers[q.question_id] = structuredClone(prior.answers[q.question_id]);
    }
    next.source_quick_assessment_id = prior.assessment_id;
    next.scoring_basis = prior.scoring_basis;
    for (const field of ['created_at','assessment_name','entity_id','entity_name','scope','target_scale','author','assessment_date','company_name','assessor_name']) if (prior[field] !== undefined) next[field] = prior[field];
    next.current_step = Math.max(0, expert.questions.findIndex(q => !quick.questions.some(x => x.question_id === q.question_id)));
    return next;
  }
  function displayName(s) {
    return text(s.assessment_name)?s.assessment_name:`${s.assessment_type==='company'?'Company':'Project'} · ${s.mode==='quick'?'Quick':'Expert'}`;
  }
  function nameAssessment(s,name,timestamp,r) {
    assert(text(name)&&name.trim().length<=160,'Enter an assessment name (up to 160 characters).');
    s.assessment_name=name.trim();
    s.updated_at=timestamp;
    s.named_saved_at=timestamp;
    if(!s.completed_at && r.rows.every(row=>['valid','not_applicable','information_gap'].includes(row.status)))s.completed_at=timestamp;
    return s;
  }
  function exportAnswers(c,s,timestamp) {
    const q=questionnaire(c,s);
    return {schema_version:'1.0',exported_at:timestamp,assessment_id:s.assessment_id,assessment_name:s.assessment_name||'',company_name:s.company_name||'',assessor_name:s.assessor_name||'',assessment_type:s.assessment_type,mode:s.mode,catalog_version:s.catalog_version,questionnaire_version:s.questionnaire_version,completed_at:s.completed_at||null,recovery:{current_step:s.current_step,created_at:s.created_at,maps_version:s.maps_version},answers:q.questions.map(question=>{
      const a=s.answers[question.question_id];
      return {question_id:question.question_id,question:question.text,blocker_ids:question.blocker_ids,maturity_level:a.score,response_state:a.response_state||(a.score!==null?'rated':a.applicability==='not_applicable'?'not_applicable':'unanswered'),evidence:a.evidence,not_applicable_reason:a.na_reason};
    })};
  }
  // Reconstruct from maturity answers only, using a trusted catalogue already available to the app.
  function restoreAnswers(c, x, timestamp, id) {
    assert(x && x.schema_version==='1.0' && Array.isArray(x.answers),'Unsupported assessment JSON.');
    assert(x.catalog_version===c.catalog_version,'This backup uses a catalogue version that is not available in this browser.');
    assert(!x.recovery || x.recovery.maps_version===c.maps_version,'The backup mapping version does not match the catalogue.');
    const q=c.questionnaires.find(q=>q.assessment_type===x.assessment_type && q.mode===x.mode && q.questionnaire_version===x.questionnaire_version);
    assert(q,'The questionnaire version is not available.');
    assert(text(x.assessment_id)&&x.assessment_id.length<=100,'Invalid assessment ID.');
    assert(x.assessment_name===undefined||typeof x.assessment_name==='string'&&x.assessment_name.length<=160,'Invalid assessment name.');
    for(const field of ['company_name','assessor_name']) assert(x[field]===undefined||typeof x[field]==='string'&&x[field].length<=160,'Invalid identification.');
    assert(x.answers.length===q.questions.length,'Invalid answer count.');
    const rows=new Map();
    for(const a of x.answers){
      assert(a && typeof a.question_id==='string'&&!rows.has(a.question_id),'Invalid or duplicate question ID.');
      rows.set(a.question_id,a);
    }
    const validDate=v=>typeof v==='string'&&v.length>=10&&Number.isFinite(Date.parse(v));
    const s=create(c,q,id||x.assessment_id,validDate(x.recovery?.created_at)?x.recovery.created_at:validDate(x.exported_at)?x.exported_at:timestamp);
    s.scoring_basis='self_report_preview';
    if(x.assessment_name)s.assessment_name=x.assessment_name;
    if(x.company_name!==undefined)s.company_name=x.company_name;
    if(x.assessor_name!==undefined)s.assessor_name=x.assessor_name;
    s.updated_at=timestamp;
    for(const question of q.questions){
      const a=rows.get(question.question_id);
      assert(a && a.question===question.text && Array.isArray(a.blocker_ids) && JSON.stringify(a.blocker_ids)===JSON.stringify(question.blocker_ids),'Question or mapping does not match the catalogue.');
      assert(a.maturity_level===null||Number.isInteger(a.maturity_level)&&a.maturity_level>=0&&a.maturity_level<=4,'Invalid maturity level.');
      assert(['rated','not_applicable','dont_know','unanswered'].includes(a.response_state),'Invalid response state.');
      assert((a.response_state==='rated')===(a.maturity_level!==null),'Maturity level does not match response state.');
      assert(typeof a.evidence==='string'&&typeof a.not_applicable_reason==='string','Invalid response notes.');
      Object.assign(s.answers[question.question_id],{
        score:a.maturity_level,response_state:a.response_state,
        applicability:a.response_state==='rated'?'applicable':a.response_state==='not_applicable'?'not_applicable':'undecided',
        evidence:a.evidence,na_reason:a.not_applicable_reason,
        all_blockers_not_applicable:a.response_state==='not_applicable'&&q.mode==='quick',
        updated_at:timestamp
      });
    }
    const firstUnanswered=q.questions.findIndex(question=>['unanswered','na_reason_missing'].includes(classify(s.answers[question.question_id],question,q.mode,true)));
    const step=x.recovery?.current_step;
    s.current_step=Number.isInteger(step)&&step>=0&&step<q.questions.length?step:firstUnanswered>=0?firstUnanswered:q.questions.length-1;
    if(validDate(x.completed_at)&&q.questions.every(question=>['valid','not_applicable','information_gap'].includes(classify(s.answers[question.question_id],question,q.mode,true))))s.completed_at=x.completed_at;
    validateAssessment(c,s);
    return s;
  }
  function completeAssessment(s,r,timestamp) {
    assert(r.rows.every(row=>['valid','not_applicable','information_gap'].includes(row.status)), 'Please answer every question and complete required N/A reasons.');
    s.completed_at=timestamp; s.updated_at=timestamp; return s;
  }
  function classify(a,q,mode,selfReport=false) {
    if (!a || !weightOK(a.effective_weight)) return 'invalid';
    if(a.applicability==='not_applicable') return a.score===null && (selfReport && !(q.na_guidance||q.when_to_use_na) || text(a.na_reason) && (mode!=='quick'||a.all_blockers_not_applicable===true)) ? 'not_applicable':'na_reason_missing';
    if(a.score===null) return a.response_state==='dont_know'?'information_gap':'unanswered';
    if(a.applicability!=='applicable'||!Number.isInteger(a.score)||a.score<0||a.score>4) return 'invalid';
    return selfReport||text(a.evidence)?'valid':'evidence_missing';
  }
  function validateAssessment(c,s) {
    const q=questionnaire(c,s);
    assert(text(s.assessment_id) && s.assessment_id.length<=100,'Invalid assessment ID.');
    assert(JSON.stringify(s.questionnaire_snapshot)===JSON.stringify(q),'Questionnaire snapshot changed.');
    for(const field of ['entity_id','entity_name','scope','target_scale','author','assessment_date']) assert(typeof s[field]==='string','Invalid assessment metadata.');
    assert(s.answers && Object.keys(s.answers).length===q.questions.length,'Invalid answer count.');
    for (const question of q.questions) {
      const a=s.answers[question.question_id];
      assert(a && weightOK(a.effective_weight),'Invalid effective weight.');
      assert(a.score===null||Number.isInteger(a.score)&&a.score>=0&&a.score<=4,'Invalid score.');
      assert(['applicable','not_applicable','undecided'].includes(a.applicability),'Invalid applicability.');
      assert(a.applicability==='applicable'||a.score===null,'Score incompatible with applicability.');
      assert(a.response_state===undefined||['rated','not_applicable','dont_know','unanswered'].includes(a.response_state),'Invalid response state.');
      assert(a.response_state!=='dont_know'||a.score===null&&a.applicability==='undecided','Invalid unknown response.');
      for (const field of ['evidence','na_reason','review_comment']) assert(typeof a[field]==='string','Invalid answer text.');
    }
    return s;
  }
  function report(c,s,revisedData) {
    const q=questionnaire(c,s), rows=[], counts={information_gap:0,valid:0,not_applicable:0,unanswered:0,evidence_missing:0,na_reason_missing:0,invalid:0,zero_weight:0};
    let numerator=0,denominator=0;
    const blockers=[];
    for (const question of q.questions) {
      const answer=s.answers[question.question_id],status=classify(answer,question,q.mode,s.scoring_basis==='self_report_preview');
      counts[status]++;
      if(answer?.effective_weight===0)counts.zero_weight++;
      if(status==='valid'){numerator+=answer.effective_weight*answer.score;denominator+=4*answer.effective_weight;}
      rows.push({question,answer,status});
      for (const id of question.blocker_ids) {
        let b=c.blockers.find(b=>b.blocker_id===id);
        const revised=revisedData?.blockers?.find(item=>item.id===id);
        if(revised) b={...b,dependency_analysis:{...b.dependency_analysis,community:revised.communityName,community_id:revised.communityId,state:revised.classification,criticality_composite:revised.criticalityComposite}};
        blockers.push({...b,question_id:question.question_id,status,score:status==='valid'?answer.score:null,allocated_weight:answer.effective_weight/question.blocker_ids.length,score_origin:q.mode==='quick'?(question.blocker_ids.length>1?'quick_group':'quick_individual'):'expert',operational_status:'not_reviewed'});
      }
    }
    const groups=[];
    for (const kind of ['cluster','stage_gate','community']) {
      const key=b=>kind==='cluster'?b.cluster_id:kind==='community'?(b.dependency_analysis?.community||'Unassigned community'):b.stage_gate;
      const labels=new Map(blockers.map(b=>[key(b),kind==='cluster'?b.cluster: key(b)||'Unspecified stage gate']));
      for (const [id,label] of labels) {
        const bs=blockers.filter(b=>key(b)===id), valid=bs.filter(b=>b.status==='valid'), applicable=bs.filter(b=>b.status!=='not_applicable');
        const den=4*valid.reduce((n,b)=>n+b.allocated_weight,0);
        groups.push({kind,id,label,dimension:kind==='cluster'?bs[0].dimension:null,percent:den?100*valid.reduce((n,b)=>n+b.allocated_weight*b.score,0)/den:null,answered:valid.length,applicable:applicable.length,not_applicable:bs.length-applicable.length,partial:valid.length<applicable.length});
      }
    }
    const recommendations=[];
    for(const enabler of c.enablers) {
      const links=c.blocker_enabler_relationships.filter(e=>e.enabler_id===enabler.enabler_id);
      const gaps=blockers.filter(b=>b.status==='valid'&&b.score<=2&&links.some(l=>l.blocker_id===b.blocker_id));
      if(gaps.length) recommendations.push({...enabler,priority:gaps.reduce((n,b)=>n+b.allocated_weight*(4-b.score)/4,0),contributions:gaps.map(b=>({blocker_id:b.blocker_id,question_id:b.question_id,contribution:b.allocated_weight*(4-b.score)/4,relationship_ids:links.filter(l=>l.blocker_id===b.blocker_id).map(l=>l.relationship_id)})),links:links.filter(l=>gaps.some(b=>b.blocker_id===l.blocker_id))});
    }
    recommendations.sort((a,b)=>b.priority-a.priority||a.enabler_id-b.enabler_id);
    return {maturity_percent:denominator?100*numerator/denominator:null,numerator,denominator,completion:(counts.valid+counts.not_applicable)/q.questions.length,counts,rows,blockers,groups,recommendations,partial:counts.valid+counts.not_applicable<q.questions.length};
  }
  root.AssessmentPreview={exportAnswers,restoreAnswers,completeAssessment,defaultName,displayName,nameAssessment,validate,key,create,continueExpert,classify,questionnaire,validateAssessment,report,weightOK};
})(globalThis);

