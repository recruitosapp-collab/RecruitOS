# RecruitOS SaaS Pricing & Billing Specification

**Version:** Working Commercial Proposal v1.0  
**Status:** Proposed for validation — not yet commercially approved or implemented  
**Market:** India-first recruitment agencies  
**Model:** Flat team subscription + usage-based AI credits + optional add-ons

## Pricing principles
- Permanent Free tier to reduce adoption friction.
- Flat team pricing rather than charging every seat at the base rate.
- Limits should guide plan upgrades without deleting or hiding customer data.
- AI usage must be transparent, metered, and cost-reviewed before launch.
- Prices are provisional and subject to customer interviews, cost modelling, tax/payment review, and final approval.

## Proposed public plans

| Plan | Monthly | Annual | Included users | Active jobs | Storage | AI credits/month |
|---|---:|---:|---:|---:|---:|---:|
| Free | ₹0 | ₹0 | 1 | 3 | 1 GB | 50 |
| Starter | ₹799 | ₹7,990 | 2 | 10 | 5 GB | 200 |
| Growth | ₹1,499 | ₹14,990 | 5 | 30 | 25 GB | 600 |
| Professional | ₹2,999 | ₹29,990 | 10 | 100 | 100 GB | 1,500 |
| Enterprise | Custom | Custom | Custom | Custom | Custom | Custom |

Annual prices are approximately equivalent to two months free. Paid plans use candidate records as unlimited subject to fair-use, privacy, storage, and anti-abuse policies; do not introduce a restrictive candidate-count cap without validating customer value.

## Feature matrix (proposed)

| Feature | Free | Starter | Growth | Professional | Enterprise |
|---|---|---|---|---|
| Dashboard | Basic | Standard | Advanced | Advanced | Custom |
| CRM / Leads | Basic | Full basic | Full | Full | Custom |
| Agreements | Basic | Full | Full | Full | Custom |
| Requirements | 3 active jobs | 10 active jobs | 30 active jobs | 100 active jobs | Custom |
| ATS / Candidate management | Basic | Full basic | Full | Full | Custom |
| Interviews | Basic | Included | Included | Included | Custom |
| Placements | Basic | Included | Included | Included | Custom |
| Replacement tracking | — | Basic | Full | Full | Custom |
| Invoices / Collections | Basic | Basic | Full | Advanced | Custom |
| Recruiter management | — | Basic | Full | Advanced | Custom |
| Vendor management | — | — | Included | Advanced | Custom |
| Hierarchy | Basic | Basic | Full | Full | Custom |
| Role permissions | — | Limited | Configurable | Advanced | Custom |
| Reports | Basic | Basic | Advanced | Advanced | Custom |
| Export | Limited | Limited | Full | Full | Custom |
| Bulk operations | Limited | Limited | Full | Advanced | Custom |
| Automation | — | Basic future scope | Basic | Advanced | Custom |
| Support | Community/self-service | Standard | Priority | Priority | SLA/custom |

Feature definitions and enforcement must be made explicit before implementation. “Basic” and “Advanced” above are packaging labels, not technical permission names.

## Add-ons and overages (provisional)
- Extra user: ₹299/user/month; commercial validation pending. Revisit against competitor benchmarks and support cost.
- AI credit top-ups:
  - 500 credits — ₹299
  - 1,000 credits — ₹499
  - 2,500 credits — ₹999
  - 5,000 credits — ₹1,799
- Storage add-ons, additional branches, integrations, onboarding, and custom SLA: Enterprise/custom quote initially.
- No automatic AI top-up purchases. Require explicit workspace owner purchase and clear confirmation.

## AI credit ledger and provisional consumption

**Initial implementation note (draft):** RecruitOS now records one usage credit for each successful local Ollama generation (`match`, `jd`, `cv`, or `email`) in a UTC calendar-month bucket, with a task breakdown. Failed or timed-out generations are not charged. The Plan & usage screen shows used and remaining included credits. This is an initial meter only—not the final append-only ledger, provider-cost meter, top-up balance, or paid billing cycle. Credit-limit enforcement remains opt-in with the existing workspace billing enforcement switch.
| AI action | Credits |
|---|---:|
| CV parsing | 1 |
| Profile summary | 1 |
| Candidate matching | 1 |
| Email draft | 1 |
| JD generation | 3 |
| Screening assistance | 3 |
| Interview summary | 2 |
| Agreement extraction | 3 |
| Invoice extraction | 2 |
| Business insights | 5 |

