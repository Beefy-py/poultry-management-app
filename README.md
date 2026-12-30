# Poulty Rounds

Offline-first Android app (Expo SDK 58, React Native 0.88, Expo Router, TypeScript) for logging the twice-daily
poultry round, plus sales, purchases and owner money. Everything is saved to SQLite on the phone first and sent to the existing Google Apps Script web app
when there is a connection.

## Plan (decisions in short)

- **Storage first, network second.** Save writes the round to SQLite (`synchronous = FULL`, WAL) and returns.
  Sending is a separate loop that reads the queue. Saving never waits for the network.
- **The id is made when the round is opened, not when it's sent.** The draft carries a UUID (`expo-crypto`). That id
  becomes the round id, so a crash between "saved to queue" and "form cleared" can't create a second round, and every
  retry posts the same id (the server de-duplicates on `ID`).
- **A round stays `pending` until the server says ok.** If the app is killed mid-request the row is still pending and
  goes again on next start; the server answers `duplicate: true`, which counts as sent.
- **Three kinds of failure:**
  - network / timeout / HTML page / HTTP 5xx → stays `pending`, one retry timer for the whole queue: 5 s → 15 s → 30 s → 1 m → 2 m → 5 m → 10 m.
    App start, return to the foreground, network back, and saving a round all try again at once;
  - `{ ok: false, error: "bad token" }` → round stays `pending`, sending stops, red banner "Server refused the token";
    fixing the token in Settings (Test connection) or "Send now" resumes;
  - other `{ ok: false }` → `error` ("Refused"), can be edited and sent again;
  - `ok: true` with status `ERROR…` → `error` ("Server error"); the sheet has the round, so it's read-only. "Check
    status again" re-posts the same id and picks up the new status after the `Processed` cell is fixed.
- **Form is built from the cached config** (`feedLines`, `tanks`, `eggLines`, `cells`, `fields`). Form values are
  keyed by the exact server field names; `toAnswers` drops empty fields, sends numbers as numbers, and only sends keys
  that are in `config.fields`.
- **Draft autosave**: every change is written to SQLite (300 ms debounce) and flushed when the app goes to the
  background. An untouched draft older than 30 minutes gets a fresh date and start time.
- **Second feed**: feed lines with `extra: true` in the config only show after "Add second feed". They are on the form as soon
  as one of their fields is in the values. Feed types always come from the config.
- **Money entries** (sale, expense, CapEx, owner money, mark as paid) have their own table `entries` and go out after the
  rounds. Before every send the row gets `maybe_stored = 1`. Until the server has answered, such an entry can't be changed or
  deleted, because the sheet may already have it. The server books an ID once, through its `App Entries` sheet.
- **Open sales** come with the config and with the answer to every money entry. A sale marked as paid leaves the list at once.
- **No `money` in the config** (older Apps Script) keeps the money forms closed.
- **Water litres** are calculated live exactly like `processRound_` does: for each tank with an "after" level,
  `max(0, after − before)` with an empty "before" meaning `empty`.
- **No state library**: a 40-line store with `useSyncExternalStore`. No icon library: icons are glyphs from two small fonts in `assets/fonts`
  (a subset of Phosphor), shown by `Icon.tsx`. Text uses Geist from the same folder. Both load at start-up, so
  changing them needs no new native build.
- **Look**: colours, corner sizes and font names live in `theme.ts`. Use `fontFamily: F.…` instead of `fontWeight`.
  Amber is eggs, green is feed, blue is water, everywhere.
- **Editing a waiting round** is blocked while that round is in flight, and the DB update is `WHERE stored = 0`, so a
  round the server already has can't be changed or deleted.

## File tree

