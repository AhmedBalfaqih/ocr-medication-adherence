# OCR Medication Adherence

A web app that helps patients take their medicines on time. The patient adds each medicine by typing it in or by scanning its label with the camera, and the app reads the label in the browser. Nothing is saved until the patient checks the details and confirms them. Then the app keeps a smaller copy of the label photo with the medicine, in private storage that only that patient can see. The app reminds the patient when a dose is due and shows which doses were taken, missed or skipped. It does not diagnose or give medical advice.

The app is live at https://ocr-medication-adherence.vercel.app.

## Stack

- Next.js 16 (App Router) with React 19, in JavaScript
- Tailwind CSS 4 and shadcn/ui
- PostgreSQL on Supabase, through Prisma 7
- Supabase Storage, in a private bucket, for the label photos
- Tesseract.js 7 to read medicine labels in the browser
- Web Push, through the `web-push` package, for dose reminders
- Vitest for tests, ESLint and Prettier for code checks
- Node.js 26 and npm

## What you need

- Node.js 26 and npm.
- A Supabase project. The free plan is enough. The app connects through the session pooler (port 5432), whose URL is in the Connect panel of the Supabase dashboard. Development uses the `public` schema, and the tests use a separate `test` schema in the same project. The label photos go in a private Storage bucket of the same project, which you make in step 7.

## Setup

1. Copy the two example environment files:

   ```bash
   cp .env.example .env
   cp .env.test.example .env.test
   ```

2. Fill in both files. Each value has a short comment above it.
   - `DATABASE_URL` and `DIRECT_URL`: the session pooler URL. In `.env.test`, add `?schema=test` to the end of `DIRECT_URL`.
   - `SUPABASE_URL`: the project's address, `https://<Project ID>.supabase.co`. The Project ID is in the project's settings in the Supabase dashboard.
   - `SUPABASE_SECRET_KEY`: the secret key that starts with `sb_secret_`, from Project Settings, API Keys. It can do anything in the project, so it stays on the server: never put it in a `NEXT_PUBLIC_` variable. Use the same two Supabase values in `.env.test`.
   - `JWT_SECRET` and `CRON_SECRET`: long random strings, different in each file. `JWT_SECRET` signs the login, and `CRON_SECRET` lets only the scheduler start the reminder check. This command prints one:

     ```bash
     node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
     ```

   - `APP_ORIGIN`: `http://localhost:3000`.
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`: the reminder keys, filled in step 4.
   - `SEED_PATIENT_EMAIL`, `SEED_PATIENT_PASSWORD`, `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`: the logins for the two demo accounts. Use made up emails, such as `patient@example.com`, and passwords of 8 to 72 characters. These are fictional accounts, so never use a real person's details.

   Git ignores `.env` and `.env.test`. Never commit them.

3. Install the packages. This also generates the Prisma client, which reads `DIRECT_URL`, so step 2 comes first.

   ```bash
   npm install
   ```

   After the packages are in, the install also copies the label reader's files (the Tesseract.js worker, its engine files and the English language data) from `node_modules` into `public/tesseract`. It prints `OCR files copied`. The app serves these files itself, so a label scan never loads anything from another site. Git ignores `public/tesseract`, and every `npm install` makes it again. If a file is missing, the install stops with `Could not copy the OCR files` and the reason.

4. Make a key pair for the reminders, once for `.env` and once more for `.env.test`:

   ```bash
   npx web-push generate-vapid-keys --json
   ```

   It prints a `publicKey` and a `privateKey`. Put the public key in `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and the private key in `VAPID_PRIVATE_KEY`, and set `VAPID_SUBJECT` to `mailto:` followed by your own email address. The browser gets the public key, which is why its name starts with `NEXT_PUBLIC_`. The private key stays on the server, so keep it secret. Each place the app runs gets its own pair.

5. Create the tables in the development database, then generate the client:

   ```bash
   npx prisma@7 migrate dev
   npx prisma@7 generate
   ```

   The commands name `prisma@7` so they always run Prisma 7.

6. Create the two demo accounts in the development database:

   ```bash
   npm run db:seed
   ```

   It prints `Seeded 2 accounts`. Running it again adds no copies: it resets the two accounts' names and passwords and makes them active again. The seed checks the emails and passwords with the same rules as the register screen, and it never changes the role of an account that already exists. If a value breaks a rule, or one of the emails already belongs to an account with the other role, it stops and names the variable.

7. Create the bucket for the label photos. In the Supabase dashboard, open Storage and make a new bucket named `label-images`. Leave Public bucket off, limit the file size to 1 MB and allow only the type `image/jpeg`. The bucket stays private: only the server reads and writes it, with the secret key, and a patient sees a photo only through the app. Make the same bucket in every Supabase project the app uses, production included, and put that project's `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in the host's environment variables.

## Run

```bash
npm run dev
```

Then open http://localhost:3000. It takes you to the login screen.

The label scan needs the camera, and browsers allow the camera only on a secure page: `http://localhost` on the same computer, or an HTTPS address such as the deployed site. On any other plain `http` address the camera is not offered, and the scan screen lets you upload a photo or type the details instead.

Pressing Confirm and save on a scanned label needs the `label-images` bucket and the two Supabase values from the setup. Without them it shows "We could not save the label photo. Please try again." and saves nothing. Typed medicines do not need them.

