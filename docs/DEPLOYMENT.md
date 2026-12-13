# Deployment guide

## Supabase
1. Create a project and save the URL, anon/publishable key, and service-role key separately.
2. Run the SQL migration in the SQL Editor.
3. Configure Auth email verification, SMTP, password rules, and redirect URLs.
4. Test signup, verified login, profile creation, and RLS with two test users.

## Railway API
1. Connect the GitHub repository and create a service.
2. Set Root Directory to `/backend`.
3. Build: `npm install && npm run build`; Start: `npm start`.
4. Add `NODE_ENV=production`, `PORT` (Railway injects it), `APP_ORIGIN`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
5. Confirm `/healthz` and `/readyz` return expected results.

## Static frontend
Host the `public/` directory on a static host. Set `public/config.js` values before deployment. Configure Supabase allowed redirect URLs to the exact frontend origin.
