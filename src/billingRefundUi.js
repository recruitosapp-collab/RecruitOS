const REFUND_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REFUND_EVENT_TYPES = new Set([
  'refund_requested',
  'refund_approved',
  'refund_submitted',
  'refund_succeeded',
  'refund_failed',
  'refund_tax_reviewed',
]);

export function parseInrToPaise(value) {
  const text = String(value ?? '').trim();
  if (!/^(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,2})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  const paise = Number(whole) * 100 + Number((fraction + '00').slice(0, 2));
  return Number.isSafeInteger(paise) && paise > 0 ? paise : null;
}

export function buildRefundWorkflows(events) {
  if (!Array.isArray(events)) throw new TypeError('Refund history must be an array.');
  const groups = new Map();

  for (const event of events) {
    const refundId = String(event?.refundId || '').toLowerCase();
    if (!REFUND_UUID.test(refundId) || !REFUND_EVENT_TYPES.has(event?.eventType)
      || event?.currency !== 'INR' || !Number.isSafeInteger(event?.amountPaise) || event.amountPaise < 1) {
      throw new TypeError('Refund history contains an invalid event.');
    }
    let group = groups.get(refundId);
    if (!group) {
      group = { refundId, events: [], byType: new Map() };
      groups.set(refundId, group);
    }
    group.events.push(event);
    const prior = group.byType.get(event.eventType);
    if (prior) {
      group.conflict = true;
    } else {
      group.byType.set(event.eventType, event);
    }
  }

  return [...groups.values()].map((group) => {
    const requested = group.byType.get('refund_requested') || null;
    const approved = group.byType.get('refund_approved') || null;
    const submitted = group.byType.get('refund_submitted') || null;
    const succeeded = group.byType.get('refund_succeeded') || null;
    const failed = group.byType.get('refund_failed') || null;
    const taxReviewed = group.byType.get('refund_tax_reviewed') || null;
    const amounts = new Set(group.events.map((event) => event.amountPaise));
    const hasTerminal = Boolean(succeeded || failed);
    const sourceConflict = group.events.some((event) => {
      const expectedSource = event.eventType === 'refund_succeeded' || event.eventType === 'refund_failed'
        ? 'cashfree_webhook'
        : 'workspace_owner';
      return event.eventSource !== expectedSource;
    });
    const conflict = group.conflict === true
      || sourceConflict
      || amounts.size !== 1
      || !requested
      || (approved && !requested)
      || (submitted && !approved)
      || (hasTerminal && !submitted)
      || (succeeded && failed)
      || (taxReviewed && !succeeded);
    const status = conflict ? 'conflict'
      : succeeded ? 'succeeded'
        : failed ? 'failed'
          : submitted ? 'submitted'
            : approved ? 'approved'
              : 'requested';
    const latest = [...group.events].sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''))[0];
    return {
      refundId: group.refundId,
      amountPaise: requested?.amountPaise ?? group.events[0]?.amountPaise ?? null,
      reason: requested?.reason || null,
      status,
      requestedAt: requested?.createdAt || null,
      latestAt: latest?.createdAt || null,
      canApprove: status === 'requested' && Boolean(requested) && !approved,
      canSubmit: status === 'approved' && Boolean(approved) && !submitted,
      canRetry: status === 'submitted' && Boolean(submitted) && !hasTerminal,
    };
  }).sort((a, b) => Date.parse(b.latestAt || '') - Date.parse(a.latestAt || ''));
}
