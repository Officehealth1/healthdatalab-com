# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Architecture

Two-domain platform for longevity health assessments:

- **Frontend**: Static HTML site on Netlify at **healthdatalab.com** — vanilla JS, Tailwind CSS v4 (CDN), GSAP animations
- **Backend**: WordPress on Vultr VPS at **healthdatalab.net** (`/var/www/html/`)
- **V1 Plugin**: `health-data-lab-plugin/` — consumer provisioning, practitioner management, health/longevity forms, credit system
- **V2 Plugin**: `hdl-longevity-v2/` — 3-stage longevity assessment funnel, AI coaching, flight plans, weekly check-ins. Runs alongside V1.
- **Serverless**: `netlify/functions/` — Stripe checkout, webhooks, email, seat counting
- **Edge**: `netlify/edge-functions/geo-currency.js` — geo-IP currency detection (USD/EUR/GBP/CHF/CAD/AUD)
- **Staging**: `stby.healthdatalab.net` — STBY clone of LIVE for V2 testing (Brevo disabled, isolated keys, no Make.com)

V2 boots at `plugins_loaded` priority 20 (after V1 at priority 10) so `HDL_VERSION` is available. V2 also hooks `init` at priority 1 to auto-login users via `?invite=TOKEN` magic links, *before* UM content restriction runs at `the_posts`.

## Development

```bash
npm install                    # Stripe + Nodemailer deps (for Netlify Functions)
netlify dev                    # Local dev server with functions + edge functions
```

- **No build step** — static HTML served from repo root
- **No test framework** — manual testing only (see `docs/TESTING-GUIDE.md`, `hdl-longevity-v2/TESTING.md`)
- **Local WordPress**: `/Volumes/Media/LocalSites/healthdatalab-local/app/public/` (Local by Flywheel). Must mirror production exactly.
- **Cache busting**: Always bump `?v=N` on modified CSS/JS files before pushing
- **Ops scripts**: `scripts/lab-server/` — SSH wrappers for inspecting LIVE (`check-credits.sh`, `check-user.sh`, `recent-submissions.sh`, `tail-logs.sh`, `gate.sh`)

## Frontend

- **Pages**: `index.html` (landing), `personal-report.html` (Stripe checkout), `pricing.html` (multi-currency), `about.html`, `course.html`, `help-centre.html`, `terms.html`, `privacy.html`
- **CSS**: `assets/css/styles.css` (custom design tokens via CSS variables) + Tailwind v4 utility classes via `@tailwindcss/browser@4` CDN
- **JS**: `assets/js/main.js` (nav, modals, checkout, GSAP animations), `hdl-trajectory-chart-hero.js`, `hdl-radar-chart-hero.js`, `practice-assessment.js` (interactive carousel)
- **Routing**: `netlify.toml` rewrites clean URLs → `.html` files (200 status)

### Brand + Status palette (apply across V1, V2, and frontend)

**Brand palette** — use these for primary surfaces, headings, CTAs, links, borders:

| Role | Hex | When |
|------|-----|------|
| Teal (primary) | `#3d8da0` | CTAs, links, primary buttons, focus rings |
| Dark teal | `#004F59` | Headings, hover state on teal |
| Dark navy | `#2c3e50` | Body text emphasis, secondary headings |
| Muted grey | `#888` | Secondary text, captions |
| Border grey | `#e4e6ea` | Dividers, input borders |
| Soft fill | `#f8f9fb` / `#fafbfc` | Card backgrounds, hover states |

**Status palette** — use ONLY these for success/warning/error/info states. Do NOT mix with Flat UI defaults (`#2ecc71`, `#e67e22`, `#e74c3c`, `#c0392b`):

| State | Text | Background | Border |
|-------|------|------------|--------|
| Success | `#10b981` | `#ecfdf5` | `#a7f3d0` |
| Warning | `#d97706` | `#fffbeb` | `#fde68a` |
| Error | `#dc2626` | `#fef2f2` | `#fecaca` |
| Info | `#3b82f6` | `#eff6ff` | `#bfdbfe` |

**Fonts:** Poppins for display headings (`<h1>`/`<h2>`/big stat numbers), Inter for body text. Email-safe stack: `'Poppins', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`. Never default to system fonts only — that's the #1 visual brand violation.

## Netlify Functions

