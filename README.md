# Hattrick HQ

Hattrick's task manager, content calendar and creative-review tool.

- **Tasks**: assignee, role, priority, status, creative stage (a list you can tailor per client), deadline, delivery date, publish date, platform, content type, brief and caption (with caption history).
- **Task pop-up**: clicking a task in any list or calendar opens it over the page, like an Airtable expanded record. Press Esc or the back button to close it. Its link still opens as a full page.
- **Views**: My tasks, All tasks with filters (client, assignee, role, priority, status, deadline), a home dashboard, a calendar for each client, and a combined calendar across clients. You can toggle the calendars between publish, delivery and deadline dates, and drag a task to another day to reschedule it.
- **WFH and holidays**: mark public holidays and work-from-home days for the whole team on the combined calendar. Each role can be allowed to see or mark them; clients never see them.
- **Comments**: each task has internal comments and a separate **client board**, both with `@mentions`. Mentions create in-app notifications and send an email. People also get an email when a task is assigned to them.
- **Asset review**: upload images and videos with versions (v1, v2…). You can pin comments to a spot, draw on an image or frame, and leave **frame-accurate video comments** (step with ← →, timeline markers, jump to a comment's frame). Each asset can be approved or have changes requested.
- **Client portal**: clients sign in with an email link. They see only posts marked *Send to client*, with the creative, caption and publish date, plus the client board. They can approve a post or request changes, and add files and links to a post until it is scheduled.
- **Client files**: clients have a **Files** page for sending files, links and folders. They land in the *Client uploads* folder of that client's vault. Vault files and folders are team only until someone with *Send to client* shares them. Logins are never shown to clients.
- **Vault auto-filing**: when a client post is Scheduled or Published, the latest version of each deliverable is filed in that client's Files tab under *December 2026 > Name of task*. It follows the publish date, new versions and renames, and stays in the vault if the task is deleted.
- **Client view**: the team can see a client's portal exactly as the client does (dashboard, calendar, each post and its creative) from **👁 Client view** on a client page or a task. Internal comments and tasks not sent to the client stay hidden, and every button is switched off. **Copy client link** copies the portal link to send the client; they open it after signing in with their email, and land on that post.
- **Access control**: enforced in the database with Postgres row-level security. People only see the clients they're assigned to, and admins see everything. Clients never see internal comments, internal tasks or other clients' work. Only invited emails can sign in.

Stack: Next.js 16 (App Router), Supabase (Postgres, Auth, RLS), Cloudflare R2 for files, and Resend for email (optional). It's hosted on Vercel.

---

## Deploying to your domain (about 45 minutes, one-time)

You'll need free accounts on **Supabase**, **Vercel**, **Cloudflare** (for R2) and **Resend**, plus access to Hattrick's DNS.

### 1. Supabase (database and login)

1. Create a project at [supabase.com](https://supabase.com). Pick the region closest to the team (for India, choose **Mumbai**).
2. Open **SQL Editor** and run each file in [`supabase/migrations`](supabase/migrations) in order (`0001_init.sql`, then `0002…`, `0003…`, `0004_roles_permissions.sql`, `0005_task_fields.sql`, `0006_internal_tasks.sql`, `0007_client_fields.sql`, `0008_client_details.sql`, `0009_notification_settings_push.sql`, `0011_client_vault.sql`, `0012_profile_pictures.sql`, `0014_vault_folder_links.sql`, `0015_workspace_branding.sql`, `0016_reviews.sql`, `0017_document_deliverables.sql`, `0018_calendar_days.sql`, `0019_storage_cleanup.sql`, `0020_creative_stages.sql`, `0021_client_uploads.sql`, `0022_vault_auto_filing.sql`): paste its contents and click **Run**. Each is safe to run again, for example after an update or if an earlier run stopped partway.
3. In the SQL editor, invite yourself as the first admin (you'll get the Admin role when you first sign in):
   ```sql
   insert into public.invites (email, app_role) values ('you@hattrick.in', 'admin');
   ```
4. **Authentication → URL Configuration**
   - Site URL: `https://hq.yourdomain.com`
   - Redirect URLs: `https://hq.yourdomain.com/**`, plus your Vercel address (for example `https://your-project.vercel.app/**`) if you also sign in there
5. **Authentication → Sign In / Providers → Google**: turn it on.
   - In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), go to **Create credentials → OAuth client ID → Web application**.
   - Authorised redirect URI: the *Callback URL* that Supabase shows on the Google provider screen (`https://YOUR-PROJECT.supabase.co/auth/v1/callback`).
   - Paste the Client ID and Client Secret back into Supabase.
   - On Google's OAuth consent screen, choose **Internal** if Hattrick uses Google Workspace. Only your domain's accounts can then use Google sign-in.
6. **Authentication → Emails → SMTP Settings**: turn on custom SMTP so client sign-in links actually get delivered. Supabase's built-in mailer is only for testing. With Resend, use host `smtp.resend.com`, port `465`, username `resend`, and your Resend API key as the password.
7. From **Project Settings → API**, copy the Project URL and the anon/publishable key.

### 2. Cloudflare R2 (images, videos, PDFs and files)

1. In the Cloudflare dashboard, go to **R2 → Create bucket**, for example `hattrick-assets`, and keep it private.
2. Under **R2 → Manage API tokens → Create token**, choose *Object Read & Write* scoped to that bucket. Copy the Access Key ID, Secret Access Key and the S3 endpoint (`https://<account-id>.r2.cloudflarestorage.com`).
3. Open the bucket, go to **Settings → CORS policy** and add:
   ```json
   [
     {
       "AllowedOrigins": ["https://hq.yourdomain.com"],
       "AllowedMethods": ["GET", "PUT", "HEAD"],
       "AllowedHeaders": ["content-type"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
   If you also use the app on its `*.vercel.app` address, add that address to `AllowedOrigins` too, or uploads from there will fail. Write each origin exactly as it appears in the browser's address bar, with no slash at the end.

   For `S3_ENDPOINT`, use only `https://<account-id>.r2.cloudflarestorage.com` (the app also copes if the bucket name is left on the end). If an upload is blocked, the error under the uploader now says which of these settings is wrong.

Files upload straight from the browser to R2, so large videos don't pass through the server. They're served through short-lived signed links, and only to people who can see the task.

Deleting a task deletes its uploads too. Files left behind by tasks deleted before that was added can be found and removed by an admin in **Team & clients → Storage**, which lists them first. Don't use it if another copy of the app with a different database shares this bucket: it can't see that copy's tasks and would list their files as leftovers.

### 3. Resend (emails for @mentions and invites)

1. Add and verify your domain in [Resend](https://resend.com). This adds a few DNS records.
2. Create an API key. The same key is used for Supabase SMTP (step 1.6) and for the app.

### 3b. Push alerts (optional)

1. Run `npx web-push generate-vapid-keys` once.
2. Put the public key in `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, the private key in `VAPID_PRIVATE_KEY`, and a contact address such as `mailto:hq@yourdomain.com` in `VAPID_SUBJECT`. Never change the keys afterwards, or everyone has to turn push on again.
3. Each person turns push on per browser in **Settings**. On iPhone and iPad they first add the site to the Home Screen (Share → Add to Home Screen) and turn it on from there.

### 3c. Client logins (vault)

Each client page has a **Files** tab (a drive for that client) and a **Logins** tab. Passwords are encrypted before they are saved, with a key only Vercel knows:

1. Make a long random key, for example with `openssl rand -base64 32` (or any password generator, 32+ characters).
2. Put it in `VAULT_ENCRYPTION_KEY` in Vercel and keep a copy in your password manager. Never change or lose it: saved passwords can only be read with the same key.

### 4. Vercel (hosting)

1. At [vercel.com/new](https://vercel.com/new), import this GitHub repo.
2. Add the environment variables from [`.env.example`](.env.example) with your real values.
3. Click Deploy.
4. Go to **Settings → Domains**, add `hq.yourdomain.com` and create the CNAME record that Vercel shows at your DNS provider.

### 5. First sign-in

1. Open `https://hq.yourdomain.com` and choose **Team sign in with Google** using the email you invited in step 1.3.
2. Go to **Team & clients** and:
   - add your clients,
   - invite team members (Google sign-in) and pick which clients each one works on,
   - invite client contacts (email-link sign-in) and pick their company.
3. Mark a task **Send to client** to make it appear in that client's portal.

---

## Roles and access

| Who | Sees | Can do |
| --- | --- | --- |
| **Admin** | All clients | Everything, including managing people, clients and invites |
| **Manager** | Assigned clients | Create, edit and delete tasks; upload; comment |
| **Member** | Assigned clients | Create and edit tasks, upload, comment (can delete only their own tasks) |
| **Client** | Posts marked *Send to client* for their company | View the calendar, creative and caption; comment on the client board; approve or request changes |

The "Role" field (Designer, Copywriter, …) is a job role used for filtering. It doesn't affect access.

## Local development

```bash
npm install
npx supabase start          # local Postgres, Auth and email inbox (needs Docker)
cp .env.example .env.local  # fill in the values printed by `supabase start`
npm run dev
```

The local stack can also act as file storage. Create a bucket named `assets`, then set `S3_ENDPOINT=http://127.0.0.1:54321/storage/v1/s3`, `S3_FORCE_PATH_STYLE=true` and the S3 keys printed by `supabase start`. Local sign-in emails show up at http://127.0.0.1:54324.
