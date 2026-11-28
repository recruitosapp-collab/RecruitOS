import ClientsCRM from './ClientsCRM'
import Requirements from './Requirements'
import Candidates from './Candidates'
import Interviews from './Interviews'
import WorkspaceModules from './WorkspaceModules'
import Documents from './Documents'
import AIAssistant from './AIAssistant'
import { nextRecordCode } from './recordIds'
import AuthGate from './AuthGate'
import { fetchWithRetry } from './apiRetry'
import PlatformAdmin from './PlatformAdmin'
import Billing from './Billing'
import Integrations from './Integrations'

import { useEffect, useRef, useState } from 'react'
import { readDocuments } from './documentStorage'
import { readWorkspace, readWorkspaceSettings, writeWorkspace } from './workspaceStorage'
import { invoiceAdjustedTotal } from './invoiceTotals'
import './App.css'

const menuGroups = [
  {
    title: 'WORKSPACE',
    items: [
      ['Dashboard', '▦'],
      ['AI Assistant', '✧'],
      ['Clients', '▣'],
      ['Leads & CRM', '◈'],
      ['Agreements', '▤'],
      ['Requirements', '▧'],
      ['Candidates', '♙'],
      ['Interviews', '◷'],
      ['Placements', '✓'],
    ],
  },
  {
    title: 'BUSINESS OPERATIONS',
    items: [
      ['Invoices', '▤'],
      ['Documents', '▧'],
      ['Collections', '₹'],
      ['Recruiters', '♟'],
      ['Vendors', '♧'],
      ['Reports', '▥'],
    ],
  },
  {
    title: 'PREFERENCES',
    items: [['Settings', '⚙'], ['Integrations', '⌘'], ['Billing', '₹']],
  },
  {
    title: 'PLATFORM',
    items: [['Platform Admin', '⌘']],
  },
]

const dateInputValue = (date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')

const defaultWorkspaceSettings = { workspace: 'My Workspace', legalName: '', businessAddress: '', gstin: '', bankDetails: '', paymentTerms: 'Payment due within 30 days of invoice date.', timezone: 'Asia/Kolkata', fiscalYear: 'April – March', currency: 'INR (₹)', notifications: 'Daily summary', followUpReminder: '2 days before' }

function App() {
  const [authState, setAuthState] = useState({ status: 'loading', user: null, setupRequired: false, error: '' })
  const [authRetry, setAuthRetry] = useState(0)

  useEffect(() => {
    let cancelled = false
    const loadSession = async () => {
      try {
        const setupResponse = await fetchWithRetry('/api/auth/setup-status', { credentials: 'same-origin' })
        const setup = await setupResponse.json().catch(() => null)
        if (!setup) throw new Error(`RecruitOS API returned invalid JSON (HTTP ${setupResponse.status}).`)
        if (!setupResponse.ok) throw new Error(setup.error || `Could not reach RecruitOS API (HTTP ${setupResponse.status}).`)
        if (setup.setupRequired) {
          if (!cancelled) setAuthState({ status: 'setup', user: null, setupRequired: true, error: '' })
          return
        }
        const sessionResponse = await fetchWithRetry('/api/auth/session', { credentials: 'same-origin' })
        if (sessionResponse.status === 401) {
          if (!cancelled) setAuthState({ status: 'login', user: null, setupRequired: false, error: '' })
          return
        }
        const sessionResult = await sessionResponse.json().catch(() => null)
        if (!sessionResponse.ok || !sessionResult) throw new Error(sessionResult?.error || `Workspace session check failed (HTTP ${sessionResponse.status}).`)
        if (!cancelled) setAuthState({ status: 'authenticated', user: sessionResult.user, setupRequired: false, error: '' })
      } catch (error) {
        if (!cancelled) setAuthState({ status: 'offline', user: null, setupRequired: false, error: error.message || 'Start the local API with npm run api.' })
      }
    }
    loadSession()
    return () => { cancelled = true }
  }, [authRetry])

  if (authState.status === 'loading') return <main className="auth-screen"><div className="auth-card">Loading workspace…</div></main>
  if (authState.status === 'offline') return <main className="auth-screen"><section className="auth-card"><div className="auth-brand"><span className="brand-mark">R</span><div><strong>RecruitOS</strong><small>Recruitment workspace</small></div></div><h1>Workspace API unavailable</h1><p>{authState.error}</p><button className="primary-button" onClick={() => setAuthRetry((value) => value + 1)}>Try again</button></section></main>
  if (authState.status === 'login' || authState.status === 'setup') return <AuthGate setupRequired={authState.status === 'setup'} onAuthenticated={(user) => setAuthState({ status: 'authenticated', user, setupRequired: false, error: '' })} />
  return <WorkspaceApp user={authState.user} onLogout={async () => { await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {}); setAuthState({ status: 'login', user: null, setupRequired: false, error: '' }) }} />
}