| Function | Purpose |
|----------|---------|
| `create-checkout.js` | Creates Stripe Checkout sessions with multi-currency pricing, installments, trials |
| `stripe-webhook.js` | Handles `checkout.session.completed`, `invoice.paid`, `subscription.deleted`; provisions consumers on WP |
| `send-email.js` | Contact form handler via Brevo SMTP; honeypot anti-bot; 3 emails/min rate limit |
| `seat-count.js` | Returns available "Super Early" course seats (25 total) |

## WordPress V1 Plugin (`health-data-lab-plugin/`)

Main loader: `health-data-lab.php` — loads rate limiter (line 146), consumer provisioner (line 177).

Key subsystems:
- **`includes/api/class-consumer-provisioner.php`** — REST endpoints: `/consumer-provision`, `/free-report-provision`, `/annual-renewal`. User creation, credits, magic link emails.
- **`includes/core/class-health-tracker.php`** — Main form logic and practitioner dashboard
- **`includes/core/class-health-tracker-practitioner.php`** — Practitioner tools: invite clients, manage relationships, email templates
- **`includes/core/class-client-linker.php`** — Client-practitioner relationship management (soft-delete model)
- **`includes/credits/class-credit-manager.php`** — Credit allocation. Practitioners have 1000-credit pool; clients draw from practitioner pool via `resolve_credit_owner()`. Consumers (Stripe) have individual credits.
- **`includes/forms/`** — `class-health-form.php` + `health-form-raw.php` (health tracking), `class-longevity-form.php` + `longevity-form-raw.php` (longevity assessment). Shortcode-rendered.
- **`includes/security/class-rate-limiter.php`** — IP-based rate limiting via WP transients

## WordPress V2 Plugin (`hdl-longevity-v2/`)

Main loader: `hdl-longevity-v2.php` v0.22.56 / DB schema v2.9. Tables prefixed `wp_hdlv2_*` to avoid collision with V1's `wp_health_tracker_*`. REST namespace: `hdl-v2/v1/*`. For deeper V2-specific guidance, see `hdl-longevity-v2/CLAUDE.md` and per-sprint `includes/sprint-*/CLAUDE.md` files.

Sprint-based directory structure under `includes/`:
- **`sprint-1/`** — Stage 1 embeddable widget (9-question mini-form, pace-of-ageing gauge, widget config + invite tokens)
- **`sprint-2/`** — Stage 2 WHY profiling (`class-hdlv2-staged-form.php` 13+ REST endpoints, Claude distillation, rate calculator, email templates)
- **`sprint-2c/`** — Stage 3 final report (draft report, practitioner consultation, my-report client view, trajectory SVG, PDFMonkey integration)
- **`sprint-3/`** — Audio transcription services (server fallback only — see Audio Strategy below)
- **`sprint-4/`** — Client dashboard (timeline, weekly check-ins, status tracking, practitioner dashboard shortcode)
- **`sprint-5/`** — Flight Plan (weekly action plan generated by Claude, PDFMonkey webhook callback)

Cross-cutting:
- **`security/`** — V2-specific: `class-hdlv2-rate-limiter.php` (transient-backed counter), `class-hdlv2-rate-limit-{policy,middleware,status}.php` (route→tier map, REST pre/post-dispatch hooks, `/rate-limit/status` endpoint), `class-hdlv2-idempotency.php` (Stripe-pattern client-supplied keys for AI-burn callbacks), `class-hdlv2-webhook-monitor.php` (logs every Make.com fire + surfaces failures via wp-admin notice)
- **`class-hdlv2-context-builder.php`** — Builds Claude prompts from client history
- **`class-hdlv2-job-queue.php`** — Async job runner for long-running AI calls (5-minute cron)
- **`class-hdlv2-compatibility.php`** — V1 ↔ V2 data sync glue (e.g., V2 client list spliced into V1 `/clients/` page)

Key services: `sprint-2/class-hdlv2-ai-service.php` (Claude API), `sprint-3/class-hdlv2-audio-service.php` (audio validation + extraction orchestration), `sprint-3/class-hdlv2-deepgram-service.php` (Deepgram Nova-3 — server-side transcription), `sprint-2/class-hdlv2-rate-calculator.php` (pace-of-ageing scoring).

Embeddable widget: `widget/hdl-lead-magnet.js` — can be embedded on external practitioner sites.

### Audio Transcription Strategy (3-tier fallback)

Stage 2 WHY audio + Stage 4 check-ins:
1. **Browser Web Speech API** — fastest path, fails silently in Chrome incognito (watchdog timer detects no-result and falls through)
2. **Client-side Whisper** — `assets/js/hdlv2-transcriber.js` + `hdlv2-transcriber.worker.js` (Transformers.js + whisper-small + WebGPU, falls back to WASM). Feature-detects WebGPU before pipeline init. Beam search + audio preprocessing for accuracy. Zero server cost.
3. **Server fallback** — POST audio blob to `hdl-v2/v1/audio/transcribe-async` → Deepgram Nova-3 (`sprint-3/`). Used only when client-side fails.

