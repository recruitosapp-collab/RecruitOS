# RecruitOS Node Cashfree sandbox-only guard

The Node API fallback must never create or verify Cashfree production orders.

- `CASHFREE_ENV=sandbox` must be explicitly configured.
- Both `CASHFREE_CLIENT_ID` and `CASHFREE_CLIENT_SECRET` must be present.
- Missing mode, missing credentials and `CASHFREE_ENV=production` all disable the client.
- The returned config never includes production credentials.
- Every HTTP request uses the fixed `https://sandbox.cashfree.com/pg` origin; the environment cannot select another host.
- Webhook verification is disabled unless the config is explicitly enabled in sandbox mode.

When sandbox mode or either credential is absent, order creation, order lookup, payment lookup and webhook verification fail closed before network access. This guard is separate from the Worker-native sandbox provider and must remain in place until a separately approved production payment rollout.
