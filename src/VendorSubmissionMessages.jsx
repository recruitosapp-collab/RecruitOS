import { useState } from 'react'
import { readApiResponse } from './apiResponse'

export default function VendorSubmissionMessages({ submissionId, readOnly = false }) {
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [loading, setLoading] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  async function load() {
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/vendor/submissions/' + encodeURIComponent(submissionId) + '/messages', { credentials: 'same-origin' })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Submission conversation could not be loaded.')
      setMessages(result.messages || [])
    } catch (requestError) {
      setError(requestError.message || 'Submission conversation could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  async function send(event) {
    event.preventDefault()
    const message = draft.trim()
    if (!message) return
    setSending(true)
    setError('')
    try {
      const response = await fetch('/api/vendor/submissions/' + encodeURIComponent(submissionId) + '/messages', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
      })
      const result = await readApiResponse(response)
      if (!response.ok) throw new Error(result.error || 'Message could not be sent.')
      setDraft('')
      await load()
    } catch (requestError) {
      setError(requestError.message || 'Message could not be sent.')
    } finally {
      setSending(false)
    }
  }

  return <details className="agreement-history" onToggle={(event) => { if (event.currentTarget.open) load() }}>
    <summary>Conversation · {messages.length}</summary>
    <div style={{ minWidth: 220, maxWidth: 440, padding: 8, display: 'grid', gap: 8 }}>
      {error && <p role="alert" className="document-error">{error}</p>}
      {loading ? <small>Loading messages…</small> : messages.length ? messages.map((item) => <article key={item.id} style={{ padding: 8, borderRadius: 8, background: item.author_role === 'vendor' ? '#f1f5f9' : '#eef5ff' }}>
        <strong>{item.author_role === 'vendor' ? 'Vendor' : 'Agency'}</strong>
        <small style={{ display: 'block' }}>{new Date(item.created_at).toLocaleString('en-IN')}</small>
        <p style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0' }}>{item.message}</p>
      </article>) : <small>No messages yet. Use this thread for candidate-specific updates.</small>}
      {readOnly ? <small>Read-only access: you can view this conversation but cannot send messages.</small> : <form onSubmit={send} style={{ display: 'grid', gap: 6 }}>
        <textarea rows="2" maxLength={2000} required value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Write a message (max 2,000 characters)" />
        <button className="secondary-button" disabled={sending || !draft.trim()}>{sending ? 'Sending…' : 'Send message'}</button>
      </form>}
    </div>
  </details>
}
