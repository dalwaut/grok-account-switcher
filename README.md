# Grok Account Switcher

Grok has no quick way to jump between accounts. You sign out, sign back in,
find the right login, and do it all again five minutes later.

This browser extension puts a small bubble on [grok.com](https://grok.com).
Click it and your saved accounts fan out as circles with their profile
pictures. Click one and Grok reloads, signed in as that account.

![The switcher bubble fanned out on grok.com](docs/demo.png)

- Drag the bubble anywhere; it stays where you leave it.
- Size, shape, ring colour and fade are all adjustable.
- Profile pictures are picked up automatically.
- Nothing leaves your computer: no servers, no analytics, no accounts of ours.

Works in Chrome, Chromium, Brave, Edge and other Chromium-based browsers.

## Install

1. Download the latest `grok-account-switcher-*.zip` from
   [Releases](https://github.com/dalwaut/grok-account-switcher/releases) and
   unzip it. (Or `git clone` this repo.)
2. Open `chrome://extensions` (Brave: `brave://extensions`, Edge:
   `edge://extensions`).
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the `extension` folder.
5. Open or reload [grok.com](https://grok.com). The bubble appears in the
   bottom-right corner.

To update: download the new release, replace the folder, and click the reload
icon on the extension's card in `chrome://extensions`.

## Use it

**Add your first account.** Sign in to Grok as usual. The bubble gets a yellow
pulsing ring, meaning "signed in, but not saved". Click the bubble, then **+**,
and give the account a name.

**Add another account.** Click the bubble, then **+**, then confirm. The
current account is kept, and you land on Grok's sign-in page. Sign in with the
next account, then click the bubble and **+** to save it.

**Switch.** Click the bubble, click an account. The page reloads as that
account.

**Manage.** Right-click an account circle to rename it, set your own picture
(an image URL), or remove it.

**Make it yours.** Click the bubble, then the gear. You can change:

- **Size:** from a small 28px dot up to 72px
- **Shape:** circle or rounded square
- **Ring colour:** white, green, blue, purple, orange, pink, or no ring
- **Opacity when idle:** the bubble fades back when you're not using it
- **Show account names:** labels under each account circle

Changes apply as you make them. **Reset position** brings the bubble back to
the corner, and **Reset all** restores the defaults.

**Move it.** Press on the bubble and drag, or press and hold for a moment. A
quick click opens the account picker.

> **Use + rather than Grok's own "Sign out".** Signing out through Grok may end
> that login on xAI's side too, in which case the saved copy stops working and
> you'd have to sign in and save it again. **+** signs you out only in this
> browser and keeps the saved login intact.

## How it works

Grok remembers who you are with cookies on `grok.com` and `x.ai`. For each
saved account, the extension keeps a copy of those cookies. When you switch, it:

1. updates the current account's saved copy, so freshly refreshed logins
   aren't lost,
2. clears Grok's cookies and site data in this browser,
3. puts the chosen account's cookies back,
4. reloads the page.

Profile pictures are stored as small images inside the extension, because
Grok only shows a profile picture to a browser signed in as that account.

**Signed-out accounts.** If an account's login has ended (xAI signed it out, or
you did), its circle turns grey with a dashed amber ring and says "signed out".
Its last saved login is kept rather than replaced with nothing. Click it, sign
in again, and the mark clears.

## Privacy and security

- **Your saved logins are stored unencrypted** in this browser profile's
  extension storage. Anyone who can use your browser profile can use those
  accounts, which is also true of the browser's own cookies. Don't install
  this on a shared or untrusted computer.
- Nothing is sent anywhere. The extension talks only to `grok.com` and `x.ai`,
  and only to read and set cookies and fetch profile pictures.
- Permissions: `cookies`, `storage`, `browsingData` (to clear Grok's site data
  on switch), `tabs` (to reload the Grok tab), and access to `grok.com` and
  `x.ai` only.
- Removing the extension deletes everything it saved.

## Limits

- Logins are per browser. Each computer, and each browser profile, needs its
  own sign-ins.
- If xAI changes how Grok signs in, switching may break until the extension
  is updated.
- Not affiliated with xAI or X.

## Optional: Grok as its own app window (Linux, Chromium)

If you'd rather keep Grok out of your everyday browser, give it its own
profile and window:

```bash
chromium --user-data-dir="$HOME/.local/share/grok-app/profile" \
  --load-extension=/path/to/grok-account-switcher/extension \
  --app=https://grok.com/
```

Google Chrome no longer accepts `--load-extension`; use **Load unpacked** in
that profile instead.

Each time you update the extension, bump `version` in `manifest.json`. Chromium
can keep running an unpacked extension's old background code until the
version changes. If an update still doesn't show up, quit the browser and
delete `<profile>/Default/Service Worker`. Your logins and saved accounts are
stored elsewhere and aren't affected.

## License

MIT. See [LICENSE](LICENSE).
