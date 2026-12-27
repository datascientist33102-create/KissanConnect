# Firebase setup

Firebase is used for **sign-in only**. Profiles, chats, fields and alerts are in PostgreSQL.

## 1. The website

1. In the [Firebase Console](https://console.firebase.google.com), open or create the project.
2. Under Authentication → Sign-in method, enable **Email/Password**.
3. Under Authentication → Settings → Authorized domains, add the address of the live website when
   there is one.
4. Under Project settings → General, register a Web App. Copy `apiKey`, `authDomain`, `projectId`
   and `appId` into the four `VITE_FIREBASE_*` lines of `.env`.

These four values are public: they are built into the website. Before launch, restrict the browser
key to the website's address in Google Cloud → APIs & Services → Credentials.

## 2. The API

The API checks sign-ins and deletes the sign-in when a farmer deletes the account.

1. Under Project settings → Service accounts, generate a new private key. A JSON file downloads.
2. Copy `project_id`, `client_email` and `private_key` into `FIREBASE_PROJECT_ID`,
   `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY` in `.env`. Keep the quotes around the key and
   the `\n` marks inside it.
3. Delete the JSON file.

On a server, prefer Application Default Credentials or workload identity to a downloaded key.

## Replacing the private key

Do this whenever the key may have been seen by someone else.

1. Generate a new key as above and update `.env`.
2. Restart the API and sign in once to check it.
3. In Google Cloud → IAM & Admin → Service Accounts → Keys, delete the **old** key. Until then the
   old one still works.

## Old chats in Firestore

Versions before M5 kept advisor chats in Firestore, in `advisorChats` and `advisorUsage`. They were
not moved to PostgreSQL. When a farmer deletes the account, their old chats there are deleted too;
if Firestore cannot be reached, the deletion stops and can be tried again. Nothing new is written.
Once both collections are empty, `backend/app/services/legacy_firestore.py` can be removed. Browser
access to Firestore should be denied for everyone.

## Problems

- **Sign-in is switched off on the website:** a `VITE_FIREBASE_*` value is missing. Restart the
  website after changing `.env`.
- **"Set all three Firebase service-account values together":** one of the three `FIREBASE_*`
  values is missing.
- **Every signed-in request answers 401:** the website and the API use different projects, or the
  clock of the computer is wrong.
