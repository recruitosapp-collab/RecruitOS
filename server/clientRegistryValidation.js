const CLIENT_STATUSES = new Set(['Lead', 'Active', 'Paused', 'Inactive'])
const LEAD_STAGES = new Set(['New', 'Contacted', 'Meeting Scheduled', 'Qualified', 'Proposal Sent', 'Requirements Shared', 'Negotiation', 'Agreement Signed', 'Converted', 'Lost'])

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
function text(value) {
  return value == null ? '' : String(value).trim()
}
function validDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}
function businessSnapshot(client) {
  const copy = { ...client }
  delete copy.createdAt
  delete copy.createdBy
  delete copy.updatedAt
  delete copy.updatedBy
  return JSON.stringify(copy)
}
function same(left, right) {
  return JSON.stringify(left) === JSON.stringify(right)
}

export function validateClientWorkspace(nextWorkspace, previousWorkspace = null) {
  const clients = nextWorkspace?.clients
  if (!Array.isArray(clients)) return 'Client CRM records must be an array.'
  if (clients.length > 10000) return 'The client register exceeds the 10,000-record limit.'

  const previousClients = Array.isArray(previousWorkspace?.clients) ? previousWorkspace.clients : []
  const previousById = new Map(previousClients.map((client) => [text(client?.id), client]))
  const ids = new Set()
  const codes = new Set()
  const clientById = new Map()

  for (const client of clients) {
    if (!isRecord(client)) return 'Each client record must be an object.'
    const id = text(client.id)
    const company = text(client.company)
    const status = text(client.status)
    const recordCode = text(client.recordCode).toLowerCase()
    if (!id || id.length > 120 || ids.has(id)) return 'Client IDs must be present, valid and unique.'
    ids.add(id)
    clientById.set(id, client)
    if (!company || company.length > 200) return 'Client company name is required and must not exceed 200 characters.'
    if (!CLIENT_STATUSES.has(status)) return 'Client status is invalid.'
    if (client.leadStage && !LEAD_STAGES.has(text(client.leadStage))) return 'Client lead stage is invalid.'
    if (recordCode) {
      if (recordCode.length > 120 || codes.has(recordCode)) return 'Client codes must be unique and must not exceed 120 characters.'
      codes.add(recordCode)
    }
    if (text(client.gstin).length > 32 || text(client.industry).length > 120 || text(client.companySize).length > 40) return 'Client industry, company size or GSTIN exceeds its supported length.'
    if (text(client.contact).length > 120 || text(client.email).length > 254 || text(client.phone).length > 40) return 'Client primary contact details exceed their supported length.'
    if (client.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text(client.email))) return 'Client primary contact email is invalid.'
    if (client.followUp && !validDateOnly(text(client.followUp))) return 'Client follow-up date must be a valid calendar date.'
    if (text(client.billingAddress).length > 1000 || text(client.notes).length > 5000) return 'Client billing address or notes exceed their supported length.'

    const contacts = client.contacts === undefined ? [] : client.contacts
    const activities = client.activities === undefined ? [] : client.activities
    if (!Array.isArray(contacts) || contacts.length > 100) return 'Client contacts must be an array of at most 100 records.'
    if (!Array.isArray(activities) || activities.length > 10000) return 'Client activity history must be an array of at most 10,000 records.'

    const contactIds = new Set()
    for (const contact of contacts) {
      if (!isRecord(contact)) return 'Each client contact must be an object.'
      const contactId = text(contact.id)
      const name = text(contact.name)
      if (!contactId || contactId.length > 120 || contactId === 'primary' || contactIds.has(contactId)) return 'Additional client contact IDs must be present, unique and different from primary.'
      contactIds.add(contactId)
      if (!name || name.length > 120 || text(contact.title).length > 120 || text(contact.email).length > 254 || text(contact.phone).length > 40) return 'Client contact details are incomplete or exceed their supported length.'
      if (contact.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text(contact.email))) return 'A client contact email is invalid.'
    }

    const activityIds = new Set()
    for (const activity of activities) {
      if (!isRecord(activity)) return 'Each client activity must be an object.'
      const activityId = text(activity.id)
      if (!activityId || activityId.length > 120 || activityIds.has(activityId)) return 'Client activity IDs must be present and unique.'
      activityIds.add(activityId)
      if (!text(activity.action) || text(activity.action).length > 120 || text(activity.details).length > 2000) return 'Client activity action or details are invalid.'
      if (activity.at && !Number.isFinite(Date.parse(activity.at))) return 'Client activity timestamp is invalid.'
    }

    const previous = previousById.get(id)
    if (previous) {
      if (text(previous.recordCode) !== text(client.recordCode)) return 'A client code cannot be changed after the client has been projected.'
      const previousContacts = Array.isArray(previous.contacts) ? previous.contacts : []
      const nextContactsById = new Map(contacts.map((contact) => [text(contact.id), contact]))
      for (const contact of previousContacts) {
        if (!nextContactsById.has(text(contact.id)) || !same(contact, nextContactsById.get(text(contact.id)))) return 'Existing client contacts are append-only; add a new contact instead of rewriting or removing history.'
      }
      const previousActivities = Array.isArray(previous.activities) ? previous.activities : []
      const nextActivitiesById = new Map(activities.map((activity) => [text(activity.id), activity]))
      for (const activity of previousActivities) {
        if (!nextActivitiesById.has(text(activity.id)) || !same(activity, nextActivitiesById.get(text(activity.id)))) return 'Client activity history is append-only and cannot be edited or removed.'
      }
    }
  }

  for (const previous of previousClients) {
    if (!ids.has(text(previous?.id))) return 'Client records cannot be deleted; mark the relationship Inactive instead.'
  }

  const data = nextWorkspace?.workspaceData || {}
  for (const invoice of Array.isArray(data.Invoices) ? data.Invoices : []) {
    const clientId = text(invoice?.clientId)
    if (!clientId) continue
    const client = clientById.get(clientId)
    if (!client) return 'An invoice references a client that is not in the tenant client register.'
    if (text(client.company).toLowerCase() !== text(invoice.client).toLowerCase()) return 'An invoice client snapshot conflicts with its authoritative client record.'
  }
  for (const receipt of Array.isArray(data.Collections) ? data.Collections : []) {
    const clientId = text(receipt?.clientId)
    if (clientId && !clientById.has(clientId)) return 'A payment receipt references a client that is not in the tenant client register.'
  }
  return ''
}

