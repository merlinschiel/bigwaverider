# Leaderboard (Google Sheet)

Players type a name at the end of their run and see the top 5 for the spot they surfed.
Every surf spot has its own all-time board. A big-screen view shows the live boards with a
QR code to the game. Scores are stored in a Google Sheet you own, through the small
script in `Code.gs`. Without this setup the game works as before, just without the
leaderboard.

## Set it up (about 5 minutes)

1. Go to https://sheets.new and give the sheet a name, for example "Surf scores".
2. In the sheet open **Extensions > Apps Script**. Delete the sample code, paste in the
   whole of `Code.gs` and press **Save** (the disk icon).
3. Click **Deploy > New deployment**. Click the gear next to "Select type" and choose
   **Web app**. Set:
   - Execute as: **Me**
   - Who has access: **Anyone**

   Click **Deploy**.
4. Google asks you to authorise the script. Pick your account. If you get a screen
   saying "Google hasn't verified this app", click **Advanced**, then
   **Go to ... (unsafe)**, then **Allow**. This is your own script, and all it can access
   is this one spreadsheet.
5. Copy the **Web app URL** (it ends in `/exec`).
6. Paste it into `web/js/leaderboard.js`:

   ```js
   export const LEADERBOARD_URL = "https://script.google.com/macros/s/.../exec";
   ```

7. Commit and push. GitHub Pages republishes the game within a minute or two.

To test it, open the URL from step 5 in a browser. You should see something like
`{"ok":true,"spot":"nazare","players":0,"top":[]}`. Add `?spot=all` to the URL to see
every spot at once, for example `{"ok":true,"spots":{"nazare":{"players":2,"top":[...]}}}`.

## Updating an existing deployment

If you already set this up and `Code.gs` changes (for example for the per-spot boards),
the live script does not update by itself:

1. Open the sheet, then **Extensions > Apps Script**. Replace all the code with the new
   `Code.gs` and press **Save**.
2. Click **Deploy > Manage deployments**, select the existing deployment and click the
   pencil (edit) icon.
3. Under **Version** pick **New version**, then click **Deploy**.

This keeps the same URL, so nothing in the game needs to change. Do not use
"New deployment": that gives a new URL, which you would then have to paste into
`web/js/leaderboard.js` again.

## Using it

- **Big screen:** open the game link with `?board` added, for example
  `https://YOUR-NAME.github.io/nazare/?board`. It shows every spot side by side.
  To show one spot large, add its id, for example `?board=pipeline`. Spot ids are
  `nazare`, `pipeline`, `mavericks`, `jbay` and `teahupoo`. The view refreshes every
  5 seconds and briefly highlights new scores. Players can scan the QR code on it to
  open the game.
- **Players:** after the third wave they type a name and press **Post score**. Each spot
  keeps each name's best score of all time, so playing again only counts if it beats the
  old one at that spot.
- **The sheet:** every run is one row in the "Scores" tab. The last column, **Spot**,
  holds the spot id. The script adds that header itself on the first new score. Rows
  with an empty Spot cell (all scores saved before spots existed) count as Nazaré.
- **Removing an entry:** delete its row in the "Scores" tab, including test runs. The
  board updates on its next refresh.

## Limits

- Saving takes 1 to 3 seconds. If many players post at the same moment, the game
  retries automatically.
- Names are limited to 16 characters, and scores above 500,000 are rejected. Someone
  with browser developer tools could still post a made-up score below that, so delete
  anything that looks off.
- If you change `Code.gs` later, follow "Updating an existing deployment" above.