Reminders by push need a secure page too, so turn them on under Profile on `http://localhost:3000` or on the deployed HTTPS site. A phone cannot reach your computer's localhost, so reminders on a phone need the deployed site.

The reminder check, `POST /api/cron/tick`, creates the reminders that are due, sends them and marks missed doses. On the deployed site, cron-job.org calls it every minute with `CRON_SECRET` in an `x-cron-secret` header. On your own computer nothing calls it, so while `npm run dev` is running, call it by hand once a dose time has passed:

```bash
node --env-file=.env -e "fetch('http://localhost:3000/api/cron/tick', { method: 'POST', headers: { 'x-cron-secret': process.env.CRON_SECRET } }).then(async (response) => console.log(response.status, await response.text()))"
```

It prints `204` once the check has run. A wrong or missing secret prints `401` and an error with the message `Wrong cron secret.`

To check the database connection:

```bash
npm run db:check
```

It prints `Database ok`, or the kind of error if the connection fails.

## Accounts

There are two kinds of account.

- **Patient.** Anyone can create a patient account on the register screen with a name, an email and a password of 8 to 72 characters. Creating it opens the login screen with "Your account is ready. Please log in.", and the patient then logs in with their email and password. A patient can view and update their profile (name, date of birth and health conditions) and can log out. Under Medicines, a patient adds their own medicines, each with a name, a dose, how often, a time and optional notes, and the medicine is saved with that first dose time. Scan a label adds a medicine too, from a camera photo or a saved photo of the box. The app reads the label in the browser and puts its details in the same form, under one line that asks the patient to check every field. It matches the name against a list of medicine names kept in the app, so a misread name, or a maker's brand on the box, gives way to the closest medicine name when one is close enough. Nothing goes to the server until the patient presses Confirm and save. That press sends the details, the text that was read and a smaller color copy of the photo. The server keeps the photo in a private bucket and shows it on the medicine's screen to that patient only. On a medicine's own screen, Edit changes its name, dose and notes, and Delete medicine removes it with its dose history and any label photo. The patient also adds, changes and deletes its dose times there: one or more times a day, every day or on chosen days, from a start date to an optional end date. Saving a dose time makes its next reminder at once. Under Profile, a patient turns on reminders for each device, and when a dose is due a notification shows the medicine name, the dose and the time. Profile also has Report a problem, where the patient picks one of three fixed choices and sends it without typing anything. The dashboard lists every dose that is due under Due now, with Taken, Skipped and Missed buttons, and a dose left unanswered until the next dose of the same time is logged as missed. Below that, a calendar shows seven days at a time, with the past, due and upcoming doses of the chosen day. Then a card called Your adherence shows how many doses were taken, missed and skipped, and the share of logged doses that were taken. Its Daily, Weekly and Monthly buttons switch it between today, the last 7 days and the last 30 days, and it opens on Daily. While the patient has no medicines, an Add a medicine button takes the place of the calendar and the card. Each patient sees only their own data.
- **Admin.** The admin account comes only from `npm run db:seed`, never from the register screen. The admin logs in on the same login screen. The admin screens deal with accounts and system events only, and never show a patient's medicines, schedules or dose logs. Under Accounts, the admin sees each account's name, email, role and status, and can suspend, activate or remove a patient account. Removing an account deletes its medicines, dose history and label photos for good. Under Events, the admin sees the 50 newest system events, such as failed logins, reminders that could not be sent and problems reported by patients, and marks each one as handled once it has been dealt with.

The seed makes one of each: "Demo Patient" and "Site Admin". Use them for demos and screenshots. A login lasts seven days, or until you log out.

## Test

```bash
npm test
```

The tests read `.env.test` and run against the `test` schema only, so they never touch the development data. Before the tests run, the setup applies the migrations, empties the test tables and creates the two demo accounts from the `SEED_` values in `.env.test`. The tests replace every call to the photo storage, so they never upload, read or remove a real photo.

## Other scripts

- `npm run lint` checks the code with ESLint.
- `npm run format` formats the code with Prettier.
- `npm run build` builds the app for production, then applies any new migrations to the database in `.env`. A failed build applies none.
- `npm start` runs the production build.
- `npm run names -- <file>` rebuilds `public/medicine-names.json`, the list of medicine names the scan matches against. First download "Article 57 product data" (Excel) from the European Medicines Agency's page [Public data from Article 57 database](https://www.ema.europa.eu/en/human-regulatory-overview/post-authorisation/data-medicines-iso-idmp-standards-post-authorisation/public-data-article-57-database), and give its path. The script also reads the RxNorm names from the free [RxNav](https://lhncbc.nlm.nih.gov/RxNav/) service.

## Medicine names

The list in `public/medicine-names.json` joins [RxNorm](https://www.nlm.nih.gov/research/umls/rxnorm/index.html), from the U.S. National Library of Medicine, and the Article 57 product data of the European Medicines Agency. Source: EMA. Only the names are kept. The list is used to read medicine names from a label and gives no medical advice.

## Documents

- `docs/design-changes.md` lists where the system differs from the Part A design, and why.
- `docs/test-log.md` holds the system test cases and their results.
