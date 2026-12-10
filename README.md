# CTR Onboarding Hub

Onboarding app for the Capital Teaching Residency (KIPP DC), replacing Trainual for the 2028 cohort.
Residents pick their name, set a 4-digit PIN, and work through three phases: welcome action items,
five prework modules, and HR/summer prep. The CTR team sees everyone's progress at `/admin`.

- **Stack:** Next.js (App Router) + TypeScript + Tailwind, hosted on Vercel; Postgres on Supabase.
- **The browser never talks to the database.** Every read and write goes through the Next.js server,
  which identifies the resident from a signed cookie (never from an id sent by the browser).
- **Content** (module text, quiz questions and answer keys, the Mentor Match survey) starts from the files in
  [`/content`](content). Admins can edit module wording, quizzes, activities, videos, and audio in **Admin → Module content**;
  those edits are stored in the database on top of the files. **Links, due dates, the roster, and groups** live in the database too.

## Environment variables

| Name | What it is |
| --- | --- |
| `DATABASE_URL` or `POSTGRES_URL` | Supabase Postgres connection string. `POSTGRES_URL` is set for you by Vercel's Supabase integration; if you set it yourself, use the **Transaction pooler** string (port 6543). |
| `SEED_SAMPLE_RESIDENTS` | Optional. `true` adds the 10 fake "Sample" residents on deploy, for testing. Remove before launch. |
| `ADMIN_PASSCODE` | The shared CTR team passcode for `/admin`. Changing it signs every admin out. |
| `SESSION_SECRET` | Long random string that signs sign-in cookies. Generate with `openssl rand -hex 32`. |
| `PIN_ENCRYPTION_KEY` | Long random string that encrypts resident PINs at rest. Generate with `openssl rand -hex 32`. **Never change it** after residents set PINs, or their PINs can't be read (they'd need resets). |
| `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` | Used only for audio uploads (Supabase Storage). Set for you by Vercel's Supabase integration; if you set them yourself, they're in Supabase → Project Settings → API. Without them, admins can still paste audio links. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Optional. Lets the cohort board email residents about new questions. Gmail/Google Workspace: `smtp.gmail.com`, port `465`, and an **app password** (Google Account → Security → 2-Step Verification → App passwords). `EMAIL_FROM` is optional, e.g. `CTR Team <ctr@school.org>`. |
| `APP_TIME_ZONE` | Optional. Defaults to `America/New_York`; used for "today" in due dates. |

Copy `.env.example` to `.env.local` for local development.

## Deploy (first time, no command line needed)

1. **Vercel:** sign in at vercel.com with GitHub, choose **Add New → Project**, and import `kippdc-ctr/onboarding`. Leave the build settings as they are.
2. **Database:** in the new Vercel project, open **Storage → Create / Connect Database → Supabase** (free plan) and connect it to the project.
   This creates the Supabase project and adds its connection string (`POSTGRES_URL`) for you.
3. **Environment variables** (Vercel project → Settings → Environment Variables), for Production and Preview:
   `ADMIN_PASSCODE`, `SESSION_SECRET`, `PIN_ENCRYPTION_KEY` (see the table above), and for a test run `SEED_SAMPLE_RESIDENTS` = `true`.
4. **Redeploy** (Deployments → ⋯ → Redeploy). Every build creates or updates the tables and seeds groups, modules, phase items, and settings
   automatically (`npm run vercel-build`); it never overwrites anything already edited in `/admin`.
5. Open the site. Pick any "Sample" name to try the resident side; open `/admin` with the passcode for the admin side.
6. **Before real launch:** delete `SEED_SAMPLE_RESIDENTS`, then Admin → Data → **Delete sample data**, and work through **Content flags**.

Every push to a branch also gets its own preview link from Vercel (shown on the GitHub branch and in the Vercel dashboard).

To use a Supabase project you created yourself instead, set `DATABASE_URL` to its **Transaction pooler** connection string (port 6543).
You can also run the database steps by hand: `npm run db:migrate`, `npm run db:seed`, `npm run db:seed-samples`.

## Hosting on Render (instead of Vercel)

`render.yaml` sets everything up. The database stays on Supabase.

1. Render → **New → Blueprint** → choose `kippdc-ctr/onboarding` (branch `claude/app-creation-spec-v8iknw`).
2. Render asks for six values. Copy them from Vercel (project → Settings → Environment Variables) or Supabase:
   - `DATABASE_URL`: Vercel's `POSTGRES_URL`, or Supabase → Connect → **Transaction pooler** string (port 6543).
   - `ADMIN_PASSCODE`, `SESSION_SECRET`: same as Vercel (or new values).
   - `PIN_ENCRYPTION_KEY`: **exactly** the Vercel value, or saved PINs can't be read (residents would need PIN resets).
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`: Supabase → Project Settings → API (needed for audio and photo uploads).
3. Click **Apply**. The first build creates/updates the tables, then the site is live at `https://ctr-onboarding-hub.onrender.com` (or similar).
4. Open `/setup-check` on the new address. Then sign in to `/admin` and spot-check a module.
5. Every push to the branch redeploys automatically. Custom domain: Render service → Settings → Custom Domains.

On Render the app pings the database twice a day (`instrumentation.ts`) so a free Supabase project doesn't pause.
Keep the Supabase database connected in Vercel until you've moved it to your own Supabase account; removing the
Vercel integration can delete the database.

## Troubleshooting

- **Open `/setup-check`** on your site. It lists any missing settings (names only, never values), tests the database
  connection, and explains the problem in plain language.
- **"Setup isn't finished" page:** add the settings it names in Vercel → Settings → Environment Variables, then **Redeploy**.
  New or changed settings only take effect after a redeploy.
