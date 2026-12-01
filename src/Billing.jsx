import { useEffect, useState } from 'react'
import { buildRefundWorkflows, parseInrToPaise } from './billingRefundUi.js'

const money = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value || 0))
const moneyPaise = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value || 0) / 100)

function loadCashfreeSdk() {
  if (window.Cashfree) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-cashfree-sdk]')
    if (existing) {
      existing.addEventListener('load', resolve, { once: true })
      existing.addEventListener('error', reject, { once: true })
      if (window.Cashfree) resolve()
      return
    }
    const script = document.createElement('script')
    script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js'
    script.dataset.cashfreeSdk = 'true'
    script.onload = resolve
    script.onerror = () => reject(new Error('Cashfree checkout SDK could not be loaded.'))
    document.head.appendChild(script)
  })
}

export default function Billing({ user }) {
  const [data, setData] = useState(null)
  const [planId, setPlanId] = useState('growth')
  const [interval, setIntervalValue] = useState('monthly')
  const [phone, setPhone] = useState('')
  const returnOrderId = new URLSearchParams(window.location.search).get('order_id')
  const [busy, setBusy] = useState(Boolean(returnOrderId))
  const [message, setMessage] = useState(returnOrderId ? 'Refreshing subscription status after Cashfree return…' : '')
  const [checkoutAvailable, setCheckoutAvailable] = useState(false)
  const [invoiceDetails, setInvoiceDetails] = useState(null)
  const [invoiceBusyId, setInvoiceBusyId] = useState('')
  const [refundDrafts, setRefundDrafts] = useState({})
  const [refundApprovalReferences, setRefundApprovalReferences] = useState({})
  const [refundBusyKey, setRefundBusyKey] = useState('')
  const [refundMessage, setRefundMessage] = useState('')

  // Missing publication metadata is treated as draft. A checkout must never
  // be enabled from the legacy/static proposal catalogue.
  const showingDraftPlans = data?.catalogue?.draft !== false
  const publishedPlans = Array.isArray(data?.catalogue?.publicPlans) ? data.catalogue.publicPlans : []
  const proposedPlans = Array.isArray(data?.catalogue?.proposedPlans)
    ? data.catalogue.proposedPlans
    : Array.isArray(data?.publicPlans) ? data.publicPlans : []
  const plans = showingDraftPlans ? proposedPlans : publishedPlans
  const selectedPlan = plans.find((plan) => plan.id === planId)
  const subtotal = selectedPlan ? Number(interval === 'annual' ? selectedPlan.annualPriceInr : selectedPlan.monthlyPriceInr) : 0
  const selectedPlanCanCheckout = selectedPlan?.signupEnabled === true && Number.isFinite(subtotal) && subtotal > 0
  const refundWorkflowAvailable = data?.refundWorkflowAvailable === true
  const refundSubmissionAvailable = data?.refundSubmissionAvailable === true
  const subtotalPaise = Math.round(subtotal * 100)
  const gstPaise = Math.floor((subtotalPaise * 18 + 5000) / 10000) * 100
  const gst = gstPaise / 100
  const total = (subtotalPaise + gstPaise) / 100

  const loadData = async () => {
    const response = await fetch('/api/billing/subscription', { credentials: 'same-origin' })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'Could not load billing details.')
    let invoiceRegistry = { invoices: [], truncated: false, error: '' }
    let refundReconciliation = { events: [], truncated: false, error: '' }
    let paymentReconciliation = { events: [], truncated: false, error: '' }
    try {
      const invoiceResponse = await fetch('/api/billing/invoices', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      const invoiceResult = await invoiceResponse.json()
      if (!invoiceResponse.ok) throw new Error(invoiceResult.error || 'Issued invoice registry is unavailable.')
      if (!Array.isArray(invoiceResult.invoices)) throw new Error('Issued invoice registry returned an invalid response.')
      invoiceRegistry = invoiceResult
    } catch (error) {
      invoiceRegistry = { invoices: [], truncated: false, error: error.message || 'Issued invoice registry is unavailable.' }
    }
    try {
      const evidenceResponse = await fetch('/api/billing/refund-reconciliation?limit=50', {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      })
      const evidenceResult = await evidenceResponse.json()
      if (!evidenceResponse.ok) throw new Error(evidenceResult.error || 'Refund reconciliation evidence is unavailable.')
      if (!Array.isArray(evidenceResult.events) || typeof evidenceResult.truncated !== 'boolean') {
        throw new Error('Refund reconciliation evidence returned an invalid response.')
      }
      refundReconciliation = evidenceResult
    } catch (error) {
      refundReconciliation = { events: [], truncated: false, error: error.message || 'Refund reconciliation evidence is unavailable.' }
    }
    try {
      const paymentResponse = await fetch('/api/billing/cashfree-payment-reconciliation?limit=50', {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      })
      const paymentResult = await paymentResponse.json()
      if (!paymentResponse.ok) throw new Error(paymentResult.error || 'Cashfree payment reconciliation evidence is unavailable.')
      if (!Array.isArray(paymentResult.events) || typeof paymentResult.truncated !== 'boolean') {
        throw new Error('Cashfree payment reconciliation evidence returned an invalid response.')
      }
      paymentReconciliation = paymentResult
    } catch (error) {
      paymentReconciliation = { events: [], truncated: false, error: error.message || 'Cashfree payment reconciliation evidence is unavailable.' }
    }

    const combined = { ...result, invoiceRegistry, refundReconciliation, paymentReconciliation }
    setData(combined)
    setCheckoutAvailable(Boolean(result.checkoutAvailable) && result.catalogue?.draft === false && result.checkoutMode === 'sandbox')
    return combined
  }

  useEffect(() => {
    if (!user?.isOwner || returnOrderId) return
    loadData().catch((error) => setMessage(error.message))
  }, [user?.isOwner, returnOrderId])

  const loadOrderStatus = async () => {
    if (!returnOrderId) return null
    if (!/^rco_[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(returnOrderId)) {
      throw new Error('Cashfree returned an invalid order reference.')
    }
    const response = await fetch('/api/billing/cashfree/orders/' + returnOrderId, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'Could not read the Cashfree order status.')
    const validSubscriptionTaxSnapshot = result.orderKind !== 'subscription'
      || (Number.isSafeInteger(result.subtotalPaise) && result.subtotalPaise > 0
        && Number.isSafeInteger(result.gstAmountPaise) && result.gstAmountPaise >= 0
        && result.gstRateBasisPoints === 1800
        && result.amountPaise === result.subtotalPaise + result.gstAmountPaise
        && result.gstAmountPaise === Math.floor((result.subtotalPaise * 18 + 5000) / 10000) * 100)
    if (result.orderId !== returnOrderId
      || !['subscription', 'ai_credit_topup'].includes(result.orderKind)
      || !['pending', 'paid', 'failed', 'expired'].includes(result.status)
      || result.paymentAuthority !== 'signed_webhook_projection'
      || result.paymentConfirmed !== (result.status === 'paid')
      || result.currency !== 'INR'
      || !Number.isSafeInteger(result.amountPaise) || result.amountPaise <= 0
      || !validSubscriptionTaxSnapshot) {
      throw new Error('Cashfree order status could not be verified safely.')
    }
    return result
  }

  const orderStatusMessage = (order) => {
    if (order.status === 'paid' && order.paymentConfirmed) {
      return order.orderKind === 'ai_credit_topup'
        ? 'AI credit top-up payment is confirmed by the signed server-side webhook.'
        : 'Subscription payment is confirmed by the signed server-side webhook.'
    }
    if (order.status === 'failed') return 'Cashfree reports this order as failed. No subscription or AI credits were activated.'
    if (order.status === 'expired') return 'Cashfree order expired. No subscription or AI credits were activated.'
    return 'Cashfree returned to RecruitOS. Payment confirmation is pending the signed server-side webhook; no paid subscription or credits have been assumed.'
  }

  useEffect(() => {
    if (!user?.isOwner || !returnOrderId) return
    Promise.all([loadData(), loadOrderStatus()])
      .then(([, order]) => setMessage(orderStatusMessage(order)))
      .catch((error) => setMessage(error.message))
      .finally(() => setBusy(false))
  }, [returnOrderId])

  const startCheckout = async () => {
    if (data?.catalogue?.draft !== false || !checkoutAvailable || !selectedPlanCanCheckout) {
      setMessage('Paid checkout is unavailable until this plan version is published for signup and Cashfree sandbox is configured.')
      return
    }
    const planVersionId = selectedPlan?.versionId || selectedPlan?.planVersionId
    if (typeof planVersionId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(planVersionId)) {
      setMessage('The selected plan has no published version. Checkout remains unavailable.')
      return
    }
    const customerPhone = phone.trim().replace(/\D/g, '')
    if (!/^\d{10,15}$/.test(customerPhone)) {
      setMessage('Enter a valid mobile number for Cashfree checkout.')
      return
    }
    setBusy(true)
    setMessage('')
    try {
      const response = await fetch('/api/billing/cashfree/checkout', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planVersionId,
          billingInterval: interval,
          customerPhone,
          idempotencyKey: crypto.randomUUID(),
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not start checkout.')
      const expectedSubtotalPaise = Math.round(subtotal * 100)
      const expectedGstPaise = Math.floor((expectedSubtotalPaise * 18 + 5000) / 10000) * 100
      if (result.mode !== 'sandbox' || typeof result.paymentSessionId !== 'string' || !result.paymentSessionId.trim()
        || result.subtotalPaise !== expectedSubtotalPaise
        || result.gstAmountPaise !== expectedGstPaise
        || result.gstRateBasisPoints !== 1800
        || result.amountPaise !== expectedSubtotalPaise + expectedGstPaise) {
        throw new Error('Cashfree sandbox tax-inclusive order snapshot does not match the published plan. Refresh Billing before retrying.')
      }
      await loadCashfreeSdk()
      const cashfree = window.Cashfree({ mode: 'sandbox' })
      await cashfree.checkout({ paymentSessionId: result.paymentSessionId, redirectTarget: '_self' })
    } catch (error) {
      setMessage(error.message || 'Checkout could not be started.')
    } finally {
      setBusy(false)
    }
  }

  const verifyAgain = async () => {
    if (!returnOrderId) return
    setBusy(true)
    try {
      const [, order] = await Promise.all([loadData(), loadOrderStatus()])
      setMessage(orderStatusMessage(order))
    } catch (error) { setMessage(error.message) } finally { setBusy(false) }
  }

  const openInvoice = async (invoiceId) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(invoiceId || ''))) {
      setMessage('Invoice reference is invalid.')
      return
    }
    setInvoiceBusyId(invoiceId)
    setInvoiceDetails(null)
    try {
      const response = await fetch('/api/billing/invoices/' + invoiceId, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Invoice details could not be loaded.')
      if (result.invoice?.id !== invoiceId || !Array.isArray(result.payments) || !Array.isArray(result.refunds)) {
        throw new Error('Invoice details could not be verified.')
      }
      setInvoiceDetails(result)
    } catch (error) {
      setMessage(error.message || 'Invoice details could not be loaded.')
    } finally {
      setInvoiceBusyId('')
    }
  }

  const invoiceRefundWorkflows = invoiceDetails ? buildRefundWorkflows(invoiceDetails.refunds) : []
  const invoiceCashfreePaymentCount = invoiceDetails?.payments?.filter((payment) => payment.providerCode === 'cashfree').length || 0
  const invoiceRefundHistoryComplete = invoiceDetails
    && invoiceDetails.truncated?.refunds !== true
    && invoiceDetails.truncated?.payments !== true

  const updateRefundDraft = (invoiceId, patch) => {
    setRefundDrafts((current) => ({
      ...current,
      [invoiceId]: { ...(current[invoiceId] || { refundId: '', amountInr: '', reason: '' }), ...patch },
    }))
  }

  const runRefundAction = async (invoiceId, action, refundId, fields = {}) => {
    if (!refundWorkflowAvailable) {
      setRefundMessage('Refund actions are unavailable until the isolated Billing route is enabled and verified.')
      return false
    }
    const busyKey = invoiceId + ':' + refundId + ':' + action
    setRefundBusyKey(busyKey)
    setRefundMessage('')
    try {
      const response = await fetch('/api/billing/invoices/' + invoiceId + '/refunds', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, refundId, ...fields }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || 'Refund action could not be verified.')
      if (result.ok !== true || result.action !== action || result.refundId !== refundId
        || !Number.isSafeInteger(result.amountPaise) || result.amountPaise < 1) {
        throw new Error('Refund action response could not be verified safely.')
      }
      if (action === 'submit') {
        const providerStatus = typeof result.providerStatus === 'string' ? result.providerStatus : 'not confirmed'
        setRefundMessage('Cashfree status: ' + providerStatus + '. The refund remains pending until the signed Cashfree webhook records a terminal result.')
      } else {
        setRefundMessage(action === 'request'
          ? 'Refund request recorded. A different active Owner must approve it.'
          : 'Independent approval recorded. Only the approving Owner can submit it.');
      }
      await openInvoice(invoiceId)
      return true
    } catch (error) {
      setRefundMessage(error.message || 'Refund action could not be completed safely.')
      return false
    } finally {
      setRefundBusyKey('')
    }
  }

  const requestRefund = async (invoiceId) => {
    const draft = refundDrafts[invoiceId] || { refundId: '', amountInr: '', reason: '' }
    const amountPaise = parseInrToPaise(draft.amountInr)
    const reason = String(draft.reason || '').trim()
    if (amountPaise === null || reason.length < 3 || reason.length > 300) {
      setRefundMessage('Enter a positive INR amount with up to two decimals and a reason of 3–300 characters.')
      return
    }
    let refundId = draft.refundId
    if (!refundId) {
      if (typeof globalThis.crypto?.randomUUID !== 'function') {
        setRefundMessage('This browser cannot create a secure refund request identifier.')
        return
      }
      refundId = crypto.randomUUID().toLowerCase()
      updateRefundDraft(invoiceId, { refundId })
    }
    const saved = await runRefundAction(invoiceId, 'request', refundId, { amountPaise, reason })
    if (saved) updateRefundDraft(invoiceId, { refundId: '', amountInr: '', reason: '' })
  }

  const approveRefund = async (invoiceId, refundId) => {
    const approvalReference = String(refundApprovalReferences[refundId] || '').trim()
    if (!approvalReference) {
      setRefundMessage('Enter the internal finance approval reference before approving.')
      return
    }
    const saved = await runRefundAction(invoiceId, 'approve', refundId, { approvalReference })
    if (saved) setRefundApprovalReferences((current) => {
      const next = { ...current }
      delete next[refundId]
      return next
    })
  }

  if (!user?.isOwner) return <section className="panel"><h2>Billing</h2><p>Only the workspace owner can manage billing.</p></section>

  return <div className="billing-page">
    <section className="panel">
      <div className="panel-heading"><div><h2>Subscription & Billing</h2><p>Manage your RecruitOS plan and billing.</p></div></div>
      {data && <div className="billing-current">
        <div><small>Current plan</small><strong>{data.plan?.name || 'Free'}</strong></div>
        <div><small>Status</small><strong>{data.subscription?.status || 'free'}</strong></div>
        {data.subscription?.currentPeriodEnd && <div><small>Renewal / expiry</small><strong>{new Date(data.subscription.currentPeriodEnd).toLocaleDateString('en-IN')}</strong></div>}
        {data.subscription?.status === 'trialing' && <div><small>Trial remaining</small><strong>{data.subscription.daysRemaining} days</strong></div>}
      </div>}
      {message && <div className="billing-message" role="status">{message}</div>}
    </section>
    <section className="panel">
      <h2>Choose a plan</h2>
      {showingDraftPlans && <div className="billing-message" role="status">
        Proposed pricing preview only — these prices and limits are not yet published. Checkout remains disabled until the commercial catalogue is approved, published and Cashfree sandbox is configured.
      </div>}
      <div className="billing-interval-switch">
        <button className={interval === 'monthly' ? 'primary-button' : 'secondary-button'} onClick={() => setIntervalValue('monthly')}>Monthly</button>
        <button className={interval === 'annual' ? 'primary-button' : 'secondary-button'} onClick={() => setIntervalValue('annual')}>Annual</button>
      </div>
      <div className="billing-plans-grid">
        {!plans.length && <p className="muted-text">No plan catalogue is available yet. Checkout remains disabled.</p>}
        {plans.filter((plan) => plan.id !== 'free' && plan.id !== 'enterprise').map((plan) => {
          const rawPrice = interval === 'annual' ? plan.annualPriceInr : plan.monthlyPriceInr
          const price = rawPrice == null ? null : Number(rawPrice)
          return <button type="button" className={`billing-plan-card ${plan.id === planId ? 'selected' : ''}`} key={plan.id} onClick={() => setPlanId(plan.id)}>
            <strong>{plan.name}</strong><span className="billing-plan-price">{price === null ? 'Contact sales' : money(price)} {price !== null && <small>/ {interval === 'annual' ? 'year' : 'month'}</small>}</span>
            <small>{plan.limits?.seats ?? 'Unlimited'} seats · {plan.limits?.activeJobs ?? 'Unlimited'} active jobs</small>
            <small>{Number(plan.includedAiCredits || 0).toLocaleString('en-IN')} AI credits / month</small>
          </button>
        })}
      </div>
      <div className="billing-summary">
        <div><span>Plan price</span><strong>{money(subtotal)}</strong></div>
        <div><span>GST (18%)</span><strong>{money(gst)}</strong></div>
        <div className="billing-total"><span>{showingDraftPlans ? 'Proposed total (not payable)' : 'Total payable'}</span><strong>{money(total)}</strong></div>
      </div>
      {!showingDraftPlans && <label className="billing-phone-label">Mobile number for payment
        <input inputMode="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="10-digit mobile number" />
      </label>}
      <button className="primary-button" disabled={busy || showingDraftPlans || !checkoutAvailable || !selectedPlanCanCheckout} onClick={startCheckout}>{busy ? 'Please wait…' : showingDraftPlans ? 'Plan catalogue not published' : checkoutAvailable ? 'Proceed to secure payment' : 'Payments not configured yet'}</button>
      {!checkoutAvailable && <p className="muted-text">Checkout requires an approved published plan version and configured Cashfree sandbox credentials.</p>}
      <p className="muted-text">{showingDraftPlans
        ? 'Prices shown are proposals only. No payment can be initiated until an approved immutable plan version is published.'
        : 'Published plan terms come from immutable plan versions. Checkout is available only for signup-enabled plans when Cashfree sandbox is configured.'}</p>
      {new URLSearchParams(window.location.search).get('order_id') && <button className="secondary-button" disabled={busy} onClick={verifyAgain}>Refresh subscription status</button>}
    </section>
    <section className="panel">
      <h2>Issued invoices</h2>
      <p className="muted-text">Read-only invoice, verified payment and refund history for this workspace.</p>
      {data?.invoiceRegistry?.error && <p className="muted-text">Invoice registry is unavailable: {data.invoiceRegistry.error}</p>}
      {!data?.invoiceRegistry?.error && data?.invoiceRegistry?.invoices?.length === 0 && <p className="muted-text">No issued invoices are registered yet.</p>}
      {data?.invoiceRegistry?.invoices?.length > 0 && <div className="billing-invoice-list">
        {data.invoiceRegistry.invoices.map((invoice) => <div className="billing-invoice-row" key={invoice.id}>
          <div>
            <strong>{invoice.invoiceNumber}</strong>
            <small>{invoice.planCode} · {invoice.billingPeriodStart} to {invoice.billingPeriodEnd}</small>
            <small>Issued {invoice.issuedAt ? new Date(invoice.issuedAt).toLocaleDateString('en-IN') : '—'} · Due {invoice.dueAt ? new Date(invoice.dueAt).toLocaleDateString('en-IN') : '—'}</small>
          </div>
          <div>
            <strong>{moneyPaise(invoice.totalAmountPaise)}</strong>
            <button type="button" className="secondary-button" disabled={invoiceBusyId === invoice.id} onClick={() => openInvoice(invoice.id)}>
              {invoiceBusyId === invoice.id ? 'Loading…' : 'View payments & refunds'}
            </button>
          </div>
        </div>)}
        {data.invoiceRegistry.truncated && <p className="muted-text">Showing the most recent invoices. Refine the list from the billing records export.</p>}
      </div>}
      {invoiceDetails && <div className="billing-invoice-details">
        <h3>{invoiceDetails.invoice.invoiceNumber}</h3>
        <p>{invoiceDetails.invoice.invoiceSnapshot?.billTo?.legalName || invoiceDetails.invoice.invoiceSnapshot?.billTo?.name || 'Billing customer'}</p>
        <div className="billing-invoice-list">
          {(invoiceDetails.invoice.invoiceSnapshot?.lineItems || []).map((item, index) => <div className="billing-invoice-row" key={index}>
            <span>{item.description}</span><strong>{moneyPaise(item.totalPaise)}</strong>
          </div>)}
        </div>
        <h4>Verified payments</h4>
        {invoiceDetails.payments.length === 0 && <p className="muted-text">No verified payments are registered for this invoice.</p>}
        {invoiceDetails.payments.map((payment, index) => <div className="billing-invoice-row" key={index}>
          <span>{payment.providerCode} · {payment.paidAt ? new Date(payment.paidAt).toLocaleString('en-IN') : 'Date unavailable'}</span>
          <strong>{moneyPaise(payment.paidAmountPaise)}</strong>
        </div>)}
        <h4>Refund history</h4>
        {invoiceDetails.refunds.length === 0 && <p className="muted-text">No refund events are registered for this invoice.</p>}
        {invoiceDetails.refunds.map((refund, index) => <div className="billing-invoice-row" key={refund.refundId + ':' + refund.eventType + ':' + index}>
          <span>{refund.eventType.replace(/_/g, ' ')} · {refund.eventSource === 'cashfree_webhook' ? 'Cashfree' : 'Workspace owner'} · {refund.createdAt ? new Date(refund.createdAt).toLocaleString('en-IN') : 'Date unavailable'}{refund.reason ? ' · ' + refund.reason : ''}</span>
          <strong>{moneyPaise(refund.amountPaise)}</strong>
        </div>)}
        <div className="billing-refund-workflow">
          <h4>Cashfree refund workflow</h4>
          <p className="muted-text">Refund amounts are checked against the verified payment and remaining refundable balance on the server. A provider response never settles the refund; only the signed Cashfree refund webhook records the terminal result.</p>
          {refundMessage && <div className="billing-message" role="status">{refundMessage}</div>}
          {!refundWorkflowAvailable && <p className="muted-text">Refund actions are unavailable. This workspace route remains disabled until the isolated Billing release is approved.</p>}
          {refundWorkflowAvailable && (!invoiceRefundHistoryComplete || invoiceCashfreePaymentCount !== 1) && <p className="muted-text">Actions are blocked because payment/refund history is incomplete or the invoice does not have exactly one registered Cashfree payment.</p>}
          {invoiceRefundWorkflows.map((workflow) => <div className="billing-invoice-row" key={workflow.refundId}>
            <div>
              <strong>{workflow.status === 'conflict' ? 'Refund conflict — manual review required' : 'Refund ' + workflow.status}</strong>
              <small>Reference {workflow.refundId} · {moneyPaise(workflow.amountPaise)}</small>
              {workflow.reason && <small>{workflow.reason}</small>}
              {workflow.status === 'submitted' && <small>Awaiting signed Cashfree webhook. A status lookup is informational only.</small>}
            </div>
            <div>
              {workflow.canApprove && refundWorkflowAvailable && invoiceRefundHistoryComplete && invoiceCashfreePaymentCount === 1 && <>
                <input aria-label={'Finance approval reference for refund ' + workflow.refundId} value={refundApprovalReferences[workflow.refundId] || ''} onChange={(event) => setRefundApprovalReferences((current) => ({ ...current, [workflow.refundId]: event.target.value }))} placeholder="Approval reference" maxLength={80} />
                <button type="button" className="secondary-button" disabled={Boolean(refundBusyKey) || !String(refundApprovalReferences[workflow.refundId] || '').trim()} onClick={() => approveRefund(invoiceDetails.invoice.id, workflow.refundId)}>Approve as a different Owner</button>
              </>}
              {(workflow.canSubmit || workflow.canRetry) && <button type="button" className="secondary-button" disabled={!refundWorkflowAvailable || !refundSubmissionAvailable || Boolean(refundBusyKey) || !invoiceRefundHistoryComplete || invoiceCashfreePaymentCount !== 1} onClick={() => runRefundAction(invoiceDetails.invoice.id, 'submit', workflow.refundId)}>
                {refundBusyKey.endsWith(':' + workflow.refundId + ':submit') ? 'Checking…' : workflow.canRetry ? 'Check status / retry safely' : 'Submit approved refund'}
              </button>}
              {workflow.canRetry && !refundSubmissionAvailable && <small>Sandbox provider is not configured; submission remains blocked.</small>}
            </div>
          </div>)}
          {refundWorkflowAvailable && invoiceRefundHistoryComplete && invoiceCashfreePaymentCount === 1 && <div className="billing-refund-request">
            <h5>Request a refund</h5>
            <label className="billing-phone-label">Amount (INR)
              <input inputMode="decimal" autoComplete="off" value={refundDrafts[invoiceDetails.invoice.id]?.amountInr || ''} onChange={(event) => updateRefundDraft(invoiceDetails.invoice.id, { amountInr: event.target.value })} placeholder="0.00" />
            </label>
            <label className="billing-phone-label">Reason
              <input value={refundDrafts[invoiceDetails.invoice.id]?.reason || ''} onChange={(event) => updateRefundDraft(invoiceDetails.invoice.id, { reason: event.target.value })} placeholder="Reason for refund" maxLength={300} />
            </label>
            {refundDrafts[invoiceDetails.invoice.id]?.refundId && <small>Retry reference: {refundDrafts[invoiceDetails.invoice.id].refundId}. Keep this reference until the request is confirmed.</small>}
            <button type="button" className="secondary-button" disabled={Boolean(refundBusyKey)} onClick={() => requestRefund(invoiceDetails.invoice.id)}>Record refund request</button>
          </div>}
        </div>
        {(invoiceDetails.truncated?.payments || invoiceDetails.truncated?.refunds) && <p className="muted-text">Some payment or refund history is truncated; request a full statement from the billing administrator. Refund actions remain disabled while history is incomplete.</p>}
      </div>}
    </section>
    <section className="panel">
      <h2>Cashfree payment reconciliation</h2>
      <p className="muted-text">Read-only evidence for successful Cashfree subscription payments that are not yet linked to the immutable invoice/payment registry. This view does not issue invoices, change payment state or grant credits.</p>
      {data?.paymentReconciliation?.error && <p className="muted-text">Payment reconciliation evidence is unavailable: {data.paymentReconciliation.error}</p>}
      {!data?.paymentReconciliation?.error && data?.paymentReconciliation?.events?.length === 0 && <p className="muted-text">No successful subscription payments are waiting for invoice/payment registry reconciliation.</p>}
      {data?.paymentReconciliation?.events?.map((event, index) => <div className="billing-invoice-row" key={event.receivedAt + ':' + event.amountPaise + ':' + index}>
        <div>
          <strong>{event.outcome === 'conflict' ? 'Payment registry conflict requires review' : 'Verified payment is not linked to an invoice'}</strong>
          <small>{event.billingInterval} subscription · {event.reason.replace(/_/g, ' ')}</small>
          <small>Webhook received {event.receivedAt ? new Date(event.receivedAt).toLocaleString('en-IN') : 'time unavailable'}</small>
          {event.invoiceNumber && <small>Existing invoice reference: {event.invoiceNumber}</small>}
          {event.subtotalPaise !== null && event.gstAmountPaise !== null && <small>Subtotal {moneyPaise(event.subtotalPaise)} · GST {moneyPaise(event.gstAmountPaise)}</small>}
          {event.expectedAmountPaise !== null && event.expectedAmountPaise !== event.amountPaise && <small>Stored order amount {moneyPaise(event.expectedAmountPaise)} differs from captured payment.</small>}
          <small>No automatic invoice creation or payment-registry mutation is performed.</small>
        </div>
        <strong>{moneyPaise(event.amountPaise)}</strong>
      </div>)}
      {data?.paymentReconciliation?.truncated && <p className="muted-text">Showing the most recent 50 payment items requiring attention.</p>}
    </section>
    <section className="panel">
      <h2>Refund reconciliation</h2>
      <p className="muted-text">Read-only Cashfree provider evidence for pending refund statuses and conflicting terminal outcomes. This screen does not initiate, retry or reverse refunds.</p>
      {data?.refundReconciliation?.error && <p className="muted-text">Reconciliation evidence is unavailable: {data.refundReconciliation.error}</p>}
      {!data?.refundReconciliation?.error && data?.refundReconciliation?.events?.length === 0 && <p className="muted-text">No pending or conflicting Cashfree refund events require attention.</p>}
      {data?.refundReconciliation?.events?.map((event, index) => <div className="billing-invoice-row" key={event.invoiceNumber + ':' + event.eventTime + ':' + index}>
        <div>
          <strong>{event.invoiceNumber} · {event.outcome === 'conflict' ? 'Conflict requires review' : 'Provider status pending'}</strong>
          <small>Cashfree · {event.providerStatus} · Event {event.eventTime ? new Date(event.eventTime).toLocaleString('en-IN') : 'time unavailable'}</small>
          <small>Received {event.receivedAt ? new Date(event.receivedAt).toLocaleString('en-IN') : 'time unavailable'}</small>
          {event.attentionRequired && <small>Conflicting terminal outcomes are not automatically reversed. Review the provider evidence before any manual action.</small>}
          {!event.attentionRequired && <small>Pending provider evidence has not settled the refund ledger.</small>}
        </div>
        <strong>{moneyPaise(event.amountPaise)}</strong>
      </div>)}
      {data?.refundReconciliation?.truncated && <p className="muted-text">Showing the most recent 50 pending/conflicting events. Additional evidence remains available to the billing administrator.</p>}
    </section>
    {(!data?.invoiceRegistry?.invoices?.length) && data?.billingInvoices?.length > 0 && <section className="panel">
      <h2>Legacy billing history</h2>
      <p className="muted-text">These older workspace-setting records have not been reconciled to the immutable invoice/payment registry. They are shown for historical reference only and are not verified payment evidence.</p>
      <div className="billing-invoice-list">
        {[...data.billingInvoices].reverse().map((invoice) => <div className="billing-invoice-row" key={invoice.id}>
          <div><strong>{invoice.invoiceNumber || `Legacy-${String(invoice.id).slice(0, 8)}`}</strong><small>{invoice.planName || invoice.planId || 'Legacy plan'} · {invoice.billingInterval || ''}</small><small>{invoice.paidAt ? new Date(invoice.paidAt).toLocaleDateString('en-IN') : invoice.issuedAt ? new Date(invoice.issuedAt).toLocaleDateString('en-IN') : ''}</small></div>
          <div><strong>{money(invoice.totalInr)}</strong><small className="invoice-status">Unreconciled legacy record</small></div>
        </div>)}
      </div>
    </section>}
  </div>
}