```
app.json               the production app
app.config.js          turns it into the dev app unless APP_VARIANT=production
eas.json, package.json, tsconfig.json
fingerprint.config.js  what counts as a native change
.eas/workflows/        what Expo runs on a push to main
src/app/
  _layout.tsx            root stack: open DB, load cached config, start sync triggers
  (tabs)/_layout.tsx     the four tabs, with the floating tab bar
  (tabs)/index.tsx       New round (home)
  (tabs)/money.tsx       start an entry, open sales, entries of this phone
  (tabs)/history.tsx     eggs of the last 7 days, rounds by day (pull to send)
  (tabs)/settings.tsx    URL, token, Test connection, Refresh lists, Send now, versions
  round/[id].tsx         round detail; edit / delete / send again
  money/new.tsx          sale, purchase or owner money form
  money/[id].tsx         money entry detail; edit / delete / send again
src/
  api.ts                 GET config, POST round, error classes (retryable vs refused)
  config.ts              config types, validation, SQLite cache, refresh
  db.ts                  SQLite schema + queue / kv queries
  draft.ts               draft autosave
  money.ts               money form values ⇄ data, checks, drafts, texts
  moneyQueue.ts          save / edit / delete / retry money entries, mark a sale as paid
  queue.ts               save / edit / delete / retry rounds
  round.ts               form values ⇄ answers, water calc, validation, summary
  settings.ts            URL + token in SecureStore
  store.ts               tiny global store
  sync.ts                send loop, backoff, NetInfo + AppState triggers
  theme.ts               colours, spacing, corner sizes, fonts
  totals.ts, day.ts      egg / feed / water totals and day names, for display only
  components/
    form:    RoundForm Section DayStrip Stepper ChipSelect LevelPicker (tank) CellGrid
    money:   MoneyForm
    rounds:  RoundAnswers Metrics EggWeek StatePill
    shared:  ui (header, buttons, fields) Icon Dialog TabBar StatusBanner
apps-script/             Code.gs and AppMoney.gs as installed; TestOnCopy.gs is only for a copy of the sheet
assets/fonts/            Geist (OFL) and the icon fonts (Phosphor, MIT)
```

## Run it

This app lives in the `poultry-activity-logger` Expo project. There are two versions, and both fit on one phone:

| | Production | Development |
|---|---|---|
| Name | Poultry Rounds | Dev Poultry |
| Icon | amber egg on black | black "DEV" egg on amber stripes |
| Package | `com.beefypy.poultryactivitylogger` | `com.beefypy.poultryactivitylogger.dev` |
| Built by | `eas build --profile production` | `npx expo run:android`, or `--profile development` |

Each has its own rounds, URL and token. Both send to whatever URL is set in their Settings.


```bash
npm install
npx expo run:android             # after adding a native library or changing native settings in app.json
npx expo start --dev-client      # every other time
npx tsc --noEmit                 # type check
```

`android/` is generated and git-ignored, but on this PC it holds a hand-made `local.properties` that the Windows build
needs. Don't delete it or run `prebuild --clean`. It holds the dev app, so native changes in the config must also be
made there; EAS makes its own copy from the config.

### Branches and releases

Work on `dev`. Every push to `main` goes to the real app, through `.eas/workflows/deploy-main.yml` on Expo's servers:

- **only app code changed** → an over-the-air update to the installed app;
- **something native changed** (a native library, the Expo version, the app name, icon, splash, permissions) → a new
  production APK. Install it from its page under Builds on expo.dev; it goes over the old one and keeps the rounds.

Expo compares a fingerprint of everything native to decide. The same fingerprint is the build's runtime version, so an
installed app never gets code that needs a newer build. It gets no more updates either until the new APK is installed.

Pushes that only change Markdown, the Apps Script or editor settings do nothing. To skip one push, put `[eas skip]` in
the commit message. To run it by hand: `npx eas-cli@latest workflow:run deploy-main.yml --ref main`.

### Updates without a new install

`expo-updates` lets an installed app fetch new code by itself. The app looks for an update when it starts, downloads it
in the background and uses it the next time it starts, so an update never slows down opening the app offline.

Pushing to `main` sends them to the production app. To send one by hand:

```bash
npm run update:main              # production app; run it on the main branch
npm run update:dev               # channel "dev"; open it in the dev app from its Extensions tab
```

`update:main` stops without sending anything when no finished production build can run the code.

