# Authentication and cookies

## Session model

Supabase Auth owns identity, email/phone OTP, OAuth, PKCE, access tokens, refresh tokens, and session rotation. `src/proxy.ts` enforces the internal API same-origin gate, then `src/lib/supabase/proxy.ts` refreshes Supabase cookies and calls `getClaims()` inside a fail-open proxy catch so a public page can render when Auth is unavailable. Protected handlers independently call `readSession()` and require their own auth/role checks.

`readSession()` uses Supabase-verified JWT claims, validates the subject/email shape, derives recent login from `amr`, and checks the MongoDB account-deletion tombstone when the store is configured. Admin and advisor access comes from the JWT email compared with MongoDB `staffAccess`; browser role flags and `user_metadata` do not grant access. Admin/advisor store failures deny access.

OAuth callback exchanges the code through Supabase SSR and passes `next` through `safeNextUrl`, which only accepts a same-origin path. Failure redirects to a generic `/?auth=error`. Authenticated routes must keep resource ownership checks after session authentication.

## Cookie policy

`src/lib/supabase/cookie-options.ts` sets:

| Attribute | Policy |
| --- | --- |
| `Secure` | `true` in production; `false` for credential-free HTTP loopback tests/development |
| `SameSite` | `Lax`, supporting top-level OAuth callback navigation |
| `Path` | `/` |
| `Domain` | Not set, so cookies remain host-only |
| `HttpOnly` | Not set; the browser Supabase client reads the session cookie to refresh it |
| Expiration | Supabase SSR default currently supplies a 400-day `maxAge`; the app does not override it |

The browser, server, and proxy clients share these attributes. Supabase SSR retains chunked-cookie reads, writes, and cleanup. Do not add `HttpOnly` without redesigning browser session refresh. Logout and account deletion remain Supabase-managed flows.

## Verified scope and remaining work

Unit tests cover cookie options, OAuth redirect validation, recent-login decisions, and provider intent. Playwright covers sign-in and protected-workspace behavior with fixtures. This local review did not exercise hosted Supabase, token refresh races across tabs, provider redirects, or remote logout. Proxy and protected route handlers both call `getClaims()`; no request-scoped optimization is applied because route-handler caching semantics and remote behavior were not measured. Multiple-tab and hosted session invalidation remain external verification items.
