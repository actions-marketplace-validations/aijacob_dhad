---
description: Check an Arabic or bilingual page (URL or file) and list what to fix
argument-hint: <url or file> [--pair]
---

Use the dhad skill to check $ARGUMENTS.

Run the detector first:

```bash
node "${CLAUDE_PLUGIN_ROOT}/bin/dhad.js" $ARGUMENTS --format json
```

Then do the judgment pass on the Arabic copy from the skill's playbook, and report the score, the three fixes that matter most, and the rest grouped by severity with exact code or copy fixes. Offer to apply the safe fixes with `dhad fix` and the CSS conversion with `dhad logical`.