function WorkspaceApp({ user, onLogout }) {
  const accessiblePages = user.permissions?.modules || ['Dashboard']
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false)
  const canAccessPage = (page) => page === 'Platform Admin' ? isPlatformAdmin : ['Billing', 'Integrations'].includes(page) ? Boolean(user.isOwner) : accessiblePages.includes(page) || (page === 'Clients' && accessiblePages.includes('Leads & CRM'))
  const exportCurrentViewCsv = () => {
    const root = document.querySelector('.page-content')
    if (!root) return
    const tables = [...root.querySelectorAll('table')]
    let rows = []
    if (tables.length) {
      tables.forEach((table, index) => {
        if (index) rows.push([])
        const heading = table.closest('.panel, section')?.querySelector('h2, h3')?.textContent?.trim()
        if (heading) rows.push([heading])
        table.querySelectorAll('tr').forEach((tr) => rows.push([...tr.querySelectorAll('th, td')].map((cell) => cell.innerText.trim().replace(/\s+/g, ' '))))
      })
    } else {
      const cards = [...root.querySelectorAll('.stats-grid .stat-card, .reports-grid .report-card')]
      if (cards.length) rows = [['Metric', 'Value', 'Details'], ...cards.map((card) => {
        const parts = [...card.querySelectorAll('span, strong, small')].map((node) => node.innerText.trim())
        return [parts[0] || '', parts[1] || '', parts.slice(2).join(' ')]
      })]
    }
    if (!rows.length) {
      window.alert('There is no tabular or summary data available to export on this page.')
      return
    }
    const csv = '\uFEFF' + rows.map((row) => row.map((value) => {
      const safe = String(value ?? '').replace(/^[=+\-@]/, "'$&")
      return '"' + safe.replaceAll('"', '""') + '"'
    }).join(',')).join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'RecruitOS-' + activePage.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + new Date().toISOString().slice(0, 10) + '.csv'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    setExportMenuOpen(false)
  }

  const [activePage, setActivePage] = useState(() => {
    try {
      const orderId = new URLSearchParams(window.location.search).get('order_id')
      if (orderId && user.isOwner) return 'Billing'
      const savedPage = localStorage.getItem('recruitos-active-page')
      const availablePages = menuGroups.flatMap((group) => group.items.map(([label]) => label))
      return availablePages.includes(savedPage) && canAccessPage(savedPage) ? savedPage : 'Dashboard'
    } catch {
      return 'Dashboard'
    }
  })
  const [search, setSearch] = useState('')
  const [quickActionsOpen, setQuickActionsOpen] = useState(false)
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const [dashboardPeriod, setDashboardPeriod] = useState('This month')
  const [dashboardNow] = useState(() => new Date())
  const [customDashboardStart, setCustomDashboardStart] = useState(() => dateInputValue(dashboardNow))
  const [customDashboardEnd, setCustomDashboardEnd] = useState(() => dateInputValue(dashboardNow))
  const [requirements, setRequirements] = useState([])
  const [candidates, setCandidates] = useState([])
  const [selectedCandidate, setSelectedCandidate] = useState(null)
  const [interviews, setInterviews] = useState([])
  const [workspaceData, setWorkspaceData] = useState({ Agreements: [], Placements: [], Invoices: [], Collections: [], Recruiters: [], Vendors: [] })
  const [documents, setDocuments] = useState([])
  const [documentsReady, setDocumentsReady] = useState(false)
  const [workspaceReady, setWorkspaceReady] = useState(false)
  const [workspaceSaveError, setWorkspaceSaveError] = useState('')
  const suppressNextWorkspaceErrorClear = useRef(false)
  const [workspaceSettings, setWorkspaceSettings] = useState(defaultWorkspaceSettings)

  useEffect(() => {
    let cancelled = false
    fetch('/api/platform-admin/status', { credentials: 'same-origin' }).then((response) => response.ok ? response.json() : null).then((result) => {
      if (!cancelled) setIsPlatformAdmin(Boolean(result?.isPlatformAdmin))
    }).catch(() => { if (!cancelled) setIsPlatformAdmin(false) })
    return () => { cancelled = true }
  }, [user.email])

  useEffect(() => {
    try { localStorage.setItem('recruitos-active-page', activePage) } catch {}
  }, [activePage])

const [clients, setClients] = useState([])

const [showClientForm, setShowClientForm] = useState(false)
const [editingClient, setEditingClient] = useState(null)
const [clientSearch, setClientSearch] = useState('')
const [clientFilter, setClientFilter] = useState('All')
const [clientForm, setClientForm] = useState({
  company: '',
  industry: '',
  companySize: '',
  gstin: '',
  billingAddress: '',
  ownerId: '',
  ownerName: '',
  contact: '',
  email: '',
  phone: '',
  city: '',
  status: 'Lead',
  source: 'Website',
  followUp: '',
  notes: '',
})

