const ALLOWED_STAGES=new Set(['Submitted','Screening','Shortlisted','Interview','Selected','Offer','Offered','Placed','Rejected','Withdrawn','Joined']);
const MAX_QUERY_LENGTH=120,MAX_ID_LENGTH=128,MAX_SOURCE_LENGTH=80,MAX_PAGE_SIZE=50,MAX_OFFSET=500000;
const idOf=(v)=>String(v??'').trim(),normalized=(v)=>String(v??'').trim().toLowerCase();
function integerParam(v,d,min,max,label){if(v==null||v==='')return{value:d};if(!/^[0-9]+$/.test(String(v)))return{error:label+' must be a whole number.'};const n=Number(v);if(!Number.isSafeInteger(n)||n<min||n>max)return{error:label+' is outside the allowed range.'};return{value:n};}
function dateParam(v,label){const s=String(v??'').trim();if(!s)return{value:null};if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return{error:label+' must use YYYY-MM-DD.'};const d=new Date(s+'T00:00:00.000Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==s)return{error:label+' is not a valid calendar date.'};return{value:s};}
export function parseSubmissionListQuery(params){
 const query=String(params?.get?.('q')??'').trim();if(query.length>MAX_QUERY_LENGTH)return{ok:false,error:'Submission search text cannot exceed 120 characters.'};
 const raw=String(params?.get?.('stage')??params?.get?.('status')??'').trim();const stage=!raw||raw==='All'?null:[...ALLOWED_STAGES].find(x=>x.toLowerCase()===raw.toLowerCase());if(raw&&raw!=='All'&&!stage)return{ok:false,error:'Submission stage filter is invalid.'};
 const source=String(params?.get?.('source')??'').trim();if(source.length>MAX_SOURCE_LENGTH)return{ok:false,error:'Submission source filter is invalid.'};
 const candidateId=idOf(params?.get?.('candidateId')),requirementId=idOf(params?.get?.('requirementId')),clientId=idOf(params?.get?.('clientId')),recruiterId=idOf(params?.get?.('recruiterId')),vendorId=idOf(params?.get?.('vendorId'));
 if([candidateId,requirementId,clientId,recruiterId,vendorId].some(x=>x.length>MAX_ID_LENGTH))return{ok:false,error:'Submission relationship or ownership filter is invalid.'};
 const dateFrom=dateParam(params?.get?.('dateFrom'),'Submission date-from');if(dateFrom.error)return{ok:false,error:dateFrom.error};const dateTo=dateParam(params?.get?.('dateTo'),'Submission date-to');if(dateTo.error)return{ok:false,error:dateTo.error};
 if(dateFrom.value&&dateTo.value&&dateFrom.value>dateTo.value)return{ok:false,error:'Submission date-from cannot be later than date-to.'};
 const p=integerParam(params?.get?.('page'),1,1,10000,'Page');if(p.error)return{ok:false,error:p.error};const z=integerParam(params?.get?.('pageSize'),25,1,MAX_PAGE_SIZE,'Page size');if(z.error)return{ok:false,error:z.error};
 const offset=(p.value-1)*z.value;if(!Number.isSafeInteger(offset)||offset>MAX_OFFSET)return{ok:false,error:'Submission page is outside the allowed range.'};
 return{ok:true,value:{query,stage,source:source||null,candidateId:candidateId||null,requirementId:requirementId||null,clientId:clientId||null,recruiterId:recruiterId||null,vendorId:vendorId||null,dateFrom:dateFrom.value,dateTo:dateTo.value,page:p.value,pageSize:z.value,offset}};
}
function historyRows(v){if(!Array.isArray(v))return[];return v.slice(-20).map(e=>({id:idOf(e?.id??e?.event_id),action:String(e?.action||''),fromStage:String(e?.fromStage??e?.from_stage??''),stage:String(e?.stage??e?.to_stage??''),actorId:idOf(e?.actorId??e?.actor_id),actorName:String(e?.actorName??e?.actor_name??''),at:e?.at??e?.occurred_at??null,notes:String(e?.notes||'')}));}
function submissionRow(candidate,submission,requirement,clientName=''){return{
 id:idOf(submission?.id??submission?.submissionId??submission?.submission_id),candidateId:idOf(candidate?.id??submission?.candidateId??submission?.candidate_record_id),
 candidate:String(candidate?.name??submission?.candidate??submission?.candidateName??''),candidateCode:String(candidate?.recordCode??submission?.candidateCode??''),candidateStatus:String(candidate?.status??submission?.candidateStatus??''),
 requirementId:idOf(requirement?.id??submission?.requirementId??submission?.requirement_record_id),requirement:String(requirement?.role??requirement?.title??submission?.requirement??''),
 requirementCode:String(requirement?.recordCode??requirement?.requirementCode??''),requirementStatus:String(requirement?.status??submission?.requirementStatus??''),
 clientId:idOf(submission?.clientId||submission?.clientRecordId||submission?.client_record_id||requirement?.clientId)||null,client:String(submission?.client||clientName||requirement?.client||''),
 recruiterId:idOf(submission?.recruiterId??submission?.recruiter_id)||null,vendorId:idOf(submission?.vendorId??submission?.vendor_id)||null,
 source:String(submission?.source||'Direct'),stage:String(submission?.stage||''),notes:String(submission?.notes||''),
 submittedAt:submission?.submittedAt??submission?.submitted_at??null,createdAt:submission?.createdAt??submission?.created_at??null,
 createdBy:idOf(submission?.createdBy??submission?.created_by)||null,createdByName:String(submission?.createdByName??submission?.created_by_name??''),
 updatedAt:submission?.updatedAt??submission?.updated_at??null,updatedBy:idOf(submission?.updatedBy??submission?.updated_by)||null,
 updatedByName:String(submission?.updatedByName??submission?.updated_by_name??''),version:Number(submission?.version)>0?Number(submission.version):1,
 serverCreated:submission?.serverCreated===true||submission?.server_created===true,history:historyRows(submission?.stageHistory??submission?.history),
};}
function searchText(r){return[r.id,r.candidateId,r.candidate,r.candidateCode,r.requirementId,r.requirement,r.requirementCode,r.clientId,r.client,r.recruiterId,r.vendorId,r.source,r.stage,r.notes].map(normalized).join('\n');}
export function listSubmissionsFromWorkspace(workspace,query){
 if(!workspace||typeof workspace!=='object'||!Array.isArray(workspace.candidates)||!Array.isArray(workspace.requirements))throw new Error('Submission compatibility workspace is unavailable or incomplete.');
 const candidates=new Map();for(const c of workspace.candidates){const id=idOf(c?.id);if(!id||candidates.has(id))throw new Error('Candidate compatibility register contains a missing or duplicate ID.');if(c?.submissions!=null&&!Array.isArray(c.submissions))throw new Error('Candidate submission history is invalid.');candidates.set(id,c);}
 const requirements=new Map();for(const r of workspace.requirements){const id=idOf(r?.id);if(!id||requirements.has(id))throw new Error('Requirement compatibility register contains a missing or duplicate ID.');requirements.set(id,r);}
 const clients=new Map();for(const c of Array.isArray(workspace.clients)?workspace.clients:[]){const id=idOf(c?.id);if(id&&clients.has(id))throw new Error('Client compatibility register contains a duplicate ID.');if(id)clients.set(id,c);}
 const rows=[],ids=new Set(),pairs=new Set(),events=new Set();
 for(const candidate of candidates.values())for(const s of Array.isArray(candidate.submissions)?candidate.submissions:[]){
  const id=idOf(s?.id),reqId=idOf(s?.requirementId),req=requirements.get(reqId);if(!id||ids.has(id))throw new Error('Submission compatibility register contains a missing or duplicate ID.');
  if(!reqId||!req)throw new Error('A submission references a missing requirement; reconcile the link before paging.');
  const pair=idOf(candidate.id)+'\u0000'+reqId;if(pairs.has(pair))throw new Error('Candidate/requirement submission pairs must be unique.');pairs.add(pair);ids.add(id);
  if(s.stageHistory!=null&&!Array.isArray(s.stageHistory))throw new Error('Submission pipeline history is invalid.');
  for(const e of Array.isArray(s.stageHistory)?s.stageHistory:[]){const eid=idOf(e?.id);if(!eid||events.has(eid))throw new Error('Pipeline event history contains a missing or duplicate ID.');events.add(eid);}
  const client=clients.get(idOf(s.clientId||req.clientId));const row=submissionRow(candidate,s,req,client?.company||client?.name||'');
  if(!row.id||!row.candidateId||!row.requirementId||!ALLOWED_STAGES.has(row.stage))throw new Error('Submission compatibility register contains an invalid workflow record.');rows.push(row);
 }
 const needle=normalized(query?.query),stage=normalized(query?.stage),source=normalized(query?.source);
 const filtered=rows.filter(r=>{
  if(stage&&normalized(r.stage)!==stage)return false;if(source&&normalized(r.source)!==source)return false;
  if(query?.candidateId&&r.candidateId!==query.candidateId)return false;if(query?.requirementId&&r.requirementId!==query.requirementId)return false;
  if(query?.clientId&&r.clientId!==query.clientId)return false;if(query?.recruiterId&&r.recruiterId!==query.recruiterId)return false;if(query?.vendorId&&r.vendorId!==query.vendorId)return false;
  const d=String(r.submittedAt||r.createdAt||'').slice(0,10);if(query?.dateFrom&&(!d||d<query.dateFrom))return false;if(query?.dateTo&&(!d||d>query.dateTo))return false;
  return!needle||searchText(r).includes(needle);
 }).sort((a,b)=>{const at=Date.parse(a.updatedAt||a.createdAt||''),bt=Date.parse(b.updatedAt||b.createdAt||'');const x=Number.isFinite(at)?at:null,y=Number.isFinite(bt)?bt:null;if(x!==y){if(x==null)return 1;if(y==null)return-1;return y-x;}return a.id.localeCompare(b.id);});
 return{rows:filtered.slice(query.offset,query.offset+query.pageSize),total:filtered.length,page:query.page,pageSize:query.pageSize,projectionReady:false,source:'workspace_compatibility'};
}
export function normalizeSubmissionRegistryPage(data,query){
 if(!data||typeof data!=='object'||Array.isArray(data)||!Array.isArray(data.rows)||!Number.isSafeInteger(data.total)||data.total<0||typeof data.projection_ready!=='boolean')throw new Error('RecruitOS submission registry returned an invalid page.');
 if(!data.projection_ready){if(data.rows.length||data.total)throw new Error('RecruitOS submission registry returned an inconsistent compatibility marker.');return{rows:[],total:0,page:query.page,pageSize:query.pageSize,projectionReady:false,source:'workspace_compatibility'};}
 const expectedRows=Math.min(query.pageSize,Math.max(0,data.total-query.offset));if(data.rows.length!==expectedRows)throw new Error('RecruitOS submission registry returned an incomplete page.');
 const rows=data.rows.map(row=>{const r=submissionRow(null,row,null);if(!r.id||!r.candidateId||!r.requirementId||!r.candidate||!r.requirement||!ALLOWED_STAGES.has(r.stage)||!r.source||r.source.length>MAX_SOURCE_LENGTH||!Array.isArray(row.history))throw new Error('RecruitOS submission registry returned an invalid workflow row.');return r;});
 if(new Set(rows.map(r=>r.id)).size!==rows.length)throw new Error('RecruitOS submission registry returned duplicate submission IDs.');
 return{rows,total:data.total,page:query.page,pageSize:query.pageSize,projectionReady:true,source:'relational'};
}
