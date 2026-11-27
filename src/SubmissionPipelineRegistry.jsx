import { useEffect, useMemo, useState } from 'react'
import { fetchSubmissionRegistryPage } from './submissionRegistryApi'

const PAGE_SIZE = 25
const STAGES = ['Submitted', 'Screening', 'Shortlisted', 'Interview', 'Selected', 'Offer', 'Offered', 'Placed', 'Rejected', 'Withdrawn', 'Joined']
const SOURCES = ['Referral', 'LinkedIn', 'Job board', 'Careers page', 'Direct', 'Vendor', 'Website', 'Other']

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—'
}

function SubmissionPipelineRegistry({ recruiters = [], vendors = [], onOpenCandidate }) {
  const [query, setQuery] = useState('')
  const [stage, setStage] = useState('All')
  const [source, setSource] = useState('All')
  const [recruiterId, setRecruiterId] = useState('')
  const [vendorId, setVendorId] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [page, setPage] = useState(1)
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount)
  const recruiterNames = useMemo(() => new Map(recruiters.filter((item) => item?.id != null).map((item) => [String(item.id), item.name || 'Unnamed recruiter'])), [recruiters])
  const vendorNames = useMemo(() => new Map(vendors.filter((item) => item?.id != null).map((item) => [String(item.id), item.name || 'Unnamed vendor'])), [vendors])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    fetchSubmissionRegistryPage({
      query, stage, source, recruiterId, vendorId, dateFrom, dateTo,
      page: currentPage, pageSize: PAGE_SIZE, signal: controller.signal,
    }).then((result) => {
      if (controller.signal.aborted) return
      const lastPage = Math.max(1, Math.ceil(result.total / PAGE_SIZE))
      if (currentPage > lastPage) {
        setPage(lastPage)
        return
      }
      setRows(result.rows)
      setTotal(result.total)
    }).catch((requestError) => {
      if (controller.signal.aborted) return
      setRows([])
      setTotal(0)
      setError(requestError.message || 'Submission pipeline could not be loaded.')
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [query, stage, source, recruiterId, vendorId, dateFrom, dateTo, currentPage, revision])

  const resetPage = (setter) => (event) => {
    setPage(1)
    setter(event.target.value)
  }

  return (
    <section className="panel candidate-directory">
      <div className="candidate-heading">
        <div><h2>Submission pipeline</h2><p>Tenant-scoped candidate-to-requirement submissions and append-only stage history.</p></div>
        <button type="button" className="secondary-button" onClick={() => setRevision((value) => value + 1)} disabled={loading}>Refresh</button>
      </div>
      <div className="candidate-filters">
        <label className="candidate-search"><span>⌕</span><input aria-label="Search submissions" value={query} onChange={resetPage(setQuery)} placeholder="Search candidate, requirement, client or source" /></label>
        <select aria-label="Filter submissions by stage" value={stage} onChange={resetPage(setStage)}>
          <option value="All">All stages</option>
          {STAGES.map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
        <select aria-label="Filter submissions by source" value={source} onChange={resetPage(setSource)}>
          <option value="All">All sources</option>
          {SOURCES.map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
        <select aria-label="Filter submissions by recruiter" value={recruiterId} onChange={resetPage(setRecruiterId)}>
          <option value="">All recruiters</option>
          {recruiters.filter((item) => item?.id != null).map((item) => <option key={item.id} value={item.id}>{item.name || 'Unnamed recruiter'}</option>)}
        </select>
        <select aria-label="Filter submissions by vendor" value={vendorId} onChange={resetPage(setVendorId)}>
          <option value="">All vendors</option>
          {vendors.filter((item) => item?.id != null).map((item) => <option key={item.id} value={item.id}>{item.name || 'Unnamed vendor'}</option>)}
        </select>
        <label>From <input aria-label="Submission date from" type="date" value={dateFrom} onChange={resetPage(setDateFrom)} /></label>
        <label>To <input aria-label="Submission date to" type="date" value={dateTo} onChange={resetPage(setDateTo)} /></label>
      </div>

      {error ? (
        <div className="crm-empty" role="alert"><strong>Submission pipeline unavailable</strong><span>{error}</span><button className="secondary-button" onClick={() => setRevision((value) => value + 1)}>Retry</button></div>
      ) : loading && !rows.length ? (
        <div className="crm-empty" role="status"><strong>Loading submissions…</strong><span>Reading the tenant submission register.</span></div>
      ) : total ? (
        <div className="table-wrap">
          <table className="candidates-table">
            <thead><tr><th>CANDIDATE</th><th>REQUIREMENT / CLIENT</th><th>SOURCE</th><th>RECRUITER</th><th>VENDOR</th><th>STAGE</th><th>UPDATED</th><th>HISTORY</th><th /></tr></thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td><strong>{row.candidate}</strong><small>{row.candidateCode || row.candidateId}</small></td>
                  <td><strong>{row.requirement}</strong><small>{[row.requirementCode, row.client].filter(Boolean).join(' · ') || 'Client not linked'}</small></td>
                  <td>{row.source}</td>
                  <td>{row.recruiterId ? recruiterNames.get(String(row.recruiterId)) || row.recruiterId : 'Unassigned'}</td>
                  <td>{row.vendorId ? vendorNames.get(String(row.vendorId)) || row.vendorId : '—'}</td>
                  <td><span className={'candidate-status candidate-status-' + row.stage.toLowerCase().replace(/\\s+/g, '-')}>{row.stage}</span></td>
                  <td>{formatDate(row.updatedAt || row.submittedAt || row.createdAt)}</td>
                  <td><details><summary>{row.history.length} events</summary><div>{row.history.map((event, index) => <small key={event.id || index}>{event.stage || event.action || 'Stage updated'} · {formatDate(event.at)}{event.actorName ? ' · ' + event.actorName : ''}</small>)}</div></details></td>
                  <td><button type="button" className="text-button" onClick={() => onOpenCandidate?.(row.candidateId)}>Open</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {loading && <small role="status">Refreshing submission results…</small>}
          {total > PAGE_SIZE && <div className="workspace-pagination"><span>Showing {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, total)} of {total}</span><div><button className="secondary-button" disabled={currentPage === 1 || loading} onClick={() => setPage((value) => value - 1)}>Previous</button><span>Page {currentPage} of {pageCount}</span><button className="secondary-button" disabled={currentPage === pageCount || loading} onClick={() => setPage((value) => value + 1)}>Next</button></div></div>}
        </div>
      ) : (
        <div className="crm-empty"><strong>No submissions found</strong><span>Try another filter or submit a consented candidate to an active requirement.</span></div>
      )}
    </section>
  )
}

export default SubmissionPipelineRegistry
