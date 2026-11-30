import { readJsonObject } from './readJsonBody.js';

function cookieValue(request, name) {
  const cookies = String(request.headers.get('cookie') || '').split(';');
  const item = cookies.map((part) => part.trim()).find((part) => part.startsWith(name + '='));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function expiredCookie() {
  return 'recruitos_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0; Secure';
}

function adminOperationStatus(error) {
  const status = Number(error?.status);
  if ([400, 401, 403, 404, 409].includes(status)) return status;
  return error instanceof TypeError ? 400 : 503;
}

function hasOnlyKeys(value, allowed) {
  return Object.keys(value || {}).every((key) => allowed.includes(key));
}

/** Platform-admin status/workspace views and atomic controls mutation; session and global-admin checks precede cross-tenant access. */
export async function handlePlatformAdminRoute(request, { sessions, stores, repository, now = () => Date.now() } = {}) {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  if (origin) {
    try {
      if (new URL(origin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403);
    } catch {
      return json({ error: 'Origin is not allowed.' }, 403);
    }
  }

  const isStatusRoute = url.pathname === '/api/platform-admin/status' && request.method === 'GET';
  const isWorkspaceListRoute = url.pathname === '/api/platform-admin/workspaces' && request.method === 'GET';
  const controlsMatch = /^\/api\/platform-admin\/workspaces\/([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/controls$/i.exec(url.pathname);
  const auditMatch = /^\/api\/platform-admin\/workspaces\/([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/audit$/i.exec(url.pathname);
  const detailsMatch = /^\/api\/platform-admin\/workspaces\/([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/details$/i.exec(url.pathname);
  const planMatch = /^\/api\/platform-admin\/workspaces\/([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/plan$/i.exec(url.pathname);
  const trialMatch = /^\/api\/platform-admin\/workspaces\/([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/trial$/i.exec(url.pathname);
  const creditsMatch = /^\/api\/platform-admin\/workspaces\/([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/credits$/i.exec(url.pathname);
  const isPlanCatalogueListPath = url.pathname === '/api/platform-admin/plan-catalogue';
  const isPlanCatalogueDraftCreatePath = url.pathname === '/api/platform-admin/plan-catalogue/drafts';
  const planCatalogueVersionMatch = /^\/api\/platform-admin\/plan-catalogue\/versions\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})(?:\/(validate|publish))?$/.exec(url.pathname);
  const isPlanCatalogueListRoute = isPlanCatalogueListPath && request.method === 'GET';
  const isPlanCatalogueDraftCreateRoute = isPlanCatalogueDraftCreatePath && request.method === 'POST';
  const isPlanCatalogueDraftUpdateRoute = Boolean(planCatalogueVersionMatch) && !planCatalogueVersionMatch[2] && request.method === 'PATCH';
  const isPlanCatalogueValidateRoute = Boolean(planCatalogueVersionMatch) && planCatalogueVersionMatch[2] === 'validate' && request.method === 'POST';
  const isPlanCataloguePublishRoute = Boolean(planCatalogueVersionMatch) && planCatalogueVersionMatch[2] === 'publish' && request.method === 'POST';
  const isPlanCatalogueKnownPath = isPlanCatalogueListPath || isPlanCatalogueDraftCreatePath || Boolean(planCatalogueVersionMatch);
  const isPlanCatalogueMutation = isPlanCatalogueDraftCreateRoute || isPlanCatalogueDraftUpdateRoute
    || isPlanCatalogueValidateRoute || isPlanCataloguePublishRoute;
  if (isPlanCatalogueKnownPath && !(
    isPlanCatalogueListRoute || isPlanCatalogueDraftCreateRoute || isPlanCatalogueDraftUpdateRoute
    || isPlanCatalogueValidateRoute || isPlanCataloguePublishRoute
  )) return json({ error: 'Method not allowed.' }, 405);
  const isWorkspaceControlsPatch = Boolean(controlsMatch) && request.method === 'PATCH';
  const isWorkspaceControlsRoute = Boolean(controlsMatch) && ['GET', 'PATCH'].includes(request.method);
  const isWorkspacePlanPatch = Boolean(planMatch) && request.method === 'PATCH';
  const isWorkspaceTrialPatch = Boolean(trialMatch) && request.method === 'PATCH';
  const isWorkspaceCreditsPost = Boolean(creditsMatch) && request.method === 'POST';
  if ((controlsMatch && !isWorkspaceControlsRoute)
    || (planMatch && !isWorkspacePlanPatch)
    || (trialMatch && !isWorkspaceTrialPatch)
    || (creditsMatch && !isWorkspaceCreditsPost)) return json({ error: 'Method not allowed.' }, 405);
  if ((isWorkspaceControlsPatch || isWorkspacePlanPatch || isWorkspaceTrialPatch || isWorkspaceCreditsPost || isPlanCatalogueMutation) && !origin) {
    return json({ error: 'Origin is not allowed.' }, 403);
  }
  const isWorkspaceAuditRoute = Boolean(auditMatch) && request.method === 'GET';
  const isWorkspaceDetailsRoute = Boolean(detailsMatch) && request.method === 'GET';
  if (!isStatusRoute && !isWorkspaceListRoute && !isWorkspaceControlsRoute
    && !isWorkspacePlanPatch && !isWorkspaceTrialPatch && !isWorkspaceCreditsPost
    && !isWorkspaceAuditRoute && !isWorkspaceDetailsRoute
    && !isPlanCatalogueListRoute && !isPlanCatalogueDraftCreateRoute && !isPlanCatalogueDraftUpdateRoute
    && !isPlanCatalogueValidateRoute && !isPlanCataloguePublishRoute) return json({ error: 'Not found.' }, 404);

  const token = cookieValue(request, 'recruitos_session');
  if (!token) return json({ error: 'Sign in required.' }, 401);

  try {
    const session = await sessions.get(token);
    if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) {
      return json({ error: 'Sign in required.' }, 401, { 'Set-Cookie': expiredCookie() });
    }
    const users = await stores.readStore('users');
    if (!Array.isArray(users)) return json({ error: 'Workspace user store is unavailable.' }, 503);
    const actor = users.find((user) => user?.id === session.userId && user.active !== false);
    if (!actor) {
      await sessions.revoke(token);
      return json({ error: 'Sign in required.' }, 401, { 'Set-Cookie': expiredCookie() });
    }
    const isPlatformAdmin = await repository.isPlatformAdmin(actor.email);
    if (isStatusRoute) return json({ enabled: true, isPlatformAdmin, email: actor.email });
    if (!isPlatformAdmin) return json({ error: 'Platform administrator access is required.' }, 403);

    if (isPlanCatalogueListRoute) {
      const catalogue = await repository.listPlanCatalogue({ actorEmail: actor.email });
      return json({ catalogue });
    }

    if (isPlanCatalogueDraftCreateRoute || isPlanCatalogueDraftUpdateRoute) {
      const parsed = await readJsonObject(request, 16_384);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      const input = parsed.value;
      const allowed = [
        'planId', 'displayName', 'monthlyPricePaise', 'annualPricePaise',
        'includedAiCredits', 'enforcementEnabled', 'trialDays', 'entitlements',
        'effectiveAt', 'isPublic', 'signupEnabled', 'reason', 'idempotencyKey',
        'expectedRevision',
      ];
      if (!hasOnlyKeys(input, allowed)) return json({ error: 'Unsupported plan catalogue draft fields.' }, 400);
      if (isPlanCatalogueDraftCreateRoute && Object.hasOwn(input, 'expectedRevision')) {
        return json({ error: 'A new plan draft cannot include an expected revision.' }, 400);
      }
      try {
        const outcome = await repository.savePlanVersionDraft({
          ...input,
          actorEmail: actor.email,
          planVersionId: isPlanCatalogueDraftUpdateRoute ? planCatalogueVersionMatch[1] : null,
        });
        return json({ result: outcome });
      } catch (error) {
        return json({
          error: 'Plan catalogue draft could not be saved.',
          code: 'PLATFORM_PLAN_CATALOGUE_DRAFT_SAVE_FAILED',
        }, adminOperationStatus(error));
      }
    }

    if (isPlanCatalogueValidateRoute) {
      try {
        const validation = await repository.validatePlanVersion({
          actorEmail: actor.email,
          planVersionId: planCatalogueVersionMatch[1],
        });
        return json({ validation });
      } catch (error) {
        return json({
          error: 'Plan catalogue version could not be validated.',
          code: 'PLATFORM_PLAN_CATALOGUE_VALIDATION_FAILED',
        }, adminOperationStatus(error));
      }
    }

    if (isPlanCataloguePublishRoute) {
      const parsed = await readJsonObject(request, 8_192);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      const input = parsed.value;
      if (!hasOnlyKeys(input, ['approvalRecordId', 'reason', 'idempotencyKey'])) {
        return json({ error: 'Unsupported plan catalogue publication fields.' }, 400);
      }
      if (typeof input.approvalRecordId !== 'string' || !input.approvalRecordId.trim()) {
        return json({
          error: 'An independent business-owner approval record is required before publication.',
          code: 'BUSINESS_OWNER_APPROVAL_REQUIRED',
        }, 409);
      }
      try {
        const outcome = await repository.publishPlanVersion({
          actorEmail: actor.email,
          planVersionId: planCatalogueVersionMatch[1],
          approvalRecordId: input.approvalRecordId,
          reason: input.reason,
          idempotencyKey: input.idempotencyKey,
        });
        return json({ result: outcome });
      } catch (error) {
        return json({
          error: 'Plan catalogue publication was blocked. Verify the independent business-owner approval record and exact terms snapshot.',
          code: error?.code || 'PLATFORM_PLAN_CATALOGUE_PUBLISH_FAILED',
        }, adminOperationStatus(error));
      }
    }


    if (isWorkspaceListRoute) {
      const workspaces = await repository.listWorkspaces();
      await repository.recordWorkspaceListAudit({ actorEmail: actor.email, count: workspaces.length });
      return json({ workspaces });
    }
    if (isWorkspacePlanPatch) {
      const parsed = await readJsonObject(request, 8_192);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      const input = parsed.value;
      if (Object.keys(input).some((key) => !['planId', 'reason'].includes(key))) {
        return json({ error: 'Unsupported workspace plan fields.' }, 400);
      }
      try {
        const outcome = await repository.updateWorkspacePlan({
          targetTenantId: planMatch[1],
          actorEmail: actor.email,
          planId: input.planId,
          reason: input.reason,
        });
        return json({ result: outcome.result });
      } catch (error) {
        const status = [400, 401, 403, 404, 409].includes(Number(error?.status))
          ? Number(error.status)
          : error instanceof TypeError ? 400 : 503;
        return json({ error: 'Workspace plan could not be updated.', code: 'PLATFORM_WORKSPACE_PLAN_UPDATE_FAILED' }, status);
      }
    }
    if (isWorkspaceTrialPatch) {
      const parsed = await readJsonObject(request, 8_192);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      const input = parsed.value;
      if (Object.keys(input).some((key) => !['action', 'days', 'reason'].includes(key))) {
        return json({ error: 'Unsupported workspace trial fields.' }, 400);
      }
      try {
        const outcome = await repository.manageWorkspaceTrial({
          targetTenantId: trialMatch[1],
          actorEmail: actor.email,
          action: input.action,
          days: input.days,
          reason: input.reason,
        });
        return json({ result: outcome.result });
      } catch (error) {
        const status = [400, 401, 403, 404, 409].includes(Number(error?.status))
          ? Number(error.status)
          : error instanceof TypeError ? 400 : 503;
        return json({ error: 'Workspace trial could not be updated.', code: 'PLATFORM_WORKSPACE_TRIAL_UPDATE_FAILED' }, status);
      }
    }

    if (isWorkspaceCreditsPost) {
      const parsed = await readJsonObject(request, 8_192);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      const input = parsed.value;
      if (Object.keys(input).some((key) => !['creditsDelta', 'reason'].includes(key))) {
        return json({ error: 'Unsupported workspace credit fields.' }, 400);
      }
      try {
        const outcome = await repository.adjustWorkspaceCredits({
          targetTenantId: creditsMatch[1],
          actorEmail: actor.email,
          creditsDelta: input.creditsDelta,
          reason: input.reason,
        });
        return json({ result: outcome.result });
      } catch (error) {
        const status = [400, 401, 403, 404, 409].includes(Number(error?.status))
          ? Number(error.status)
          : error instanceof TypeError ? 400 : 503;
        return json({ error: 'Workspace AI credits could not be adjusted.', code: 'PLATFORM_WORKSPACE_CREDITS_ADJUST_FAILED' }, status);
      }
    }

    if (isWorkspaceControlsPatch) {
      const parsed = await readJsonObject(request, 8_192);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      const input = parsed.value;
      if (Object.keys(input).some((key) => !['status', 'featureOverrides', 'reason'].includes(key))) {
        return json({ error: 'Unsupported workspace control fields.' }, 400);
      }
      try {
        const result = await repository.updateWorkspaceControls({
          targetTenantId: controlsMatch[1],
          actorEmail: actor.email,
          status: input.status,
          featureOverrides: input.featureOverrides,
          reason: input.reason,
        });
        return json(result);
      } catch (error) {
        const status = [400, 401, 403, 404, 409].includes(Number(error?.status))
          ? Number(error.status)
          : error instanceof TypeError ? 400 : 503;
        return json({ error: 'Workspace controls could not be updated.', code: 'PLATFORM_WORKSPACE_CONTROLS_UPDATE_FAILED' }, status);
      }
    }
    if (isWorkspaceControlsRoute) {
      const targetTenantId = controlsMatch[1];
      const controls = await repository.getWorkspaceControls(targetTenantId);
      if (!controls) return json({ error: 'Workspace not found.' }, 404);
      await repository.recordWorkspaceControlsAudit({ actorEmail: actor.email, targetTenantId });
      return json({ controls });
    }
    if (isWorkspaceAuditRoute) {
      const events = await repository.listWorkspaceAudit(auditMatch[1], url.searchParams.get('limit'));
      if (!events) return json({ error: 'Workspace not found.' }, 404);
      return json({ events });
    }
    const details = await repository.getWorkspaceDetails(detailsMatch[1]);
    if (!details) return json({ error: 'Workspace not found.' }, 404);
    await repository.recordWorkspaceDetailsAudit({ actorEmail: actor.email, targetTenantId: detailsMatch[1] });
    return json({ details });
  } catch {
    return json({ error: 'Platform admin status could not be verified.' }, 503);
  }
}
