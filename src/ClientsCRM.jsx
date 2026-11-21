import { Fragment, useMemo, useState } from 'react'
import RelatedRecordsPanel from './RelatedRecordsPanel'

const statusOptions = ['All', 'Active', 'Lead', 'Paused', 'Inactive']
const leadStages = ['New', 'Contacted', 'Meeting Scheduled', 'Qualified', 'Proposal Sent', 'Requirements Shared', 'Negotiation', 'Agreement Signed', 'Converted', 'Lost']

function downloadActivityCsv(records, filename) {
  const quote = (value) => {
    const safe = String(value ?? '').replace(/^[=+\-@]/, "'$&")
    return '"' + safe.replaceAll('"', '""') + '"'
  }
  const activities = records.flatMap((record) => (record.activities || []).map((activity) => [record.recordCode || record.id, record.company, activity.at, activity.action, activity.details || '']))
    .sort((left, right) => String(right[2] || '').localeCompare(String(left[2] || '')))
  const rows = [['Record ID', 'Company', 'Date', 'Activity', 'Details'], ...activities]
  const url = URL.createObjectURL(new Blob(['\uFEFF' + rows.map((row) => row.map(quote).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function ClientsCRM({
  activePage,
  clients,
  setClients,
  clientSearch,
  setClientSearch,
  clientFilter,
  setClientFilter,
  selectedClient,
  setSelectedClient,
  showClientForm,
  setShowClientForm,
  editingClient,
  openClientForm,
  saveClient,
  clientForm,
  updateClientField,
  convertToClient,
  workspaceData,
  requirements = [],
  candidates = [],
  documents = [],
  setDocuments,
  documentsReady = true,
  settings = {},
  recruiters = [],
}) {
  const [today] = useState(() => {
    const date = new Date()
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
  })
  const isLeads = activePage === 'Leads & CRM'
  const [page, setPage] = useState(1)
  const visibleClients = useMemo(() => clients.filter((client) => {
    const matchesStatus = clientFilter === 'All' || client.status === clientFilter
    const query = clientSearch.trim().toLowerCase()
    const matchesSearch = !query || [client.company, client.contact, client.email, client.industry, client.city]
      .some((value) => value?.toLowerCase().includes(query))
    return matchesStatus && matchesSearch && (isLeads ? client.status === 'Lead' : true)
  }), [clients, clientFilter, clientSearch, isLeads])
  const pageSize = 25
  const pageCount = Math.max(1, Math.ceil(visibleClients.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const pageClients = visibleClients.slice((currentPage - 1) * pageSize, currentPage * pageSize)

  const activeCount = clients.filter((client) => client.status === 'Active').length
  const leadCount = clients.filter((client) => client.status === 'Lead').length
  const followUps = clients.filter((client) => client.followUp && client.status !== 'Paused').length
  const dueFollowUps = clients.filter((client) => client.followUp && client.followUp <= today && client.status !== 'Paused' && (isLeads ? client.status === 'Lead' : client.status !== 'Lead')).sort((a, b) => a.followUp.localeCompare(b.followUp))
  const updateLeadStage = (client, leadStage) => {
    if (leadStage === 'Converted') {
      convertToClient(client.id)
      return
    }
    const at = new Date().toISOString()
    setClients((items) => items.map((item) => item.id === client.id ? { ...item, leadStage, activities: [{ id: 'ACT-' + Date.now(), action: 'Lead stage changed', details: `${client.leadStage || 'New'} → ${leadStage}`, at }, ...(item.activities || [])] } : item))
  }
  const selected = clients.find((client) => client.id === selectedClient?.id) || selectedClient

  return (
    <div className="crm-module">
      <div className="crm-overview">
        <div className="crm-stat panel"><span>All relationships</span><strong>{clients.length}</strong><small>Clients and prospects</small></div>
        <div className="crm-stat panel"><span>Active clients</span><strong>{activeCount}</strong><small>Currently working together</small></div>
        <div className="crm-stat panel"><span>Open leads</span><strong>{leadCount}</strong><small>Prospects in the pipeline</small></div>
        <div className="crm-stat panel"><span>Follow-ups</span><strong>{followUps}</strong><small>Scheduled next steps</small></div>
      </div>
      {dueFollowUps.length > 0 && <section className="panel crm-follow-up-alerts"><div className="panel-heading"><div><h3>Follow-ups due</h3><p>Due today or overdue; select a record to update its next step.</p></div><strong>{dueFollowUps.length}</strong></div><div className="crm-follow-up-list">{dueFollowUps.slice(0, 6).map((client) => <article key={client.id}><div><strong>{client.company}</strong><small>{client.contact || 'No contact'} · {client.leadStage || client.status}</small></div><span>{client.followUp < today ? 'Overdue' : 'Due today'} · {client.followUp}</span><button className="text-button" onClick={() => openClientForm(client)}>Update</button></article>)}</div></section>}
      <div className="crm-workspace crm-workspace-compact">
        <section className="panel crm-list-panel">
          <div className="panel-heading crm-heading">
            <div><h3>{isLeads ? 'Lead pipeline' : 'Client directory'}</h3><p>{isLeads ? 'Keep every prospect and next step moving.' : 'Company contacts and relationship history.'}</p></div>
            <div className="register-row-actions"><button className='secondary-button' onClick={() => downloadDirectoryCsv(visibleClients, isLeads ? 'RecruitOS-leads.csv' : 'RecruitOS-clients.csv')}>↓ Export CSV</button><button className="secondary-button" onClick={() => downloadActivityCsv(visibleClients, isLeads ? 'RecruitOS-lead-activity.csv' : 'RecruitOS-client-activity.csv')}>↓ Export activity</button><button className="primary-button" onClick={() => openClientForm()}>{isLeads ? '＋ Add lead' : '＋ Add client'}</button></div>
          </div>
          {isLeads && <div className="lead-stages">{leadStages.filter((stage) => !['Converted'].includes(stage)).map((stage) => <div key={stage}><span>{stage}</span><strong>{clients.filter((client) => client.status === 'Lead' && (client.leadStage || 'New') === stage).length}</strong></div>)}<div><span>Follow-up scheduled</span><strong>{followUps}</strong></div></div>}
          <div className="crm-toolbar">
            <label className="crm-search"><span>⌕</span><input aria-label="Search clients" placeholder="Search company or contact" value={clientSearch} onChange={(event) => { setPage(1); setClientSearch(event.target.value) }} /></label>
            <select aria-label="Filter by status" value={clientFilter} onChange={(event) => { setPage(1); setClientFilter(event.target.value) }}>{statusOptions.map((status) => <option key={status}>{status}</option>)}</select>
          </div>
          <div className="table-wrap crm-table-wrap">
            <table className="crm-table"><thead><tr><th>COMPANY</th><th>PRIMARY CONTACT</th><th>LOCATION</th><th>STATUS</th><th>NEXT FOLLOW-UP</th><th /></tr></thead>
              <tbody>{pageClients.map((client) => <Fragment key={client.id}><tr className={selected?.id === client.id ? 'selected-row' : ''} onClick={() => setSelectedClient(selected?.id === client.id ? null : client)} aria-expanded={selected?.id === client.id}>
                <td><button className="related-name-button" aria-expanded={selected?.id === client.id} onClick={(event) => { event.stopPropagation(); setSelectedClient(selected?.id === client.id ? null : client) }}><strong>{client.company}</strong><small>{client.recordCode} · {client.industry || 'Industry not set'} · {selected?.id === client.id ? 'Hide related records' : 'Open related records'}</small></button></td>
                <td><span>{client.contact || 'No contact'}</span><small>{client.email}</small></td>
                <td>{client.city || '—'}</td>
                <td>{isLeads ? <select aria-label={'Lead stage for ' + client.company} className="lead-stage-select" value={client.leadStage || 'New'} onClick={(event) => event.stopPropagation()} onChange={(event) => updateLeadStage(client, event.target.value)}>{leadStages.map((stage) => <option key={stage}>{stage}</option>)}</select> : <span className={'status ' + (client.status === 'Active' ? 'status-active' : client.status === 'Paused' ? 'status-hold' : client.status === 'Inactive' ? 'status-filled' : 'status-lead')}>{client.status}</span>}</td>
                <td>{client.followUp ? new Date(client.followUp + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not scheduled'}</td>
                <td><button className="crm-row-action" aria-label={'Edit ' + client.company} onClick={(event) => { event.stopPropagation(); openClientForm(client) }}>•••</button></td>
              </tr>{selected?.id === client.id && <tr className="related-records-row"><td colSpan="6"><RelatedRecordsPanel kind="client" owner={client} workspaceData={workspaceData} requirements={requirements} clients={clients} candidates={candidates} documents={documents} setDocuments={setDocuments} settings={settings} documentsReady={documentsReady} onEdit={openClientForm} onConvert={convertToClient} onAddContact={(clientId, contact) => setClients((previous) => previous.map((item) => item.id === clientId ? { ...item, contacts: [...(item.contacts || []), contact], activities: [{ id: 'ACT-' + Date.now(), action: 'Contact added', details: contact.name + (contact.title ? ' · ' + contact.title : ''), at: new Date().toISOString() }, ...(item.activities || [])] } : item))} /></td></tr>}</Fragment>)}</tbody>
            </table>
            {visibleClients.length > pageSize && <div className="workspace-pagination"><span>Showing {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, visibleClients.length)} of {visibleClients.length}</span><div><button className="secondary-button" disabled={currentPage === 1} onClick={() => setPage((value) => value - 1)}>Previous</button><span>Page {currentPage} of {pageCount}</span><button className="secondary-button" disabled={currentPage === pageCount} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>}
            {visibleClients.length === 0 && <div className="crm-empty"><strong>No relationships found</strong><span>Try a different search or add a new {isLeads ? 'lead' : 'client'}.</span></div>}
          </div>
        </section>
      </div>
      {showClientForm && <div className="crm-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowClientForm(false) }}>
        <section className="crm-modal panel" role="dialog" aria-modal="true" aria-labelledby="client-form-title">
          <div className="panel-heading"><div><h3 id="client-form-title">{editingClient ? 'Edit relationship' : isLeads ? 'Add a lead' : 'Add a client'}</h3><p>Capture the company and the next step.</p></div><button className="more-button" aria-label="Close" onClick={() => setShowClientForm(false)}>×</button></div>
          <form onSubmit={saveClient}>
            <div className="crm-form-grid">
              <label>Client ID<input readOnly value={clientForm.recordCode || editingClient?.recordCode || ''} /></label>
              <label>Company name<input autoFocus required name="company" value={clientForm.company} onChange={updateClientField} placeholder="e.g. Northstar Systems" /></label>
              <label>Industry<input name="industry" value={clientForm.industry} onChange={updateClientField} placeholder="e.g. SaaS" /></label>
              <label>Primary contact<input name="contact" value={clientForm.contact} onChange={updateClientField} placeholder="Full name" /></label>
              <label>Work email<input type="email" name="email" value={clientForm.email} onChange={updateClientField} placeholder="name@company.com" /></label>
              <label>Phone<input type="tel" name="phone" value={clientForm.phone} onChange={updateClientField} placeholder="Phone number" /></label>
              <label>City<input name="city" value={clientForm.city} onChange={updateClientField} placeholder="City" /></label>
              <label>Status<select name="status" value={clientForm.status} onChange={updateClientField}><option>Lead</option><option>Active</option><option>Paused</option></select></label>
              {clientForm.status === 'Lead' && <label>Lead stage<select name="leadStage" value={clientForm.leadStage || 'New'} onChange={updateClientField}>{leadStages.filter((stage) => !['Converted', 'Lost'].includes(stage)).map((stage) => <option key={stage}>{stage}</option>)}</select></label>}
              <label>Company size<select name="companySize" value={clientForm.companySize || ''} onChange={updateClientField}><option value="">Not specified</option><option>1–10</option><option>11–50</option><option>51–200</option><option>201–500</option><option>501–1,000</option><option>1,001+</option></select></label>
              <label>Relationship owner<select name="ownerId" value={clientForm.ownerId || ''} onChange={updateClientField}><option value="">Unassigned</option>{recruiters.filter((person) => person.status === 'Active' || String(person.id) === String(clientForm.ownerId)).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
              <label>GSTIN<input name="gstin" value={clientForm.gstin || ''} onChange={updateClientField} placeholder="Optional" /></label>
              <label className="form-wide">Billing address<textarea rows="2" name="billingAddress" value={clientForm.billingAddress || ''} onChange={updateClientField} placeholder="Address used on agreements and invoices" /></label>
              <label>Lead source<select name="source" value={clientForm.source} onChange={updateClientField}><option>Website</option><option>Referral</option><option>LinkedIn</option><option>Networking</option><option>Outbound</option><option>Other</option></select></label>
              <label className="form-wide">Next follow-up<input type="date" name="followUp" value={clientForm.followUp} onChange={updateClientField} /></label>
              <label className="form-wide">Notes<textarea rows="3" name="notes" value={clientForm.notes} onChange={updateClientField} placeholder="Context, requirements, or next steps" /></label>
            </div>
            <div className="crm-form-actions"><button type="button" className="secondary-button" onClick={() => setShowClientForm(false)}>Cancel</button><button type="submit" className="primary-button">{editingClient ? 'Save changes' : isLeads ? 'Save lead' : 'Save client'}</button></div>
          </form>
        </section>
      </div>}
    </div>
  )
}