Component: `assets/js/hdlv2-audio-component.js` orchestrates the fallback chain and posts `/audio/client-error` telemetry on failures.

## Key Flows

### Consumer Provisioning (Stripe → WP)
```
personal-report.html → create-checkout.js → Stripe Checkout
  → checkout.session.completed → stripe-webhook.js
  → POST /wp-json/hdl/v1/consumer-provision
  → class-consumer-provisioner.php: create user, grant credits, send magic link email
```

### Free Report (Partner Sites)
```
altituding.com/report → brevo-submit.js → Brevo contact (critical path)
  → POST /wp-json/hdl/v1/free-report-provision (non-blocking)
  → Create um_client, 1 longevity credit, co-branded magic link email
  → Idempotent via hdl_free_report_provisioned user meta
```

### V2 Assessment Stages
```
Stage 1: Widget → 9 questions → gauge result → client record + emails + Stage 1 PDF (PDFMonkey via Make.com)
Stage 2: WHY → free text or audio → 3-tier transcription → Claude distillation → practitioner "Release" gate
         (practitioners on hdlv2_ff_single_form: pick list + people box → local Claude extraction → straight into Stage 3, no Release step — v0.47.92, STBY only)
Stage 3: Full detail → 5-section wizard → Claude draft report → practitioner consultation
       → finalised report + PDFMonkey Final Report PDF (via Make.com webhook)
Stage 4: Weekly check-ins (audio or text) → status timeline → triggers next-week Flight Plan
Stage 5: Flight Plan (weekly Claude-generated action plan) → PDFMonkey PDF via Make.com
```

### Tiers & Roles
- `consumer_single` / `consumer_annual` — valid tier values
- Practitioner pref `yes` → role `um_consumer`, linked to practitioner, 2 credits (health + longevity)
- Practitioner pref `no` → role `um_client`, no link, 1 longevity credit

## Deployment

**Netlify (frontend + functions)**: Auto-deploy on `git push` to `main`.

**WordPress plugin files**: GitHub Gist + wget to server. **Always ask user before deploying. NEVER push to LIVE without explicit "push to live" authorization — STBY is the testbed.**
```bash
# 1. Update Gist
gh gist edit <GIST_ID> -f <filename> <local_path>
# 2. Deploy to server
ssh healthdatalab.net 'wget -O /var/www/html/wp-content/plugins/health-data-lab-plugin/.../<filename> "https://gist.githubusercontent.com/raw/<GIST_ID>/<filename>"'
```

**Servers**:
- **LIVE**: `ssh healthdatalab.net` — Vultr VPS, port 8443, key `~/.ssh/id_ed25519`
- **STBY**: `ssh stby` (`stby.healthdatalab.net`) — clone of LIVE for V2 testing. Brevo + email disabled, HDL keys rotated, has Anthropic key but NOT Make.com. Port 8443, direct LE cert.
- Addresses: the private vault note `project_live_server_specs` (never in this public repository; `~/.ssh/config` holds both hosts).

**V2 phase tracking**: `hdl-longevity-v2/docs/phases/PHASE*-CHANGES-FOR-LIVE.md` files document each phase's STBY → LIVE migration. `hdl-longevity-v2/docs/plans/V2-LIVE-MIGRATION-CHECKLIST.md` is the master go-live checklist (open it when user says "ready to go live"). PDFMonkey templates mirrored in `hdl-longevity-v2/docs/pdfmonkey/PDFMONKEY-*.md` — edit these first, then user pastes into PDFMonkey/Make.com UIs. Meeting notes, session handoffs, and V2 plans/specs live in `hdl-longevity-v2/docs/{meetings,plans,specs}/`.