These values are placeholders until provider/model cost, token usage, retries, and gross-margin modelling are completed.

### Credit rules
- Monthly included credits reset at the plan cycle; reset timing is shown in the billing UI.
- Purchased top-up credits are maintained in a separate ledger and have a documented expiry policy, proposed initially as no expiry while the subscription remains active.
- Failed jobs refund consumed credits automatically.
- Idempotency prevents duplicate charging on retries.
- Bulk actions show a credit estimate before execution and require confirmation when the estimate is material.
- Every deduction/refund/purchase is auditable with workspace, user, job, quantity, balance, and timestamp.
- No negative balance; no hidden AI usage.
- Credits cannot be transferred between workspaces.

## Trial
- 14-day paid-feature trial, no card required.
- Trial ends automatically and downgrades to Free; no automatic charge.
- Existing data is preserved. When the workspace exceeds Free limits, records remain viewable/exportable, but new restricted actions are blocked with clear upgrade messaging.
- Suggested onboarding messages: Day 1 welcome/setup, Day 3 activation help, Day 7 tips, Day 12 expiry reminder, Day 14 trial ending.
- Trial extensions and feature access overrides are controlled by Super Admin and audited.

## Limit behaviour
- Never delete records or files because a plan limit is exceeded.
- Allow users to view and export existing records where their permissions and privacy policy allow.
- Block creation of new items or restricted operations only when they exceed a clearly displayed limit.
- Show usage, limit, reset date, and upgrade path.
- Active-job limits apply to jobs in defined active statuses; status definitions must be consistent.
- Storage limit should warn at 80% and 100%; at 100%, block new uploads (not existing file access) unless an override exists.
- Seat limit blocks invitations/new active seats, not access for existing authorized users.
- Plan limit overrides are per workspace and may specify seats, active jobs, storage, credits, features, trial expiry, discounts, and custom price.

## Super Admin plan management
Super Admin should be able to:
- Create, edit, deactivate plans (prefer deactivation over destructive deletion).
- Set plan name, description, monthly/annual prices, annual discount, currency, seats, active jobs, storage, included credits, feature flags, trial duration, public/private visibility, signup availability, add-ons/top-ups.
- Configure customer-level overrides and trial extensions.
- Apply price-change policies: new customers only, at renewal with notice, grandfather existing customers, or selected customers.
- View subscription status, usage, credit ledger, invoices/payment status, and override audit trail.

## Subscription lifecycle
Proposed states: trialing, active, past_due, grace_period, cancelled, expired, suspended.
- Upgrade: apply immediately with proration policy to be defined after gateway selection.
- Downgrade: normally at renewal; preview data/feature impact before confirmation.
- Cancellation: access until paid-through date unless policy/administrative suspension applies.
- Payment failure: notify, enter configurable grace period, then restrict billing-sensitive operations without deleting data.
- Refunds and tax invoices: gateway/accounting integration and legal review required.

## Billing and compliance decisions pending
- GST on SaaS invoices, invoice numbering, credit notes/refunds, payment gateway, recurring mandate/subscription support, proration, grace period, cancellation and refund policy.
- Validate AI provider costs, top-up margin, storage and support costs.
- Validate prices with target agency interviews.
- Finalize terms, privacy policy, DPDP handling, retention, consent, and billing disclosures before public launch.

## Implementation sequence
1. Finalize commercial prices and feature definitions.
2. Implement plan/entitlement catalogue and workspace subscription.
3. Add usage meters for seats, active jobs, storage, and AI credits.
4. Add append-only AI credit ledger and purchase/refund flow.
5. Add trial and subscription lifecycle.
6. Build Super Admin plan management and workspace overrides.
7. Integrate payment gateway only after provider and pricing approval.
8. Add billing UI, usage alerts, invoice/receipt, and compliance checks.
9. Test upgrades, downgrades, limit overflow, trial expiry, payment failure, refunds, and data preservation.
