import assert from 'node:assert/strict';
import test from 'node:test';
import { toInterviewPersistenceRows } from './interviewPersistence.js';
const eventId='00000000-0000-4000-8000-000000000001';
const row=(overrides={})=>({id:'interview-1',recordCode:'INT-1',candidateId:'candidate-1',candidate:'Candidate',requirementId:'job-1',clientId:'client-1',
 role:'Engineer',round:'Technical',date:'2026-11-27',time:'10:30',timeZone:'Asia/Kolkata',durationMinutes:60,startAtUtc:'2026-11-27T05:00:00.000Z',
 endAtUtc:'2026-11-27T06:00:00.000Z',type:'Video',interviewer:'Panel',status:'Scheduled',outcome:'',feedback:'',followUpDate:'',cancelReason:'',
 createdAt:'2026-11-26T09:00:00.000Z',createdBy:'user-1',updatedAt:'2026-11-26T09:00:00.000Z',updatedBy:'user-1',...overrides});
const event=(overrides={})=>({id:eventId,interviewId:'interview-1',recordCode:'INT-1',candidateId:'candidate-1',requirementId:'job-1',clientId:'client-1',
 action:'scheduled',changes:['created'],from:{},to:{status:'Scheduled'},actorId:'user-1',actorName:'Coordinator',at:'2026-11-26T09:00:00.000Z',...overrides});
test('serializes interview projection and event metadata',()=>{const x=toInterviewPersistenceRows({interviews:[row()],events:[event()]});assert.equal(x.interviewRows[0].start_at_utc,'2026-11-27T05:00:00.000Z');assert.equal(x.interviewEventRows[0].event_id,eventId);});
test('rejects invalid UTC intervals and forged/unlinked event IDs',()=>{assert.throws(()=>toInterviewPersistenceRows({interviews:[row({endAtUtc:'2026-11-27T05:30:00.000Z'})],events:[event()]}),/server-derived UTC interval/);assert.throws(()=>toInterviewPersistenceRows({interviews:[row()],events:[event({id:'fake'})]}),/event identity/);assert.throws(()=>toInterviewPersistenceRows({interviews:[row()],events:[event({interviewId:'other'})]}),/event identity/);});
test('rejects duplicate interview and event IDs',()=>{assert.throws(()=>toInterviewPersistenceRows({interviews:[row(),row()],events:[event()]}),/interview IDs must be unique/);assert.throws(()=>toInterviewPersistenceRows({interviews:[row()],events:[event(),event()]}),/event IDs must be unique/);});

test('normalizes legacy timestamps while preserving server-generated audit dates',()=>{
 const legacy=row({createdAt:'2026-11-26T09:00:00Z',updatedAt:'2026-11-26T09:00:00Z'});
 const legacyEvent=event({at:'2026-11-26T09:00:00Z'});
 const x=toInterviewPersistenceRows({interviews:[legacy],events:[legacyEvent]});
 assert.equal(x.interviewRows[0].created_at,'2026-11-26T09:00:00.000Z');
 assert.equal(x.interviewEventRows[0].occurred_at,'2026-11-26T09:00:00.000Z');
});
test('rejects event actor names that exceed the immutable ledger limit',()=>{
 assert.throws(()=>toInterviewPersistenceRows({interviews:[row()],events:[event({actorName:'x'.repeat(121)})]}),/event provenance/);
});
