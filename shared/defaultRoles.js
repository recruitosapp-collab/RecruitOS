export const allModules = Object.freeze([
  'Dashboard', 'Leads & CRM', 'Agreements', 'Requirements', 'Candidates',
  'Interviews', 'Placements', 'Invoices', 'Documents', 'Collections',
  'Recruiters', 'Vendors', 'Reports', 'AI Assistant', 'Settings',
]);

const ROLE_DEFINITIONS = [
  { id: 'owner', name: 'Agency Owner', description: 'Agency owner with full workspace control.', modules: allModules, canEdit: true, canManageTeam: true, builtIn: true },
  { id: 'super-admin', name: 'Super Admin', description: 'Workspace operations and team administration.', modules: allModules, canEdit: true, canManageTeam: true, builtIn: true },
  { id: 'business-development-manager', name: 'Business Development Manager', description: 'Lead pipeline and client growth.', modules: ['Dashboard', 'Leads & CRM', 'Agreements', 'Reports'], canEdit: true, canManageTeam: false, builtIn: true },
  { id: 'account-manager', name: 'Account Manager', description: 'Client relationships and active hiring accounts.', modules: ['Dashboard', 'Leads & CRM', 'Agreements', 'Requirements', 'Candidates', 'Interviews', 'Placements', 'Invoices', 'Documents'], canEdit: true, canManageTeam: false, builtIn: true },
  { id: 'recruitment-manager', name: 'Recruitment Manager', description: 'Recruitment delivery and recruiter workload.', modules: ['Dashboard', 'Leads & CRM', 'Requirements', 'Candidates', 'Interviews', 'Placements', 'Documents', 'Recruiters', 'Reports'], canEdit: true, canManageTeam: true, builtIn: true },
  { id: 'recruiter', name: 'Recruiter', description: 'Assigned roles, candidates and interviews.', modules: ['Dashboard', 'Leads & CRM', 'Requirements', 'Candidates', 'Interviews', 'Placements', 'Documents'], canEdit: true, canManageTeam: false, builtIn: true },
  { id: 'finance-manager', name: 'Finance Manager', description: 'Invoices, collections and finance reports.', modules: ['Dashboard', 'Leads & CRM', 'Agreements', 'Invoices', 'Documents', 'Collections', 'Reports'], canEdit: true, canManageTeam: false, builtIn: true },
  { id: 'operations-executive', name: 'Operations Executive', description: 'Workspace coordination and operations support.', modules: ['Dashboard', 'Leads & CRM', 'Requirements', 'Candidates', 'Interviews', 'Placements', 'Invoices', 'Documents', 'Collections', 'Vendors'], canEdit: true, canManageTeam: false, builtIn: true },
  { id: 'viewer', name: 'Viewer', description: 'Read-only access to permitted workspace modules.', modules: allModules.filter((module) => module !== 'Settings'), canEdit: false, canManageTeam: false, builtIn: true },
];

export function createDefaultRoles() {
  return ROLE_DEFINITIONS.map((role) => ({ ...role, modules: [...role.modules] }));
}
