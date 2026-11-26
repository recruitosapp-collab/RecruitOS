import { useMemo, useState } from 'react'
import { parseBankStatementCsv } from './bankStatementCsv.js'

const EMPTY = []

function money(value, currency = 'INR') {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: /^[A-Z]{3}$/.test(currency) ? currency : 'INR', maximumFractionDigits: 2 }).format(Number(value) || 0)
}

function activeReceipt(receipt) {
  const status = String(receipt?.status || '').trim()
  return receipt && !receipt.voidedAt && !['Voided', 'Pending', 'Overdue', 'Draft', 'Cancelled'].includes(status)
}

function currencyCode(value) {
  return String(value || '').trim().toUpperCase().slice(0, 3)
}

function rowKey(importId, rowId) {
  return String(importId) + ':' + String(rowId)
}

export default function BankStatementReconciliation({ imports = EMPTY, collections = EMPTY, onChange, user }) {
  const [fileName, setFileName] = useState('')
  const [accountLabel, setAccountLabel] = useState('')
  const [currency, setCurrency] = useState('INR')
  const [preview, setPreview] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [decisions, setDecisions] = useState({})
  const [expanded, setExpanded] = useState({})
  const canEdit = user?.permissions?.canEdit !== false
  const canReverse = Boolean(user?.isOwner)
  const receipts = useMemo(() => (Array.isArray(collections) ? collections : []).filter(activeReceipt), [collections])
  const statementRows = Array.isArray(imports) ? imports : []

  const updateImport = (importId, rowId, changes) => {
    if (!canEdit || typeof onChange !== 'function') return
    const next = statementRows.map((statement) => String(statement.id) !== String(importId) ? statement : {
      ...statement,
      rows: statement.rows.map((row) => String(row.id) === String(rowId) ? { ...row, ...changes } : row),
    })
    onChange(next)
  }

  const handleFile = async (event) => {
    const file = event.target.files?.[0]
    setError('')
    setPreview([])
    setFileName('')
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv') {
      setError('Upload a CSV bank statement. PDF and spreadsheet formats are not accepted in this workflow.')
      event.target.value = ''
      return
    }
    if (file.size > 1_000_000) {
      setError('The CSV must be 1 MB or smaller.')
      event.target.value = ''
      return
    }
    setBusy(true)
    try {
      const parsed = parseBankStatementCsv(await file.text(), { defaultCurrency: currency, maxRows: 2000 })
      const rows = parsed.rows.map((row, index) => ({
        ...row,
        id: globalThis.crypto?.randomUUID?.() || `bank-row-${Date.now()}-${index}`,
        status: 'Unmatched',
      }))
      setFileName(file.name.slice(0, 120))
      setPreview(rows)
      setCurrency(parsed.currency || currency)
    } catch (parseError) {
      setError(parseError?.message || 'The bank statement CSV could not be parsed.')
    } finally {
      setBusy(false)
      event.target.value = ''
    }
  }

  const importStatement = () => {
    if (!canEdit || !preview.length || !fileName) return
    if (statementRows.length >= 100) {
      setError('The workspace has reached the 100-import bank statement history limit.')
      return
    }
    const id = globalThis.crypto?.randomUUID?.() || `bank-import-${Date.now()}`
    onChange([...statementRows, { id, fileName, accountLabel: accountLabel.trim(), currency, rows: preview }])
    setPreview([])
    setFileName('')
    setAccountLabel('')
    setError('')
  }

  const decide = (statement, row, action) => {
    const key = rowKey(statement.id, row.id)
    const decision = decisions[key] || {}
    if (action === 'match') {
      if (!decision.receiptId) { setError('Choose a saved receipt before matching this bank credit.'); return }
      if (String(decision.matchReason || '').trim().length < 8) { setError('A manual match needs an explanation of at least 8 characters.'); return }
      updateImport(statement.id, row.id, { status: 'Matched', matchedCollectionId: decision.receiptId, manualMatchReason: decision.matchReason.trim() })
    } else if (action === 'ignore') {
      if (String(decision.ignoreReason || '').trim().length < 8) { setError('Ignoring a bank row needs a reason of at least 8 characters.'); return }
      updateImport(statement.id, row.id, { status: 'Ignored', ignoreReason: decision.ignoreReason.trim() })
    } else if (action === 'reverse') {
      if (!canReverse) return
      if (String(decision.reversalReason || '').trim().length < 8) { setError('Reversing a match needs a reason of at least 8 characters.'); return }
      updateImport(statement.id, row.id, { status: 'Reversed', reversalReason: decision.reversalReason.trim() })
    }
    setDecisions((previous) => { const next = { ...previous }; delete next[key]; return next })
    setError('')
  }

  const setDecision = (statement, row, field, value) => {
    const key = rowKey(statement.id, row.id)
    setDecisions((previous) => ({ ...previous, [key]: { ...(previous[key] || {}), [field]: value } }))
  }

  const summary = statementRows.reduce((total, statement) => ({
    matched: total.matched + (Number(statement.matchedCount) || 0),
    unmatched: total.unmatched + (Number(statement.unmatchedCount) || 0),
    duplicates: total.duplicates + (Number(statement.duplicateCount) || 0),
  }), { matched: 0, unmatched: 0, duplicates: 0 })

  return (
    <section className="panel bank-statement-reconciliation">
      <div className="panel-heading">
        <div>
          <h3>Bank statement reconciliation</h3>
          <p>Import CSV evidence, match incoming credits to saved receipts and review unmatched transactions. Matching never creates or changes a payment.</p>
        </div>
        <strong>{summary.matched} matched</strong>
      </div>

      {canEdit && <div className="crm-form-grid bank-statement-import-form">
        <label>Bank statement CSV<input type="file" accept=".csv,text/csv" onChange={handleFile} disabled={busy} /></label>
        <label>Account label<input value={accountLabel} maxLength={120} onChange={(event) => setAccountLabel(event.target.value)} placeholder="e.g. HDFC current account" /></label>
        <label>Statement currency<select value={currency} onChange={(event) => setCurrency(event.target.value)}><option value="INR">INR</option><option value="USD">USD</option><option value="EUR">EUR</option><option value="GBP">GBP</option></select></label>
        <div className="form-wide">
          {busy && <small>Reading and validating CSV…</small>}
          {fileName && <small>{fileName} · {preview.length} rows ready for import</small>}
          {preview.length > 0 && <button type="button" className="primary-button" onClick={importStatement}>Import statement</button>}
        </div>
      </div>}

      {error && <p className="document-error" role="alert">{error}</p>}
      {preview.length > 0 && <div className="table-wrap"><table className="crm-table"><thead><tr><th>Date</th><th>Description</th><th>Reference</th><th>Direction</th><th>Amount</th></tr></thead><tbody>{preview.slice(0, 12).map((row) => <tr key={row.id}><td>{row.transactionDate}</td><td>{row.description}</td><td>{row.reference || '—'}</td><td>{row.direction}</td><td>{money(row.amount, row.currency)}</td></tr>)}</tbody></table>{preview.length > 12 && <small>Showing first 12 of {preview.length} rows.</small>}</div>}

      {statementRows.map((statement) => {
        const rows = Array.isArray(statement.rows) ? statement.rows : []
        const visibleRows = expanded[statement.id] ? rows : rows.slice(0, 20)
        return <div className="bank-statement-card" key={statement.id}>
          <div className="panel-heading">
            <div>
              <strong>{statement.fileName}</strong>
              <small>{statement.accountLabel || 'Bank account'} · {statement.currency} · {statement.importedAt ? new Date(statement.importedAt).toLocaleString('en-IN') : 'Saving import…'}</small>
            </div>
            <span className={statement.status === 'Reconciled' ? 'status status-active' : 'status status-hold'}>{statement.status || 'Processing'}</span>
          </div>
          <div className="bank-statement-summary">
            <span>{statement.matchedCount || 0} matched</span>
            <span>{statement.unmatchedCount || 0} unmatched</span>
            <span>{statement.duplicateCount || 0} duplicates</span>
            <span>{statement.reversedCount || 0} reversed</span>
            <span>{statement.ignoredCount || 0} ignored / debit</span>
          </div>
          <div className="table-scroll">
            <table className="workspace-data-table">
              <thead><tr><th>Date</th><th>Bank transaction</th><th>Reference</th><th>Amount</th><th>Reconciliation</th><th>Action</th></tr></thead>
              <tbody>{visibleRows.map((row) => {
                const key = rowKey(statement.id, row.id)
                const decision = decisions[key] || {}
                const canMatch = canEdit && ['Unmatched', 'Reversed'].includes(row.status)
                const canIgnore = canEdit && ['Unmatched', 'Duplicate'].includes(row.status)
                const receipt = receipts.find((item) => String(item.id) === String(row.matchedCollectionId))
                const compatibleReceipts = receipts.filter((item) => Math.round(Number(item.received ?? item.amount) * 100) === Math.round(Number(row.amount) * 100) && currencyCode(item.currency || statement.currency) === currencyCode(statement.currency))
                return <tr key={row.id}>
                  <td>{row.transactionDate}</td>
                  <td>{row.description}</td>
                  <td>{row.reference || '—'}</td>
                  <td>{row.direction === 'Debit' ? '−' : '+'}{money(row.amount, row.currency)}</td>
                  <td>
                    <strong>{row.status || 'Unmatched'}</strong>
                    {row.matchMethod && <small>{row.matchMethod}</small>}
                    {row.matchedAt && <small>Matched {new Date(row.matchedAt).toLocaleString('en-IN')} · {row.matchedByName || row.matchedBy || 'System'}</small>}
                    {row.ignoredAt && <small>Ignored {new Date(row.ignoredAt).toLocaleString('en-IN')} · {row.ignoredBy || 'Workspace user'}</small>}
                    {row.reversedAt && <small>Reversed {new Date(row.reversedAt).toLocaleString('en-IN')} · {row.reversedBy || 'Agency owner'}</small>}
                    {receipt && <small>{receipt.paymentReference || receipt.invoice || receipt.id} · receipt saved</small>}
                    {row.duplicateReason && <small>{row.duplicateReason}</small>}
                    {row.manualMatchReason && <small>{row.manualMatchReason}</small>}
                    {row.ignoreReason && <small>{row.ignoreReason}</small>}
                    {row.reversalReason && <small>Reversed: {row.reversalReason}</small>}
                  </td>
                  <td>
                    {canMatch && row.direction === 'Credit' && <>
                      <select aria-label="Select collection receipt" value={decision.receiptId || ''} onChange={(event) => setDecision(statement, row, 'receiptId', event.target.value)}>
                        <option value="">Select receipt</option>
                        {compatibleReceipts.map((item) => <option key={item.id} value={item.id} disabled={statementRows.some((other) => other.rows?.some((otherRow) => otherRow.status === 'Matched' && String(otherRow.matchedCollectionId) === String(item.id) && !(other.id === statement.id && otherRow.id === row.id)))}>
                          {item.paymentReference || item.invoice || item.id} · {money(item.received ?? item.amount, item.currency || statement.currency)} · {item.receivedDate || 'date not recorded'}
                        </option>)}
                      </select>
                      {!compatibleReceipts.length && <small>No active receipt has the same amount and currency.</small>}
                      <input aria-label="Manual match reason" maxLength={500} placeholder="Match reason (8–500 chars; 20+ if date differs >7d)" value={decision.matchReason || ''} onChange={(event) => setDecision(statement, row, 'matchReason', event.target.value)} />
                      <button type="button" className="secondary-button" onClick={() => decide(statement, row, 'match')}>Match receipt</button>
                    </>}
                    {canIgnore && <div className="bank-statement-action">
                      <input aria-label="Ignore reason" maxLength={500} placeholder="Ignore reason (8–500 chars)" value={decision.ignoreReason || ''} onChange={(event) => setDecision(statement, row, 'ignoreReason', event.target.value)} />
                      <button type="button" className="secondary-button" onClick={() => decide(statement, row, 'ignore')}>Ignore row</button>
                    </div>}
                    {canReverse && row.status === 'Matched' && <>
                      <input aria-label="Reverse match reason" maxLength={500} placeholder="Reverse reason (8–500 chars)" value={decision.reversalReason || ''} onChange={(event) => setDecision(statement, row, 'reversalReason', event.target.value)} />
                      <button type="button" className="secondary-button" onClick={() => decide(statement, row, 'reverse')}>Reverse match</button>
                    </>}
                    {row.status === 'Matched' && !canReverse && <small>Only the agency owner can reverse a match.</small>}
                  </td>
                </tr>
              })}</tbody>
            </table>
          </div>
          {rows.length > 20 && <button type="button" className="secondary-button" onClick={() => setExpanded((previous) => ({ ...previous, [statement.id]: !previous[statement.id] }))}>{expanded[statement.id] ? 'Show fewer rows' : `Show all ${rows.length} rows`}</button>}
        </div>
      })}
      {statementRows.some((statement) => Array.isArray(statement.history) && statement.history.length) && <details className="agreement-history"><summary>Statement import audit history</summary><div>{statementRows.flatMap((statement) => (statement.history || []).map((event, index) => ({ ...event, fileName: statement.fileName, key: statement.id + ':' + index }))).slice(-30).reverse().map((event) => <article key={event.key}><strong>{event.fileName} · {String(event.action || '').replaceAll('_', ' ')}</strong><small>{event.at ? new Date(event.at).toLocaleString('en-IN') : 'Time not recorded'} · {event.by || 'System'}</small>{event.reason && <span>{event.reason}</span>}</article>)}</div></details>}
      {!statementRows.length && <small>No bank statements have been imported.</small>}
    </section>
  )
}
