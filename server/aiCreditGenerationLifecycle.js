import { resolveWorkspaceEntitlements } from './entitlementService.js'
import { normalizeAiMonthlyUsage, recordAiCreditUsage } from './aiCreditUsage.js'
import { assertAiCreditLedgerIntegrity } from './aiCreditLedger.js'
import {
  createAiCreditReservation,
  getAiCreditReservationState,
  settleAiCreditReservation,
  refundAiCreditReservation,
} from './aiCreditReservations.js'

function readBilling(settings) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new TypeError('Workspace settings must be an object.')
  }
  const billing = settings.billing ?? {}
  if (!billing || typeof billing !== 'object' || Array.isArray(billing)) {
    throw new TypeError('Workspace billing settings must be an object.')
  }
  return billing
}

function withLedger(settings, billing, ledger) {
  return {
    ...settings,
    billing: { ...billing, aiCreditLedger: ledger },
  }
}

export function reserveLocalAiGeneration({
  settings = {},
  month,
  task,
  generationId,
  at = new Date(),
  idFactory,
}) {
  const billing = readBilling(settings)
  const ledger = assertAiCreditLedgerIntegrity(billing.aiCreditLedger ?? [])
  const priorUsageCredits = normalizeAiMonthlyUsage(billing, month).creditsUsed
  const { entitlements } = resolveWorkspaceEntitlements(settings, at)
  const result = createAiCreditReservation({
    ledger,
    month,
    task,
    generationId,
    credits: 1,
    includedCredits: entitlements.includedAiCredits,
    priorUsageCredits,
    enforcementEnabled: billing.enforcementEnabled === true,
    at,
    idFactory,
  })
  const changed = !result.duplicate || result.ledger.length !== ledger.length
  return {
    ...result,
    settings: changed ? withLedger(settings, billing, result.ledger) : settings,
    changed,
    includedCredits: entitlements.includedAiCredits,
    priorUsageCredits,
    enforced: billing.enforcementEnabled === true,
  }
}

export function settleLocalAiGeneration({
  settings = {},
  month,
  task,
  generationId,
  at = new Date(),
  idFactory,
}) {
  const billing = readBilling(settings)
  const ledger = assertAiCreditLedgerIntegrity(billing.aiCreditLedger ?? [])
  const state = getAiCreditReservationState(ledger, generationId)
  if (!state) throw new Error('AI credit reservation was not found.')
  if (state.status === 'settled') {
    if (state.reservation.task !== task || state.reservation.month !== month) {
      throw new Error('AI generation idempotency key was reused with different task or month details.')
    }
    return { settings, duplicate: true, usageEntry: state.usage, changed: false, state: 'settled' }
  }
  if (state.status !== 'reserved') {
    throw new Error('AI credit reservation is no longer active.')
  }
  if (state.reservation.task !== task || state.reservation.month !== month) {
    throw new Error('AI generation does not match its reserved task and month.')
  }

  const settled = settleAiCreditReservation({ ledger, generationId, at, idFactory })
  const nextBilling = recordAiCreditUsage(billing, task, month, at)
  return {
    ...settled,
    settings: withLedger(settings, nextBilling, settled.ledger),
    changed: true,
    state: 'settled',
  }
}

export function releaseLocalAiGeneration({
  settings = {},
  generationId,
  reason = 'AI generation failed before a successful response',
  actorId = null,
  at = new Date(),
  idFactory,
}) {
  const billing = readBilling(settings)
  const ledger = assertAiCreditLedgerIntegrity(billing.aiCreditLedger ?? [])
  const state = getAiCreditReservationState(ledger, generationId)
  if (!state) throw new Error('AI credit reservation was not found.')
  if (state.status === 'released') {
    return { settings, duplicate: true, changed: false, state: 'released' }
  }
  if (state.status !== 'reserved') {
    throw new Error('Only an outstanding AI reservation can be released automatically.')
  }

  const released = refundAiCreditReservation({ ledger, generationId, reason, actorId, at, idFactory })
  return {
    ...released,
    settings: withLedger(settings, billing, released.ledger),
    changed: !released.duplicate,
    state: 'released',
  }
}
