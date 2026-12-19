# Problem reports → Google Drive

`Code.gs` is a Google Apps Script that lives in a Google Sheet in your Drive. Every 15 minutes it reads
new reports from Firestore's `feedback` collection and adds one row per report to the sheet: when,
message, page, name and user id, device, connection, recent errors and steps. If a report has a
screenshot, it saves the image in a Drive folder called **AllayDay problem report screenshots** and links
it in the row. It only reads Firestore; reports stay there as the original.

No server and no Firebase billing plan are needed. It needs one read-only service account.

## Set up (about 10 minutes, once)

### 1. Create a read-only service account

1. Open https://console.cloud.google.com/iam-admin/serviceaccounts?project=hard-75-socials
2. **Create service account**. Name: `feedback-reader`. **Create and continue**.
3. Role: **Cloud Datastore Viewer** (`roles/datastore.viewer`). **Continue**, then **Done**.
4. Open `feedback-reader` → **Keys** → **Add key** → **Create new key** → **JSON** → **Create**.
   A `.json` file downloads. Keep it private and delete it from Downloads after step 3 below.

### 2. Make the sheet and paste the script

1. In Google Drive: **New → Google Sheets**. Name it, for example, `AllayDay problem reports`.
2. In the sheet: **Extensions → Apps Script**.
3. Replace everything in `Code.gs` there with the contents of `Code.gs` from this folder. Save.

### 3. Add the key to the script

1. In Apps Script: **Project Settings** (gear icon) → **Script properties** → **Add script property**.
2. Property `SERVICE_ACCOUNT_JSON`, value: the **whole** contents of the downloaded `.json` file.
3. (Optional) Property `PROJECT_ID`, value `hard-75-socials`. It's read from the key if left out.
4. **Save script properties**. Now delete the downloaded `.json` file from your computer.

### 4. Turn it on

1. In the editor, pick **setup** in the function list at the top, then **Run**.
2. Google asks for permission (the sheet, Drive for screenshots, external requests, triggers).
   Choose your account → **Advanced** → **Go to … (unsafe)** → **Allow**. "Unsafe" only means the
   script isn't published by a verified developer; it's yours.
3. Back in the sheet, a **Reports** tab appears with any reports so far. New ones arrive every 15 minutes.
   The sheet also gets an **AllayDay → Pull new reports now** menu.

## Good to know

- **Keep the sheet private.** Anyone who can edit the sheet's script can read the key, and the
  Datastore Viewer role can read the whole database, not just reports (Firestore can't limit a service
  account to one collection). Don't share the sheet with edit access. View-only sharing is fine.
- **Screenshots and messages are personal data.** They can show a user's tasks. The privacy policy
  should say reports are kept, including after an account is deleted.
- **Turning it off:** Apps Script → **Triggers** (clock icon) → delete the `pullReports` trigger.
  To cut access completely, delete the `feedback-reader` key in Google Cloud.
- **If rows stop arriving:** Apps Script → **Executions** shows each run and any error. A
  "Sign-in for the service account failed" error means the key was deleted or pasted incompletely.
