const DEFAULT_FINANCE_APPROVER_ROLE_IDS = new Set(['owner', 'super-admin', 'finance-manager'])
const PRIVILEGED_INVOICE_STATUSES = new Set(['Approved', 'Sent'])
const PRIVILEGED_ADJUSTMENT_STATUSES = new Set(['Approved', 'Issued'])

export function roleCanApproveFinance(role) {
  if (!role) return false
  if (typeof role.canApproveFinance === 'boolean') return role.canApproveFinance
  return Boolean(role.builtIn && DEFAULT_FINANCE_APPROVER_ROLE_IDS.has(role.id))
}

export function userCanApproveFinance(user, role) {
  return Boolean(user?.isOwner || user?.roleId === 'owner' || roleCanApproveFinance(role))
}

const recordId = (record, fallback = '') => String(record?.id || record?.number || fallback)

export function validateFinanceApprovalTransitions(nextWorkspace, previousWorkspace, actor, role) {
  const allowed = userCanApproveFinance(actor, role)
  const nextInvoices = Array.isArray(nextWorkspace?.workspaceData?.Invoices) ? nextWorkspace.workspaceData.Invoices : []
  const previousInvoices = Array.isArray(previousWorkspace?.workspaceData?.Invoices) ? previousWorkspace.workspaceData.Invoices : []
  const previousById = new Map(previousInvoices.map((invoice) => [recordId(invoice), invoice]))

  for (const invoice of nextInvoices) {
    const id = recordId(invoice)
    const previous = previousById.get(id) || null
    const status = invoice.status || 'Draft'
    if (!previous && status !== 'Draft') {
      return `New invoice ${invoice.invoice || id} must start in Draft before it can be submitted for approval.`
    }

    if (previous && previous.status !== status && PRIVILEGED_INVOICE_STATUSES.has(status)) {
      const expectedPrevious = status === 'Approved' ? 'Pending Approval' : 'Approved'
      if (previous.status !== expectedPrevious) {
        return status === 'Approved'
          ? `Invoice ${invoice.invoice || id} must be submitted for approval before it can be approved.`
          : `Invoice ${invoice.invoice || id} must be approved before it can be issued.`
      }
      if (!allowed) {
        return `Your role cannot ${status === 'Approved' ? 'approve' : 'issue'} invoices. Ask the workspace owner to grant finance approval permission.`
      }
    }

    const previousAdjustments = Array.isArray(previous?.adjustments) ? previous.adjustments : []
    const previousAdjustmentById = new Map(previousAdjustments.map((note, index) => [recordId(note, `legacy-adjustment-${index}`), note]))
    for (const [index, note] of (Array.isArray(invoice.adjustments) ? invoice.adjustments : []).entries()) {
      const previousNote = previousAdjustmentById.get(recordId(note, `legacy-adjustment-${index}`)) || null
      if (PRIVILEGED_ADJUSTMENT_STATUSES.has(note?.status) && previousNote?.status !== note.status) {
        if (!allowed) {
          return `Your role cannot ${note.status === 'Approved' ? 'approve' : 'issue'} credit/debit notes. Ask the workspace owner to grant finance approval permission.`
        }
      }
    }
  }

  return ''
}
