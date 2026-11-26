import { randomUUID } from 'node:crypto'

const OUTCOMES = new Set(['No Answer', 'Left Message', 'Spoke to Client', 'Promise to Pay', 'Disputed', 'Escalated'])
const BUSINESS_FIELDS = ['invoiceId', 'clientId', 'outcome', 'note', 'nextFollowUpDate', 'promisedPaymentDate']
const SERVER_FIELDS = ['invoiceNumberSnapshot', 'clientNameSnapshot', 'ownerId', 'ownerName', 'contactedAt', 'createdAt', 'createdBy', 'history']
const ALLOWED_FIELDS = new Set(['id', ...BUSINESS_FIELDS, ...SERVER_FIELDS])
const idOf = (record) => record?.id == null ? '' : String(record.id)
const same = (left, right) => JSON.stringify(left ?? null) === JSON.stringify(right ?? null)

function validDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00.000Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function invoiceGross(invoice) {
  const amount = Number(invoice?.amount)
  if (!Number.isFinite(amount) || amount <= 0) return 0
  const adjustments = Array.isArray(invoice.adjustments) ? invoice.adjustments : []
  const net = adjustments.reduce((sum, note) => {
    if (note?.status !== 'Issued') return sum
    const value = Number(note.amount) || 0
    return sum + (note.kind === 'Debit' ? value : note.kind === 'Credit' ? -value : 0)
  }, 0)
  return Math.max(0, Math.round((amount + net + Number.EPSILON) * 100) / 100)
}

function amountForInvoice(receipt, invoice) {
  if (!receipt || receipt.voidedAt || receipt.status === 'Voided') return 0
  const invoiceId = idOf(invoice)
  if (Array.isArray(receipt.allocations)) {
    return receipt.allocations.reduce((sum, allocation) => {
      const matches = String(allocation?.invoiceId || '') === invoiceId
        || (!allocation?.invoiceId && String(allocation?.invoice || '').trim() === String(invoice?.invoice || '').trim())
      return sum + (matches ? Number(allocation.amount) || 0 : 0)
    }, 0)
  }
  const matches = String(receipt.invoiceId || '') === invoiceId
    || (!receipt.invoiceId && String(receipt.invoice || '').trim() === String(invoice?.invoice || '').trim())
  return matches ? Number(receipt.received) || 0 : 0
}

function outstandingBalance(invoice, collections) {
  const received = collections.reduce((sum, receipt) => sum + amountForInvoice(receipt, invoice), 0)
  return Math.max(0, Math.round((invoiceGross(invoice) - received + Number.EPSILON) * 100) / 100)
}

function normalized(value) {
  return String(value || '').trim().toLowerCase()
}

function invoiceClientId(invoice, clients) {
  if (invoice?.clientId != null && String(invoice.clientId).trim()) return String(invoice.clientId)
  const matches = clients.filter((client) => normalized(client.company) === normalized(invoice?.client))
  return matches.length === 1 ? idOf(matches[0]) : ''
}

