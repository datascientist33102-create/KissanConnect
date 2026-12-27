# Firebase setup

## Firebase Web App

1. In Firebase Console, choose the project that will own KissanConnect accounts.
2. Register a Web App and enable Email/Password Authentication.
3. Put its `apiKey`, `authDomain`, `projectId`, and `appId` into the matching `VITE_FIREBASE_*` values in the root `.env` file.
4. Restrict the browser API key to the intended local/deployed HTTP referrers and required Firebase APIs. Enable App Check before public launch.

These `VITE_` values are public browser configuration. They are bundled into JavaScript and must never contain service-account private keys or the OpenRouter key.

## Firebase Admin (Python API)

Enable Firestore in the same project. For local development, create a service account with only the access needed for KissanConnect's user profile, advisor session, and advisor quota collections. Set `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY` in the ignored project-root `.env`. The private key should be quoted and its line breaks represented by `\n`.

Keep the private key on the server. Never paste it into a React `VITE_` setting or commit it. For production, use Google Application Default Credentials or workload identity instead of a downloaded key.

The advisor checks Firebase ID tokens, limits each account to the configured daily quota, and stores a rolling eight-message history in `advisorChats/{uid}/sessions/{sessionId}`. Client Firestore access to advisor collections should remain denied; the Python API uses Firebase Admin.

## Local run

Follow the two-terminal instructions in the root README. The API health route is `/api/health` on port 8000. The React app runs on port 5173 and proxies `/api` to the Python API.

## Live integration still needed

The account and advisor flows require credentials and Firebase Console configuration. No service-account key or AI provider key is included in this checkout. Verify Firestore rules against the intended project before using real user data.
