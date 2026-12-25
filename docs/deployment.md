# Pilot deployment

Compose runs three processes with an isolated PostgreSQL volume. Bind a TLS reverse proxy to the loopback web port for remote access. Never expose the database, model or administrative ports. Keep service logs free of authorization headers, bodies and customer capability URLs. Before a release, back up the database and DATA_KEY separately. Check health, create a synthetic shipment and inspect its history. Restart web and worker, repeat start and verify the same conversation and one timeline action. Roll back to the prior image with the same data and key after checking schema compatibility.

## Free Render demo

[Create the Render Blueprint](https://render.com/deploy?repo=https://github.com/parthdagia05/RescueOps) from main. Confirm that both resources show Free before applying. The Docker service serves the UI, API and worker on one origin. PostgreSQL accepts internal connections only. Render generates DATA_KEY_BASE64 and OPS_PASSWORD. Preserve the encryption key across deployments.

On first boot SANDBOX_DEMO creates a new sandbox tenant and stores its key encrypted in PostgreSQL. An empty inbox receives up to six sample events. No local chat history, .env file or personal sandbox key is needed. The competition Blueprint enables the evaluation routes, local classifier and feed polling for the admin sandbox. Set EVAL_ENABLED=false after grading. The free worker only runs while the web process is awake. Use only synthetic input.

For the competition service, judge access uses a separate tenant, limited to 100 cases, with sample creation instead of arbitrary imports. The password is distributed privately. JUDGE_VERIFIER is a SHA-256 digest of the service ID, a colon and a random 144-bit password. It is scoped to this specific Render service. Remove JUDGE_VERIFIER after judging. Other deployments need their own verifier to enable this role.

After deployment, check /health for a successful response and confirm an unauthenticated request to / returns 401. Sign in as ops with OPS_PASSWORD from the service environment in Render. Open the customer chat arrow from a case. Treat each chat URL as a private access link. Keep the desk password out of the URL and repository.

[Render free service limits](https://render.com/docs/free) include idle sleep after 15 minutes, cold starts and 30-day free database expiry. Sleeping processes cannot guarantee reminder timing or a contact SLA. Export before expiry. Use an always-on worker and a persistent managed database for a real pilot. A [Quick Tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) can demonstrate the local stack temporarily. Its URL and availability depend on the running tunnel and computer.

Before real customer traffic require named staff identities, role authorization, short-lived chat capabilities, ingress abuse limits, deletion and backup policies, key rotation, verified external channel consent, final delivery synchronization and monitoring. No public endpoint should accept live production credentials in this build.
