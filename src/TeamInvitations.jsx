import { useEffect, useState } from 'react';

export default function TeamInvitations(){
 const [email,setEmail]=useState(''),[roleId,setRoleId]=useState('recruiter'),[items,setItems]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[roles,setRoles]=useState([]),[inviteLink,setInviteLink]=useState('');
 async function load(){const response=await fetch('/api/team/invitations',{credentials:'same-origin'});const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||'Could not load invitations.');setItems(result.invitations||[])}
 useEffect(()=>{load().catch(e=>setError(e.message));fetch('/api/roles',{credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(v=>{if(v&&Array.isArray(v.roles))setRoles(v.roles.filter(x=>x.id!=='owner'))}).catch(()=>{})},[]);
 async function create(event){event.preventDefault();setBusy(true);setError('');setNotice('');try{const response=await fetch('/api/team/invitations',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,roleId,expiresInDays:7})});const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||'Could not create invitation.');setInviteLink(result.acceptUrl||result.token);try{await navigator.clipboard?.writeText(result.acceptUrl||result.token);setNotice('Invitation link created and copied. Share it with '+email+'.')}catch{setNotice('Invitation link created. Copy and share the link below with '+email+'.')}setEmail('');await load()}catch(e){setError(e.message)}finally{setBusy(false)}}
 async function revoke(id){setError('');setNotice('');try{const response=await fetch('/api/team/invitations/'+id,{method:'DELETE',credentials:'same-origin'});const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||'Could not revoke invitation.');setNotice('Invitation revoked.');await load()}catch(e){setError(e.message)}}
 return <section className="panel" style={{padding:24}}>
  <div className="panel-heading"><div><h2>Team access</h2><p>Invite recruiters and managers to this agency workspace.</p></div></div>
  <form onSubmit={create} style={{display:'grid',gridTemplateColumns:'minmax(220px,1fr) minmax(180px,240px) auto',gap:12,alignItems:'end',margin:'20px 0'}}>
   <label>Work email<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@company.com"/></label>
   <label>Workspace role<select value={roleId} onChange={e=>setRoleId(e.target.value)}>{(roles.length?roles:[{id:'recruiter',name:'Recruiter'},{id:'viewer',name:'Viewer'}]).map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
   <button className="primary-button" disabled={busy}>{busy?'Creating…':'Create invitation'}</button>
  </form>
  {error&&<p className="auth-error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{inviteLink&&<label>One-time invitation link<input readOnly value={inviteLink} onFocus={e=>e.target.select()}/></label>}
  <div className="table-wrap"><table><thead><tr><th>Email</th><th>Role</th><th>Status</th><th>Expires</th><th>Action</th></tr></thead><tbody>
   {items.map(item=><tr key={item.id}><td>{item.email}</td><td>{item.role_id}</td><td>{item.status}</td><td>{new Date(item.expires_at).toLocaleString('en-IN')}</td><td>{item.status==='pending'?<button type="button" className="secondary-button" onClick={()=>revoke(item.id)}>Revoke</button>:'—'}</td></tr>)}
   {!items.length&&<tr><td colSpan="5">No invitations yet.</td></tr>}
  </tbody></table></div>
 </section>
}
