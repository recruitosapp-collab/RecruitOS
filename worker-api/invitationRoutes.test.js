import test from 'node:test';
import assert from 'node:assert/strict';
import { handleInvitationRoute } from './invitationRoutes.js';

const tenant='6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43';
const user={id:'user-1',name:'Owner',email:'owner@example.com',roleId:'owner',isOwner:true,active:true};
function req(path,method='GET',body,headers={}){return new Request('https://preview.recruitos.test'+path,{method,headers:{Cookie:'recruitos_session=session-token',...(body?{'Content-Type':'application/json'}:{}),...headers},body:body?JSON.stringify(body):undefined})}
function context(overrides={}) {
 const calls=[];
 const roles=[{id:'owner',name:'Agency Owner',canManageTeam:true,modules:['Dashboard'],canEdit:true},{id:'recruitment-manager',name:'Recruitment Manager',canManageTeam:true,modules:['Dashboard'],canEdit:true},{id:'recruiter',name:'Recruiter',canManageTeam:false,modules:['Dashboard'],canEdit:true},{id:'viewer',name:'Viewer',canManageTeam:false,modules:['Dashboard'],canEdit:false}];
 const stores={async readStore(key){return key==='users'?[user]:key==='roles'?roles:[]}};
 const sessions={async get(){return {userId:user.id,expiresAt:Date.now()+60000}},async create(id){calls.push(['session',id]);return {token:'new-session'}}};
 const repository={async createAgency(input){calls.push(['agency',input]);return {invitationId:'invite-1',tenantId:input.tenantId}},async createTeam(input){calls.push(['team',input]);return {invitationId:'invite-2',tenantId}},async list(){return []},async revoke(){return true},async findByDigest(){return null},async accept(){return null}};
 const platformAdmin={async isActiveAdmin(){return true},async writeAudit(input){calls.push(['audit',input])}};
 return {ctx:{sessions,stores,platformAdmin,repository,tenantId:tenant,createTenantStores:()=>stores,createTenantSessions:()=>sessions,now:()=>Date.now(),...overrides},calls};
}
test('Platform Admin can create a new agency owner invitation with a one-time token',async()=>{
 const h=context();const response=await handleInvitationRoute(req('/api/platform-admin/agencies/invitations','POST',{agencyName:'Northstar Search',email:'owner@northstar.example'}),h.ctx);
 assert.equal(response.status,201);const body=await response.json();assert.equal(body.invitation.tenantId.length,36);assert.match(body.token,/^[a-f0-9]{64}$/);assert.match(body.acceptUrl,/invite\/accept\?token=/);assert.ok(h.calls.some(x=>x[0]==='audit'));
});
test('workspace team invitation requires a team-management role and rejects owner elevation',async()=>{
 const h=context();const denied=await handleInvitationRoute(req('/api/team/invitations','POST',{email:'new@example.com',roleId:'owner'}),h.ctx);
 assert.equal(denied.status,400);
 const allowed=await handleInvitationRoute(req('/api/team/invitations','POST',{email:'new@example.com',roleId:'recruiter'}),h.ctx);
 assert.equal(allowed.status,201);assert.equal(h.calls.find(x=>x[0]==='team')[1].roleKey,'recruiter');
});
test('cross-origin invitation requests are rejected before authentication or mutation',async()=>{
 const h=context();const response=await handleInvitationRoute(req('/api/team/invitations','POST',{email:'new@example.com',roleId:'recruiter'},{Origin:'https://attacker.example'}),h.ctx);
 assert.equal(response.status,403);assert.equal(h.calls.length,0);
});
test('invitation acceptance rejects unknown tokens without creating a session',async()=>{
 const h=context();const response=await handleInvitationRoute(req('/api/team/invitations/accept','POST',{token:'a'.repeat(64),name:'New Recruiter',password:'long-enough-password'}),h.ctx);
 assert.equal(response.status,410);assert.equal(h.calls.length,0);
});

test('valid owner invitation creates tenant user and tenant-bound session cookie',async()=>{
 const h=context();const token='b'.repeat(64),writes=[];
 h.ctx.repository.findByDigest=async()=>({id:'invite-owner',tenant_id:tenant,email:'owner@agency.example',role_id:'owner',role_key:'owner',invitation_type:'agency_owner',status:'pending',expires_at:new Date(Date.now()+60000).toISOString()});
 h.ctx.repository.accept=async()=>({tenantId:tenant,userId:'new-owner',roleId:'owner',roleKey:'owner',invitationType:'agency_owner'});
 h.ctx.createTenantStores=()=>({async readStore(key){return key==='roles'?null:[]},async writeStore(key,value){writes.push([key,value])}});
 h.ctx.createTenantSessions=()=>({async create(){return {token:'tenant-session-token'}}});
 const response=await handleInvitationRoute(req('/api/team/invitations/accept','POST',{token,name:'Agency Owner',password:'a-very-long-password-123'}),h.ctx);
 assert.equal(response.status,201);assert.match(response.headers.get('set-cookie'),/recruitos_session=/);
 assert.match(response.headers.get('set-cookie'),/recruitos_tenant_id=/);
 assert.equal(writes[0][0],'roles');assert.equal((await response.json()).tenantId,tenant);
});

test('session persistence failure leaves a valid invitation unconsumed',async()=>{
 const h=context(),token='c'.repeat(64);let acceptCalls=0;
 h.ctx.repository.findByDigest=async()=>({id:'invite-team',tenant_id:tenant,email:'new@agency.example',role_id:'recruiter',role_key:'recruiter',invitation_type:'team_member',status:'pending',expires_at:new Date(Date.now()+60000).toISOString()});
 h.ctx.repository.accept=async()=>{acceptCalls++;return {invitationType:'team_member'}};
 h.ctx.createTenantSessions=()=>({async create(){throw new Error('session store unavailable')}});
 const response=await handleInvitationRoute(req('/api/team/invitations/accept','POST',{token,name:'New Recruiter',password:'a-very-long-password-123'}),h.ctx);
 assert.equal(response.status,503);assert.equal(acceptCalls,0);
});

test('failed invite consumption revokes the provisional tenant session',async()=>{
 const h=context(),token='d'.repeat(64);let revoked='';
 h.ctx.repository.findByDigest=async()=>({id:'invite-team',tenant_id:tenant,email:'new@agency.example',role_id:'recruiter',role_key:'recruiter',invitation_type:'team_member',status:'pending',expires_at:new Date(Date.now()+60000).toISOString()});
 h.ctx.repository.accept=async()=>{throw new Error('database unavailable')};
 h.ctx.createTenantSessions=()=>({async create(){return {token:'provisional-session'}},async revoke(value){revoked=value}});
 const response=await handleInvitationRoute(req('/api/team/invitations/accept','POST',{token,name:'New Recruiter',password:'a-very-long-password-123'}),h.ctx);
 assert.equal(response.status,503);assert.equal(revoked,'provisional-session');
});
