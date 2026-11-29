import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DATA_MIGRATION_ADAPTERS,
  DATA_MIGRATION_SOURCE_SYSTEMS,
  getDataMigrationTemplateHeaders,
  getDataMigrationTemplateMapping,
  resolveDataMigrationFieldMapping,
} from './dataMigrationTemplates.js';

test('only vendor-neutral generic adapters are advertised', () => {
  assert.deepEqual(DATA_MIGRATION_SOURCE_SYSTEMS, ['generic','generic-ats','generic-hrms','generic-crm']);
  assert.equal(Object.values(DATA_MIGRATION_ADAPTERS).some((adapter) => /salesforce|workday|greenhouse|lever/i.test(adapter.label)), false);
});

test('Generic ATS maps candidate, requirement and interview identifiers for stable relationships', () => {
  const candidates = getDataMigrationTemplateMapping('generic-ats', 'candidates');
  const requirements = getDataMigrationTemplateMapping('generic-ats', 'requirements');
  const interviews = getDataMigrationTemplateMapping('generic-ats', 'interviews');
  assert.equal(candidates['Candidate ID'], 'externalId');
  assert.equal(candidates['Candidate Name'], 'name');
  assert.equal(candidates['Recruiter ID'], 'recruiterId');
  assert.equal(candidates['Vendor ID'], 'vendorId');
  assert.equal(requirements['Job ID'], 'externalId');
  assert.equal(requirements['Assigned Recruiter ID'], 'assignedRecruiterId');
  assert.equal(requirements['Account Manager ID'], 'accountManagerId');
  assert.equal(interviews['Candidate ID'], 'candidateId');
  assert.equal(interviews['Job ID'], 'requirementId');
});

test('Generic HRMS and CRM mappings remain generic and preserve source external IDs', () => {
  assert.equal(getDataMigrationTemplateMapping('generic-hrms', 'recruiters')['Employee ID'], 'externalId');
  assert.equal(getDataMigrationTemplateMapping('generic-crm', 'clients')['Account ID'], 'externalId');
  assert.equal(getDataMigrationTemplateMapping('generic-crm', 'clients')['Recruiter Owner ID'], 'ownerId');
  assert.equal(getDataMigrationTemplateMapping('generic-crm', 'vendors')['Vendor ID'], 'externalId');
});

test('custom mappings override starter aliases without removing other generic aliases', () => {
  const mapping = resolveDataMigrationFieldMapping('generic-ats', 'candidates', {
    'Candidate Name': 'displayName',
    'Custom Source Phone': 'phone',
  });
  assert.equal(mapping['Candidate Name'], 'displayName');
  assert.equal(mapping['Email Address'], 'email');
  assert.equal(mapping['Custom Source Phone'], 'phone');
});

test('blank CSV template headers are available for generic custom imports', () => {
  assert.deepEqual(getDataMigrationTemplateHeaders('generic', 'candidates'), [
    'id','name','email','phone','currentCompany','skills','clientId','requirementId','recruiterId','vendorId','status',
  ]);
  assert.ok(getDataMigrationTemplateHeaders('generic', 'clients').includes('ownerId'));
  assert.ok(getDataMigrationTemplateHeaders('generic', 'requirements').includes('accountManagerId'));
  assert.ok(getDataMigrationTemplateHeaders('generic-crm', 'clients').includes('Company Name'));
});


test('Generic ATS submission mapping preserves stable candidate and requirement relationships', () => {
  const submissions = getDataMigrationTemplateMapping('generic-ats', 'submissions');
  assert.equal(submissions['Submission ID'], 'externalId');
  assert.equal(submissions['Candidate ID'], 'candidateId');
  assert.equal(submissions['Job ID'], 'requirementId');
  assert.equal(submissions['Applied At'], 'submittedAt');
  assert.deepEqual(getDataMigrationTemplateHeaders('generic', 'submissions'), [
    'id','candidateId','requirementId','clientId','recruiterId','vendorId','stage','status','submittedAt',
  ]);
});