const [selectedClient, setSelectedClient] = useState(null)

  useEffect(() => {
    Promise.allSettled([readDocuments(), readWorkspace(), readWorkspaceSettings()]).then(([documentsResult, workspaceResult, settingsResult]) => {
      if (documentsResult.status === 'fulfilled') setDocuments(documentsResult.value)
      else console.error('Could not load saved RecruitOS documents.', documentsResult.reason)

      if (workspaceResult.status === 'fulfilled') {
        const savedWorkspace = workspaceResult.value
        if (savedWorkspace) {
          if (Array.isArray(savedWorkspace.clients)) setClients(savedWorkspace.clients)
          if (Array.isArray(savedWorkspace.requirements)) setRequirements(savedWorkspace.requirements)
          if (Array.isArray(savedWorkspace.candidates)) setCandidates(savedWorkspace.candidates)
          if (Array.isArray(savedWorkspace.interviews)) setInterviews(savedWorkspace.interviews)
          if (savedWorkspace.workspaceData && typeof savedWorkspace.workspaceData === 'object') setWorkspaceData(savedWorkspace.workspaceData)
        }
        setWorkspaceReady(true)
      } else console.error('Could not load the saved RecruitOS workspace.', workspaceResult.reason)
      if (settingsResult.status === 'fulfilled') setWorkspaceSettings({ ...defaultWorkspaceSettings, ...settingsResult.value })
      else console.error('Could not load shared agency defaults.', settingsResult.reason)
    }).finally(() => setDocumentsReady(true))
  }, [])

  useEffect(() => {
    if (!workspaceReady || user.permissions?.canEdit === false) return
    const submittedPlacements = workspaceData.Placements || []
    const submittedCandidates = candidates
    const submittedRequirements = requirements
    const submittedRecruiters = workspaceData.Recruiters || []
    writeWorkspace({ clients, requirements, candidates, interviews, workspaceData }).then((savedWorkspace) => {
      if (suppressNextWorkspaceErrorClear.current) suppressNextWorkspaceErrorClear.current = false
      else setWorkspaceSaveError('')
      if (Array.isArray(savedWorkspace?.candidates)) {
        setCandidates((current) => JSON.stringify(current) === JSON.stringify(submittedCandidates)
          && JSON.stringify(current) !== JSON.stringify(savedWorkspace.candidates) ? savedWorkspace.candidates : current)
      }
      if (Array.isArray(savedWorkspace?.requirements)) {
        setRequirements((current) => JSON.stringify(current) === JSON.stringify(submittedRequirements)
          && JSON.stringify(current) !== JSON.stringify(savedWorkspace.requirements) ? savedWorkspace.requirements : current)
      }
      const savedPlacements = savedWorkspace?.workspaceData?.Placements
      const savedRecruiters = savedWorkspace?.workspaceData?.Recruiters
      if (!Array.isArray(savedPlacements) && !Array.isArray(savedRecruiters)) return
      setWorkspaceData((current) => {
        let next = current
        if (Array.isArray(savedPlacements)
          && JSON.stringify(current.Placements || []) === JSON.stringify(submittedPlacements)
          && JSON.stringify(current.Placements || []) !== JSON.stringify(savedPlacements)) {
          next = { ...next, Placements: savedPlacements }
        }
        if (Array.isArray(savedRecruiters)
          && JSON.stringify(current.Recruiters || []) === JSON.stringify(submittedRecruiters)
          && JSON.stringify(current.Recruiters || []) !== JSON.stringify(savedRecruiters)) {
          next = { ...next, Recruiters: savedRecruiters }
        }
        return next
      })
    }).catch(async (error) => {
      setWorkspaceSaveError(error?.message || 'Could not save the RecruitOS workspace. Retry after checking the form details.')
      console.error('Could not save the RecruitOS workspace.', error)
      try {
        const latestWorkspace = await readWorkspace()
        if (Array.isArray(latestWorkspace?.candidates)) {
          setCandidates((current) => {
            if (JSON.stringify(current) !== JSON.stringify(submittedCandidates)) return current
            if (JSON.stringify(current) === JSON.stringify(latestWorkspace.candidates)) return current
            suppressNextWorkspaceErrorClear.current = true
            return latestWorkspace.candidates
          })
        }
        if (Array.isArray(latestWorkspace?.requirements)) {
          setRequirements((current) => {
            if (JSON.stringify(current) !== JSON.stringify(submittedRequirements)) return current
            if (JSON.stringify(current) === JSON.stringify(latestWorkspace.requirements)) return current
            suppressNextWorkspaceErrorClear.current = true
            return latestWorkspace.requirements
          })
        }
        const latestRecruiters = latestWorkspace?.workspaceData?.Recruiters
        if (Array.isArray(latestRecruiters)) {
          setWorkspaceData((current) => {
            if (JSON.stringify(current.Recruiters || []) !== JSON.stringify(submittedRecruiters)) return current
            if (JSON.stringify(current.Recruiters || []) === JSON.stringify(latestRecruiters)) return current
            suppressNextWorkspaceErrorClear.current = true
            return { ...current, Recruiters: latestRecruiters }
          })
        }
      } catch {}
    })
  }, [workspaceReady, user.permissions?.canEdit, clients, requirements, candidates, interviews, workspaceData])

