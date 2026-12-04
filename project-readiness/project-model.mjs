import {assessProjectGate, assessmentSignature} from './engine.mjs';

export const STORAGE_KEY='aistProjectReadinessDraftV1';
export const GATES=['G0','G1','G2','G3','G4','G5'];
const text=v=>typeof v==='string' && v.trim().length>0;
export const emptyRecord=()=>({evidenceRecords:[],evidenceSetReviews:{},dependencyReviews:{},actionReviews:{},exceptions:{}});

export function newProject(fields,id,now){
 if(!text(id)||!text(fields.name)||!text(fields.companyName)||!GATES.includes(fields.currentGate)||!['AI','non-AI'].includes(fields.type)) throw Error('A project name, company, project type and current Stage Gate are required.');
 return {schemaVersion:'1.0',id,name:fields.name.trim(),companyName:fields.companyName.trim(),description:fields.description?.trim()||'',owner:fields.owner?.trim()||'',type:fields.type,currentGate:fields.currentGate,createdAt:now,updatedAt:now,methodologyVersion:'0.1',assessments:[],selectedSnapshotId:null,gateDecisions:[],projectActions:[]};
}

export function attachAssessment(project,assessment,snapshotId,now,data,sources){
 if(!text(snapshotId)) throw Error('Missing assessment snapshot ID.');
 assessProjectGate(data,assessment,project.currentGate,{},sources);
 const signature=assessmentSignature(assessment);
 const existing=project.assessments.find(x=>x.assessment.assessment_id===assessment.assessment_id && x.signature===signature);
 if(existing){project.selectedSnapshotId=existing.id;return {snapshot:existing,created:false};}
 const snapshot={id:snapshotId,attachedAt:now,signature,assessment:structuredClone(assessment),recordsByGate:{}};
 project.assessments.push(snapshot);project.selectedSnapshotId=snapshot.id;project.updatedAt=now;
 return {snapshot,created:true};
}

export function currentSnapshot(project){return project.assessments.find(s=>s.id===project.selectedSnapshotId)||null;}
export function getRecord(snapshot,gate){return snapshot?.recordsByGate?.[gate]||emptyRecord();}
export function editRecord(snapshot,gate){if(!snapshot.recordsByGate[gate])snapshot.recordsByGate[gate]=emptyRecord();return snapshot.recordsByGate[gate];}

export function exportProject(project){return {format:'aist-project-readiness',schemaVersion:'1.0',exportedAt:new Date().toISOString(),project:structuredClone(project)};}

/** Validate before changing browser storage; never replace an existing project. */
export function importProject(payload,existingIds,newId,now,data,sources){
 if(payload?.format!=='aist-project-readiness'||payload.schemaVersion!=='1.0'||!payload.project||typeof payload.project!=='object') throw Error('This is not a supported Project Record Card JSON.');
 const p=structuredClone(payload.project);
 if(!text(p.id)||!text(p.name)||!text(p.companyName)||!GATES.includes(p.currentGate)||!['AI','non-AI'].includes(p.type)||p.methodologyVersion!=='0.1'||!Array.isArray(p.assessments)||!Array.isArray(p.gateDecisions)||!Array.isArray(p.projectActions)) throw Error('The project record is incomplete or has an unsupported version.');
 const ids=new Set();
 for(const s of p.assessments){
  if(!text(s.id)||ids.has(s.id)||!s.recordsByGate||typeof s.recordsByGate!=='object'||assessmentSignature(s.assessment)!==s.signature) throw Error('Invalid or duplicate assessment snapshot.');
  ids.add(s.id);
  for(const [gate,record] of Object.entries(s.recordsByGate)){
   if(!GATES.includes(gate)||!record||!Array.isArray(record.evidenceRecords)||!record.evidenceSetReviews||!record.dependencyReviews||!record.actionReviews||!record.exceptions) throw Error('Invalid Stage Gate review record.');
   assessProjectGate(data,s.assessment,gate,record,sources);
  }
  assessProjectGate(data,s.assessment,p.currentGate,{},sources);
 }
 if(p.selectedSnapshotId!==null&&!ids.has(p.selectedSnapshotId)) throw Error('The selected assessment snapshot is missing.');
 let copied=false;
 if(existingIds.has(p.id)){
  if(!text(newId)||existingIds.has(newId)) throw Error('Cannot create a separate project copy.');
  const old=p.id;p.id=newId;copied=true;
  for(const s of p.assessments)for(const record of Object.values(s.recordsByGate))for(const e of record.evidenceRecords)if(e.projectId===old)e.projectId=newId;
  p.name+= ' (imported copy)';p.updatedAt=now;
 }
 return {project:p,copied};
}
