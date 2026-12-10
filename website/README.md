# PayPlan website

The official site: a landing page, `/privacy`, `/terms`, and `/delete-account` (Google Play needs a web link where people can ask for their account to be deleted without the app).

It is plain static HTML and CSS built by one Node script (`build.mjs`), with a single runtime dependency (`marked`, for the legal Markdown). There are no third-party requests, no cookies, no analytics and no inline scripts: every page carries a strict Content-Security-Policy. Animations are CSS plus one small script (`src/assets/main.js`) that reveals sections on scroll. With reduced motion turned on, or with JavaScript off, everything is shown without animation.

## Where things come from

| Content | Source |
|---|---|
| Colours (light and dark) | `design/tokens.json` |
| Privacy policy, terms | `docs/legal/privacy-policy.md`, `docs/legal/terms-and-conditions.md` |
| Contact email, operator name and address, grievance officer, court city, effective date, site URL, Play Store link | `website/site.config.json` |
| Landing, account deletion and 404 pages | `website/src/pages/*.html` (`{{variables}}` filled by the build) |

The legal pages use placeholders such as `[CONTACT_EMAIL]`. The build fills each one from `site.config.json`, so the details are set in one place. A value left as `null` shows as a highlighted `[PLACEHOLDER]` in a preview build.

## Commands

```bash
cd website
npm ci
npm test               # build tests (fixtures in test/fixtures)
npm run build          # preview build into dist/; warns about missing details
npm run preview        # build, then serve dist/ on http://localhost:4321
npm run build:release  # what the Website workflow runs; fails on any missing detail or legal page
```

## Publishing (GitHub Pages, free)

The repository is public, so GitHub Pages hosts the site at no cost. `.github/workflows/website.yml` builds and deploys on every push to `main` that touches the site, the legal pages or the tokens. It stays off until you switch it on:

1. Fill every `null` in `site.config.json`. Without a custom domain, `siteUrl` is `https://abdumanaam.github.io/Finance-Planning-Application-Ai-`.
2. Merge the legal pages into `docs/legal/`.
3. Settings → Pages → Build and deployment → Source: **GitHub Actions**.
4. Settings → Secrets and variables → Actions → Variables → New variable `WEBSITE_DEPLOY` = `true`.
5. Run the **Website** workflow from the Actions tab, or push to `main`.

A custom domain (for example a `.in` name, which costs money each year) can be added later under Settings → Pages. Change `siteUrl` at the same time. Choose the final address before the Play Store listing goes in, because the privacy policy URL is entered there and in the app.

When a legal page changes, bump its `version` and `effective_date`, as `docs/legal/README.md` explains.