const updateClientField = (event) => {
  const { name, value } = event.target
  const owner = name === 'ownerId' ? (workspaceData.Recruiters || []).find((person) => String(person.id) === String(value)) : null
  setClientForm((previous) => ({ ...previous, [name]: value, ...(name === 'ownerId' ? { ownerName: owner?.name || '' } : {}) }))
}

const openClientForm = (client = null) => {
  setEditingClient(client)
  setClientForm(client || {
    recordCode: nextRecordCode(clients, 'CLT'),
    company: '',
    industry: '',
    companySize: '',
    gstin: '',
    billingAddress: '',
    ownerId: '',
    ownerName: '',
    contact: '',
    email: '',
    phone: '',
    city: '',
    status: 'Lead',
    source: 'Website',
    followUp: '',
    notes: '',
  })
  setShowClientForm(true)
}

const saveClient = (event) => {
  event.preventDefault()
  const owner = (workspaceData.Recruiters || []).find((person) => String(person.id) === String(clientForm.ownerId) || person.name === clientForm.ownerName)
  const clientRecord = { ...clientForm, ownerId: owner?.id || null, ownerName: owner?.name || '' }
  const activity = { id: 'ACT-' + Date.now(), action: editingClient ? 'Client details updated' : clientForm.status === 'Lead' ? 'Lead created' : 'Client created', details: clientForm.followUp ? 'Next follow-up: ' + clientForm.followUp : clientForm.notes || '', at: new Date().toISOString() }

  if (editingClient) {
    setClients((previous) =>
      previous.map((client) =>
        client.id === editingClient.id
          ? { ...clientRecord, id: client.id, recordCode: client.recordCode || clientForm.recordCode, activities: [activity, ...(client.activities || [])] }
          : client
      )
    )
  } else {
    setClients((previous) => [
      { ...clientRecord, id: Date.now(), recordCode: clientRecord.recordCode || nextRecordCode(previous, 'CLT'), activities: [activity] },
      ...previous,
    ])
  }

  setShowClientForm(false)
  setEditingClient(null)
}

