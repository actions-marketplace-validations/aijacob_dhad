# Releasing

1. Set the new version in `package.json`, `src/index.js` (`VERSION`), `.claude-plugin/plugin.json` and `.claude-plugin/marketplace.json`. A test checks they agree.
2. Update the `uses: aijacob/dhad@v…` lines in the README, docs and examples, and add a `CHANGELOG.md` entry.
3. `npm test && npm run lint`.
4. Commit, then publish a GitHub release with the tag `vX.Y.Z` and tick "Publish this Action to the GitHub Marketplace". The release workflow checks the versions against the tag and attaches `dhad-skill.zip`.
5. Optional: `npm publish` (package name `dhad-cli`).
6. Once, in the repository settings: upload `assets/social-preview.png` as the social preview image, and add the topics `arabic`, `rtl`, `i18n`, `hreflang`, `github-action` and `mcp`.
