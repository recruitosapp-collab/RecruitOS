export const workspaceSeed = {
  Agreements: [
    { id: 1, agreement: 'Recruitment Services Agreement', client: 'TechNova Solutions', type: 'Retainer', startDate: '2026-01-01', endDate: '2026-12-31', value: 1800000, status: 'Active' },
    { id: 2, agreement: 'Contingent Hiring Terms', client: 'CloudEdge Technologies', type: 'Contingency', startDate: '2026-03-15', endDate: '2027-03-14', value: 900000, status: 'Pending' },
  ],
  Placements: [
    { id: 1, candidate: 'Priya Nair', role: 'Business Development Manager', client: 'TechNova Solutions', recruiter: 'Aarav Mehta', joiningDate: '2026-12-01', fee: 180000, status: 'Offer Extended' },
    { id: 2, candidate: 'Rohan Mehta', role: 'Sales Development Representative', client: 'CloudEdge Technologies', recruiter: 'Ananya Rao', joiningDate: '2026-11-01', fee: 120000, status: 'Joined' },
  ],
  Invoices: [
    { id: 1, invoice: 'INV-2026-032', client: 'TechNova Solutions', issued: '2026-11-01', dueDate: '2026-11-30', amount: 85000, status: 'Sent' },
    { id: 2, invoice: 'INV-2026-031', client: 'CloudEdge Technologies', issued: '2026-10-15', dueDate: '2026-11-14', amount: 125000, status: 'Overdue' },
    { id: 3, invoice: 'INV-2026-030', client: 'FinCore Services', issued: '2026-10-02', dueDate: '2026-11-02', amount: 64000, status: 'Paid' },
  ],
  Collections: [
    { id: 1, invoice: 'INV-2026-032', client: 'TechNova Solutions', dueDate: '2026-11-30', amount: 85000, received: 0, status: 'Pending' },
    { id: 2, invoice: 'INV-2026-031', client: 'CloudEdge Technologies', dueDate: '2026-11-14', amount: 125000, received: 25000, status: 'Overdue' },
    { id: 3, invoice: 'INV-2026-030', client: 'FinCore Services', dueDate: '2026-11-02', amount: 64000, received: 64000, status: 'Collected' },
  ],
  Recruiters: [
    { id: 1, name: 'Aarav Mehta', email: 'aarav.mehta@example.com', specialty: 'Sales & Leadership', placements: 8, status: 'Active' },
    { id: 2, name: 'Ananya Rao', email: 'ananya.rao@example.com', specialty: 'Technology', placements: 6, status: 'Active' },
    { id: 3, name: 'Karan Malhotra', email: 'karan.malhotra@example.com', specialty: 'Product & Design', placements: 5, status: 'On Leave' },
  ],
  Vendors: [
    { id: 1, name: 'Apex Talent Partners', contact: 'Ritika Shah', email: 'ritika@apextalent.example', specialty: 'Technology', placements: 4, commission: 280000, status: 'Active' },
    { id: 2, name: 'NorthStar Search', contact: 'Dev Khanna', email: 'dev@northstar.example', specialty: 'Executive Search', placements: 2, commission: 175000, status: 'Active' },
  ],
}
