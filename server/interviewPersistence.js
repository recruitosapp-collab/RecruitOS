const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ACTIONS = new Set(['scheduled','rescheduled','feedback_recorded','status_changed','feedback_updated','updated','cancelled_consent']);
function canonicalTimestamp(value) {
  if (typeof value !== 'string' || !value) return false;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString() === value;
}
function toInterviewPersistenceRows({ interviews, events }) {
  if (!Array.isArray(interviews) || !interviews.length || !Array.isArray(events) || !events.length) throw new Error('RecruitOS interview persistence requires changed interviews and append-only events.');
  const seen = new Set();
  const interviewRows = interviews.map((row) => {
    const id=String(row?.id??'').trim(), code=String(row?.recordCode??'').trim(), candidateId=String(row?.candidateId??'').trim();
    const date=String(row?.date??''), time=String(row?.time??''), timeZone=String(row?.timeZone??''), duration=Number(row?.durationMinutes);
    if (!id||id.length>100||!code||code.length>40||!candidateId||candidateId.length>128) throw new Error('RecruitOS interview identity is invalid.');
    if (seen.has(id)) throw new Error('RecruitOS interview IDs must be unique in a persistence batch.');
    seen.add(id);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)||!timeZone||timeZone.length>80) throw new Error('RecruitOS interview local schedule is invalid.');
    if (!Number.isInteger(duration)||duration<15||duration>480||duration%5!==0) throw new Error('RecruitOS interview duration is invalid.');
    const start=row.startAtUtc||null,end=row.endAtUtc||null;
    if ((start&&!canonicalTimestamp(start))||(end&&!canonicalTimestamp(end))) throw new Error('RecruitOS derived interview UTC interval is invalid.');
    if (row.status==='Scheduled'&&(!start||!end||Date.parse(end)-Date.parse(start)!==duration*60000)) throw new Error('A scheduled interview requires a valid server-derived UTC interval.');
    if ((start&&!end)||(!start&&end)) throw new Error('RecruitOS interview UTC interval is incomplete.');
    if (!canonicalTimestamp(row.createdAt)||!canonicalTimestamp(row.updatedAt)||!row.createdBy||!row.updatedBy) throw new Error('RecruitOS interview audit metadata is invalid.');
    return {interview_id:id,record_code:code,candidate_record_id:candidateId,candidate_name:String(row.candidate||''),candidate_code:String(row.candidateCode||''),
      requirement_record_id:row.requirementId?String(row.requirementId):null,client_record_id:row.clientId?String(row.clientId):null,
      client_name:String(row.client||''),role:String(row.role||''),round:String(row.round||''),local_date:date,local_time:time,time_zone:timeZone,
      duration_minutes:duration,start_at_utc:start,end_at_utc:end,interview_type:String(row.type||''),interviewer:String(row.interviewer||''),
      meeting_link:String(row.meetingLink||''),status:String(row.status||''),outcome:String(row.outcome||''),feedback:String(row.feedback||''),
      follow_up_date:row.followUpDate||null,cancel_reason:String(row.cancelReason||''),created_at:row.createdAt,created_by:String(row.createdBy),
      updated_at:row.updatedAt,updated_by:String(row.updatedBy)};
  });
  const byId=new Map(interviewRows.map((row)=>[row.interview_id,row])), eventIds=new Set();
  const interviewEventRows=events.map((event)=>{
    const id=String(event?.id||'').trim(), interviewId=String(event?.interviewId||'').trim();
    if (!UUID_PATTERN.test(id)||!byId.has(interviewId)) throw new Error('RecruitOS interview event identity is invalid or unlinked.');
    if (eventIds.has(id)) throw new Error('RecruitOS interview event IDs must be unique in a persistence batch.');
    eventIds.add(id);
    if (!ACTIONS.has(event.action)||!event.actorId||!event.actorName||!canonicalTimestamp(event.at)||!Array.isArray(event.changes)||!event.from||typeof event.from!=='object'||!event.to||typeof event.to!=='object') throw new Error('RecruitOS interview event provenance is invalid.');
    const row=byId.get(interviewId);
    if (row.record_code!==event.recordCode||row.candidate_record_id!==String(event.candidateId||'')||row.requirement_record_id!==(event.requirementId?String(event.requirementId):null)||row.client_record_id!==(event.clientId?String(event.clientId):null)) throw new Error('RecruitOS interview event does not match its linked interview.');
    return {event_id:id,interview_id:interviewId,record_code:String(event.recordCode),candidate_record_id:String(event.candidateId),
      requirement_record_id:event.requirementId?String(event.requirementId):null,client_record_id:event.clientId?String(event.clientId):null,
      action:event.action,changed_fields:event.changes,from_snapshot:event.from,to_snapshot:event.to,actor_id:String(event.actorId),
      actor_name:String(event.actorName).slice(0,120),occurred_at:event.at,reason:String(event.reason||'')};
  });
  return {interviewRows,interviewEventRows};
}
export { toInterviewPersistenceRows };
