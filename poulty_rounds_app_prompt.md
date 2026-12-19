# Build "Poulty Rounds": an offline-first Expo app for logging poultry rounds

I keep a small layer-hen flock (48 hens in one A-frame battery cage, two batches) in Suriname. Twice a day I do a
"round" in the backyard: feed, water, eggs, notes. I log each round into a Google Sheet. Power cuts take the Wi-Fi down,
and the Google Form I use now can't be finished offline. Build me an Android app (Expo, React Native, TypeScript) that
works fully offline and sends rounds to my existing Google Apps Script backend when there's a connection.

I'm a software developer. Explain decisions briefly, give me complete files, and tell me exactly which commands to run.

## Constraints

- Expo, latest stable SDK, TypeScript, Expo Router.
- Android only for now. Local development on my own Android phone with a **development build** (`expo-dev-client`),
  not Expo Go. Distribution: **EAS Build, internal distribution (APK)**. Give me `eas.json` with `development` and
  `preview` profiles.
- Project already created on the Expo dashboard: name **Poulty Rounds**, slug **poulty-rounds**. Android package
  `com.poulty.rounds`.
- Offline-first: nothing may be lost when the app is killed, the phone restarts, or the network drops mid-send.
- UI text in English, short and neutral. Use no second-person words like "your" in labels.
- Keep dependencies few: `expo-sqlite` (storage), `@react-native-community/netinfo`, `expo-secure-store`
  (token and URL), `expo-crypto` (`randomUUID`). No backend other than mine.

## Backend (already exists; don't change it, just call it)

A Google Apps Script web app bound to my sheet. Base URL looks like `https://script.google.com/macros/s/<id>/exec`.
Every call carries a secret token. Both the URL and the token are entered once on a Settings screen and kept in SecureStore.

### GET config

`GET <URL>?action=config&token=<TOKEN>` returns JSON:

```json
{
  "ok": true,
  "version": "2026-12-18T09:00",
  "timeZone": "America/Paramaribo",
  "feedLines": [
    { "short": "B34", "label": "Batch 34", "batch": "Batch 34", "defaultFeed": "Chick Grower (Blue Label)", "waste": true },
    { "short": "B14", "label": "Batch 14 layers", "batch": "Batch 14", "defaultFeed": "Layer Feed (Orange Label)", "waste": true },
    { "short": "B34 2nd", "label": "Batch 34 2nd feed", "batch": "Batch 34", "defaultFeed": "Layer Feed (Orange Label)", "waste": false }
  ],
  "scoops": [ { "label": "330 ml (cup, full)", "ml": 330 }, { "label": "180 ml can", "ml": 180 }, { "label": "Exact ml (type the ml)", "ml": 0 } ],
  "feedTypes": ["Chick Grower (Blue Label)", "Layer Feed (Orange Label)", "..."],
  "medicines": ["Aliseryl Ws", "..."],
  "tanks": ["Top", "Middle", "Bottom"],
  "tankLevels": [ { "label": "empty", "litres": 0 }, { "label": "¼ to 1st", "litres": 0.5 }, "...", { "label": "4th", "litres": 5.1 } ],
  "eggLines": [ { "short": "B14", "label": "Batch 14", "batch": "Batch 14" }, { "short": "B34", "label": "Batch 34", "batch": "Batch 34" } ],
  "cells": ["T1-L1", "T1-L2", "...", "T3-R4", "Separate cage"],
  "fields": ["Date", "Start", "End", "B34 Feed", "B34 Scoop", "B34 Count", "...", "Notes"]
}
```

The app builds its form from this config (feed blocks per `feedLines`, tank blocks per `tanks`, egg fields per
`eggLines`). Cache the last config in SQLite, so the app works offline from first launch after one successful fetch.
Refresh it on app start and from Settings when online.

### POST a round

`POST <URL>` with `Content-Type: text/plain` (Apps Script reads the raw body) and body:

```json
{ "token": "<TOKEN>", "round": { "id": "<uuid>", "submittedAt": "<ISO 8601>", "answers": { "...": "..." } } }
```