/** Server-stamp client audit fields; preserve existing activity/contact history. */
export function applyClientAudit(nextWorkspace, previousWorkspace, actor, {
  at = new Date().toISOString(),
  createId = () => '',
} = {}) {
  if (!isRecord(nextWorkspace) || !Array.isArray(nextWorkspace.clients)) return nextWorkspace
  const previousClients = Array.isArray(previousWorkspace?.clients) ? previousWorkspace.clients : []
  const previousById = new Map(previousClients.map((client) => [text(client?.id), client]))
  const actorId = text(actor?.id) || 'system'

  const clients = nextWorkspace.clients.map((client) => {
    if (!isRecord(client)) return client
    const previous = previousById.get(text(client.id)) || null
    const previousActivities = new Map((Array.isArray(previous?.activities) ? previous.activities : []).map((item) => [text(item?.id), item]))
    const previousContacts = new Map((Array.isArray(previous?.contacts) ? previous.contacts : []).map((item) => [text(item?.id), item]))
    const contacts = Array.isArray(client.contacts) ? client.contacts.map((contact) => {
      if (!isRecord(contact)) return contact
      const id = text(contact.id)
      if (id && previousContacts.has(id) && same(contact, previousContacts.get(id))) return previousContacts.get(id)
      return { ...contact, id: id || createId() }
    }) : client.contacts
    const activities = Array.isArray(client.activities) ? client.activities.map((activity) => {
      if (!isRecord(activity)) return activity
      const id = text(activity.id)
      if (id && previousActivities.has(id) && same(activity, previousActivities.get(id))) return previousActivities.get(id)
      return { ...activity, id: id || createId(), at, by: actorId }
    }) : client.activities
    const normalized = { ...client, contacts, activities }
    const changed = !previous || businessSnapshot(normalized) !== businessSnapshot(previous)
    return {
      ...normalized,
      createdAt: previous?.createdAt || at,
      createdBy: previous ? (previous.createdBy || 'legacy-import') : actorId,
      updatedAt: changed ? at : (previous?.updatedAt || at),
      updatedBy: changed ? actorId : (previous ? (previous.updatedBy || 'legacy-import') : actorId),
    }
  })
  return { ...nextWorkspace, clients }
}
