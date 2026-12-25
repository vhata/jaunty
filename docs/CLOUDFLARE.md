# Run Jaunty on Cloudflare Workers

Use the [development prerequisites](DEVELOPMENT.md) and run `npm ci`.
Start `npm run cloudflare` and open http://127.0.0.1:8787/.
This builds the site and runs Wrangler locally. Stop it before running
`npm run test:cloudflare`, which starts its own local instance and checks
the production bundle, browser policy, sample and missing paths in headless
Chrome. Set `PLAYWRIGHT_CHANNEL=chromium` for Playwright Chromium.

[Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/get-started/)
serves the contents of `dist/` at the site root. There is a single route.
Unmatched URLs return 404. The [header rules](https://developers.cloudflare.com/workers/static-assets/headers/)
in `public/_headers` allow bundled scripts and fonts, plus inline style
attributes for the footprint bars. Vite preview alone does not exercise
these rules.

Use a stable HTTPS origin from the first public release. Each protocol,
host and port has its own browser storage. Moving from a preview address
to a custom domain will leave existing logs on the preview origin.
Exporting confirmed flights alone will leave out the original evidence
and review decisions. Use fictional data for testing.

## Owner release checks

Choose the account, service name and public hostname before publishing.
Check for an existing Worker with that name before any deployment.
Run `npm run check`, `npm run e2e` and `npm run test:cloudflare`.
Review the output of `npx wrangler deploy --dry-run` locally.
Actual publication requires the owner's approval. After a release, check
the response headers on the public URL and repeat the Lisbon exercise
in a fresh browser profile.