`answers` uses exactly the names in `config.fields`. For the current config those are:

| Key | Value |
|---|---|
| `Date` | `"yyyy-MM-dd"` (default today) |
| `Start`, `End` | `"HH:mm"` (Start defaults to the time the round was opened) |
| `<short> Feed` | one of `feedTypes` (default = the line's `defaultFeed`) |
| `<short> Scoop` | one of `scoops[].label` |
| `<short> Count` | number of scoops; with the exact-ml scoop it is the ml |
| `<tank> Before`, `<tank> After` | one of `tankLevels[].label` (e.g. `Top Before`) |
| `Water L` | number, only when measured exactly; otherwise leave out (the server calculates litres from tank levels) |
| `Medicine`, `Dose` | one of `medicines`, free text |
| `Eggs <short>`, `Damaged <short>` | numbers (e.g. `Eggs B14`, `Damaged B34`) |
| `Egg Cells` | array of cell codes |
| `Home Use` | number of eggs taken for home use |
| `<short> Waste L` | litres of feed thrown away (only lines with `waste: true`) |
| `Waste Why`, `Notes` | text |

Leave out empty fields. The response is `{ "ok": true, "id": "...", "status": "Done 2026-12-18 09:12" }`, or
`"duplicate": true` if that id was already stored (treat that as success), or `{ "ok": false, "error": "..." }`.
A status starting with `ERROR` means the server stored the round but couldn't process it: show that clearly.
Apps Script answers POST with a 302 redirect to `script.googleusercontent.com`. `fetch` must follow it and read JSON
from the final response.

## Screens

1. **New round** (home screen): one scrollable form, sections collapsed by default except the ones I use every round.
   - Date, Start (prefilled), End ("Now" button).
   - **Feed** per feed line: feed type (chips), scoop (segmented), count (stepper with ½ steps plus a numeric field).
     Warn when count > 30 with a non-exact scoop ("looks like ml?").
   - **Water**: per tank, "before" and "after" as a horizontal picker of the tank levels. Show the calculated litres
     live (sum of after − before, from `tankLevels`). Optional measured litres, medicine and dose.
   - **Eggs**: a stepper per egg line, damaged per egg line, home use.
   - **Cells with eggs**: a tappable grid shaped like the cage: 3 rows (T1 top, T2, T3) × left side L1–L4 | right
     side R1–R4, plus extra cells such as "Separate cage" below. Tap toggles.
   - **Feed thrown away**: litres per line with `waste: true`, plus a reason.
   - **Notes**: multiline.
   - **Save**: writes to the local queue at once (works offline), clears the form, shows "Saved, n waiting to send".
   - Autosave the draft continuously, so a crash or power cut never loses half a round.
2. **History**: rounds, newest first, with status (waiting / sent / server error + message), a short summary
   (eggs, feed, water) and detail on tap. A waiting round can be edited or deleted; a sent one is read-only.
3. **Settings**: URL, token, "Test connection" (fetches config), "Refresh lists", "Send now", app version.

## Sync

- Queue in SQLite: id (uuid made when the round is saved), payload JSON, state (`pending` / `sent` / `error`),
  attempts, last error, server status, timestamps.
- Send pending rounds oldest first, one at a time: on app start, when the app comes to the foreground, when NetInfo
  reports a connection, and via "Send now". Retry with backoff on network errors. The same id is always sent again,
  so retries are safe (the server de-duplicates).
- Show the number of waiting rounds in the header. A banner when offline.
- Never block saving on the network.

## Deliverables

1. Commands to set up the project and the development build on my phone (USB or Wi-Fi), and to make an internal APK
   with EAS.
2. Complete source: `app/` (Expo Router screens), `src/db.ts` (SQLite), `src/sync.ts`, `src/api.ts`,
   `src/config.ts`, components (Stepper, ChipSelect, LevelPicker, CellGrid), `app.json`, `eas.json`.
3. A short test plan: airplane mode, kill the app during a send, a duplicate send, a bad token.

Start with the plan and the file tree, then write the code file by file.
