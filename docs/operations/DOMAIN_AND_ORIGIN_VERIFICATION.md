# Domain and origin verification

## Recorded snapshot (historical; NOT REVERIFIED)

The checks and DNS values below reproduce an earlier observation. No live DNS or provider verification was performed for this documentation update; do not use these values as current configuration.


| Check | Status | Evidence |
| --- | --- | --- |
| Cloudflare zone | VERIFIED | nitisara.in is active and authoritative on Cloudflare. |
| Apex and www destination | VERIFIED | Both are DNS-only CNAMEs to c5269b0f01d81eb1.vercel-dns-017.com, matching Vercel's recommended target. |
| Vercel domain mapping | VERIFIED | Apex and www are marked configured correctly. |
| TLS / canonical redirect | VERIFIED | Certificates validate; apex returns a 308 redirect to www. |
| Cloudflare HTTP proxy, CDN and WAF | FAILED | DNS-only mode sends app traffic directly to Vercel. Cloudflare is authoritative DNS only for this application path. |
| Origin restriction | FAILED | The stable Vercel alias is publicly reachable. |
| Forwarded client identity | NOT TESTED | No active Cloudflare proxy chain; do not trust forwarding headers until qualified. |
| Old Pages project | HISTORICAL / NOT REVERIFIED | The prior snapshot reported `nitisara-preview` present with a placeholder pages.dev hostname whose `/api/health` returned 404. Current project state was not rechecked. |

The recorded DNS snapshot was:

| Name | Type | Target | Proxy | TTL |
| --- | --- | --- | --- | --- |
| nitisara.in | CNAME | c5269b0f01d81eb1.vercel-dns-017.com | DNS only | Auto |
| www.nitisara.in | CNAME | c5269b0f01d81eb1.vercel-dns-017.com | DNS only | Auto |

The earlier report said MX, SPF, DKIM, DMARC, CAA and unrelated verification TXT records were preserved and described Cloudflare SSL settings. Those provider settings were not rechecked; current app TLS and DNS behavior are unverified.

Do not enable Cloudflare proxy blindly. First configure the currently supported Vercel/Cloudflare proxy integration and verify the actual client IP, host/origin restrictions, WAF behavior, rate-limit identity, custom-domain routes and direct Vercel alias. Keep nitisara-preview until Vercel app, database, auth, Redis/R2, PDF and critical workflows are qualified and rollback is exercised.

See [the final deployment report](FINAL_PRODUCTION_DEPLOYMENT.md) for route latency and the release decision.
