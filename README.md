# ScaleOS

A private daily board for a media buyer with many ad accounts. It puts every account in one lane (now, today, wait, scale, project, leave) and ranks them by money at risk per day.

- `docs/` the page, served by GitHub Pages. It holds no data: everything loads after sign-in.
- `supabase/migrations/` tables, row level security, live updates and the 5-minute schedule.
- `supabase/functions/radar-sync/` reads Meta Ads and Shopify (read-only), applies the rules in `engine.js`, saves the result.
- Account names, targets and keys are not in this repository.

- `supabase/functions/scale-detail/` reads campaigns, ad sets, ads, landing page views and the change log from Meta (read-only).
- Page code: `docs/core.js` data and numbers, `docs/views.js` the four screens, `docs/tests.js` the test log, `docs/app.js` routing and clicks. After a change to a page file, raise `?v=` in `index.html`, `app.js`, `views.js`, `calls.js` and `tests.js` together, so browsers do not mix old and new files.
- Test log: table `scale_tests`. The rule of a test is locked by a trigger once saved; `scale-detail` reads the result from the test's own campaign until its read date.
- Calls: `docs/calls.js` says scale, hold, investigate or stop for each budget, from cost and results only. Hook and hold rate explain an ad against the brand's own other ads. Table `scale_creatives` holds the creative tags.

Priority = daily spend × distance from target. Change a target on the page; change a rule in `engine.js`.
