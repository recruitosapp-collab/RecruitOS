import { useEffect, useState } from 'react'

const money = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value || 0))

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
  const [orderStatus, setOrderStatus] = useState(null)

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
  const gst = Math.round(subtotal * 0.18)
  const total = subtotal + gst

  const loadData = async () => {
    const response = await fetch('/api/billing/subscription', { credentials: 'same-origin' })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'Could not load billing details.')
    setData(result)
    setCheckoutAvailable(Boolean(result.checkoutAvailable) && result.catalogue?.draft === false && result.checkoutMode === 'sandbox')
    return result
  }

  const loadOrderStatus = async (orderId) => {
    if (typeof orderId !== 'string'
      || !/^rco_[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orderId)) {
      throw new Error('Cashfree order reference is invalid.')
    }
    const response = await fetch('/api/billing/cashfree/orders/' + orderId, { credentials: 'same-origin' })
    const result = await response.json()
    if (!response.ok) {
      if (response.status === 501 && result.code === 'CASHFREE_ROUTES_DISABLED') {
        const unavailable = { orderId, status: 'unavailable' }
        setOrderStatus(unavailable)
        return unavailable
      }
      throw new Error(result.error || 'Could not read Cashfree order status.')
    }
    setOrderStatus(result)
    return result
  }

  useEffect(() => {
    const fetchBillingData = async () => {
      try {
        const response = await fetch('/api/billing/subscription', { credentials: 'same-origin' })
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || 'Could not load billing details.')
        setData(result)
        setCheckoutAvailable(Boolean(result.checkoutAvailable) && result.catalogue?.draft === false && result.checkoutMode === 'sandbox')
      } catch (error) {
        setMessage(error.message)
      }
    }
    fetchBillingData()
  }, [])

  useEffect(() => {
    const orderId = returnOrderId
    if (!orderId) return
    Promise.all([loadData(), loadOrderStatus(orderId)]).then(([, status]) => {
      if (status.status === 'unavailable') {
        setMessage('Cashfree order-status readback is not enabled in this environment. No payment state has been assumed.')
      } else if (status.status === 'paid') {
        setMessage(status.orderKind === 'subscription'
          ? 'Payment is confirmed by the signed server webhook. The workspace subscription projection has been refreshed.'
          : 'AI credit top-up payment is confirmed by the signed server webhook.')
      } else if (status.status === 'failed' || status.status === 'expired') {
        setMessage('Cashfree order status: ' + status.status + '. No payment or credit grant has been assumed.')
      } else {
        setMessage('Cashfree order is pending. Only the signed server-side payment webhook can confirm payment; no paid state has been assumed.')
      }
    }).catch((error) => setMessage(error.message)).finally(() => setBusy(false))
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
      if (result.mode !== 'sandbox' || typeof result.paymentSessionId !== 'string' || !result.paymentSessionId.trim()) {
        throw new Error('Cashfree sandbox did not return a valid payment session.')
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
    const orderId = new URLSearchParams(window.location.search).get('order_id')
    if (!orderId) return
    setBusy(true)
    try {
      await loadData()
      const status = await loadOrderStatus(orderId)
      if (status.status === 'unavailable') {
        setMessage('Cashfree order-status readback is not enabled in this environment. No payment state has been assumed.')
      } else if (status.status === 'paid') {
        setMessage(status.orderKind === 'subscription'
          ? 'Payment is confirmed by the signed server webhook. The workspace subscription projection has been refreshed.'
          : 'AI credit top-up payment is confirmed by the signed server webhook.')
      } else if (status.status === 'failed' || status.status === 'expired') {
        setMessage('Cashfree order status: ' + status.status + '. No payment or credit grant has been assumed.')
      } else {
        setMessage('Cashfree order is pending. Only the signed server-side payment webhook can confirm payment; no paid state has been assumed.')
      }
    } catch (error) { setMessage(error.message) } finally { setBusy(false) }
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
      {orderStatus && <div className="billing-message" role="status">
        Cashfree order {orderStatus.orderId}: {orderStatus.status}. Status is read from the tenant billing ledger and changes only after signed webhook reconciliation.
      </div>}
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
      {new URLSearchParams(window.location.search).get('order_id') && <button className="secondary-button" disabled={busy} onClick={verifyAgain}>Refresh payment status</button>}
    </section>
    {data?.billingInvoices?.length > 0 && <section className="panel">
      <h2>Payment invoices</h2>
      <div className="billing-invoice-list">
        {[...data.billingInvoices].reverse().map((invoice) => <div className="billing-invoice-row" key={invoice.id}>
          <div><strong>{invoice.invoiceNumber || `INV-${String(invoice.id).slice(0, 8)}`}</strong><small>{invoice.planName} · {invoice.billingInterval}</small><small>{invoice.paidAt ? new Date(invoice.paidAt).toLocaleDateString('en-IN') : invoice.issuedAt ? new Date(invoice.issuedAt).toLocaleDateString('en-IN') : ''}</small></div>
          <div><strong>{money(invoice.totalInr)}</strong><small className="invoice-status">{invoice.status}</small></div>
        </div>)}
      </div>
    </section>}
  </div>
}
