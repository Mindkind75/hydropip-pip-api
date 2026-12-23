# HydroPip Production Operations Runbook

This runbook covers the live Wix, Render, PostgreSQL, OpenAI, GitHub, and email stack. Keep a printed copy in the business binder and a digital copy outside the production accounts.

## Pip generation and retirement checks

Check [Pip AI health](https://hydropip-pip-api.onrender.com/api/pip/ai-health) or run `node server/check-ai-health.js`. Reads are free. A healthy result requires a recent generated response with token usage and the correct tower and percentage. The regular health route stays available for saved data when AI fails. Its AI flag reflects generation.

- Every production instance checks chat on startup and approximately every 15 minutes, feedback at startup and every six hours, and [OpenAI retirement notices](https://developers.openai.com/api/docs/deprecations) daily. Chat uses a fictional question with tools disabled. Neither check uses a member account or consumes customer credits. Provider fees apply.
- A provider failure, guide fallback or stale result needs investigation. Check the affected function, last success, model, Render logs and provider account. A calendar error alone does not establish a chat outage. Recheck after the next successful probe. Avoid restarting just to clear an alert. In-memory timestamps reset at process start.
- The Control Center shows the latest check and 90, 60 and 30 day warnings. At 90 days select a supported model, at 60 test answers, costs, photos, actions and feedback in staging, and by 30 complete deployment and verify fresh evidence. For shorter notice start the overdue steps immediately.
- GitHub live route QA checks the public AI report on pushes and the existing four-hour schedule. The owner’s separate Codex alert requires the local device. Check GitHub Actions if the device has been offline.
- For another model change update both chat and feedback settings and pricing. Run `npm run qa:all`, verify the API reports fresh output tokens, and submit a new numerical question in the Wix chat. Never roll back to a retired model. A synthetic smoke check alone does not validate a real member transaction.

## Daily checks during beta

1. Open the HydroPip Control Center and confirm service health is **Good**.
2. Review new tester feedback and any Pip answers marked not useful.
3. Check Render for failed deploys, restarts, HTTP 5xx responses, and slow-request warnings.
4. Check OpenAI usage for an unexpected increase in requests or spend.
5. Test Home, Track My Build, and one Pip question from a phone.

## Alert thresholds

- **Site unavailable:** investigate immediately.
- **Database not persistent or unhealthy:** stop promotion and investigate immediately.
- **HTTP 5xx errors:** investigate if more than three occur in 15 minutes.
- **Slow requests:** investigate repeated `http_slow_request` log events over 2,000 ms.
- **AI spend:** investigate a daily total more than twice the trailing seven-day average.
- **Checkout failure:** investigate any confirmed customer report immediately.
- **Affiliate part unavailable:** verify compatibility before replacing the link.

## First response

1. Capture the time, affected URL, account state, device, and a screenshot.
2. Check Render service status and logs using the request ID returned in the `X-Request-Id` response header when available.
3. Check PostgreSQL status and OpenAI status.
4. Reproduce with a private browser session without changing production data.
5. If a deployment caused the issue, roll Render back to the last known-good GitHub commit.
6. Record the incident, root cause, correction, and prevention step.

## Account recovery

| System | Recovery path |
|---|---|
| Wix | Account recovery email, 2FA recovery codes, then Wix Support |
| Render | Account recovery email and 2FA recovery codes; owner can change environment variables and roll back deploys |
| GitHub | Account recovery email, 2FA recovery codes, and repository recovery contacts |
| OpenAI | Account recovery and project key rotation; revoke a suspected key immediately |
| Email/domain | Registrar and mailbox recovery contacts; verify DNS before changing records |

Never send API keys, bridge secrets, admin keys, database URLs, recovery codes, or full session tokens by email or chat.

## Database backup and restore drill

1. Confirm Render PostgreSQL backups are current.
2. Once per quarter, restore the latest backup into a separate non-production database.
3. Point a temporary local/test service at the restored database.
4. Verify users, projects, conversations, reminders, readings, seeds, feedback, usage events, and credit ledger records.
5. Delete the temporary database after recording the successful restore date.

A backup is not considered verified until this restore drill succeeds.

## Wix recovery drill

1. Record the current published Wix revision and domain assignment.
2. Confirm the owner account can open Site History and preview a prior revision.
3. Confirm current Velo page code and backend files also exist in the local/GitHub recovery copy.
4. Do not publish the prior revision during a drill unless production recovery is required.

## Secret rotation

Rotate a secret immediately if it is exposed or a privileged account is compromised. Update both sides of each integration before revoking the old value.

1. `PIP_ADMIN_KEY`
2. `PIP_BRIDGE_SECRET`
3. OpenAI project API key
4. Database credentials when required
5. Any Wix secret used by the member bridge

After rotation, test member session exchange, Pip chat, Pip Pro entitlement, admin login, and account deletion.

## Deployment checklist

1. Run `npm run smoke`.
2. Run `npm run test:security`.
3. Run `npm run qa:site`.
4. Run `npm run qa:seo`.
5. Run `npm run qa:conversions`.
6. Run `npm run qa:pip` for prompt or knowledge changes.
   For first-visit or embed changes, also run `npm run qa:chat-ui`, `npm run qa:embed-ui`, and `npm run qa:first-visit-ui` with Playwright available.
7. Push only the intended files to `main`.
8. Confirm the Render deployment is healthy.
9. Verify Home, Track My Build, Pip, signup, and Pip Pro on desktop and phone.

## Postgres TLS readiness

The web process verifies two fresh TLS sessions and runs SELECT 1 before listening. The application pool uses the same certificate and hostname verification. Confirm that /api/pip/health returns persistent and verifiedTls as true. The file-backed test mode has no TLS flag.

For the HydroPip Ohio service, confirm that Render allows the service to connect to the database’s external endpoint. If the region changes, set the full provider URL or update PIP_DATABASE_RENDER_REGION. For a private CA, set PIP_DATABASE_CA_PEM from a trusted provider source. Keep the network rules unchanged during a deploy.

If the check fails, leave the previous healthy instance serving traffic. Check the endpoint, region, access rules and provider trust chain. Restore the previous working endpoint or deployment if needed. Never turn off certificate checks to clear a failed deployment.

Run npm run qa:deletion-ui with Playwright to test browser cleanup with fictional accounts only.

## Quarterly access review

- Confirm 2FA remains enabled on Wix, Render, GitHub, OpenAI, email, and the domain registrar.
- Revoke unused sessions, collaborators, API keys, CLI tokens, and recovery methods.
- Run `npm audit --omit=dev` and review dependency updates.
- Complete the PostgreSQL and Wix recovery drills.
- Review Privacy, Terms, Safety, cancellation, and affiliate disclosures for product changes.

## Wix host integrations

The Render files `assets/js/wix-embed-host.js` and `assets/js/wix-attribution-host.js` are loaded by Wix Custom Embeds. Deploy the files to Render before updating their Wix loaders.

- **HydroPip responsive embeds** (ESSENTIAL, HEAD): sizes only the Home and Pip app frames and their containing section. It replaces the old Pip footer viewport snippet. Keep it enabled for scrolling and keyboard visibility.
- **HydroPip campaign attribution** (ANALYTICS, HEAD): forwards only the five UTM fields to the known Render frame. Wix analytics preferences control whether this loader runs. Do not classify attribution code as essential.
- Keep the Meta domain verification snippet and unrelated embeds intact.

After a change, test a tagged homepage visit, the public estimate, login return destinations, phone rotation, and a shortened chat viewport. Verify both frame height and outer document height to catch empty space left by a Wix section minimum height. Keep the host snippets in step with the deployed child viewport script.
