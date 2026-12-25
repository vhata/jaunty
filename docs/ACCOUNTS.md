# Sign in to Jaunty

Sign in with Google or Discord to keep trips in an account. Use the same
provider and identity on every device. Google and Discord create separate
accounts even when the same person owns both. The sign-in buttons appear
only on the configured HTTPS address, one for each configured provider.

## What Jaunty keeps

- Google supplies an account identifier, name and, if verified, an email
  address. Discord supplies an identifier and username. Jaunty requests
  no mailbox, Discord server or message access. It discards the provider
  tokens after sign-in.
- Signed-in trips are readable by the service and by operators with database
  access. They include booking references, notes, source labels, original
  records and corrections. Keep sensitive documents and passport numbers
  out of the log. [D1 encryption](https://developers.cloudflare.com/d1/reference/data-security/)
  protects storage and network traffic. It still allows authorized queries.
- The browser holds a secure, HTTP-only session cookie. The database holds
  a hash of that value. Each sign-in lasts up to 30 days. Sign out on a
  shared device, or sign out everywhere to revoke the other sessions too.
  An unfinished login expires after ten minutes. Expired rows are cleaned
  up during later sign-ins.
- Account deletion removes the live profile, linked identity, sessions,
  saved log and account share. A separate guest backup or guest share
  remains under its original access key. Recipients can keep downloaded
  copies. [Database recovery history](https://developers.cloudflare.com/d1/reference/time-travel/)
  can contain deleted records until the recovery window ends. After a
  restore, reconcile deletions, session revocations and revoked links
  before reopening access.

## Check the build locally

Run the [local checks](CLOUDFLARE.md#local-checks) from the reviewed revision.
The Node tests simulate both providers, including signed Google ID tokens.
The Worker tests use a separate entry point restricted to 127.0.0.1 and
fictional identities in a local smoke database. Neither requires real
credentials. Never publish the smoke entry point.

## Set up the public address

These steps are for the service owner. Cloudflare usage and remote database
changes can be billable. Check the plan, budget alerts, access controls,
retention policy and release approval before changing the live service.
Restrict access to production data and logs. Keep credentials, callback
URLs containing codes, cookies, share links and travel records out of logs
and support reports.

1. Choose a permanent address. This guide uses `https://jaunty.vhata.net`.
   If using another hostname, replace it throughout. Each hostname has
   its own guest storage. Keep the old address available while travelers
   move their logs using the existing encrypted backup and access key.
2. With `vhata.net` active in the same Cloudflare account, choose **Workers
   & Pages → jaunty → Settings → Domains & Routes → Add → Custom Domain**.
   Check that the hostname is unused. Enter `jaunty.vhata.net` and choose
   **Add Custom Domain**. Cloudflare sets up [DNS and TLS](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).
   Confirm the site opens over HTTPS before proceeding.

## Register Google

1. In [Google Cloud](https://console.cloud.google.com/), select or create a
   Jaunty project. Open **Google Auth Platform → Branding → Get Started**.
   Use **Jaunty** for the name, add a support address, choose **External**,
   enter a contact address, review the terms and choose **Create**.
2. Under **Audience → Test users**, add your test account. Keep the app
   in testing during verification. Under **Branding**, add `vhata.net` to
   authorized domains and `https://jaunty.vhata.net` for the homepage.
   Before opening registration, publish an accurate privacy policy,
   enter its URL and complete the requested domain and branding checks.
3. Under **Data Access**, select only `openid`, `userinfo.email` and
   `userinfo.profile`. See [consent settings](https://developers.google.com/workspace/guides/configure-oauth-consent).
4. Choose **Clients → Create client → Web application**. Name the client
   **Jaunty web**. Under **Authorized redirect URIs**, add exactly
   `https://jaunty.vhata.net/auth/google/callback`. Leave JavaScript
   origins blank. Choose **Create** and save the client ID and client
   secret in a password manager. See [Google web credentials](https://developers.google.com/workspace/guides/create-credentials).

## Register Discord

1. In [Discord Developer Portal](https://discord.com/developers/applications)
   choose **New Application**, enter **Jaunty**, review the terms and
   choose **Create**.
2. Under **OAuth2 → Redirects → Add Redirect**, enter exactly
   `https://jaunty.vhata.net/auth/discord/callback` and save. Leave
   **Public Client** off. Save the OAuth2 client ID and client secret in
   a password manager. Use **Reset Secret** on a new application if needed
   to obtain its first usable secret. Resetting a live secret invalidates it.
3. The Worker requests [identify](https://docs.discord.com/developers/topics/oauth2)
   during sign-in. No bot token or server installation is needed.

## Release the reviewed Worker

1. Follow the [account and database checks](CLOUDFLARE.md#owner-release-commands).
   Confirm the configured D1 ID belongs to Jaunty. Reuse the existing
   database. From the reviewed checkout run

   ```sh
   npm run build
   npx wrangler deploy --dry-run
   npx wrangler d1 migrations list DB --remote
   ```

2. Review all pending SQL, including `0002_accounts.sql` and
   `0003_logs.sql`. Stop on any unexpected binding or migration. With
   approval to change D1 and publish, run

   ```sh
   npx wrangler d1 migrations apply DB --remote
   npx wrangler deploy
   ```

3. For initial setup, run the following from that same checkout. Each
   [secret command](https://developers.cloudflare.com/workers/configuration/secrets/)
   immediately deploys a Worker version. Enter each value at the private
   prompt. Use the matching registration for each ID and secret. Set
   `AUTH_ORIGIN` last to `https://jaunty.vhata.net` without a trailing slash.
   Skip both credentials for a provider you are leaving disabled.

   ```sh
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   npx wrangler secret put DISCORD_CLIENT_ID
   npx wrangler secret put DISCORD_CLIENT_SECRET
   npx wrangler secret put AUTH_ORIGIN
   ```

4. In a clean browser profile, sign in, add a fictional trip and wait
   for it to save. Use the same provider account in a second profile and
   check the trip loads. Edit in both profiles and verify a stale save
   cannot overwrite the newer trip. Try a different provider and verify
   it opens a separate account. Test sign-out everywhere, download and
   account deletion with disposable test accounts. Verify both shared
   links stop working after deletion. Test a canceled sign-in too.
5. Check that the other hostname offers no sign-in. Record the build,
   browser, date and outcomes only. After the provider and privacy checks,
   use **Google Auth Platform → Audience → Publish app** for public access.
   Google testing status controls only Google. Configuring Discord can
   already allow public Discord sign-ins.