### Known Gists
| Gist ID | File |
|---------|------|
| `70b1b85de86c1d013d58eac1199d5e86` | `class-consumer-provisioner.php` |
| `6c4f2cff09d0b93b0395ea6cea70795c` | `class-health-tracker-practitioner.php` |
| `8410d9d43252ac8a66d2b25480a80025` | `class-user-management.php` |
| `3958fea30c77faa40f071e7162a8eaa2` | `class-client-linker.php` |
| `d8dc28ca026e4e5de3a4574d13be5e2c` | `health-form-raw.php` |
| `5f1e5e5d07a13aed7d197f2992dbfd46` | `longevity-form-raw.php` |
| `4a5916a0b89c76250963e537be713b54` | `class-health-form.php` |
| `5062a652f3bd58ab295978ffe695c682` | `class-longevity-form.php` |
| `6ec9205d676814a05d56d15b462c847c` | `class-health-tracker.php` |
| `35a469f7551a4f7f7a7f7ddf3963514c` | `class-credit-manager.php` |
| `32bdcce4afcbd929be2131247977ce2b` | `class-health-form-credit-integration.php` |
| `38434d15b567efe284cf3c32b9dc57f2` | `class-longevity-form-credit-integration.php` |
| `2936cc3b962704c4863e44dc1c1abe72` | `class-longevity-webhook-handler.php` |
| `aae7ed481850c0be97ab1e9b873ac1c9` | `class-email-template-components.php` |

## Environment Variables

**Netlify (healthdatalab.com)**: `STRIPE_SK`, `STRIPE_WEBHOOK_SECRET`, `WP_SITE_URL`, `WP_CONSUMER_PROVISION_KEY`, `BREVO_SMTP_LOGIN`, `BREVO_SMTP_KEY`

**Netlify (altituding.com)**: `WP_SITE_URL`, `WP_FREE_REPORT_PROVISION_KEY`, `BREVO_API_KEY`, `BREVO_LIST_ID`

**WordPress wp-config.php**:
- V1: `HDL_CONSUMER_PROVISION_KEY`, `HDL_FREE_REPORT_PROVISION_KEY`, `HDL_MAKE_LONGEVITY_URL`, `HDL_MAKE_HEALTH_URL`
- V2 AI keys: `HDLV2_ANTHROPIC_API_KEY`, `HDLV2_DEEPGRAM_API_KEY`
- V2 Make.com webhooks: `HDLV2_MAKE_STAGE1_PDF`, `HDLV2_MAKE_STAGE2_WHY`, `HDLV2_MAKE_DRAFT_REPORT`, `HDLV2_MAKE_FINAL_REPORT`, `HDLV2_MAKE_FLIGHT_PDF`, `HDLV2_MAKE_REDFLAG` (red-flag notification webhook, fired by raw `wp_remote_post` from `class-hdlv2-flags-store.php` with a `wp_mail` fallback), `HDLV2_MAKE_CALLBACK_SECRET` (Bearer token for inbound PDFMonkey callbacks)

## Security

- **API auth**: `X-HDL-Provision-Key` / `X-HDL-Free-Report-Key` headers validated against wp-config constants
- **V1 rate limiting**: `HDL_Rate_Limiter` — 10/hour provisioning, 5/15min auto-login, 5/hour free report
- **V2 rate limiting**: route→tier policy (`class-hdlv2-rate-limit-policy.php`) wired into REST pre-dispatch; client-side awareness module (`hdlv2-rate-limit.js`) reads `/rate-limit/status` to surface limits in UI
- **V2 idempotency**: client-supplied keys (Stripe pattern) on AI-burn endpoints to prevent duplicate Claude/Deepgram charges on retry. `class-hdlv2-idempotency.php` normalises `WP_Error` → `WP_REST_Response`.
- **Token hashing**: HMAC-SHA256 for magic link tokens (raw token only in email URL); `?invite=TOKEN` matches `/^[a-f0-9]{64}$/` regex before lookup
- **Input validation**: Tier whitelist, session ID regex, practitioner pref normalization, source whitelist
- **CSP**: Configured in `netlify.toml` — allows Stripe, Google Analytics, jsdelivr, cdnjs (and `cdn.jsdelivr.net` for Transformers.js Whisper model)
- **Session auth**: Session-only cookies on magic link login (no persistent tokens)
- **Response redaction**: No `user_id` or `new_user` in provisioning API responses
- **Pre-launch audit**: `.planning/SCALE-AND-SECURITY-PLAN-2026-04.md` — 10-point security checklist for V2 go-live

## Change Log

The change log is `docs/CLAUDE-CHANGELOG.md`, a local file git ignores (`docs/` in `.gitignore`), so it is not in this public repository and not in worktrees: it lives in the start folder, `/Volumes/Media/hdl.com update/healthdatalab-com/docs/`. The entries this file carried until 2026-12-04 are in its last section, word for word.
The newest state (what is on LIVE and on STBY, where work stopped) is the header of the vault's `MEMORY.md`, not this file.
Read the change log only when you need why a change was made; for what changed and when, prefer `git log` / `git blame`.
