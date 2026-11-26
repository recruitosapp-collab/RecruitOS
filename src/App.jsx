import ClientsCRM from './ClientsCRM'
import Requirements from './Requirements'
import Candidates from './Candidates'
import Interviews from './Interviews'
import WorkspaceModules from './WorkspaceModules'
import Documents from './Documents'
import AIAssistant from './AIAssistant'
import { nextRecordCode } from './recordIds'
import AuthGate from './AuthGate'
import { readApiResponse, apiErrorMessage } from './apiResponse'
import PlatformAdmin from './PlatformAdmin'
import InvitationAccept from './InvitationAccept'
import BillingReturn from './BillingReturn'
import VendorPortal from './VendorPortal'

import { useEffect, useState } from 'react'
import { readDocuments } from './documentStorage'
import { readWorkspace, readWorkspaceSettings, writeWorkspace } from './workspaceStorage'
import { invoiceAdjustedTotal } from './invoiceTotals'
import { invoiceCollectedAmount } from './collectionTotals.js'
import './App.css'

const menuGroups = [
  {
    title: 'WORKSPACE',
    items: [
      ['Dashboard', 'â–¦'],
      ['AI Assistant', 'âœ§'],
      ['Clients', 'â–£'],
      ['Leads & CRM', 'â—ˆ'],
      ['Agreements', 'â–¤'],
      ['Requirements', 'â–§'],
      ['Candidates', 'â™™'],
      ['Interviews', 'â—·'],
      ['Placements', 'âœ“'],
    ],
  },
  {
    title: 'BUSINESS OPERATIONS',
    items: [
      ['Invoices', 'â–¤'],
      ['Documents', 'â–§'],
      ['Collections', 'â‚¹'],
      ['Recruiters', 'â™Ÿ'],
      ['Vendors', 'â™§'],
      ['Reports', 'â–¥'],
    ],
  },
  {
    title: 'PREFERENCES',
    items: [['Settings', 'âš™']],
  },
]

const dateInputValue = (date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')

const defaultWorkspaceSettings = { workspace: 'My Workspace', legalName: '', businessAddress: '', gstin: '', bankDetails: '', paymentTerms: 'Payment due within 30 days of invoice date.', timezone: 'Asia/Kolkata', fiscalYear: 'April â€“ March', currency: 'INR (â‚¹)', notifications: 'Daily summary', followUpReminder: '2 days before' }

// Retry transient upstream throttling and cold-start failures during startup.
async function fetchWithTransientRetry(url, init = {}, attempts = 4) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const response = await fetch(url, init)
    if (![429, 502, 503, 504].includes(response.status) || attempt === attempts - 1) return response
    const retryAfter = Number(response.headers.get('retry-after'))
    const delay = Number.isFinite(retryAfter) && retryAfter > 0
      ? Math.min(retryAfter * 1000, 8000)
      : Math.min(1000 * (2 ** attempt), 8000)
    await new Promise((resolve) => setTimeout(resolve, delay))
  }
}

