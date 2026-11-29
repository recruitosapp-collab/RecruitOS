/**
 * Generic, vendor-neutral starter mappings for RecruitOS data portability.
 * These are field-name templates, not verified connectors to any named vendor.
 */
export const DATA_MIGRATION_ADAPTERS = Object.freeze({
  generic: Object.freeze({
    label: 'Generic / custom',
    description: 'Use matching RecruitOS field names or provide your own field mapping.',
    mappings: Object.freeze({}),
  }),
  'generic-ats': Object.freeze({
    label: 'Generic ATS',
    description: 'Starter aliases for common applicant-tracking exports. Verify source meanings and relationship IDs.',
    mappings: Object.freeze({
      candidates: Object.freeze({
        'Candidate ID': 'externalId',
        'Candidate Name': 'name',
        'Full Name': 'name',
        'Email Address': 'email',
        'E-mail': 'email',
        'Phone Number': 'phone',
        'Mobile Number': 'phone',
        'Current Company': 'currentCompany',
        'Current CTC': 'currentCtc',
        'Expected CTC': 'expectedCtc',
        'Notice Period': 'noticePeriod',
        'Current Location': 'location',
        'Preferred Location': 'preferredLocation',
        'Primary Skills': 'skills',
        'Client ID': 'clientId',
        'Requirement ID': 'requirementId',
        'Recruiter ID': 'recruiterId',
        'Vendor ID': 'vendorId',
        'External Candidate ID': 'externalId',
      }),
      requirements: Object.freeze({
        'Job ID': 'externalId',
        'Job Title': 'title',
        'Position Title': 'title',
        'Client ID': 'clientId',
        'Recruiter ID': 'recruiterId',
        'Assigned Recruiter ID': 'assignedRecruiterId',
        'Account Manager ID': 'accountManagerId',
        'Job Description': 'description',
        'Required Skills': 'skills',
        'Minimum Experience': 'experienceMin',
        'Maximum Experience': 'experienceMax',
        'Job Location': 'location',
        'Salary Budget': 'salaryBudget',
        'Openings': 'vacancies',
        'External Job ID': 'externalId',
      }),
      interviews: Object.freeze({
        'Candidate ID': 'candidateId',
        'Job ID': 'requirementId',
        'Requirement ID': 'requirementId',
        'Interview ID': 'externalId',
        'Interview Date': 'scheduledAt',
        'Interview Round': 'round',
        'Interviewer Name': 'interviewer',
        'Interview Status': 'status',
        'External Interview ID': 'externalId',
      }),
      submissions: Object.freeze({
        'Submission ID': 'externalId',
        'Application ID': 'externalId',
        'Candidate ID': 'candidateId',
        'Job ID': 'requirementId',
        'Requirement ID': 'requirementId',
        'Client ID': 'clientId',
        'Recruiter ID': 'recruiterId',
        'Vendor ID': 'vendorId',
        'Submission Stage': 'stage',
        'Stage': 'stage',
        'Submission Status': 'status',
        'Status': 'status',
        'Applied At': 'submittedAt',
        'Submitted At': 'submittedAt',
      }),
    }),
  }),
  'generic-hrms': Object.freeze({
    label: 'Generic HRMS',
    description: 'Starter mapping for employee/contact directories into RecruitOS recruiter records; confirm the business meaning before import.',
    mappings: Object.freeze({
      recruiters: Object.freeze({
        'Employee ID': 'externalId',
        'Employee Name': 'name',
        'Full Name': 'name',
        'Work Email': 'email',
        'Email Address': 'email',
        'Phone Number': 'phone',
        'Mobile Number': 'phone',
        'Department': 'department',
        'Designation': 'designation',
        'Job Title': 'designation',
        'Office Location': 'location',
        'Employee Status': 'status',
      }),
    }),
  }),
  'generic-crm': Object.freeze({
    label: 'Generic CRM',
    description: 'Starter aliases for company and account exports. Confirm client/contact relationships before import.',
    mappings: Object.freeze({
      clients: Object.freeze({
        'Company Name': 'company',
        'Recruiter Owner ID': 'ownerId',
        'Account ID': 'externalId',
        'Account Name': 'company',
        'Organization Name': 'company',
        'Industry': 'industry',
        'Company Size': 'companySize',
        'GSTIN': 'gstin',
        'Billing Address': 'billingAddress',
        'Contact Name': 'contact',
        'Primary Contact': 'contact',
        'Email Address': 'email',
        'Primary Email': 'email',
        'Phone Number': 'phone',
        'Primary Phone': 'phone',
        'City': 'city',
        'Lead Source': 'source',
        'Account Status': 'status',
        'External Account ID': 'externalId',
      }),
      vendors: Object.freeze({
        'Vendor ID': 'externalId',
        'Vendor Name': 'name',
        'Agency Name': 'name',
        'Contact Name': 'contact',
        'Email Address': 'email',
        'Phone Number': 'phone',
        'External Vendor ID': 'externalId',
      }),
    }),
  }),
});

export const DATA_MIGRATION_SOURCE_SYSTEMS = Object.freeze(Object.keys(DATA_MIGRATION_ADAPTERS));

export function resolveDataMigrationFieldMapping(sourceSystem, entityType, customMapping = {}) {
  const adapter = DATA_MIGRATION_ADAPTERS[sourceSystem] || DATA_MIGRATION_ADAPTERS.generic;
  const defaults = adapter.mappings[entityType] || {};
  if (!customMapping || typeof customMapping !== 'object' || Array.isArray(customMapping)) {
    throw new Error('Data migration field mapping must be an object.');
  }
  return { ...defaults, ...customMapping };
}

export function getDataMigrationTemplateMapping(sourceSystem, entityType) {
  const adapter = DATA_MIGRATION_ADAPTERS[sourceSystem] || DATA_MIGRATION_ADAPTERS.generic;
  return { ...(adapter.mappings[entityType] || {}) };
}

const GENERIC_ENTITY_HEADERS = Object.freeze({
  clients: ['id','company','gstin','contact','email','phone','city','ownerId','status'],
  requirements: ['id','title','clientId','agreementId','recruiterId','assignedRecruiterId','accountManagerId','description','skills','location','status'],
  candidates: ['id','name','email','phone','currentCompany','skills','clientId','requirementId','recruiterId','vendorId','status'],
  interviews: ['id','candidateId','requirementId','submissionId','scheduledAt','round','interviewer','status'],
  submissions: ['id','candidateId','requirementId','clientId','recruiterId','vendorId','stage','status','submittedAt'],
  agreements: ['id','clientId','title','status','startDate','endDate'],
  placements: ['id','candidateId','requirementId','clientId','recruiterId','vendorId','joiningDate','status'],
  invoices: ['id','clientId','agreementId','invoiceNumber','amount','status','dueDate'],
  collections: ['id','invoiceId','clientId','amount','collectedAt','status'],
  recruiters: ['id','name','email','phone','department','designation','status'],
  vendors: ['id','name','email','phone','status'],
  documents: ['id','title','relatedType','relatedId','mimeType','fileSize'],
});

export function getDataMigrationTemplateHeaders(sourceSystem, entityType) {
  const mapping = getDataMigrationTemplateMapping(sourceSystem, entityType);
  return Object.keys(mapping).length ? Object.keys(mapping) : [...(GENERIC_ENTITY_HEADERS[entityType] || ['id'])];
}
