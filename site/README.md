# getcatalog.app

Astro landing page for Catalog. Deployed to GitHub Pages on push to `main`
(see `.github/workflows/deploy-site.yml`).

## Local

```bash
cd site
npm ci
npm run dev      # local preview
npm run build    # static output in dist/
npm test         # install, FAQ and star-count tests
```

## One-time setup

1. **Pages source:** repo Settings → Pages → Build and deployment → Source = **GitHub Actions**.
2. **Custom domain:** the `CNAME` file (`site/public/CNAME`) sets `getcatalog.app`.
   At Spaceship DNS add the apex A-records and the `www` CNAME:
   - `A  @  185.199.108.153`
   - `A  @  185.199.109.153`
   - `A  @  185.199.110.153`
   - `A  @  185.199.111.153`
   - `CNAME  www  <user-or-org>.github.io.`
   Then in repo Settings → Pages, set the custom domain to `getcatalog.app` and enable "Enforce HTTPS" once the cert issues.
3. **Analytics (optional but recommended):** create a Cloudflare Web Analytics site,
   copy its token, and add a repo **variable** `PUBLIC_CF_ANALYTICS_TOKEN` (Settings →
   Secrets and variables → Actions → Variables). The beacon is omitted when unset.
4. **Star count and installation.** Set the repository owner and name in `src/config.ts`.
   The build uses the workflow's `GITHUB_TOKEN` to fetch the star count.

## Offering a Mac download

The four installation links point to the source build instructions in the repository.
GitHub can return HTTP 200 for an empty releases page. Before changing the links
and the structured data to offer a download, verify that a signed Mac installer
is available to a signed-out visitor and opens on a clean Mac.

After approved publication, set the Pages repository variables PUBLIC_CATALOG_VERIFIED_DMG and CATALOG_DMG_SHA256 to the signed release asset and its digest. The Pages build independently downloads and verifies the exact asset before enabling the four download links. If verification fails or either value is missing, it builds the source-install version. Clear the variables and redeploy to return to source instructions.
