# RecruitOS local Ollama setup after Render removal

RecruitOS AI generation runs in the user's browser and connects directly to Ollama on that same computer. The RecruitOS API does not receive CV text, candidate details, prompts, or generated model output. The Worker receives only a task identifier and generation UUID to record one successful AI credit usage.

## Ollama setup on Windows

1. Install Ollama and download a model, for example `ollama pull qwen2.5:7b`.
2. Add an environment variable named `OLLAMA_ORIGINS` containing the exact RecruitOS origin(s) that should be allowed:
   ```text
   https://recruitos.recruitos-app.workers.dev,http://localhost:5173,http://127.0.0.1:5173
   ```
3. Fully exit Ollama from the system tray and start it again so the setting takes effect.
4. Open RecruitOS → AI Assistant → Refresh models. The browser requests `http://127.0.0.1:11434/api/tags` directly.
5. If the model list remains unavailable, check that Ollama is running and that the exact page origin appears in `OLLAMA_ORIGINS`.

Do not expose port 11434 to the public internet. Do not configure a wildcard origin on a computer used for sensitive work. Local browser access uses CORS and omits credentials.

## Worker AI usage route

- `POST /api/ai/usage` records a successful local generation through the tenant-scoped `recruitos_ai_credit_record_usage` RPC.
- The route verifies the durable Worker session, active user, AI Assistant role permission, task and UUID.
- Usage is idempotent by generation UUID and respects the workspace's AI credit enforcement setting.
- Enable `RECRUITOS_WORKER_AI_USAGE_ROUTES_ENABLED=true` only after the Supabase Worker secrets and durable user/session migration are ready.
- If the usage write fails, the UI does not retain the generated draft.

This keeps local inference private while moving the AI credit ledger operation away from the Render process.