const convertToClient = (id) => {
  setClients((previous) =>
    previous.map((client) =>
      client.id === id ? { ...client, status: 'Active', leadStage: 'Converted', activities: [{ id: 'ACT-' + Date.now(), action: 'Lead converted to client', details: '', at: new Date().toISOString() }, ...(client.activities || [])] } : client
    )
  )
}


  const dashboardBounds = (() => {
    const now = dashboardNow
    const start = new Date(now.getFullYear(), now.getMonth(), 1)
    if (dashboardPeriod === 'Today') start.setHours(0, 0, 0, 0)
    else if (dashboardPeriod === 'This week') {
      start.setDate(now.getDate() - ((now.getDay() + 6) % 7))
      start.setHours(0, 0, 0, 0)
    } else if (dashboardPeriod === 'This quarter') start.setMonth(Math.floor(now.getMonth() / 3) * 3, 1)
    else if (dashboardPeriod === 'This year') start.setMonth(0, 1)
    else if (dashboardPeriod === 'Custom range') {
      const customStart = new Date(customDashboardStart + 'T00:00:00')
      const customEnd = new Date(customDashboardEnd + 'T00:00:00')
      customEnd.setDate(customEnd.getDate() + 1)
      return { start: customStart, end: customEnd }
    } else if (dashboardPeriod === 'All time') return null
    return { start, end: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) }
  })()
  const inDashboardPeriod = (value) => {
    if (!dashboardBounds) return true
    if (!value) return false
    const date = new Date(value + 'T00:00:00')
    return !Number.isNaN(date.getTime()) && date >= dashboardBounds.start && date < dashboardBounds.end
  }
  const invoices = workspaceData.Invoices || []
  const collections = workspaceData.Collections || []
  const placements = workspaceData.Placements || []
  const activeRequirements = requirements.filter((item) => ['Active', 'In Progress', 'Candidates Submitted', 'Interview', 'Offer'].includes(item.status))
  const candidateStages = ['Sourced', 'Screening', 'Shortlisted', 'Interview', 'Offered']
  const pipelineRows = candidateStages.map((name, index) => {
    const value = candidates.filter((candidate) => candidate.status === name).length
    const colors = ['pipeline-blue', 'pipeline-purple', 'pipeline-green', 'pipeline-orange', 'pipeline-pink']
    return [name === 'Screening' ? 'Screened' : name === 'Interview' ? 'Interviewed' : name, value, colors[index], (candidates.length ? Math.round(value / candidates.length * 100) : 0) + '%']
  })
  const amount = (value) => Number(value) || 0
  const money = (value) => '₹' + amount(value).toLocaleString('en-IN', { maximumFractionDigits: 0 })
  const invoiceBalance = (invoice) => {
    const collected = collections.filter((row) => row.invoice === invoice.invoice).reduce((sum, row) => sum + amount(row.received), 0)
    return Math.max(0, invoiceAdjustedTotal(invoice) - collected)
  }
  const outstanding = invoices.reduce((sum, invoice) => sum + invoiceBalance(invoice), 0)
  const overdueInvoices = invoices.filter((invoice) => invoice.status === 'Overdue' || (invoiceBalance(invoice) > 0 && invoice.dueDate && new Date(invoice.dueDate + 'T23:59:59') < dashboardNow))
  const totalReceived = collections.reduce((sum, row) => sum + amount(row.received), 0)
  const recentActivities = [
    ...clients.flatMap((client) => (client.activities || []).map((item) => ({ id: item.id, title: item.action || 'Client updated', detail: [client.company, item.details].filter(Boolean).join(' · '), at: item.at, icon: '▣' }))),
    ...candidates.flatMap((candidate) => (candidate.activities || []).map((item) => ({ id: item.id, title: item.action || 'Candidate updated', detail: [candidate.name, item.details].filter(Boolean).join(' · '), at: item.at, icon: '♙' }))),
    ...invoices.flatMap((invoice) => (invoice.approvalHistory || []).map((item) => ({ id: `${invoice.id}-${item.at}`, title: `Invoice ${String(item.status || 'updated').toLowerCase()}`, detail: `${invoice.invoice} · ${invoice.client}`, at: item.at, icon: '₹' }))),
    ...(workspaceData.Agreements || []).flatMap((agreement) => (agreement.approvalHistory || []).map((item) => ({ id: `${agreement.id}-${item.at}`, title: `Agreement ${String(item.status || 'updated').toLowerCase()}`, detail: `${agreement.agreement} · ${agreement.client}`, at: item.at, icon: '▤' }))),
  ].filter((item) => item.at).sort((a, b) => new Date(b.at) - new Date(a.at)).filter((item, index, all) => all.findIndex((candidate) => candidate.title === item.title && candidate.detail === item.detail && candidate.at === item.at) === index).slice(0, 5)
  const dashboardStats = [
    { label: 'Total Clients', page: 'Clients', value: clients.length.toLocaleString('en-IN'), change: clients.filter((client) => client.status === 'Active').length + ' active', icon: '▣', tone: 'blue' },
    { label: 'Active Requirements', page: 'Requirements', value: activeRequirements.length.toLocaleString('en-IN'), change: requirements.length + ' total roles', icon: '▧', tone: 'purple' },
    { label: 'Candidate Profiles', page: 'Candidates', value: candidates.length.toLocaleString('en-IN'), change: candidates.filter((candidate) => candidate.status === 'Interview').length + ' at interview', icon: '♙', tone: 'green' },
    { label: 'Interviews Scheduled', page: 'Interviews', value: interviews.filter((item) => item.status !== 'Completed' && inDashboardPeriod(item.date)).length.toLocaleString('en-IN'), change: dashboardPeriod, icon: '◷', tone: 'orange' },
    { label: 'Joined Placements', page: 'Placements', value: placements.filter((item) => item.status === 'Joined' && inDashboardPeriod(item.joiningDate)).length.toLocaleString('en-IN'), change: dashboardPeriod, icon: '✓', tone: 'green' },
    { label: 'Invoice Value', page: 'Invoices', value: money(invoices.reduce((sum, invoice) => sum + invoiceAdjustedTotal(invoice), 0)), change: invoices.length + ' invoices recorded', icon: '₹', tone: 'blue' },
    { label: 'Active Vendors', page: 'Vendors', value: (workspaceData.Vendors || []).filter((vendor) => vendor.status === 'Active').length.toLocaleString('en-IN'), change: (workspaceData.Vendors || []).length + ' vendors', icon: '♧', tone: 'purple' },
    { label: 'Active Recruiters', page: 'Recruiters', value: (workspaceData.Recruiters || []).filter((recruiter) => recruiter.status === 'Active').length.toLocaleString('en-IN'), change: (workspaceData.Recruiters || []).length + ' team members', icon: '♟', tone: 'orange' },
  ]
  const pageDescriptions = {
    Dashboard: 'Here is what is happening with your recruitment business today.',
    'AI Assistant': 'Create reviewable recruitment drafts using an optional local model on this computer.',
    Clients: 'Manage client companies, contacts and business relationships.',
    'Leads & CRM': 'Track prospects, follow-ups and your sales pipeline.',
    Agreements: 'Manage client agreements, contracts and renewals.',
    Requirements: 'Manage open jobs, hiring priorities and recruiter assignments.',
    Candidates: 'Manage candidate profiles, resumes and ownership.',
    Interviews: 'Schedule interviews and manage feedback.',
    Placements: 'Track offers, joining dates and replacement guarantees.',
    Invoices: 'Create and manage client invoices.',
    Documents: 'Create and organize agreements, job descriptions, CVs, offer letters and invoices.',
    Collections: 'Track payments, outstanding balances and follow-ups.',
    Recruiters: 'Manage your internal recruitment team and performance.',
    Vendors: 'Manage vendor partners, submissions, commissions and payouts.',
    Reports: 'View business performance and operational reports.',
    Settings: 'Manage workspace settings, users and permissions.',
    Integrations: 'Manage scoped API credentials, webhook subscriptions and delivery history.',
    Billing: 'Manage your subscription, plan and secure payments.',
    'Platform Admin': 'Platform-wide workspace registry and administration.',
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">R</div>
          <div>
            <div className="brand-name">RecruitOS</div>
            <div className="brand-caption">RECRUITMENT OPERATING SYSTEM</div>
          </div>
        </div>

        <div className="workspace-switch">
          <div className="workspace-avatar">R</div>
          <div className="workspace-info">
          <strong>{workspaceSettings.workspace || 'My Workspace'}</strong>
            <span>Agency workspace</span>
          </div>
          <span className="workspace-arrow">⌄</span>
        </div>

        <nav className="navigation">
          {menuGroups.map((group) => {
            const visibleItems = group.items.filter(([label]) => canAccessPage(label))
            if (!visibleItems.length) return null
            return (
            <div className="nav-group" key={group.title}>
              <div className="nav-heading">{group.title}</div>
              {visibleItems.map(([label, icon]) => (
                <button
                  key={label}
                  className={`nav-item ${activePage === label ? 'active' : ''}`}
                  onClick={() => setActivePage(label)}
                >
                  <span className="nav-icon">{icon}</span>
                  <span>{label}</span>
                  {label === 'Vendors' && (workspaceData.Vendors || []).length > 0 && <span className="nav-count">{(workspaceData.Vendors || []).length}</span>}
                </button>
              ))}
            </div>
            )
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="help-card">
            <div className="help-icon">?</div>
            <strong>Need help?</strong>
            <span>Visit our help centre</span>
            <button onClick={() => setActivePage('Settings')}>Get support ↗</button>
          </div>
          <div className="user-profile">
            <div className="user-avatar">{user.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</div>
            <div className="user-info">
              <strong>{user.name}</strong>
              <span>{user.role}</span>
            </div>
            <button className="user-menu user-logout" onClick={onLogout} aria-label="Sign out" title="Sign out">↪</button>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb">Workspace <span>/</span> <strong>{activePage}</strong></div>
          <div className="topbar-actions">
            <label className="search-box">
              <span>⌕</span>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search anything..."
              />
              <kbd>⌘ K</kbd>
            </label>
            <button className="icon-button" aria-label="Notifications">♧<i /></button>
            <button className="top-avatar" title={user.email}>{user.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</button>
          </div>
        </header>
        {workspaceSaveError && <div className="document-error" role="alert">{workspaceSaveError}</div>}

        <div className={`page-content ${user.permissions?.canEdit === false ? 'role-read-only' : ''}`}>
          <div className="welcome-row">
            <div>
              <div className="eyebrow">{new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(dashboardNow).toUpperCase()}</div>
              <h1>{activePage === 'Dashboard' ? 'Good evening!' : activePage}</h1>
              <p>{pageDescriptions[activePage]}</p>
            </div>
            {activePage !== 'Platform Admin' && <div className="welcome-actions">
              <div className="quick-actions-wrap">
                <button type="button" className="secondary-button" aria-haspopup="menu" aria-expanded={exportMenuOpen} onClick={() => setExportMenuOpen((open) => !open)}>↓ Export</button>
                {exportMenuOpen && <div className="quick-actions-menu export-menu" role="menu" aria-label="Export formats">
                  <strong>Download current view</strong>
                  <button type="button" role="menuitem" onClick={exportCurrentViewCsv}><span>CSV (.csv)</span><small>Download table or summary data for Excel</small></button>
                  <button type="button" role="menuitem" onClick={() => { setExportMenuOpen(false); window.print() }}><span>Print / Save as PDF</span><small>Open the browser print dialog</small></button>
                </div>}
              </div>
              <div className="quick-actions-wrap">
                <button type="button" className="primary-button" aria-haspopup="menu" aria-expanded={quickActionsOpen} onClick={() => setQuickActionsOpen((open) => !open)}>＋ Quick action</button>
                {quickActionsOpen && <div className="quick-actions-menu" role="menu" aria-label="Quick actions">
                  <strong>Quick actions</strong>
                  {[
                    ['Clients', 'Open client records'],
                    ['Leads & CRM', 'Manage and convert leads'],
                    ['Requirements', 'Create or update a job'],
                    ['Candidates', 'Add and manage candidates'],
                    ['Interviews', 'Schedule an interview'],
                    ['Placements', 'Manage offers and joining'],
                    ['Invoices', 'Create and manage invoices'],
                    ['Collections', 'Record received payments'],
                  ].filter(([page]) => canAccessPage(page)).map(([page, description]) => <button type="button" role="menuitem" key={page} onClick={() => { setActivePage(page); setQuickActionsOpen(false) }}><span>{page}</span><small>{description}</small></button>)}
                  {!['Clients', 'Leads & CRM', 'Requirements', 'Candidates', 'Interviews', 'Placements', 'Invoices', 'Collections'].some((page) => canAccessPage(page)) && <p>No modules are available for your role.</p>}
                </div>}
              </div>
            </div>}
          </div>

          <fieldset className="workspace-page-fieldset" disabled={user.permissions?.canEdit === false && activePage !== 'Platform Admin' && activePage !== 'Integrations'}>
          {activePage === 'Platform Admin' ? (
            <PlatformAdmin />
          ) : activePage === 'Integrations' ? (
            <Integrations user={user} />
          ) : activePage === 'Billing' ? (
            <Billing user={user} />
          ) : activePage === 'Dashboard' ? (
            <>
              <div className="section-heading">
                <div>
                  <h2>Business overview</h2>
                  <p>Your agency performance at a glance</p>
                </div>
                <select aria-label="Date range" className="date-select" value={dashboardPeriod} onChange={(event) => setDashboardPeriod(event.target.value)}>
                  {['Today', 'This week', 'This month', 'This quarter', 'This year', 'Custom range', 'All time'].map((period) => <option key={period}>{period}</option>)}
                </select>
                {dashboardPeriod === 'Custom range' && <div className="dashboard-custom-range"><label>From<input type="date" value={customDashboardStart} onChange={(event) => { const value = event.target.value; setCustomDashboardStart(value); if (value > customDashboardEnd) setCustomDashboardEnd(value) }} /></label><label>To<input type="date" min={customDashboardStart} value={customDashboardEnd} onChange={(event) => setCustomDashboardEnd(event.target.value)} /></label></div>}
              </div>

              <div className="stats-grid">
                {dashboardStats.map((stat) => (
                  <button type="button" className="stat-card stat-card-action" key={stat.label} onClick={() => canAccessPage(stat.page) && setActivePage(stat.page)} disabled={!canAccessPage(stat.page)}>
                    <div className="stat-top">
                      <span>{stat.label}</span>
                      <div className={`stat-icon ${stat.tone}`}>{stat.icon}</div>
                    </div>
                    <div className="stat-value">{stat.value}</div>
                    <div className="stat-change">{stat.change}</div>
                  </button>
                ))}
              </div>

              <div className="middle-grid">
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h3>Recruitment pipeline</h3>
                      <p>Candidate progress across active jobs</p>
                    </div>
                    <button className="text-button" onClick={() => setActivePage('Candidates')}>View pipeline ↗</button>
                  </div>
                  <div className="pipeline-list">
                    {[
                      ...pipelineRows,

                    ].map(([name, value, color, width]) => (
                      <div className="pipeline-row" key={name}>
                        <div className="pipeline-label"><span>{name}</span><strong>{value}</strong></div>
                        <div className="progress-track"><div className={`progress-fill ${color}`} style={{ width }} /></div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="panel finance-panel">
                  <div className="panel-heading">
                    <div>
                      <h3>Financial snapshot</h3>
                      <p>Current financial position</p>
                    </div>
                    <button className="more-button">•••</button>
                  </div>
                  <div className="finance-main">
                    <span>Total outstanding</span>
                    <strong>{money(outstanding)}</strong>
                    <small>Across {invoices.filter((invoice) => invoiceBalance(invoice) > 0).length} unpaid invoices</small>
                  </div>
                  <div className="finance-divider" />
                  <div className="finance-row"><span>Total received recorded</span><strong>{money(totalReceived)}</strong></div>
                  <div className="finance-row"><span>Overdue amount</span><strong className="danger-text">{money(overdueInvoices.reduce((sum, invoice) => sum + invoiceBalance(invoice), 0))}</strong></div>
                  <button className="finance-link" onClick={() => setActivePage('Collections')}>View collections →</button>
                </section>
              </div>

              <div className="bottom-grid">
                <section className="panel requirements-panel">
                  <div className="panel-heading">
                    <div>
                      <h3>Recent requirements</h3>
                      <p>Latest updates from your open jobs</p>
                    </div>
                    <button className="text-button" onClick={() => setActivePage('Requirements')}>View all →</button>
                  </div>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr><th>POSITION</th><th>CLIENT</th><th>LOCATION</th><th>OPENINGS</th><th>STATUS</th></tr>
                      </thead>
                      <tbody>
                        {requirements.filter((item) => `${item.role} ${item.client}`.toLowerCase().includes(search.toLowerCase())).map((item) => (
                          <tr key={item.role}>
                            <td><strong>{item.role}</strong><small>{item.priority} priority</small></td>
                            <td>{item.client}</td>
                            <td>{item.location}</td>
                            <td>{item.openings}</td>
                            <td><span className={`status ${item.status === 'Active' ? 'status-active' : 'status-hold'}`}>{item.status}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="panel activity-panel">
                  <div className="panel-heading">
                    <div>
                      <h3>Recent activity</h3>
                      <p>Latest workspace updates</p>
                    </div>
                    <button className="more-button">•••</button>
                  </div>
                  <div className="activity-list">
                    {recentActivities.map((activity) => (
                      <div className="activity-item" key={activity.id || `${activity.title}-${activity.at}`}>
                        <div className="activity-icon">{activity.icon}</div>
                        <div className="activity-copy">
                          <strong>{activity.title}</strong>
                          <span>{activity.detail}</span>
                        </div>
                        <time>{new Date(activity.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</time>
                      </div>
                    ))}
                    {!recentActivities.length && <div className="crm-empty"><strong>No recent activity</strong><span>Updates will appear here as your team works.</span></div>}
                  </div>
                </section>
              </div>
            </>
          ) : activePage === 'AI Assistant' ? (
            <AIAssistant requirements={requirements} candidates={candidates} setDocuments={setDocuments} user={user} />
          ) : activePage === 'Documents' ? (
            <Documents documents={documents} setDocuments={setDocuments} settings={workspaceSettings} documentsReady={documentsReady} prefillRecords={candidates} user={user} />
          ) : ['Agreements', 'Placements', 'Invoices', 'Collections', 'Recruiters', 'Vendors', 'Reports', 'Settings'].includes(activePage) ? (
            <WorkspaceModules activePage={activePage} workspaceData={workspaceData} setWorkspaceData={setWorkspaceData} settings={workspaceSettings} setSettings={setWorkspaceSettings} requirements={requirements} candidates={candidates} setCandidates={setCandidates} clients={clients} interviews={interviews} documents={documents} setDocuments={setDocuments} documentsReady={documentsReady} user={user} />
          ) : activePage === 'Interviews' ? (
            <Interviews interviews={interviews} setInterviews={setInterviews} candidates={candidates} setCandidates={setCandidates} requirements={requirements} user={user} />
          ) : activePage === 'Candidates' ? (
            <><Candidates candidates={candidates} setCandidates={setCandidates} selectedId={selectedCandidate} setSelectedId={setSelectedCandidate} requirements={requirements} setRequirements={setRequirements} vendors={workspaceData.Vendors || []} recruiters={workspaceData.Recruiters || []} documents={documents} setDocuments={setDocuments} user={user} /><Documents documents={documents} setDocuments={setDocuments} settings={workspaceSettings} documentsReady={documentsReady} allowedTypes={['Candidate CV']} prefillRecords={candidates} user={user} embedded /></>
          ) : activePage === 'Requirements' ? (
            <><Requirements requirements={requirements} setRequirements={setRequirements} candidates={candidates} recruiters={workspaceData.Recruiters || []} clients={clients} /><Documents documents={documents} setDocuments={setDocuments} settings={workspaceSettings} documentsReady={documentsReady} allowedTypes={['Job Description']} prefillRecords={requirements} user={user} embedded /></>
          ) : activePage === 'Clients' || activePage === 'Leads & CRM' ? (
  <ClientsCRM activePage={activePage} clients={clients} setClients={setClients} clientSearch={clientSearch} setClientSearch={setClientSearch} clientFilter={clientFilter} setClientFilter={setClientFilter} selectedClient={selectedClient} setSelectedClient={setSelectedClient} showClientForm={showClientForm} setShowClientForm={setShowClientForm} editingClient={editingClient} openClientForm={openClientForm} saveClient={saveClient} clientForm={clientForm} updateClientField={updateClientField} convertToClient={convertToClient} workspaceData={workspaceData} requirements={requirements} candidates={candidates} documents={documents} setDocuments={setDocuments} documentsReady={documentsReady} settings={workspaceSettings} recruiters={workspaceData.Recruiters || []} />
) : (
            <section className="module-placeholder panel">
              <div className="module-placeholder-icon">{activePage === 'Vendors' ? '♧' : '▦'}</div>
              <h2>{activePage} module</h2>
              <p>{pageDescriptions[activePage]}</p>
              <span>This module is planned in the RecruitOS development roadmap.</span>
              <button className="primary-button" onClick={() => setActivePage('Dashboard')}>Back to dashboard</button>
            </section>
          )}
          </fieldset>

          <footer className="footer">
            <span>© 2026 RecruitOS. All rights reserved.</span>
            <span>Recruitment business, organised.</span>
          </footer>
        </div>
      </main>
    </div>
  )
}

export default App
