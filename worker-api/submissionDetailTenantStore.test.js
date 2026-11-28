import test from 'node:test';
import assert from 'node:assert/strict';
import { createTenantStoreRepository } from './tenantStore.js';
const config={supabaseUrl:'https://recruitos-test.supabase.co',serviceRoleKey:'server-only-test-secret',tenantId:'9d2aa51c-c29c-4602-8d2c-60a19c482218'};
const baseRow={id:'submission-1',submissionId:'submission-1',candidateId:'candidate-1',requirementId:'requirement-1',clientId:null,recruiterId:null,vendorId:null,source:'Direct',stage:'Screening',status:'Screening',submittedAt:'2026-11-28T10:00:00.000Z',createdAt:'2026-11-28T10:00:00.000Z',updatedAt:'2026-11-29T10:00:00.000Z',pipelineHistory:[]};
test('submission detail adapter sends immutable configured tenant and omits PII by default',async()=>{
 let captured;const repository=createTenantStoreRepository({...config,fetchImpl:async(url,init)=>{captured={url:new URL(url),init};return Response.json({projection_ready:true,total:1,rows:[baseRow]});}});
 const result=await repository.getSubmissionRegistryRecord('submission-1');assert.equal(result.record.id,'submission-1');
 assert.equal(captured.url.pathname,'/rest/v1/rpc/recruitos_get_submission_registry_record');
 assert.deepEqual(JSON.parse(captured.init.body),{p_tenant_id:config.tenantId,p_record_id:'submission-1',p_include_candidate_pii:false});
});
test('submission detail adapter requests candidate name only for authorized caller',async()=>{
 let body;const repository=createTenantStoreRepository({...config,fetchImpl:async(_url,init)=>{body=JSON.parse(init.body);return Response.json({projection_ready:true,total:1,rows:[{...baseRow,candidateName:'A Candidate'}]});}});
 const result=await repository.getSubmissionRegistryRecord('submission-1',{includeCandidatePii:true});
 assert.equal(body.p_include_candidate_pii,true);assert.equal(result.record.candidateName,'A Candidate');
});
test('submission detail adapter rejects invalid IDs and unknown options before network access',async()=>{
 let called=false;const repository=createTenantStoreRepository({...config,fetchImpl:async()=>{called=true;return Response.json({projection_ready:true,total:0,rows:[]});}});
 await assert.rejects(repository.getSubmissionRegistryRecord(' bad '),/detail query is invalid/);
 await assert.rejects(repository.getSubmissionRegistryRecord('submission/1'),/detail query is invalid/);
 await assert.rejects(repository.getSubmissionRegistryRecord('submission\\1'),/detail query is invalid/);
 await assert.rejects(repository.getSubmissionRegistryRecord('submission-1',{tenantId:'other'}),/detail query is invalid/);
 await assert.rejects(repository.getSubmissionRegistryRecord('submission-1',{includeCandidatePii:'yes'}),/detail query is invalid/);
 assert.equal(called,false);
});
test('submission detail adapter rejects PII in an unauthorized RPC response',async()=>{
 const repository=createTenantStoreRepository({...config,fetchImpl:async()=>Response.json({projection_ready:true,total:1,rows:[{...baseRow,candidateName:'A Candidate'}]})});
 await assert.rejects(repository.getSubmissionRegistryRecord('submission-1'),/authorized projection/i);
});
test('submission detail adapter does not leak upstream bodies or service key',async()=>{
 const repository=createTenantStoreRepository({...config,fetchImpl:async()=>new Response('private SQL details',{status:500})});
 await assert.rejects(repository.getSubmissionRegistryRecord('submission-1'),error=>{
  assert.match(error.message,/HTTP 500/);assert.equal(error.message.includes(config.serviceRoleKey),false);
  assert.equal(error.message.includes('private SQL details'),false);return true;
 });
});
