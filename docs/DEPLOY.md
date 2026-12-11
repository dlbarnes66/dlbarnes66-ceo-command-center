# Deploying to Vercel

These steps take the app from your Mac to a live URL. Budget about an hour. Most of that time is creating production keys in Clerk and Stripe.

The examples use `command.vcgnow.com`. Substitute whatever domain you choose.

## 1. Import the repo

1. Go to vercel.com → **Add New → Project** and import `dlbarnes66/dlbarnes66-ceo-command-center`.
2. Leave the framework (Next.js) and the build settings at their defaults.
3. Don't deploy yet. Add the environment variables first (step 5).

## 2. Database

Keep the Supabase project you're already using. Before the first deploy, run all migrations from your Mac against it:

```bash
git pull
npm run db:migrate
```

`DATABASE_URL` on Vercel is the same shared-pooler string you have in `.env.local` (port 6543, host ending in `pooler.supabase.com`).

## 3. Clerk production instance

Development keys (`pk_test_` / `sk_test_`) don't work on a real domain.

1. In the Clerk dashboard, switch your app to **Production** using the toggle at the top. Clerk creates the production instance and asks for your domain (for example `command.vcgnow.com`).
2. Add the DNS records Clerk lists at your DNS provider (Hostinger for vcgnow.com). Wait until Clerk shows them as verified.
3. In the **production** instance:
   - Turn on **Organizations**, turn **off** personal accounts, and allow users to create organizations. These are the same settings you used in development.
   - Copy the **production** keys (`pk_live_…`, `sk_live_…`).
4. Optional: under **SSO connections**, add Google with your own OAuth credentials. Production can't use Clerk's shared development credentials.

## 4. Stripe live mode

1. In Stripe, switch from the sandbox to **live mode**. Recreate the three products and prices (Starter, Professional, Executive) there. Sandbox price IDs don't exist in live mode.
2. Go to **Developers → API keys** and copy the live **Secret key** (`sk_live_…`).
3. Go to **Developers → Webhooks → Add endpoint** (in some layouts: **Workbench → Event destinations**):
   - URL: `https://command.vcgnow.com/api/stripe/webhook`
   - Events: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`
   - Open the endpoint and **Reveal** the signing secret (`whsec_…`). This is a different secret from the one the Stripe CLI gave you.
4. Go to **Settings → Billing → Customer portal** and activate it in live mode.

## 5. Environment variables in Vercel

Go to Project → **Settings → Environment Variables** and add these for **Production**:

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_APP_URL` | `https://command.vcgnow.com` |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `pk_live_…` |
| `CLERK_SECRET_KEY` | `sk_live_…` |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` | `/sign-in` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | `/sign-up` |
| `DATABASE_URL` | shared pooler string |
| `CREDENTIALS_ENCRYPTION_KEY` | **the same value as in `.env.local`**. If it changes, every saved Stripe and app connection has to be re-entered. |
| `STRIPE_SECRET_KEY` | `sk_live_…` |
| `STRIPE_WEBHOOK_SECRET` | live endpoint's `whsec_…` |
| `STRIPE_PRICE_STARTER` / `_PROFESSIONAL` / `_EXECUTIVE` | live `price_…` IDs |
| `ANTHROPIC_API_KEY` | your key |
| `ANTHROPIC_MODEL` | `claude-sonnet-5-5` |
| `RESEND_API_KEY` | same Resend key as FundOS, or a new one |
| `MAIL_FROM` | `CEO Command Center <reports@vcgnow.com>` (domain must be verified in Resend) |
| `CRON_SECRET` | long random string (`openssl rand -hex 32`) |

## 6. Domain and first deploy

1. Go to Project → **Settings → Domains** and add `command.vcgnow.com`. Add the CNAME Vercel shows at your DNS provider.
2. Go to **Deployments** and run **Redeploy** (or push any commit) so the build picks up the variables.
3. Open the site, sign up and create your workspace. Production starts with no users, so this is a fresh account.

## 7. Check it works

- **Billing:** choose a plan and pay with a real card (you can refund yourself in Stripe). Then check that **Developers → Webhooks → your endpoint** shows `200` responses.
- **Cron:** the daily job is listed under Project → **Settings → Cron Jobs**. It runs at 10:00 UTC (5–6am Eastern) and sends the weekly email on Mondays. To run it now:
  ```bash
  curl -H "Authorization: Bearer YOUR_CRON_SECRET" "https://command.vcgnow.com/api/cron/sync?weekly=1"
  ```
- **Email:** open **Email** in the app sidebar and click **Send me this week's report now**.

## Notes

- **Plan limits:** on Vercel's Hobby plan, cron runs at most once a day, which is all this app needs. A business you charge customers for should run on Pro anyway. Hobby is for non-commercial use.
- **Connections:** connections you made locally are stored in the same database. They keep working in production only if `CREDENTIALS_ENCRYPTION_KEY` matches.