- **Server logs:** Vercel → your project → **Logs**. Search for the error reference shown on the error page.
- **Supabase paused:** free Supabase projects pause after a week with no database activity. Restore the project in the Supabase dashboard
  (Vercel → Storage → your database → Open in Supabase → Restore). A daily Vercel cron job (`vercel.json` → `/api/keepalive`)
  runs a tiny query to keep the project awake.

## Everyday admin tasks

- **Add residents:** Admin → Roster → "Add one resident", or "Add many" and paste lines like `First, Last, Grade band[, Group, School]`.
  New residents immediately get all three phases with their group's dates. Two residents with the same name get a label (school or last initial) so the picker can tell them apart.
- **Locked out / forgot PIN:** Admin → Roster (or the resident's page) shows the PIN (click to reveal), a Locked badge, and Unlock / Reset PIN buttons.
  Reset clears the PIN; the resident creates a new one at their next sign-in.
- **Verify items:** on the Completion grid, click a "✓ Verify?" cell to mark it Verified (click again to clear). The resident page has the same controls, plus Module 2's checklist.
- **Praxis statuses:** Admin → Praxis upload. CSV columns `First, Last, Stage, Math, Reading, Writing`. You get a preview and a list of unmatched rows before saving.
- **Due dates and links:** Admin → Settings. Group welcome-email dates and per-group overrides: Admin → Groups.
- **Prework Update email:** Admin → Completion → "Prework status export" (filter by group first). Columns match last year's merge fields.
- **Mentor Match responses:** Admin → Mentor Match (filter, view, edit, reopen, CSV export). Admin only: includes identity preferences.

## Cohort board

Admin → **Cohort board**: turn the board on or off, set the welcome message, and pose questions. Residents answer each question
once (and can edit or delete their answer) and reply to each other. Turning the board off hides it from residents but keeps every post.
- **Email alerts:** tick "Email residents" when posting a question (needs the `SMTP_*` settings above). It goes to every active,
  non-sample resident with an email on the Roster, by Bcc. Residents can turn these emails off at the top of the board.
- **Moderation:** hide or delete any post or reply; post or reply as "CTR Team"; close a question to new answers.

## Editing module content

**In the app (Admin → Module content).** For each module you can edit:
- the module card (title, description, minutes, learning objectives)
- every section title, paragraph, list, callout, quote, and table
- quiz questions, choices, explanations, and **which answer is correct**
- reflection prompts, checklist labels, and link labels and URLs
- the matching activities (options and cards; add or remove cards) and the scenario practice
- **video:** paste a YouTube, Vimeo, or Google Drive link on any video block, or add a video to the top of any section. These play inside the page.
- **audio:** upload an mp3/m4a/wav (up to 50 MB) or paste an audio link for any section, with an optional transcript
- **read-aloud recordings:** press **🎙 Record** under any paragraph, list, callout, quote, or activity (or for a whole section), listen back, and save.
  Residents see a small "🎧 Listen" player above that piece. You can also upload a file instead. The browser asks for microphone access the first time.
- **order:** **⇅ Move content around** (top of each module's editor) moves sections up and down, moves pieces within a section, and sends a piece to
  another section. Edits and recordings travel with the piece. "Reset to original order" undoes it.

Changes go live as soon as you save. Each edited item shows **Edited** and a **Reset to original** button.
"Preview as a resident" opens the module exactly as residents see it, with answers turned off.
Changing a correct answer affects new answers only; answers already given keep their score.

Videos are not uploaded into the app: host them on YouTube or Vimeo (as Unlisted) or Google Drive ("Anyone with the link"),
because the free hosting plans have monthly bandwidth limits that ~70 residents watching videos could exceed.
Audio files go to Supabase Storage in a public bucket named `media` with unguessable file names.

**By request (Claude Code).** Adding or removing sections or questions, reordering quiz questions, and editing the About You survey,
are done in the files: `content/modules/*.json` and `content/forms/mentor-match.json`.
- Keep every `id` / `promptId` / `activityId` the same so saved answers stay attached. Add new ids for new questions.
- Admin edits are tied to those ids (and, for paragraphs and lists, to their position in the file). If a file change moves
  or rewrites something that was also edited or recorded in the app, the editor flags it for review instead of guessing.
  A custom order from "Move content around" keeps working; anything new in the file appears at the end of its section.
- Blocks marked `"sample": true` show a "sample, replace" or "CTR to confirm" tag to residents until replaced.

## Next year's cohort

1. Admin → Data → **Download full backup (JSON)**, plus any CSVs you want.
2. Admin → Data → **Delete a cohort** (type `DELETE 2028` to confirm).
3. Admin → Settings: update module due dates, Praxis dates, and Phase 3 dates. Admin → Groups: new welcome-email dates.
4. Add the new roster. New residents use the cohort year of existing residents (2028 by default); to change the default, edit `cohortYear()` in `app/actions/admin.ts`.

## Cost and hosting notes

- Vercel Hobby and Supabase Free cover ~70 users at $0. Supabase Pro ($25/month) adds daily backups.
- Supabase free projects **pause after a week with no traffic**. During onboarding there is steady traffic; for quiet months either upgrade or set up a simple weekly visit to the site.

## Privacy notes

- Sign-in is name + 4-digit PIN, locked after 5 wrong tries. Admins can read PINs by design (for lockout support), so share the admin passcode only with the CTR team.
- The app does **not** collect background checks, HR documents, or Praxis documents; it only links to the existing systems.
- Reflections, quiz answers, and survey responses are visible to admins only. Residents are told this on the landing page, module pages, and the survey.

## Local development

```bash
cp .env.example .env.local      # point DATABASE_URL at a local Postgres
npm install
npm run db:migrate && npm run db:seed && npm run db:seed-samples
npm run dev                     # http://localhost:3000 (admin at /admin)
npm run typecheck
```
