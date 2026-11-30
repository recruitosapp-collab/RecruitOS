import { useEffect, useState } from 'react'

const money = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value || 0))
const PLAN_VERSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const newCheckoutAttemptKey = () => typeof window.crypto?.randomUUID === 'function' ? `checkout-${window.crypto.randomUUID()}` : ''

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
  const [message, setMessage] = useState(returnOrderId ? 'Verifying your payment with Cashfree…' : '')
  const [checkoutAvailable, setCheckoutAvailable] = useState(false)
  const [checkoutAttemptKey, setCheckoutAttemptKey] = useState(newCheckoutAttemptKey)

  // The current catalogue is a proposal only. Show it transparently when no
  // published plan versions are available, but never treat it as checkout-ready.
  const draftPlans = [
    { id: 'starter', name: 'Starter', monthlyPriceInr: 799, annualPriceInr: 7990, limits: { seats: 2, activeJobs: 10 }, includedAiCredits: 200 },
    { id: 'growth', name: 'Growth', monthlyPriceInr: 1499, annualPriceInr: 14990, limits: { seats: 5, activeJobs: 30 }, includedAiCredits: 600 },
    { id: 'professional', name: 'Professional', monthlyPriceInr: 2999, annualPriceInr: 29990, limits: { seats: 10, activeJobs: 100 }, includedAiCredits: 1500 },
  ]
  const publishedPlans = data?.publicPlans || []
  const showingDraftPlans = publishedPlans.length === 0
  const plans = showingDraftPlans ? draftPlans : publishedPlans
  const selectedPlan = plans.find((plan) => plan.id === planId)
  const planVersionId = typeof selectedPlan?.planVersionId === 'string' && PLAN_VERSION_ID.test(selectedPlan.planVersionId) ? selectedPlan.planVersionId : ''
  const selectedPrice = selectedPlan ? Number(interval === 'annual' ? selectedPlan.annualPriceInr : selectedPlan.monthlyPriceInr) : 0
  const checkoutReady = checkoutAvailable && Boolean(planVersionId) && Number.isFinite(selectedPrice) && selectedPrice > 0 && Boolean(checkoutAttemptKey)
  const subtotal = Number.isFinite(selectedPrice) && selectedPrice > 0 ? selectedPrice : 0
  const gst = Math.round(subtotal * 0.18)
  const total = subtotal + gst

  const loadData = async () => {
    const response = await fetch('/api/billing/subscription', { credentials: 'same-origin' })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error || 'Could not load billing details.')
    setData(result)
    setCheckoutAvailable(Boolean(result.checkoutAvailable))
  }

  useEffect(() => {
    const fetchBillingData = async () => {
      try {
        const response = await fetch('/api/billing/subscription', { credentials: 'same-origin' })
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || 'Could not load billing details.')
        setData(result)
        setCheckoutAvailable(Boolean(result.checkoutAvailable))
      } catch (error) {
        setMessage(error.message)
      }
    }
    fetchBillingData()
  }, [])

  useEffect(() => {
    const orderId = returnOrderId
    if (!orderId) return
    fetch('/api/billing/cashfree/verify', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId }),
    }).then(async (response) => {
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Payment verification failed.')
      if (result.paid) {
        setMessage(result.alreadyPaid ? 'Payment was already confirmed. Your subscription is active.' : 'Payment verified successfully. Your paid subscription is now active.')
        setCheckoutAttemptKey(newCheckoutAttemptKey())
      } else setMessage(`Payment is not yet confirmed (status: ${result.paymentStatus || 'pending'}). Please wait a moment and verify again.`)
      await loadData()
    }).catch((error) => setMessage(error.message)).finally(() => setBusy(false))
  }, [returnOrderId])

  const startCheckout = async () => {
    if (!checkoutReady) {
      setMessage('Checkout is disabled until this draft plan has an active published plan version and Cashfree sandbox is configured.')
      return
    }
    if (!/^\+?[6-9]\d{9,12}$/.test(phone.trim().replace(/[\s-]/g, ''))) {
      setMessage('Enter a valid mobile number for Cashfree checkout.')
      return
    }
    setBusy(true)
    setMessage('')
    try {
      const response = await fetch('/api/billing/cashfree/checkout', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planVersionId, billingInterval: interval, idempotencyKey: checkoutAttemptKey, customerPhone: phone.trim().replace(/[^\d]/g, '') }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not start checkout.')
      if (result.mode !== 'sandbox') throw new Error('Cashfree checkout is not in sandbox mode.')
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
      const response = await fetch('/api/billing/cashfree/verify', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderId }) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Verification failed.')
      if (result.paid) {
        setMessage('Payment verified. Subscription active.')
        setCheckoutAttemptKey(newCheckoutAttemptKey())
      } else setMessage(`Still awaiting confirmation: ${result.paymentStatus || 'pending'}.`)
      await loadData()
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
    </section>
    <section className="panel">
      <h2>Choose a plan</h2>
      {showingDraftPlans && <div className="billing-message" role="status">
        Proposed pricing preview only — these plan prices and limits are not yet published. Checkout remains disabled until the commercial catalogue is approved, published and Cashfree sandbox is configured.
      </div>}
      <div className="billing-interval-switch">
        <button className={interval === 'monthly' ? 'primary-button' : 'secondary-button'} onClick={() => { setIntervalValue('monthly'); setCheckoutAttemptKey(newCheckoutAttemptKey()) }}>Monthly</button>
        <button className={interval === 'annual' ? 'primary-button' : 'secondary-button'} onClick={() => { setIntervalValue('annual'); setCheckoutAttemptKey(newCheckoutAttemptKey()) }}>Annual</button>
      </div>
      <div className="billing-plans-grid">
        {plans.filter((plan) => plan.id !== 'free' && plan.id !== 'enterprise'
          && Number.isFinite(Number(interval === 'annual' ? plan.annualPriceInr : plan.monthlyPriceInr))
          && Number(interval === 'annual' ? plan.annualPriceInr : plan.monthlyPriceInr) > 0).length === 0
          && <p className="muted-text">No active published paid plan has a price for this billing interval. Checkout remains disabled.</p>}
        {plans.filter((plan) => plan.id !== 'free' && plan.id !== 'enterprise'
          && Number.isFinite(Number(interval === 'annual' ? plan.annualPriceInr : plan.monthlyPriceInr))
          && Number(interval === 'annual' ? plan.annualPriceInr : plan.monthlyPriceInr) > 0).map((plan) => {
          const price = Number(interval === 'annual' ? plan.annualPriceInr : plan.monthlyPriceInr)
          return <button type="button" className={`billing-plan-card ${plan.id === planId ? 'selected' : ''}`} key={plan.id} onClick={() => { setPlanId(plan.id); setCheckoutAttemptKey(newCheckoutAttemptKey()) }}>
            <strong>{plan.name}</strong><span className="billing-plan-price">{money(price)} <small>/ {interval === 'annual' ? 'year' : 'month'}</small></span>
            <small>{plan.limits?.seats ?? 'Unlimited'} seats · {plan.limits?.activeJobs ?? 'Unlimited'} active jobs</small>
            <small>{Number(plan.includedAiCredits || 0).toLocaleString('en-IN')} AI credits / month</small>
          </button>
        })}
      </div>
      <div className="billing-summary">
        <div><span>Plan price</span><strong>{money(subtotal)}</strong></div>
        <div><span>GST (18%)</span><strong>{money(gst)}</strong></div>
        <div className="billing-total"><span>Total payable</span><strong>{money(total)}</strong></div>
      </div>
      <label className="billing-phone-label">Mobile number for payment
        <input inputMode="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="10-digit mobile number" />
      </label>
      <button className="primary-button" disabled={busy || !checkoutReady} onClick={startCheckout}>{busy ? 'Please wait…' : checkoutReady ? 'Proceed to secure payment' : selectedPrice <= 0 ? 'Published paid price required' : 'Checkout unavailable'}</button>
      {!checkoutReady && <p className="muted-text">{data?.checkoutUnavailableReason === 'NO_PUBLISHED_PAID_PLAN' ? 'No published paid plan is available for checkout.' : !checkoutAvailable ? 'Cashfree sandbox checkout is not configured on the API server.' : !planVersionId || selectedPrice <= 0 ? 'Select a published paid plan and billing interval with a valid price.' : 'Secure checkout is unavailable in this browser.'}</p>}
      <p className="muted-text">Prices shown are active published INR plan versions. GST is calculated at 18%. Payment is verified server-side before the subscription activates.</p>
      {new URLSearchParams(window.location.search).get('order_id') && <button className="secondary-button" disabled={busy} onClick={verifyAgain}>Verify payment again</button>}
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
