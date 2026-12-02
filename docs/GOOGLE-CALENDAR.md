# Connect Google Calendar

MonksTracker reads your meetings with **your own** Google sign-in (an OAuth client in a free Google Cloud
project that only you use). Nothing goes through an outside company, and it only asks to **read** your
calendar. You do the Google part once, in about 10 minutes.

## 1 · Create the Google Cloud project

1. Open <https://console.cloud.google.com/projectcreate>, name it **MonksTracker**, press **Create**.
2. Open <https://console.cloud.google.com/apis/library/calendar-json.googleapis.com> (with the new project
   selected at the top) and press **Enable**.

## 2 · Set up the sign-in screen

3. Open <https://console.cloud.google.com/auth/branding> and press **Get started**:
   - App name **MonksTracker**, your email as support email.
   - Audience **External**.
   - Your email as contact. Agree and **Create**.
4. Optional but tidy: **Data access › Add or remove scopes**, tick
   `https://www.googleapis.com/auth/calendar.readonly`, **Update**, **Save**.
5. **Audience › Publish app** (Publishing status: **In production**).
   Without this, Google signs MonksTracker out every 7 days.

## 3 · Create the client

6. **Clients › Create client** → Application type **Desktop app**, name **MonksTracker**, **Create**.
7. Copy the **Client ID** (ends with `.apps.googleusercontent.com`) and the **Client secret** (starts with
   `GOCSPX-`).

A Desktop app client accepts MonksTracker's return address (`http://127.0.0.1:4545/oauth/google/callback`)
without adding it anywhere.

## 4 · Connect in MonksTracker

8. **Settings › Google Calendar**: paste the Client ID and secret, **Save**.
9. **Connect Google Calendar**. Your browser opens Google:
   - choose your account;
   - on "Google hasn't verified this app" press **Advanced › Go to MonksTracker (unsafe)** — it is your own
     app, only Google has not reviewed it;
   - allow **See and download any calendar you can access**;
   - the page says **Google Calendar connected**; close it and go back to MonksTracker.
10. Tick the calendars to show, and choose how many minutes before a meeting to be reminded.

## What you get

- **Home › Today's meetings**: time, title, Join & track (opens the call and starts a meeting timer),
  Track, and the project the meeting counts toward (remembered for repeats of the same meeting).
- **A reminder** a few minutes before each meeting: chime, Windows notification, and a card with
  Join & track.
- **Calendar**: meetings on each day, with Join on the selected day.
- Meetings are read every 10 minutes, from a week ago to five weeks ahead. **Sync now** reads them at once.

## If it does not work

| You see | Do this |
|---|---|
| "Access blocked: MonksTracker has not completed the Google verification process" | The app is still in Testing with you not listed as a test user. Publish it (step 5), or add your email under Audience › Test users. |
| "This app is blocked" / "Your admin has restricted access" | Your company Google Workspace blocks unknown apps. Ask the admin to allow the MonksTracker client ID (Admin console › Security › API controls › App access control), or connect a personal Google account that has your work calendar shared with it. |
| Signed out after about a week | The app is in Testing. Publish it (step 5) and connect again. |
| "This sign-in link is old" | You took longer than 15 minutes or pressed Connect twice. Press Connect again. |

**Disconnect** (Settings › Google Calendar) tells Google to forget MonksTracker's access and removes the
meetings from MonksTracker; time you tracked on meetings stays. The tokens are stored only in your
MonksTracker data folder.
