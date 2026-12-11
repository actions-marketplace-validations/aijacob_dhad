# Security

## What dhad does

dhad reads HTML and CSS and prints findings. It does not submit forms, and it writes only the report, badge and baseline files you ask for and, with `dhad fix --write` and `dhad logical --write`, the files you name.

Page scripts run only with `--render`, in headless Chromium from your own Playwright install. dhad intercepts every request the page makes and, for a public page, blocks requests to private-network addresses (the rule below). Use `--render` on sites you are willing to run in a browser.

## Network

When you audit a URL, dhad fetches that page, its stylesheets (up to 15, 2 MB each) and its hreflang alternates (up to 8). These links come from the page, so a page could point them anywhere. When the page you audit is on the public internet, dhad refuses to fetch private and other non-public addresses (localhost, 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.0.0.0/24, 192.168.0.0/16, 198.18.0.0/15, multicast and reserved ranges; IPv6 loopback, link-local, unique-local and multicast; and IPv4 addresses written inside IPv6, such as `[::ffff:127.0.0.1]` and NAT64 `64:ff9b::/96`), checks every redirect hop the same way, and only follows `http` and `https`. When the page you audit is itself on a private address (a local dev server), links to private addresses are allowed.

Hostnames are resolved before fetching. This is a best-effort guard: a host that changes its DNS answer between the check and the request (DNS rebinding) is not covered, and where local DNS is unavailable (some proxied environments) only the hostname rules apply and the request goes through your proxy. In CI, run dhad on runners that do not hold secrets you would not expose to the pages you audit.

## Local files

Stylesheets linked from a local HTML file are read only from inside the file's folder, the folder given with `--root`, or the current directory. A page cannot make dhad read `../../secret.css`.

## MCP server

`dhad mcp` exposes the same checks as tools. `dhad_audit` and `dhad_pair` read any URL or local file path the client passes; `dhad_fix_html` and `dhad_logical_css` return results and never write files. Give the server to clients you trust with read access to the files it can see.

## Reports

The HTML report escapes all page content and contains no scripts. It loads its two fonts (Inter and IBM Plex Sans Arabic) from Google Fonts when opened, and falls back to system fonts offline.

## Reporting a vulnerability

Email aijacob@oldport.ae with the details. Please do not open a public issue for a security problem.
