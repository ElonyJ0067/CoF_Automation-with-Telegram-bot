# CoFoundersLab Message Automation

Chrome extension to automate sending messages on CoFoundersLab search result pages (e.g. page 7 to 20) using a configurable template.

## Features

- **Page range**: Set "From page" and "To page" (e.g. 7 to 20) in Options.
- **Message template**: Create or edit a template; use `{{name}}` for the person's first name.
- **Saved templates**: Save multiple templates and switch between them (Use / Delete).
- **Delay**: Configurable seconds between each message to reduce rate-limit risk.
- **Start / Stop**: Run from the popup; automation continues across pages until the range is done or you stop.

## Install (Chrome)

1. Open `chrome://extensions/`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select this folder (`Cofounder Automation`).
4. Go to [CoFoundersLab search](https://cofounderslab.com/search?page=7) and log in.
5. Click the extension icon → **Page range & templates** to set page range and template.
6. On a search results page, click **Start** in the popup.

## Options

- **Page range**: From page / To page (which result pages to process).
- **Delay (seconds)**: Pause between each message (e.g. 30).
- **Message template**: Main template; `{{name}}` is replaced with the profile’s first name when possible.
- **Saved templates**: Name and save the current template; use **Use** to load one, **Delete** to remove it.

## How to confirm it works

1. **Dry run (no messages sent)**  
   Open a CoFoundersLab search page (e.g. `https://cofounderslab.com/search?page=7`). Click the extension icon → **Dry run (test on this page)**. You should see:
   - How many Message buttons were found.
   - The names detected for each (or "(none)" if the name couldn't be read).
   - A preview of the first message with your template.  
   If it says "No Message buttons found", open DevTools (F12) → Console and look for `[CoFoundersLab Automation]` logs; the site's HTML may need selector updates in `content.js`.

2. **Real run on one page**  
   In Options, set page range to **7 to 7** (or any single page) and delay to **30** seconds. On that search page, click **Start**. Watch the first profile: the extension should click Message, fill the text, and send. Use **Stop** after one message if you only want to test.

3. **Console logs**  
   With DevTools (F12) → Console open on the search page, you'll see logs like `Page 7: found N Message button(s).` when the extension runs.

## Notes

- Use only in line with CoFoundersLab’s terms of service.
- If the site’s HTML changes, the extension may need selector updates in `content.js` (see comments there).
