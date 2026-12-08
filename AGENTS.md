# Repository Guidelines

## Project Structure & Module Organization

DevDash shows GitLab review requests, merge requests, and todos alongside Jira tasks in English and Persian.

- `devdash-extension/` contains the Manifest V3 extension. `background.js` opens the dashboard, `dashboard.html` and `dashboard.js` render it, and `options.html` and `options.js` manage settings. `common.js` holds shared configuration, translations, and API calls. `style.css` styles the extension pages.
- `local-run/` contains the Node server (`server.js`), the standalone dashboard (`index.html`), and the example configuration. Both versions bundle Vazirmatn under `fonts/`.

## Build, Test, and Development Commands

Both versions run directly from source without a build or dependency install.

- **Extension** — Open Chrome or Edge's extensions page, enable Developer mode, and load `devdash-extension/` unpacked. In Settings, configure GitLab and Jira, grant access to their hosts, and use **Test** to check the connections. Reload the extension after edits.
- **Local app** — With Node 18+, run `cd local-run`, copy `config.example.json` to `config.json`, and fill in the service URLs and credentials. Run `node server.js` and open `http://localhost:8787`. Keep real tokens in the ignored local config or extension settings.

## Coding Style & Naming Conventions

Use plain JavaScript, HTML, and CSS. Follow the surrounding style, with two-space indentation for JavaScript blocks and camelCase for new functions and variables. Keep shared dashboard changes in sync across both versions. Update both English and Persian strings when changing labels, and check right-to-left layout. The repository has no configured linter or formatter.

## Testing Guidelines

The repository has no automated test suite or coverage threshold. Run `node --check local-run/server.js` from the root, and use `node --check` on any edited extension scripts. Smoke-test affected flows in both versions, including refresh, query results, and language switching. Use test GitLab or Jira items when checking actions that change data.

## Extension Versioning & Release Notes

Every fix and feature must update the extension version and its release notes in the same change.

- Bump `version` in `devdash-extension/manifest.json`. Increment the patch version for fixes, the minor version for backward-compatible features, and the major version for breaking changes.
- In `README.md`, add a short user-facing description under the matching version heading in **Release Notes**. Keep the newest version first, and make sure its heading matches the manifest version exactly.

## Commit & Pull Request Guidelines

Follow the short, descriptive subjects in Git history, such as `Add README`. In pull requests, summarize the behavior change and the checks you ran, link any related issue, and include screenshots for visible changes.