function App() {
  const [authState, setAuthState] = useState({ status: 'loading', user: null, setupRequired: false, setupCodeRequired: false, error: '' })
  const [authRetry, setAuthRetry] = useState(0)

  useEffect(() => {
    let cancelled = false
    const loadSession = async () => {
      if (['/invite/accept','/billing/return'].includes(window.location.pathname)) return
      try {
        const setupResponse = await fetchWithTransientRetry('/api/auth/setup-status', { credentials: 'same-origin' })
        const setup = await readApiResponse(setupResponse)
        if (!setupResponse.ok) throw new Error(apiErrorMessage(setupResponse, setup, 'Could not reach RecruitOS API.'))
        if (setup.setupRequired) {
          if (!cancelled) setAuthState({ status: 'setup', user: null, setupRequired: true, setupCodeRequired: Boolean(setup.setupCodeRequired), error: '' })
          return
        }
        const sessionResponse = await fetchWithTransientRetry('/api/auth/session', { credentials: 'same-origin' })
        if (sessionResponse.ok) {
          const result = await readApiResponse(sessionResponse)
          if (!cancelled) setAuthState({ status: 'authenticated', user: result.user, setupRequired: false, error: '' })
        } else if ([429, 502, 503, 504].includes(sessionResponse.status)) {
          const result = await readApiResponse(sessionResponse)
          if (!cancelled) setAuthState({ status: 'offline', user: null, setupRequired: false, error: apiErrorMessage(sessionResponse, result, 'API temporarily unavailable.') })
        } else if (!cancelled) setAuthState({ status: 'login', user: null, setupRequired: false, error: '' })
      } catch (error) {
        if (!cancelled) setAuthState({ status: 'offline', user: null, setupRequired: false, error: error.message || 'Start the local API with npm run api.' })
      }
    }
    loadSession()
    return () => { cancelled = true }
  }, [authRetry])

  if (window.location.pathname === '/invite/accept') return <InvitationAccept />
  if (window.location.pathname === '/billing/return') return <BillingReturn />
  if (authState.status === 'loading') return <main className="auth-screen"><div className="auth-card">Loading workspaceâ€¦</div></main>
  if (authState.status === 'offline') return <main className="auth-screen"><section className="auth-card"><div className="auth-brand"><span className="brand-mark">R</span><div><strong>RecruitOS</strong><small>Recruitment workspace</small></div></div><h1>Connection temporarily unavailable</h1><p>{authState.error}</p><button className="primary-button" onClick={() => setAuthRetry((value) => value + 1)}>Retry connection</button></section></main>
  if (authState.status === 'login' || authState.status === 'setup') return <AuthGate setupRequired={authState.status === 'setup'} setupCodeRequired={authState.setupCodeRequired} onAuthenticated={(user) => setAuthState({ status: 'authenticated', user, setupRequired: false, error: '' })} />
  return <WorkspaceApp user={authState.user} onLogout={async () => { await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {}); localStorage.removeItem('recruitos-tenant-id'); setAuthState({ status: 'login', user: null, setupRequired: false, error: '' }) }} />
}

