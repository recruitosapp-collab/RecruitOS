const ALLOWED_STAGES = new Set(['Submitted','Screening','Shortlisted','Interview','Offer','Offered','Placed','Rejected','Withdrawn','Selected','Joined']);
const ALLOWED_ACTIONS = new Set(['submitted','stage_changed','notes_updated','consent_withdrawn']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BASE_KEYS = new Set(['id','submissionId','candidateId','requirementId','clientId','recruiterId','vendorId','source','stage','status','submittedAt','createdAt','updatedAt','pipelineHistory']);
const PII_KEYS = new Set(['candidateName']);
function text(value, maximum, nullable=false, requireTrim=false) {
  if (value == null && nullable) return null;
  if (typeof value !== 'string' || value.length > maximum || (requireTrim && value !== value.trim())) throw new Error('RecruitOS submission detail contains invalid text.');
  return value;
}
function nullableId(value) { if (value == null || value === '') return null; return text(value,128,false,true); }
function timestamp(value, nullable=false) {
  if (value == null && nullable) return null;
  if (typeof value !== 'string' || !value.trim() || !Number.isFinite(Date.parse(value))) throw new Error('RecruitOS submission detail contains an invalid timestamp.');
  return value;
}
function normalizeHistory(value) {
  if (!Array.isArray(value) || value.length > 50) throw new Error('RecruitOS submission detail history is invalid.');
  const seen=new Set();
  return value.map((event)=>{
    if (!event || typeof event !== 'object' || Array.isArray(event)
      || Object.keys(event).some((key)=>!['eventId','fromStage','toStage','action','occurredAt'].includes(key))
      || typeof event.eventId !== 'string' || !UUID.test(event.eventId)
      || (event.fromStage !== null && !ALLOWED_STAGES.has(event.fromStage))
      || !ALLOWED_STAGES.has(event.toStage) || !ALLOWED_ACTIONS.has(event.action)
      || typeof event.occurredAt !== 'string' || !Number.isFinite(Date.parse(event.occurredAt))
      || seen.has(event.eventId.toLowerCase())) throw new Error('RecruitOS submission detail history contains an invalid event.');
    seen.add(event.eventId.toLowerCase());
    return {eventId:event.eventId.toLowerCase(),fromStage:event.fromStage,toStage:event.toStage,action:event.action,occurredAt:event.occurredAt};
  });
}
/** Validates the service-role submission detail RPC envelope and scope-dependent candidate-name projection. */
export function normalizeSubmissionRegistryRecord(data,{includeCandidatePii=false}={}) {
  if (typeof includeCandidatePii !== 'boolean' || !data || typeof data !== 'object' || Array.isArray(data)
    || Object.keys(data).some((key)=>!['rows','total','projection_ready'].includes(key))
    || !Array.isArray(data.rows) || !Number.isSafeInteger(data.total) || data.total<0 || typeof data.projection_ready!=='boolean')
    throw new Error('RecruitOS submission detail registry returned an invalid response.');
  if (!data.projection_ready) {
    if (data.rows.length!==0 || data.total!==0) throw new Error('RecruitOS submission detail registry returned an inconsistent compatibility marker.');
    return {projectionReady:false,record:null};
  }
  if (data.total===0 && data.rows.length===0) return {projectionReady:true,record:null};
  if (data.total!==1 || data.rows.length!==1) throw new Error('RecruitOS submission detail registry returned an invalid record count.');
  const row=data.rows[0], allowedKeys=new Set([...BASE_KEYS,...(includeCandidatePii?PII_KEYS:[])]);
  if (!row || typeof row!=='object' || Array.isArray(row) || Object.keys(row).some((key)=>!allowedKeys.has(key))
    || [...BASE_KEYS].some((key)=>!Object.prototype.hasOwnProperty.call(row,key))
    || (includeCandidatePii&&!Object.prototype.hasOwnProperty.call(row,'candidateName'))
    || (!includeCandidatePii&&Object.prototype.hasOwnProperty.call(row,'candidateName')))
    throw new Error('RecruitOS submission detail registry returned fields outside the authorized projection.');
  const id=text(row.id,128,false,true), submissionId=text(row.submissionId,128,false,true);
  const candidateId=text(row.candidateId,128,false,true), requirementId=text(row.requirementId,128,false,true);
  const stage=text(row.stage,32,false,true), status=text(row.status,32,false,true);
  if (id!==submissionId || !ALLOWED_STAGES.has(stage) || status!==stage) throw new Error('RecruitOS submission detail contains an invalid lifecycle state.');
  const record={
    id,submissionId,candidateId,requirementId,clientId:nullableId(row.clientId),
    recruiterId:nullableId(row.recruiterId),vendorId:nullableId(row.vendorId),
    source:text(row.source,80,false,true),stage,status,
    submittedAt:timestamp(row.submittedAt,true),createdAt:timestamp(row.createdAt,true),updatedAt:timestamp(row.updatedAt,true),
    pipelineHistory:normalizeHistory(row.pipelineHistory),
  };
  if (includeCandidatePii) record.candidateName=text(row.candidateName,200,false,true);
  return {projectionReady:true,record};
}
