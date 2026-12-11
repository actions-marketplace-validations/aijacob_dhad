# Examples

| File | Use it for |
|---|---|
| [dhad.config.json](dhad.config.json) | Project settings: pages to check, rules to skip or re-level, thresholds |
| [workflow-pull-request.yml](workflow-pull-request.yml) | Check the built Arabic pages on every pull request and keep the HTML report |
| [workflow-nightly-site.yml](workflow-nightly-site.yml) | Check the live Arabic site from its sitemap every night, findings in the Security tab |
| [pre-commit-config.yaml](pre-commit-config.yaml) | Run dhad and the logical-CSS check before each commit with [pre-commit](https://pre-commit.com) |

The pages in [../test/fixtures](../test/fixtures) are good inputs to try every command on: `broken-ar.html` has an example of most problems, `good-ar.html` and `good-en.html` score 100, and `drift-en.html` is an English page that has drifted from the Arabic one.
