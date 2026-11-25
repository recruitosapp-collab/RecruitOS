import { hashPassword } from './passwordAuth.js';
import { createDefaultRoles } from './defaultRoles.js';

const TTL_DEFAULT_DAYS = 7;
function roleKeyFor(role){if(role?.id==='owner')return 'owner';if(role?.id==='viewer')return 'viewer';return role?.canManageTeam?'admin':'recruiter'}

function json(body,status=200,headers={}){return Response.json(body,{status,headers:{'Cache-Control':'no-store',...headers}})}
function cookieValue(request,name){const part=String(request.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='));if(!part)return '';try{return decodeURIComponent(part.slice(name.length+1))}catch{return ''}}
function cookie(token){return 'recruitos_session='+encodeURIComponent(token)+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800; Secure'}
function readBody(request){return request.text().then(raw=>{if(new TextEncoder().encode(raw).byteLength>16384)return {error:'Request is too large.',status:413};try{const value=raw?JSON.parse(raw):{};return value&&typeof value==='object'&&!Array.isArray(value)?{value}:{error:'JSON body must be an object.',status:400}}catch{return {error:'Invalid JSON.',status:400}}})}
function cleanEmail(value){return String(value||'').trim().toLowerCase()}
function validEmail(value){return value.length<=254&&/^\S+@\S+\.\S+$/.test(value)}
function randomToken(){const bytes=new Uint8Array(32);globalThis.crypto.getRandomValues(bytes);return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')}
async function digest(token){const bytes=new TextEncoder().encode(token);const hash=await globalThis.crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')}
function expiry(days,now){const n=Number(days??TTL_DEFAULT_DAYS);if(!Number.isInteger(n)||n<1||n>30)throw Object.assign(new Error('Invitation expiry must be 1 to 30 days.'),{status:400});return new Date(now()+n*86400000).toISOString()}
async function authenticate(request,{sessions,stores,now}){const token=cookieValue(request,'recruitos_session');if(!token)return {response:json({error:'Sign in required.'},401)};const users=await stores.readStore('users');if(!Array.isArray(users))return {response:json({error:'Workspace user store is unavailable.'},503)};const session=await sessions.get(token);if(!session||!Number.isFinite(session.expiresAt)||session.expiresAt<=now())return {response:json({error:'Sign in required.'},401)};const actor=users.find(u=>u.id===session.userId&&u.active!==false);if(!actor)return {response:json({error:'Sign in required.'},401)};return {actor}}
function publicUser(user,roles){const role=roles.find(r=>r?.id===user.roleId)||roles.find(r=>r?.name===user.role);return {id:user.id,name:user.name,email:user.email,role:role?.name||'Viewer',roleId:role?.id||'viewer',isOwner:Boolean(user.isOwner),reportsToId:null,permissions:{modules:Array.isArray(role?.modules)?role.modules:[],canEdit:Boolean(role?.canEdit),canManageTeam:Boolean(role?.canManageTeam)||Boolean(user.isOwner)}}}

export function createInvitationRepository({supabaseUrl,serviceRoleKey,fetchImpl=globalThis.fetch}){
 const base=new URL(String(supabaseUrl||''));
 if(base.protocol!=='https:'||base.pathname!=='/'||base.search||base.hash||!serviceRoleKey)throw new Error('Invitation service is not configured.');
 async function call(path,init={}){const response=await fetchImpl(new URL(path,base),{...init,headers:{apikey:serviceRoleKey,Authorization:'Bearer '+serviceRoleKey,Accept:'application/json',...init.headers}});if(!response.ok)throw Object.assign(new Error('Invitation database request failed (HTTP '+response.status+').'),{status:response.status});const raw=await response.text();if(!raw)return null;try{return JSON.parse(raw)}catch{throw new Error('Invitation database returned invalid data.')}}
 async function rpc(name,body){return call('/rest/v1/rpc/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})}
 return Object.freeze({
  createAgency:input=>rpc('recruitos_create_agency_owner_invitation',{p_tenant_id:input.tenantId,p_agency_name:input.agencyName,p_email:input.email,p_token_digest:input.tokenDigest,p_expires_at:input.expiresAt,p_invited_by_email:input.invitedByEmail}),
  createTeam:input=>rpc('recruitos_create_workspace_invitation',{p_tenant_id:input.tenantId,p_email:input.email,p_role_id:input.roleId,p_role_key:input.roleKey,p_token_digest:input.tokenDigest,p_invited_by_user_id:input.invitedByUserId,p_invited_by_email:input.invitedByEmail,p_expires_at:input.expiresAt}),
  findByDigest:async tokenDigest=>{const u=new URL('/rest/v1/workspace_invitations',base);u.searchParams.set('select','id,tenant_id,email,role_id,role_key,invitation_type,status,expires_at');u.searchParams.set('token_digest','eq.'+tokenDigest);u.searchParams.set('limit','1');const rows=await call(u.pathname+u.search);return Array.isArray(rows)?rows[0]||null:null},
  list:async tenantId=>{const u=new URL('/rest/v1/workspace_invitations',base);u.searchParams.set('select','id,email,role_id,role_key,status,expires_at,created_at,invitation_type');u.searchParams.set('tenant_id','eq.'+tenantId);u.searchParams.set('order','created_at.desc');u.searchParams.set('limit','100');const rows=await call(u.pathname+u.search);if(!Array.isArray(rows))throw new Error('Invitation list is unavailable.');return rows},
  revoke:(tenantId,id)=>rpc('recruitos_revoke_workspace_invitation',{p_tenant_id:tenantId,p_invitation_id:id}),
  accept:(tokenDigest,email,user)=>rpc('recruitos_accept_workspace_invitation',{p_token_digest:tokenDigest,p_email:email,p_user:user}),
 });
}

export async function handleInvitationRoute(request,ctx){
 const {sessions,stores,platformAdmin,createTenantStores,createTenantSessions,repository,tenantId,now=()=>Date.now()}=ctx;
 const url=new URL(request.url),path=url.pathname;
 if(!path.startsWith('/api/team/invitations')&&!path.startsWith('/api/platform-admin/agencies/invitations'))return null;
 const origin=request.headers.get('origin');if(origin){try{if(new URL(origin).origin!==url.origin)return json({error:'Origin is not allowed.'},403)}catch{return json({error:'Origin is not allowed.'},403)}}
 try{
  if(path==='/api/team/invitations/accept'&&request.method==='POST'){
   const parsed=await readBody(request);if(parsed.error)return json({error:parsed.error},parsed.status);
   const token=String(parsed.value.token||'').trim(),name=String(parsed.value.name||'').trim().slice(0,100),password=String(parsed.value.password||'');
   if(!/^[a-f0-9]{64}$/i.test(token)||!name||password.length<12||password.length>256)return json({error:'Enter a valid invitation token, name, and password of at least 12 characters.'},400);
   const tokenDigest=await digest(token),invite=await repository.findByDigest(tokenDigest);
   if(!invite||invite.status!=='pending')return json({error:'Invitation is invalid, expired, or already used.'},410);
   if(Date.parse(invite.expires_at)<=now())return json({error:'Invitation has expired. Ask the administrator to send a new one.'},410);
   const email=cleanEmail(invite.email),targetStores=createTenantStores(invite.tenant_id),targetSessions=createTenantSessions(invite.tenant_id);
   let roles=await targetStores.readStore('roles');if(roles==null){roles=createDefaultRoles();await targetStores.writeStore('roles',roles)}if(!Array.isArray(roles))return json({error:'Workspace role definitions are unavailable.'},503);
   const role=roles.find(r=>r?.id===invite.role_id);if(!role)return json({error:'The invited workspace role is no longer available.'},409);
   const credentials=await hashPassword(password),user={id:globalThis.crypto.randomUUID(),name,email,roleId:invite.role_id,isOwner:invite.role_key==='owner',reportsToId:null,...credentials,active:true,createdAt:new Date(now()).toISOString()};
   // Create the tenant-scoped session before consuming the one-time invitation.
   // If session persistence fails, the invitation remains pending and can be retried.
   const session=await targetSessions.create(user.id,8*60*60*1000);
   let accepted;
   try { accepted=await repository.accept(tokenDigest,email,user); }
   catch(error){try{await targetSessions.revoke(session.token)}catch{};throw error}
   const acceptedType=accepted?.invitationType??accepted?.invitation_type;
   if(!accepted||acceptedType!==invite.invitation_type){try{await targetSessions.revoke(session.token)}catch{};return json({error:'Invitation acceptance could not be confirmed.'},503)}
   const response=json({user:publicUser(user,roles),tenantId:invite.tenant_id,sessionCreated:true},201,{ 'Set-Cookie':cookie(session.token)});response.headers.append('Set-Cookie','recruitos_tenant_id='+encodeURIComponent(invite.tenant_id)+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800; Secure');return response;
  }
  const auth=await authenticate(request,{sessions,stores,now});if(auth.response)return auth.response;
  const actor=auth.actor,email=cleanEmail(actor.email);
  if(path.startsWith('/api/platform-admin/agencies/invitations')){
   if(request.method!=='POST')return json({error:'Method not allowed.'},405);
   if(!await platformAdmin.isActiveAdmin(email))return json({error:'Platform administrator access is required.'},403);
   const parsed=await readBody(request);if(parsed.error)return json({error:parsed.error},parsed.status);
   const agencyName=String(parsed.value.agencyName||'').trim().slice(0,200),inviteEmail=cleanEmail(parsed.value.email);
   if(!agencyName||!validEmail(inviteEmail))return json({error:'Enter an agency name and valid owner email.'},400);
   const token=randomToken(),expiresAt=expiry(parsed.value.expiresInDays,now),tenant=globalThis.crypto.randomUUID();
   const created=await repository.createAgency({tenantId:tenant,agencyName,email:inviteEmail,tokenDigest:await digest(token),expiresAt,invitedByEmail:email});
   await platformAdmin.writeAudit({actorEmail:email,action:'invite_agency_owner',entityType:'AgencyInvitation',entityId:created.invitationId,targetTenantId:tenant,details:{agencyName,email:inviteEmail,expiresAt}});
   return json({invitation:created,token,acceptUrl:new URL('/invite/accept?token='+encodeURIComponent(token),url.origin).href},201);
  }
  if(path==='/api/team/invitations'&&request.method==='GET'){const roles=await stores.readStore('roles'),actorRole=Array.isArray(roles)?roles.find(r=>r?.id===actor.roleId):null;if(!actor.isOwner&&!actorRole?.canManageTeam)return json({error:'Team management permission is required.'},403);return json({invitations:await repository.list(tenantId)})}
  if(path==='/api/team/invitations'&&request.method==='POST'){
   const roles=await stores.readStore('roles'),actorRole=Array.isArray(roles)?roles.find(r=>r?.id===actor.roleId):null;
   if(!actor.isOwner&&!actorRole?.canManageTeam)return json({error:'Team management permission is required.'},403);
   const parsed=await readBody(request);if(parsed.error)return json({error:parsed.error},parsed.status);
   const inviteEmail=cleanEmail(parsed.value.email),roleId=String(parsed.value.roleId||'');
   const role=Array.isArray(roles)?roles.find(r=>r?.id===roleId):null,roleKey=roleKeyFor(role);
   if(!validEmail(inviteEmail)||!role||!roleKey||roleKey==='owner')return json({error:'Choose a valid team email and an allowed non-owner role.'},400);
   const token=randomToken(),expiresAt=expiry(parsed.value.expiresInDays,now);
   const created=await repository.createTeam({tenantId,email:inviteEmail,roleId,roleKey,tokenDigest:await digest(token),invitedByUserId:actor.id,invitedByEmail:email,expiresAt});
   return json({invitation:created,token,acceptUrl:new URL('/invite/accept?token='+encodeURIComponent(token),url.origin).href},201);
  }
  const revokeMatch=path.match(/^\/api\/team\/invitations\/([0-9a-f-]{36})$/i);
  if(revokeMatch&&request.method==='DELETE'){
   const roles=await stores.readStore('roles'),actorRole=Array.isArray(roles)?roles.find(r=>r?.id===actor.roleId):null;
   if(!actor.isOwner&&!actorRole?.canManageTeam)return json({error:'Team management permission is required.'},403);
   const revoked=await repository.revoke(tenantId,revokeMatch[1]);return revoked?json({ok:true}):json({error:'Pending invitation not found.'},404);
  }
  return json({error:'Not found.'},404);
 }catch(error){const status=Number(error?.status)||503;return json({error:status===400?error.message:'Invitation could not be completed. Check the workspace setup and try again.'},status)}
}