function WorkspaceApp({ user, onLogout }) {
  const accessiblePages = user.permissions?.modules || ['Dashboard']
  const canAccessPage = (page) => (page === 'Platform Admin' && Boolean(user.isPlatformAdmin)) || accessiblePages.includes(page) || (page === 'Clients' && accessiblePages.includes('Leads & CRM'))
  const [activePage, setActivePage] = useState(() => {
    try {
      const savedPage = localStorage.getItem('recruitos-active-page')
      const availablePages = menuGroups.flatMap((group) => group.items.map(([label]) => label))
      return user.roleId === 'vendor' || user.vendorRecordId ? 'Vendors' : availablePages.includes(savedPage) && canAccessPage(savedPage) ? savedPage : 'Dashboard'
    } catch {
      return 'Dashboard'
    }
  })
  const [search, setSearch] = useState('')
  const [requirementsSearchTerm, setRequirementsSearchTerm] = useState('')
  const [selectedSearchIndex, setSelectedSearchIndex] = useState(0)
  const [notifications, setNotifications] = useState([])
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [notificationsLoading, setNotificationsLoading] = useState(false)
  const [notificationsError, setNotificationsError] = useState('')

  const [dashboardPeriod, setDashboardPeriod] = useState('This month')
  const [dashboardNow] = useState(() => new Date())
  const [customDashboardStart, setCustomDashboardStart] = useState(() => dateInputValue(dashboardNow))
  const [customDashboardEnd, setCustomDashboardEnd] = useState(() => dateInputValue(dashboardNow))
  const [requirements, setRequirements] = useState([])
  const [candidates, setCandidates] = useState([])
  const [selectedCandidate, setSelectedCandidate] = useState(null)
  const [interviews, setInterviews] = useState([])
  const [workspaceData, setWorkspaceData] = useState({ Agreements: [], Placements: [], Invoices: [], Collections: [], CollectionFollowUps: [], BankStatementImports: [], Recruiters: [], Vendors: [] })
  const [documents, setDocuments] = useState([])
  const [documentsReady, setDocumentsReady] = useState(false)
  const [workspaceReady, setWorkspaceReady] = useState(false)
  const [workspaceSaveState, setWorkspaceSaveState] = useState('idle')
  const [workspaceSaveError, setWorkspaceSaveError] = useState('')
  const [workspaceLoadError, setWorkspaceLoadError] = useState('')
  const [workspaceSettings, setWorkspaceSettings] = useState(defaultWorkspaceSettings)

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
      } else { console.error('Could not load the saved RecruitOS workspace.', workspaceResult.reason); setWorkspaceLoadError(workspaceResult.reason?.message || 'Saved workspace could not be loaded.'); }
      if (settingsResult.status === 'fulfilled') setWorkspaceSettings({ ...defaultWorkspaceSettings, ...settingsResult.value })
      else console.error('Could not load shared agency defaults.', settingsResult.reason)
    }).finally(() => setDocumentsReady(true))
  }, [])

  useEffect(() => {
    if (!workspaceReady || user.permissions?.canEdit === false) return
    setWorkspaceSaveState('pending')
    const timer = window.setTimeout(() => {
      setWorkspaceSaveState('saving')
      writeWorkspace({ clients, requirements, candidates, interviews, workspaceData }).then((result) => {
        if (Array.isArray(result?.clients) && JSON.stringify(result.clients) !== JSON.stringify(clients)) setClients(result.clients)
        if (Array.isArray(result?.agreements) && JSON.stringify(result.agreements) !== JSON.stringify(workspaceData.Agreements || [])) {
          setWorkspaceData((previous) => ({ ...previous, Agreements: result.agreements }))
        }
        if (Array.isArray(result?.invoices) && JSON.stringify(result.invoices) !== JSON.stringify(workspaceData.Invoices || [])) {
          setWorkspaceData((previous) => ({ ...previous, Invoices: result.invoices }))
        }
        if (Array.isArray(result?.requirements) && JSON.stringify(result.requirements) !== JSON.stringify(requirements)) setRequirements(result.requirements)
        if (Array.isArray(result?.collectionFollowUps) && result.collectionFollowUps.length) {
          const savedById = new Map(result.collectionFollowUps.map((item) => [String(item.id), item]))
          setWorkspaceData((previous) => {
            const current = previous.CollectionFollowUps || []
            const knownIds = new Set(current.map((item) => String(item.id)))
            const merged = current.map((item) => savedById.get(String(item.id)) || item)
            for (const item of result.collectionFollowUps) if (!knownIds.has(String(item.id))) merged.push(item)
            return { ...previous, CollectionFollowUps: merged }
          })
        }
        if (Array.isArray(result?.bankStatementImports) && result.bankStatementImports.length) {
          const savedById = new Map(result.bankStatementImports.map((item) => [String(item.id), item]))
          setWorkspaceData((previous) => {
            const current = previous.BankStatementImports || []
            const knownIds = new Set(current.map((item) => String(item.id)))
            const merged = current.map((item) => savedById.get(String(item.id)) || item)
            for (const item of result.bankStatementImports) if (!knownIds.has(String(item.id))) merged.push(item)
            return { ...previous, BankStatementImports: merged }
          })
        }
        setWorkspaceSaveState('saved')
        setWorkspaceSaveError('')
      }).catch((error) => {
        console.error('Could not save the RecruitOS workspace.', error)
        setWorkspaceSaveState('error')
        setWorkspaceSaveError(error?.message || 'Workspace save failed. Your latest changes may not be saved.')
      })
    }, 450)
    return () => window.clearTimeout(timer)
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
  const money = (value) => 'â‚¹' + amount(value).toLocaleString('en-IN', { maximumFractionDigits: 0 })
  const invoiceBalance = (invoice) => {
    const collected = invoiceCollectedAmount(invoice, collections)
    return Math.max(0, invoiceAdjustedTotal(invoice) - collected)
  }
  const outstanding = invoices.reduce((sum, invoice) => sum + invoiceBalance(invoice), 0)
  const overdueInvoices = invoices.filter((invoice) => invoice.status === 'Overdue' || (invoiceBalance(invoice) > 0 && invoice.dueDate && new Date(invoice.dueDate + 'T23:59:59') < dashboardNow))
  const totalReceived = collections.filter((row) => !row.voidedAt && row.status !== 'Voided').reduce((sum, row) => sum + amount(row.received), 0)
  const recentActivities = [
    ...clients.flatMap((client) => (client.activities || []).map((item) => ({ id: item.id, title: item.action || 'Client updated', detail: [client.company, item.details].filter(Boolean).join(' Â· '), at: item.at, icon: 'â–£' }))),
    ...candidates.flatMap((candidate) => (candidate.activities || []).map((item) => ({ id: item.id, title: item.action || 'Candidate updated', detail: [candidate.name, item.details].filter(Boolean).join(' Â· '), at: item.at, icon: 'â™™' }))),
    ...invoices.flatMap((invoice) => (invoice.approvalHistory || []).map((item) => ({ id: `${invoice.id}-${item.at}`, title: `Invoice ${String(item.status || 'updated').toLowerCase()}`, detail: `${invoice.invoice} Â· ${invoice.client}`, at: item.at, icon: 'â‚¹' }))),
    ...(workspaceData.Agreements || []).flatMap((agreement) => (agreement.approvalHistory || []).map((item) => ({ id: `${agreement.id}-${item.at}`, title: `Agreement ${String(item.status || 'updated').toLowerCase()}`, detail: `${agreement.agreement} Â· ${agreement.client}`, at: item.at, icon: 'â–¤' }))),
  ].filter((item) => item.at).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 5)
  const dashboardStats = [
    { label: 'Total Clients', page: 'Clients', value: clients.length.toLocaleString('en-IN'), change: clients.filter((client) => client.status === 'Active').length + ' active', icon: 'â–£', tone: 'blue' },
    { label: 'Active Requirements', page: 'Requirements', value: activeRequirements.length.toLocaleString('en-IN'), change: requirements.length + ' total roles', icon: 'â–§', tone: 'purple' },
    { label: 'Candidate Profiles', page: 'Candidates', value: candidates.length.toLocaleString('en-IN'), change: candidates.filter((candidate) => candidate.status === 'Interview').length + ' at interview', icon: 'â™™', tone: 'green' },
    { label: 'Interviews Scheduled', page: 'Interviews', value: interviews.filter((item) => item.status !== 'Completed' && inDashboardPeriod(item.date)).length.toLocaleString('en-IN'), change: dashboardPeriod, icon: 'â—·', tone: 'orange' },
    { label: 'Joined Placements', page: 'Placements', value: placements.filter((item) => item.status === 'Joined' && inDashboardPeriod(item.joiningDate)).length.toLocaleString('en-IN'), change: dashboardPeriod, icon: 'âœ“', tone: 'green' },
    { label: 'Invoice Value', page: 'Invoices', value: money(invoices.reduce((sum, invoice) => sum + invoiceAdjustedTotal(invoice), 0)), change: invoices.length + ' invoices recorded', icon: 'â‚¹', tone: 'blue' },
    { label: 'Active Vendors', page: 'Vendors', value: (workspaceData.Vendors || []).filter((vendor) => vendor.status === 'Active').length.toLocaleString('en-IN'), change: (workspaceData.Vendors || []).length + ' vendors', icon: 'â™§', tone: 'purple' },
    { label: 'Active Recruiters', page: 'Recruiters', value: (workspaceData.Recruiters || []).filter((recruiter) => recruiter.status === 'Active').length.toLocaleString('en-IN'), change: (workspaceData.Recruiters || []).length + ' team members', icon: 'â™Ÿ', tone: 'orange' },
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
    Settings: 'Manage workspace settings, users and permissions.', 'Platform Admin': 'Manage RecruitOS SaaS tenants, plans and platform-level controls.',
  }

  useEffect(() => {
    loadNotifications()
    const refreshOnFocus = () => loadNotifications()
    window.addEventListener('focus', refreshOnFocus)
    return () => window.removeEventListener('focus', refreshOnFocus)
  }, [])

  async function loadNotifications() {
    setNotificationsLoading(true)
    setNotificationsError('')
    try {
      const response = await fetch('/api/notifications', { credentials: 'same-origin' })
      const payload = await readApiResponse(response)
      if (!response.ok) throw new Error(payload.error || 'Notifications unavailable.')
      setNotifications(payload.notifications || [])
      setUnreadNotificationCount(Number(payload.unreadCount || 0))
    } catch (error) {
      setNotificationsError(error.message || 'Notifications unavailable.')
    } finally {
      setNotificationsLoading(false)
    }
  }
  async function markNotificationRead(notificationId) {
    try {
      const response = await fetch('/api/notifications/' + notificationId + '/read', { method: 'PATCH', credentials: 'same-origin' })
      if (!response.ok) throw new Error('Could not mark notification as read.')
      setNotifications(items => items.map(item => item.id === notificationId ? { ...item, read_at: new Date().toISOString() } : item))
      setUnreadNotificationCount(count => Math.max(0, count - 1))
    } catch (error) { setNotificationsError(error.message) }
  }
  async function markAllNotificationsRead() {
    try {
      const response = await fetch('/api/notifications/read-all', { method: 'PATCH', credentials: 'same-origin' })
      if (!response.ok) throw new Error('Could not mark notifications as read.')
      setNotifications(items => items.map(item => ({ ...item, read_at: item.read_at || new Date().toISOString() })))
      setUnreadNotificationCount(0)
    } catch (error) { setNotificationsError(error.message) }
  }

  const globalSearchResults = (() => {
    const query = search.trim().toLowerCase()
    if (query.length < 2) return []
    const searchable = [
      ...clients.map(record => ({ page: 'Clients', type: record.status === 'Lead' ? 'Lead' : 'Client', title: record.company || record.name || 'Untitled client', record })),
      ...requirements.map(record => ({ page: 'Requirements', type: 'Requirement', title: record.role || record.title || 'Untitled requirement', record })),
      ...candidates.map(record => ({ page: 'Candidates', type: 'Candidate', title: record.name || 'Unnamed candidate', record })),
      ...interviews.map(record => ({ page: 'Interviews', type: 'Interview', title: record.candidateName || record.candidate || record.title || 'Interview', record })),
      ...documents.map(record => ({ page: 'Documents', type: 'Document', title: record.name || record.title || record.fileName || 'Document', record })),
      ...Object.entries(workspaceData || {}).flatMap(([page, records]) => (Array.isArray(records) ? records.map(record => ({ page, type: page.replace(/s$/, ''), title: record.name || record.company || record.invoice || record.agreement || record.candidate || record.role || 'Record', record })) : [])),
    ]
    const matches = searchable.filter(item => canAccessPage(item.page) && JSON.stringify(item.record).toLowerCase().includes(query))
    return matches.slice(0, 8)
  })()
  const chooseGlobalSearchResult = (result) => {
    if (!result) return
    setActivePage(result.page)
    if (result.page === 'Candidates') setSelectedCandidate(result.record.id)
    if (result.page === 'Clients') setSelectedClient(result.record)
    if (result.page === 'Requirements') setRequirementsSearchTerm(result.title)
    setSearch('')
    setSelectedSearchIndex(0)
  }

  useEffect(() => { setSelectedSearchIndex(0) }, [search])

  useEffect(() => {
    const onShortcut = (event) => {
      const searchIsActive = document.activeElement?.matches('.search-box input') && search.trim().length >= 2
      if (searchIsActive && globalSearchResults.length) {
        if (event.key === 'ArrowDown') { event.preventDefault(); setSelectedSearchIndex(index => (index + 1) % globalSearchResults.length); return }
        if (event.key === 'ArrowUp') { event.preventDefault(); setSelectedSearchIndex(index => (index - 1 + globalSearchResults.length) % globalSearchResults.length); return }
        if (event.key === 'Enter') { event.preventDefault(); chooseGlobalSearchResult(globalSearchResults[selectedSearchIndex]); return }
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        document.querySelector('.search-box input')?.focus()
      }
      if (event.key === 'Escape') setSearch('')
    }
    window.addEventListener('keydown', onShortcut)
    return () => window.removeEventListener('keydown', onShortcut)
  }, [search, globalSearchResults, selectedSearchIndex])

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
          {workspaceLoadError && <div className='workspace-load-error' role='alert'><span>Workspace data could not be loaded. Editing is paused to avoid overwriting saved records.</span><button className='text-button' onClick={() => window.location.reload()}>Retry</button></div>}
          {user.permissions?.canEdit !== false && workspaceReady && <span className={'workspace-save-status workspace-save-' + workspaceSaveState} role='status' title={workspaceSaveError}>{workspaceSaveState === 'saving' ? 'Saving…' : workspaceSaveState === 'pending' ? 'Unsaved changes' : workspaceSaveState === 'saved' ? 'Saved' : workspaceSaveState === 'error' ? 'Save failed' : ''}</span>}
            <span>Agency workspace</span>
          </div>
          <span className="workspace-arrow">âŒ„</span>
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
                  {label === 'Vendors' && <span className="nav-count">24</span>}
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
            <button onClick={() => setActivePage('Settings')}>Get support â†—</button>
          </div>
          <div className="user-profile">
            <div className="user-avatar">{user.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</div>
            <div className="user-info">
              <strong>{user.name}</strong>
              <span>{user.role}</span>
            </div>
            <button className="user-menu user-logout" onClick={onLogout} aria-label="Sign out" title="Sign out">â†ª</button>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb">Workspace <span>/</span> <strong>{activePage}</strong></div>
          <div className="topbar-actions">
            <div className="global-search">
              <label className="search-box">
                <span>âŒ•</span>
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search anything..."
                  aria-label="Search workspace records"
                  aria-expanded={search.trim().length >= 2}
                  aria-controls="global-search-results"
                />
                <kbd>Ctrl K</kbd>
              </label>
              {search.trim().length >= 2 && <div className="global-search-results" id="global-search-results" role="listbox" aria-label="Workspace search results">
                {globalSearchResults.length ? globalSearchResults.map((result, index) => (
                  <button type="button" className={`global-search-result ${selectedSearchIndex === index ? 'selected' : ''}`} role="option" aria-selected={selectedSearchIndex === index} key={result.page + '-' + (result.record.id || index)} onMouseEnter={() => setSelectedSearchIndex(index)} onClick={() => chooseGlobalSearchResult(result)}>
                    <span className="global-search-result-icon">{result.type.slice(0, 1).toUpperCase()}</span>
                    <span className="global-search-result-main"><strong>{result.title}</strong><small>{result.type} · {result.page}</small></span>
                  </button>
                )) : <div className="global-search-empty">No records found for “{search}”.</div>}
              </div>}
            </div>
            <div className="notification-control">
              <button className="icon-button notification-bell" aria-label={unreadNotificationCount ? 'Notifications, ' + unreadNotificationCount + ' unread' : 'Notifications'} aria-expanded={notificationsOpen} onClick={() => { const opening = !notificationsOpen; setNotificationsOpen(opening); if (opening) loadNotifications() }}>â™§{unreadNotificationCount > 0 && <span className="notification-count">{unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}</span>}</button>
              {notificationsOpen && <div className="notification-panel">
                <div className="notification-panel-header"><strong>Notifications</strong><button type="button" className="text-button" onClick={markAllNotificationsRead} disabled={!unreadNotificationCount}>Mark all read</button></div>
                {notificationsError && <div className="notification-error">{notificationsError}</div>}
                {notificationsLoading ? <div className="notification-empty">Loading notifications…</div> : notifications.length ? <div className="notification-list">
                  {notifications.map(item => <button type="button" className={'notification-item ' + (item.read_at ? 'read' : 'unread')} key={item.id} onClick={() => { if (!item.read_at) markNotificationRead(item.id); if (item.data?.page && canAccessPage(item.data.page)) setActivePage(item.data.page); setNotificationsOpen(false) }}>
                    <span className="notification-dot" />
                    <span><strong>{item.title}</strong><small>{item.message}</small><em>{item.created_at ? new Date(item.created_at).toLocaleString('en-IN') : ''}</em></span>
                  </button>)}
                </div> : <div className="notification-empty">You're all caught up.</div>}
              </div>}
            </div>
            <button className="top-avatar" title={user.email}>{user.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</button>
          </div>
        </header>

        <div className={`page-content ${user.permissions?.canEdit === false ? 'role-read-only' : ''}`}>
          <div className="welcome-row">
            <div>
              <div className="eyebrow">{new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(dashboardNow).toUpperCase()}</div>
              <h1>{activePage === 'Dashboard' ? 'Good evening!' : activePage}</h1>
              <p>{pageDescriptions[activePage]}</p>
            </div>
            <div className="welcome-actions">
              <button className="secondary-button" onClick={() => window.print()}>â†“ Export</button>
              <button className="primary-button" onClick={() => setActivePage(canAccessPage('Requirements') ? 'Requirements' : canAccessPage('Clients') ? 'Clients' : 'Dashboard')}>ï¼‹ Quick action</button>
            </div>
          </div>

          <fieldset className="workspace-page-fieldset" disabled={user.permissions?.canEdit === false}>
          {activePage === 'Dashboard' ? (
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
                    <button className="text-button" onClick={() => setActivePage('Candidates')}>View pipeline â†—</button>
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
                    <button className="more-button">â€¢â€¢â€¢</button>
                  </div>
                  <div className="finance-main">
                    <span>Total outstanding</span>
                    <strong>{money(outstanding)}</strong>
                    <small>Across {invoices.filter((invoice) => invoiceBalance(invoice) > 0).length} unpaid invoices</small>
                  </div>
                  <div className="finance-divider" />
                  <div className="finance-row"><span>Total received recorded</span><strong>{money(totalReceived)}</strong></div>
                  <div className="finance-row"><span>Overdue amount</span><strong className="danger-text">{money(overdueInvoices.reduce((sum, invoice) => sum + invoiceBalance(invoice), 0))}</strong></div>
                  <button className="finance-link" onClick={() => setActivePage('Collections')}>View collections â†’</button>
                </section>
              </div>

              <div className="bottom-grid">
                <section className="panel requirements-panel">
                  <div className="panel-heading">
                    <div>
                      <h3>Recent requirements</h3>
                      <p>Latest updates from your open jobs</p>
                    </div>
                    <button className="text-button" onClick={() => setActivePage('Requirements')}>View all â†’</button>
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
                    <button className="more-button">â€¢â€¢â€¢</button>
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
          ) : activePage === 'Platform Admin' ? (
            <PlatformAdmin />
          ) : activePage === 'AI Assistant' ? (
            <AIAssistant requirements={requirements} candidates={candidates} setCandidates={setCandidates} setSelectedCandidate={setSelectedCandidate} setActivePage={setActivePage} setDocuments={setDocuments} user={user} />
          ) : activePage === 'Documents' ? (
            <Documents documents={documents} setDocuments={setDocuments} settings={workspaceSettings} documentsReady={documentsReady} prefillRecords={candidates} user={user} />
          ) : user.roleId === 'vendor' || user.vendorRecordId ? (
            <VendorPortal />
          ) : ['Agreements', 'Placements', 'Invoices', 'Collections', 'Recruiters', 'Vendors', 'Reports', 'Settings'].includes(activePage) ? (
            <WorkspaceModules activePage={activePage} workspaceData={workspaceData} setWorkspaceData={setWorkspaceData} settings={workspaceSettings} setSettings={setWorkspaceSettings} requirements={requirements} candidates={candidates} setCandidates={setCandidates} clients={clients} interviews={interviews} documents={documents} setDocuments={setDocuments} documentsReady={documentsReady} user={user} />
          ) : activePage === 'Interviews' ? (
            <Interviews interviews={interviews} setInterviews={setInterviews} candidates={candidates} setCandidates={setCandidates} requirements={requirements} user={user} />
          ) : activePage === 'Candidates' ? (
            <><Candidates candidates={candidates} setCandidates={setCandidates} selectedId={selectedCandidate} setSelectedId={setSelectedCandidate} requirements={requirements} setRequirements={setRequirements} vendors={workspaceData.Vendors || []} recruiters={workspaceData.Recruiters || []} documents={documents} setDocuments={setDocuments} user={user} /><Documents documents={documents} setDocuments={setDocuments} settings={workspaceSettings} documentsReady={documentsReady} allowedTypes={['Candidate CV']} prefillRecords={candidates} user={user} embedded /></>
          ) : activePage === 'Requirements' ? (
            <><Requirements requirements={requirements} setRequirements={setRequirements} candidates={candidates} recruiters={workspaceData.Recruiters || []} clients={clients} agreements={workspaceData.Agreements || []} searchTerm={requirementsSearchTerm} /><Documents documents={documents} setDocuments={setDocuments} settings={workspaceSettings} documentsReady={documentsReady} allowedTypes={['Job Description']} prefillRecords={requirements} user={user} embedded /></>
          ) : activePage === 'Clients' || activePage === 'Leads & CRM' ? (
  <ClientsCRM activePage={activePage} clients={clients} setClients={setClients} clientSearch={clientSearch} setClientSearch={setClientSearch} clientFilter={clientFilter} setClientFilter={setClientFilter} selectedClient={selectedClient} setSelectedClient={setSelectedClient} showClientForm={showClientForm} setShowClientForm={setShowClientForm} editingClient={editingClient} openClientForm={openClientForm} saveClient={saveClient} clientForm={clientForm} updateClientField={updateClientField} convertToClient={convertToClient} workspaceData={workspaceData} requirements={requirements} candidates={candidates} documents={documents} setDocuments={setDocuments} documentsReady={documentsReady} settings={workspaceSettings} recruiters={workspaceData.Recruiters || []} />
) : (
            <section className="module-placeholder panel">
              <div className="module-placeholder-icon">{activePage === 'Vendors' ? 'â™§' : 'â–¦'}</div>
              <h2>{activePage} module</h2>
              <p>{pageDescriptions[activePage]}</p>
              <span>This module is planned in the RecruitOS development roadmap.</span>
              <button className="primary-button" onClick={() => setActivePage('Dashboard')}>Back to dashboard</button>
            </section>
          )}
          </fieldset>

          <footer className="footer">
            <span>Â© 2026 RecruitOS. All rights reserved.</span>
            <span>Recruitment business, organised.</span>
          </footer>
        </div>
      </main>
    </div>
  )
}

export default App