The dev app only takes updates made for its own `expo.version`. After a native change, bump `expo.version` and rebuild it.
In the local `android/` folder, bump `versionName` in `app/build.gradle` and `expo_runtime_version` in
`app/src/main/res/values/strings.xml` to the same number.

### Changing the Apps Script

Edit `apps-script/`, paste into the Apps Script editor, test on a copy of the sheet with `TestOnCopy.gs`, then
Deploy → Manage deployments → Edit → Version: New version. That keeps the URL. "New deployment" would make a new URL.

### Backend checklist (first setup)

1. In Apps Script run `setupApp` once; copy `APP_TOKEN` from the log.
2. Deploy → New deployment → Web app, Execute as **Me**, Who has access **Anyone**. Copy the `/exec` URL.
3. In the app: Settings → paste URL and token → **Test connection**. That saves both and caches the lists.

## Test plan

Run these on the phone with the production APK (or the dev build). Keep the Rounds sheet open on the PC.

| # | Test | Steps | Expected |
|---|---|---|---|
| 1 | First launch offline | Fresh install, airplane mode on, open app | "No lists yet" + offline banner. After Test connection online once, the form works in airplane mode, also after a restart. |
| 2 | Airplane mode | Airplane on. Save 2 rounds. Kill the app. Reboot the phone. Open the app | Both rounds in History as "Waiting", header shows "2 waiting". Airplane off → both sent within seconds, oldest first; Rounds sheet has 2 rows, Daily Log updated. |
| 3 | Draft survives a crash | Fill half a round, swipe the app away (or `adb shell am force-stop com.beefypy.poultryactivitylogger`, plus `.dev` for the dev app) | Reopen: the half round is still there. |
| 4 | Kill during a send | Save a round online, kill the app within ~1 s (Apps Script takes several seconds) | On reopen it is sent (again). The sheet has **one** row for that ID; History shows "Sent" (status may read "Done …" from the duplicate answer). |
| 5 | Duplicate send | Open a sent round's ID; in Apps Script, POST the same body twice (or use test 4) | Second answer has `duplicate: true`; app shows "Sent"; no second row. |
| 6 | Bad token | Settings → change one character of the token → Save. Save a round online | Round stays "Waiting", red banner "Server refused the token". Fix the token → Test connection → round is sent. |
| 7 | Bad URL / wrong access | Use a `/dev` URL or a deployment with access "Only myself" | Test connection shows "not JSON (got a web page…)"; rounds stay waiting with that as last error. |
| 8 | Network drops mid-send | Start a send, turn Wi-Fi off right away | Round stays waiting with "No connection"/"Timed out"; resent when Wi-Fi is back (NetInfo trigger). |
| 9 | Server processing error | Make processRound_ fail (e.g. temporarily rename the Revenue sheet) and save a round with Home use | Round shows "Server error" with the `ERROR: …` text, read-only. Rename back, clear the Processed cell, wait for `processRounds`, then "Check status again" → "Sent". |
| 10 | Edit / delete waiting | In airplane mode save a round, open it, Edit, change eggs, Save; save another and Delete it | History shows the change; deleted one is gone; only the edited round reaches the sheet. |
| 11 | ml warning | Pick "330 ml" and type 250 scoops | Inline warning "looks like ml?" and a confirm on Save. |
| 12 | Water calc | Top: before 1st, after 2nd; Middle: after 1st | Shows 3.1 L (1.0 + 2.1), same as the Daily Log note "≈ 3.1 L from the tank table". |
| 13 | Second feed | Batch 14 → Add second feed, pick the red label feed, 2 scoops, save | Two Batch 14 feed rows in the Daily Log. After Remove, nothing of it is sent. |
| 14 | Money offline | Airplane on. Save a sale and a purchase. Kill the app, reopen, airplane off | Both go from "Waiting" to "Sent"; one row each on Revenue and Expenses; Owner Money is right. |
| 15 | Mark as paid | Save a sale with Paid? No, let it send, then tap Paid on the Money tab | It leaves the list; Paid? on Revenue is Yes. |