export function validateCollectionFollowUps(nextWorkspace = {}, previousWorkspace = {}, actor = null, at = new Date().toISOString()) {
  try {
    const nextData = nextWorkspace?.workspaceData || {}
    const previousData = previousWorkspace?.workspaceData || {}
    const followUps = nextData.CollectionFollowUps ?? []
    const previousFollowUps = previousData.CollectionFollowUps ?? []
    const invoices = Array.isArray(nextData.Invoices) ? nextData.Invoices : []
    const collections = Array.isArray(nextData.Collections) ? nextData.Collections : []
    const clients = Array.isArray(nextWorkspace?.clients) ? nextWorkspace.clients : []

    if (!Array.isArray(followUps) || !Array.isArray(previousFollowUps)) return 'Collection follow-up history must be stored as a list.'
    if (followUps.length > 10000 || previousFollowUps.length > 10000) return 'Collection follow-up history exceeds the supported workspace limit.'
    if (!Number.isFinite(Date.parse(at))) return 'Collection follow-up audit time is invalid.'

    const previousById = new Map()
    for (const item of previousFollowUps) {
      const id = idOf(item)
      if (!id || previousById.has(id)) return 'Existing collection follow-up records need unique IDs.'
      previousById.set(id, item)
    }

    const nextIds = new Set()
    let newCount = 0
    const today = String(at).slice(0, 10)

    for (const item of followUps) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return 'A collection follow-up record is invalid.'
      const id = idOf(item)
      if (!/^[A-Za-z0-9:_-]{1,120}$/.test(id)) return 'Every collection follow-up needs a valid stable record ID.'
      if (nextIds.has(id)) return 'Collection follow-up IDs must be unique.'
      nextIds.add(id)
      if (Object.keys(item).some((field) => !ALLOWED_FIELDS.has(field))) return 'A collection follow-up contains unsupported fields.'

      const previous = previousById.get(id)
      if (previous) {
        if (BUSINESS_FIELDS.some((field) => !same(item[field], previous[field]))) {
          return 'Existing collection follow-up events are immutable. Record a new follow-up instead.'
        }
        if (SERVER_FIELDS.some((field) => Object.hasOwn(item, field) && !same(item[field], previous[field]))) {
          return 'Collection follow-up owner, snapshots and audit history cannot be changed.'
        }
        continue
      }

      newCount += 1
      if (SERVER_FIELDS.some((field) => Object.hasOwn(item, field))) {
        return 'Collection follow-up owner, timestamp and audit history are assigned by the server.'
      }
      if (!actor?.id) return 'An authenticated workspace user is required to record a collection follow-up.'

      const invoiceId = String(item.invoiceId || '').trim()
      const clientId = String(item.clientId || '').trim()
      const invoice = invoices.find((row) => idOf(row) === invoiceId)
      const client = clients.find((row) => idOf(row) === clientId)
      if (!invoiceId || !invoice) return 'Choose an invoice that exists in this workspace.'
      if (!clientId || !client) return 'Choose a client that exists in this workspace.'
      if (invoiceClientId(invoice, clients) !== clientId) return 'The collection follow-up client must match the linked invoice client.'
      if (!['Sent', 'Partially Paid', 'Overdue'].includes(invoice.status)) return 'Only issued invoices with an outstanding balance can receive a collection follow-up.'
      if (outstandingBalance(invoice, collections) <= 0.009) return 'The selected invoice has no outstanding balance to follow up.'

      if (!OUTCOMES.has(item.outcome)) return 'Choose a supported collection follow-up outcome.'
      if (typeof item.note !== 'string' || item.note.length > 1000) return 'Collection follow-up notes must be 1,000 characters or fewer.'
      const note = item.note.trim()
      const nextDate = item.nextFollowUpDate || ''
      const promisedDate = item.promisedPaymentDate || ''

      if (nextDate && (!validDateOnly(nextDate) || nextDate < today)) return 'The next collection follow-up date must be a valid date today or later.'
      if (item.outcome === 'Promise to Pay') {
        if (!validDateOnly(promisedDate) || promisedDate < today) return 'A payment promise needs a valid promised payment date today or later.'
        if (!nextDate) return 'A payment promise needs a next follow-up date.'
        if (nextDate < promisedDate) return 'The next follow-up date cannot be earlier than the promised payment date.'
      } else if (promisedDate) {
        return 'A promised payment date is only valid for the Promise to Pay outcome.'
      }
      if (['Disputed', 'Escalated'].includes(item.outcome)) {
        if (note.length < 8) return 'Disputed or escalated collections need a reason of at least 8 characters.'
        if (!nextDate) return 'Disputed or escalated collections need a next follow-up date.'
      }
    }

    if (newCount > 100) return 'Record no more than 100 collection follow-ups in one workspace save.'
    for (const id of previousById.keys()) {
      if (!nextIds.has(id)) return 'Collection follow-up history cannot be deleted.'
    }

    for (const item of previousFollowUps) {
      const invoice = invoices.find((row) => idOf(row) === String(item.invoiceId || ''))
      const client = clients.find((row) => idOf(row) === String(item.clientId || ''))
      if (!invoice) return 'Invoices linked to collection follow-up history cannot be removed.'
      if (!client) return 'Clients linked to collection follow-up history cannot be removed.'
      if (invoiceClientId(invoice, clients) !== String(item.clientId || '')) return 'Invoice client linkage cannot change while collection follow-up history exists.'
    }

    return ''
  } catch (error) {
    return error?.message || 'Collection follow-up data is invalid.'
  }
}

export function applyCollectionFollowUpAudit(nextWorkspace = {}, previousWorkspace = {}, actor = null, at = new Date().toISOString()) {
  const nextData = nextWorkspace.workspaceData || {}
  const previousData = previousWorkspace?.workspaceData || {}
  const previousById = new Map((Array.isArray(previousData.CollectionFollowUps) ? previousData.CollectionFollowUps : []).map((item) => [idOf(item), item]))
  const invoices = Array.isArray(nextData.Invoices) ? nextData.Invoices : []
  const clients = Array.isArray(nextWorkspace.clients) ? nextWorkspace.clients : []
  const actorId = String(actor?.id || '')
  const actorName = String(actor?.name || 'Workspace user')

  const followUps = (Array.isArray(nextData.CollectionFollowUps) ? nextData.CollectionFollowUps : []).map((item) => {
    const id = idOf(item)
    const previous = id ? previousById.get(id) : null
    if (previous) return previous
    const invoice = invoices.find((row) => idOf(row) === String(item.invoiceId || ''))
    const client = clients.find((row) => idOf(row) === String(item.clientId || ''))
    return {
      id: id || randomUUID(),
      invoiceId: String(item.invoiceId || ''),
      clientId: String(item.clientId || ''),
      invoiceNumberSnapshot: invoice?.invoice || '',
      clientNameSnapshot: client?.company || invoice?.client || '',
      outcome: item.outcome,
      note: String(item.note || '').trim(),
      promisedPaymentDate: item.promisedPaymentDate || '',
      nextFollowUpDate: item.nextFollowUpDate || '',
      ownerId: actorId,
      ownerName: actorName,
      contactedAt: at,
      createdAt: at,
      createdBy: actorId,
      history: [{ at, by: actorId, action: 'recorded' }],
    }
  })

  return { ...nextWorkspace, workspaceData: { ...nextData, CollectionFollowUps: followUps } }
}
