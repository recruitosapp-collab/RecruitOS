# RecruitOS SaaS plan catalog

This is the current approved draft catalog used by the SaaS foundation migration. Prices and entitlements remain editable by Platform Admin.

| Plan | Monthly | Annual | Seats | Active jobs | Candidates | Storage | AI credits/month |
|---|---:|---:|---:|---:|---:|---:|---:|
| Free | ₹0 | ₹0 | 1 | 3 | 500 | 1 GB | 50 |
| Starter | ₹799 | ₹7,990 | 2 | 10 | Unlimited | 5 GB | 200 |
| Growth | ₹1,499 | ₹14,990 | 5 | 30 | Unlimited | 25 GB | 600 |
| Professional | ₹2,999 | ₹29,990 | 10 | 100 | Unlimited | 100 GB | 1,500 |
| Enterprise | Custom | Custom | Custom | Unlimited/custom | Unlimited/custom | Custom | Custom |

Annual prices provide roughly two months' discount against 12 monthly payments.

## Feature availability

| Feature | Free | Starter | Growth | Professional | Enterprise |
|---|---|---|---|---|---|
| Agency OS / core CRM + ATS | Yes | Yes | Yes | Yes | Yes |
| Basic AI tools | 50 credits | Included credits | Included credits | Included credits | Custom |
| Vendor management | No | Yes | Yes | Yes | Yes |
| Advanced finance | No | No | Yes | Yes | Yes |
| Team hierarchy | No | No | Yes | Yes | Yes |
| Basic reports | Yes | Yes | Yes | Yes | Yes |
| CSV export | Limited | Yes | Yes | Yes | Yes |
| Custom workflows | No | No | No | No | Yes |

## Credit cost draft

- Job description or email draft: 1 credit
- CV parsing/analysis: 2 credits
- Candidate matching: 3 credits
- Interview summary/scorecard: 3 credits
- Agreement/invoice extraction: 2 credits

AI credit reservations are deducted atomically. Failed model requests attempt an idempotent refund. Monthly top-ups are added to the current month's quota and expire at month-end; unused plan credits and top-ups are not carried forward.

## Implementation notes

- Active-job and candidate limits are enforced on workspace additions. Existing records are grandfathered if a plan is downgraded.
- Seat limits include active members and pending invitation reservations.
- Storage limits are checked before document writes and backup restores.
- Free AI is enabled with a small quota; the Free plan still excludes vendor management, advanced finance, and team hierarchy.
- Enterprise entitlements and quotas are custom.
- This catalog is a draft migration, not yet applied to the live Supabase project.
