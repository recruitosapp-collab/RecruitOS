import { useEffect, useState } from 'react'
import { readApiResponse, apiErrorMessage } from './apiResponse'

export default function BillingReturn() {
  const orderId = new URLSearchParams(window.location.search).get('order_id') || ''
  const [status, setStatus] = useState('checking')
  const [payment, setPayment] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function checkPayment() {
    if (!orderId) { setStatus('unknown'); setError('Cashfree did not return a payment order ID. Open Settings → Plan & Billing to review payment history.'); return }
    setBusy(true); setError('')
    try {
      const response = await fetch('/api/subscription/payments/reconcile', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderId }) })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(apiErrorMessage(response, result, 'Payment status could not be checked.'))
      setPayment(result.payment || null)
      setStatus(result.status || result.payment?.status || 'pending')
      if (result.status === 'success' || result.payment?.status === 'success') setError('')
      else setError('Cashfree has not confirmed a successful payment yet. If you completed the payment, wait a moment and check again.')
    } catch (requestError) { setStatus('unknown'); setError(requestError.message || 'Payment status could not be checked.') }
    finally { setBusy(false) }
  }

  useEffect(() => { checkPayment() }, [])

  return <main className="auth-screen"><section className="auth-card">
    <div className="auth-brand"><span className="brand-mark">R</span><div><strong>RecruitOS</strong><small>Subscription payment</small></div></div>
    <h1>{status==='success'?'Payment confirmed':status==='failed'?'Payment failed':status==='activation_blocked'?'Payment received — activation pending':status==='checking'?'Checking payment…':'Payment status'}</h1>
    <p>{status==='success'?'Your subscription payment has been verified and the plan activation result is recorded.':status==='failed'?'The payment was reported as failed. You can return to billing to try again.':status==='activation_blocked'?'Payment was verified, but plan activation is blocked by a workspace quota or subscription rule. Contact the Platform Admin to resolve this; the payment remains recorded.':'We verify the order directly with Cashfree. This page does not trust the browser redirect as proof of payment.'}</p>
    {payment&&<div className="settings-grid"><div><strong>Order ID</strong><p>{payment.order_id}</p></div><div><strong>Plan</strong><p>{payment.plan_code} · {payment.billing_interval}</p></div><div><strong>Amount</strong><p>₹{Number(payment.amount_inr||0).toLocaleString('en-IN')}</p></div><div><strong>Status</strong><p>{payment.status}{payment.provider_payment_status?' · '+payment.provider_payment_status:''}</p></div></div>}
    {error&&<div className="auth-error" role="alert">{error}</div>}
    <div style={{display:'flex',gap:10,flexWrap:'wrap',marginTop:16}}>
      <button className="primary-button" disabled={busy} onClick={checkPayment}>{busy?'Checking…':'Check payment again'}</button>
      <button className="secondary-button" onClick={()=>window.location.assign('/')}>Return to RecruitOS</button>
    </div>
    <small className="auth-local-note">If the payment is successful but activation is blocked by plan limits, contact the workspace administrator. Your payment record will be retained for reconciliation.</small>
  </section></main>
}
