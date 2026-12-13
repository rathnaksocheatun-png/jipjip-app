# Security checklist

- Never commit `.env`, service-role keys, access tokens, or payment credentials.
- Service-role key is server-only and bypasses RLS; use only inside trusted backend code.
- Verify every user token with Supabase Auth on the server; never trust user IDs supplied by the browser.
- Review every RLS policy with separate test accounts before launch. The starter schema is a baseline and must be threat-modelled before production.
- Add transactional RPCs for friend-request limits, friendship creation, membership changes, and moderation actions.
- Location is one-time/manual only; always enforce expiry and recipient checks server-side.
- Never log message bodies, access tokens, or precise coordinates.
- Use restricted Google Maps keys, quotas, HTTPS, and exact allowed origins.
- Configure rate limits at both API and database levels; add abuse reporting and moderation before public launch.
- Enable database backups and test restore procedures.
