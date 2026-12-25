# Sign in to Jaunty

Sign in with Google or Discord to keep trips in an account. Use the same
provider and identity on every device. Google and Discord create separate
accounts even when the same person owns both. The sign-in buttons appear
only on the configured HTTPS address, one for each configured provider.

## Choose how to store your trips

Before saving trips to a new account, choose one of two modes. The choice
applies to the whole account. There is no switch between modes. Accounts
with trips already saved in readable form use Standard. You can also sign
out and keep a guest log in this browser.

- **Standard** opens on any device after sign-in. Jaunty and operators
  with database access can read the trips, including booking references,
  notes, original records, corrections and source filenames. You can
  share selected entries through a public link and calendar feed.
- **Private** encrypts those records in this browser. Save the generated
  64-character recovery key in your password manager and confirm it before
  relying on this account. You need the key again after a reload or on a
  new device. Google, Discord and Jaunty cannot recover the key. Losing
  it can mean losing your trips. Private accounts cannot publish links.

Keep passport numbers and sensitive documents out of either log. A
download of your unlocked trips is readable. Protect it separately.

## What Jaunty keeps

- Google supplies an account identifier, name and, if verified, an email
  address. Discord supplies an identifier and username. Jaunty requests
  no mailbox, Discord server or message access. It discards the provider
  tokens after sign-in.
- In both modes Jaunty knows your identity and storage choice. The service
  can observe request times and sizes. [D1 encryption](https://developers.cloudflare.com/d1/reference/data-security/)
  protects storage and network traffic. It still allows authorized queries.
- For Private, the browser keeps the recovery key in memory. It uses Web
  Crypto to derive separate encryption and write credentials for this
  account. Only the encrypted log, mode, revision and write credential go
  to the Worker. The database stores a hash of the write credential.
  Signing in alone cannot unlock the trips. It still permits deleting
  the account. This protection relies on a trustworthy browser and site
  code. Someone controlling the page or device could read unlocked trips.
- The browser holds a secure, HTTP-only session cookie. The database holds
  a hash of that value. Each sign-in lasts up to 30 days. Sign out on a
  shared device, or sign out everywhere to revoke the other sessions too.
  An unfinished login expires after ten minutes. Expired rows are cleaned
  up during later sign-ins. Removing one provider prevents new sign-ins
  with it. Existing sessions still work while another provider remains
  configured. Disabling every provider suspends access without revoking
  the sessions.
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

2. Review all pending SQL, including `0002_accounts.sql`,
   `0003_logs.sql` and `0004_log_modes.sql`. Stop on any unexpected
   binding or migration. With approval to change D1 and publish, run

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

4. In a clean browser profile, choose Standard after signing in. Add a
   fictional trip and wait for it to save. Use the same provider account in a
   second profile and check the trip loads. Edit in both profiles and
   verify a stale save
   cannot overwrite the newer trip. Try a different provider and verify
   it opens a separate account. Test sign-out everywhere, download and
   account deletion with disposable test accounts. Verify both shared
   links stop working after deletion. Test a canceled sign-in too.
5. In a separate test account choose Private. Save and confirm the key,
   add a fictional trip and reload. Verify the account is locked, a wrong
   key leaves it locked and the right key restores the exact trip. Try a
   second device. Verify sharing is unavailable. Delete the test account.
6. Check that the other hostname offers no sign-in. Record the build,
   browser, date and outcomes only. After the provider and privacy checks,
   use **Google Auth Platform → Audience → Publish app** for public access.
   Google testing status controls only Google. Configuring Discord can
   already allow public Discord sign-ins.
