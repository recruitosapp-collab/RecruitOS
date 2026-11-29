const RPC_ALLOWLIST = new Set([
  'recruitos_authenticate_public_api_credential',
  'recruitos_issue_oauth_access_token',
  'recruitos_consume_public_api_rate_limit',
  'recruitos_create_public_api_key',
  'recruitos_list_public_api_keys',
  'recruitos_rotate_public_api_key',
  'recruitos_revoke_public_api_key',
  'recruitos_create_webhook_subscription',
  'recruitos_list_webhook_subscriptions',
  'recruitos_rotate_webhook_secret',
  'recruitos_revoke_webhook_subscription',
  'recruitos_enqueue_webhook_event',
  'recruitos_claim_due_webhook_deliveries',
  'recruitos_complete_webhook_delivery',
  'recruitos_list_webhook_deliveries',
  'recruitos_verify_integration_owner',
]);

function projectOrigin(value) {
  let url;
  try { url = new URL(String(value || '').trim()); }
  catch { throw new Error('RecruitOS Supabase URL is invalid.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('RecruitOS Supabase URL must be an HTTPS project origin.');
  }
  return url;
}

/**
 * Service-role RPC adapter. Tenant and actor identifiers are supplied only by
 * authenticated Worker code; no caller can override the service-role secret.
 */
export function createPublicApiRepository({
  supabaseUrl,
  serviceRoleKey,
  fetchImpl = globalThis.fetch,
}) {
  const origin = projectOrigin(supabaseUrl);
  const secret = String(serviceRoleKey || '').trim();
  if (!secret) throw new Error('RecruitOS Supabase service key is required.');
  if (typeof fetchImpl !== 'function') throw new Error('RecruitOS integration fetch is unavailable.');

  async function rpc(name, payload) {
    if (!RPC_ALLOWLIST.has(name)) throw new Error('RecruitOS integration RPC is not allowed.');
    const response = await fetchImpl(new URL('/rest/v1/rpc/' + name, origin), {
      method: 'POST',
      headers: {
        apikey: secret,
        Authorization: 'Bearer ' + secret,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload || {}),
    });
    if (!response?.ok) {
      throw new Error('RecruitOS integration persistence failed (HTTP ' + (Number(response?.status) || 502) + ').');
    }
    try { return await response.json(); }
    catch { throw new Error('RecruitOS integration persistence returned an invalid response.'); }
  }

  return Object.freeze({
    assertIntegrationOwner: async (input) => (await rpc('recruitos_verify_integration_owner', {
      p_tenant_id: input.tenantId,
      p_actor_id: input.actorId,
    })) === true,
    issueOAuthAccessToken: (input) => rpc('recruitos_issue_oauth_access_token', {
      p_client_id: input.clientId,
      p_client_secret_hash: input.clientSecretHash,
      p_token_id: input.tokenId,
      p_token_secret_hash: input.tokenSecretHash,
      p_scopes: input.scopes,
      p_environment: input.environment,
      p_expires_at: input.expiresAt,
    }),
    authenticateCredential: (input) => rpc('recruitos_authenticate_public_api_credential', {
      p_key_id: input.keyId,
      p_secret_hash: input.secretHash,
      p_credential_type: input.credentialType,
      p_environment: input.environment,
    }),
    consumeRateLimit: (input) => rpc('recruitos_consume_public_api_rate_limit', {
      p_tenant_id: input.tenantId,
      p_key_id: input.keyId,
      p_limit: input.limit,
    }),
    createApiKey: (input) => rpc('recruitos_create_public_api_key', {
      p_tenant_id: input.tenantId,
      p_actor_id: input.actorId,
      p_key_id: input.keyId,
      p_name: input.name,
      p_key_prefix: input.keyPrefix,
      p_secret_hash: input.secretHash,
      p_scopes: input.scopes,
      p_role_id: input.roleId,
      p_environment: input.environment,
      p_rate_limit_per_minute: input.rateLimitPerMinute,
      p_expires_at: input.expiresAt,
    }),
    listApiKeys: (input) => rpc('recruitos_list_public_api_keys', {
      p_tenant_id: input.tenantId,
      p_actor_id: input.actorId,
    }),
    rotateApiKey: (input) => rpc('recruitos_rotate_public_api_key', {
      p_tenant_id: input.tenantId,
      p_actor_id: input.actorId,
      p_old_key_id: input.oldKeyId,
      p_new_key_id: input.newKeyId,
      p_new_key_prefix: input.newKeyPrefix,
      p_new_secret_hash: input.newSecretHash,
    }),
    revokeApiKey: (input) => rpc('recruitos_revoke_public_api_key', {
      p_tenant_id: input.tenantId,
      p_actor_id: input.actorId,
      p_key_id: input.keyId,
    }),
    createWebhookSubscription: (input) => rpc('recruitos_create_webhook_subscription', {
      p_tenant_id: input.tenantId,
      p_actor_id: input.actorId,
      p_subscription_id: input.subscriptionId,
      p_environment: input.environment,
      p_name: input.name,
      p_endpoint_url: input.endpointUrl,
      p_event_types: input.eventTypes,
      p_secret_ciphertext: input.secretCiphertext,
      p_secret_iv: input.secretIv,
      p_secret_fingerprint: input.secretFingerprint,
      p_secret_key_version: input.secretKeyVersion,
    }),
    listWebhookSubscriptions: (input) => rpc('recruitos_list_webhook_subscriptions', {
      p_tenant_id: input.tenantId,
      p_actor_id: input.actorId,
    }),
    rotateWebhookSecret: (input) => rpc('recruitos_rotate_webhook_secret', {
      p_tenant_id: input.tenantId,
      p_actor_id: input.actorId,
      p_subscription_id: input.subscriptionId,
      p_secret_ciphertext: input.secretCiphertext,
      p_secret_iv: input.secretIv,
      p_secret_fingerprint: input.secretFingerprint,
      p_secret_key_version: input.secretKeyVersion,
    }),
    revokeWebhookSubscription: (input) => rpc('recruitos_revoke_webhook_subscription', {
      p_tenant_id: input.tenantId,
      p_actor_id: input.actorId,
      p_subscription_id: input.subscriptionId,
    }),
    enqueueWebhookEvent: (input) => rpc('recruitos_enqueue_webhook_event', {
      p_tenant_id: input.tenantId,
      p_subscription_id: input.subscriptionId || null,
      p_event_id: input.eventId,
      p_event_type: input.eventType,
      p_resource_type: input.resourceType,
      p_resource_id: input.resourceId,
      p_idempotency_key: input.idempotencyKey,
      p_payload: input.payload,
    }),
    claimDueWebhookDeliveries: (limit = 20, environment) => rpc('recruitos_claim_due_webhook_deliveries', {
      p_limit: limit,
      p_environment: environment,
    }),
    completeWebhookDelivery: (input) => rpc('recruitos_complete_webhook_delivery', {
      p_delivery_id: input.deliveryId,
      p_claim_token: input.claimToken,
      p_http_status: input.httpStatus,
      p_error_code: input.errorCode,
      p_duration_ms: input.durationMs,
      p_retryable: input.retryable,
      p_next_attempt_at: input.nextAttemptAt,
    }),
    listWebhookDeliveries: (input) => rpc('recruitos_list_webhook_deliveries', {
      p_tenant_id: input.tenantId,
      p_actor_id: input.actorId,
      p_subscription_id: input.subscriptionId,
      p_limit: input.limit || 50,
    }),
  });
}
