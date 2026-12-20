# Real one-time codes in the localhost preview (Firebase)

The preview runs on a sample apartment (Sunrise Residency). Out of the box, every sign-in code is `123456`.
With Firebase connected, the code is texted and checked by **your Firebase project** instead, and the number
Firebase verifies is signed in to the sample apartment.

This is for the preview only. The live site signs in through Supabase (see the main README).

## What Firebase allows on localhost

Firebase's documentation says localhost can't be used as the site address for real phone sign-in. On localhost
you sign in with **test numbers**: numbers you add in the Firebase console, each with a fixed code. Firebase
checks them like any other sign-in, but sends no text message and charges nothing.

Real text messages need the site on a real web address (added to Firebase's authorized domains), an SMS region
policy that allows India, and billing switched on for the project.

## Set it up (about 10 minutes)

1. Open <https://console.firebase.google.com>, choose **Create a project**, and name it (for example `niket-preview`).
   Google Analytics can stay off.
2. Go to **Authentication** (under Security or Build) → **Get started** → **Sign-in method** → **Phone** → turn it on → **Save**.
3. Still under **Phone**, open **Phone numbers for testing** and add these five numbers, each with the code `123456`:

   | Number | Signs in as |
   |---|---|
   | +91 98765 43210 | Priya, primary administrator |
   | +91 99000 11122 | Meera, treasurer and owner of B-201 |
   | +91 88888 00001 | Suresh, facility manager |
   | +91 91234 56789 | Arjun, owner of A-302 |
   | +91 90000 00001 | Niket reviewer |

   You can add up to ten. Add your own number too if you like, with any 6-digit code: it signs in as a new user
   who can register an apartment.
4. Open **Project settings** (the gear icon) → **General** → **Your apps** → the web icon `</>`. Register an app
   (for example "Niket preview"). You don't need Firebase Hosting.
5. Firebase shows a `firebaseConfig`. Copy four of its values into the preview:

   - **Localhost package:** in the `niket-preview` folder, copy `firebase-config.example.json` to
     `firebase-config.json` and paste in `apiKey`, `authDomain`, `projectId` and `appId`. Leave
     `"sampleTestNumbers": true` if you added the numbers in step 3.
   - **Development server (`npm run dev`):** put the same values in `web/.env.local` as
     `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`,
     and `VITE_FIREBASE_SAMPLE_TEST_NUMBERS=1`.

   A Firebase web config only names the project, so it's safe in the browser. `firebase-config.json` and
   `.env.local` are kept out of git anyway.
6. Start the preview (`start-preview.bat`, or `npm run dev`). The start window says
   "Sign-in codes: Firebase". Sign in with a test number and the code you gave it.

## If something goes wrong

The sign-in screen says what Firebase reported. The common ones:

| Message | What to do |
|---|---|
| Phone sign-in is switched off in Firebase | Step 2 |
| Firebase doesn't allow sign-in from localhost | Authentication → Settings → Authorized domains → add `localhost` (and `127.0.0.1` if you use that address) |
| Firebase won't text real numbers from localhost | Use a test number from step 3 |
| The apiKey in firebase-config.json is wrong | Copy the values from step 5 again |
| Could not reach Firebase | Check the internet connection; the robot check and the code both go through Google |

Without a valid `firebase-config.json`, the preview quietly goes back to the built-in code `123456`.
