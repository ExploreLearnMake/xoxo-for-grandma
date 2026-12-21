# XOXO for Grandma

A small family web app for taking turns having dinner with Grandma. A **hug** is one group taking her to dinner; a **kiss** is two or more groups together.

It runs as a Google Apps Script web app bound to a Google Sheet (the Sheet is the database). Email reminders go out with Gmail, and notices post to Discord through webhooks.

## Files

| File | What it is |
| --- | --- |
| `Code.gs` | Server side: the web app, reading and writing the Sheet, calendar, email, Discord, nightly and daily jobs |
| `Logic.gs` | Plain logic with no Google calls (week planning, dates, themes), so it can be tested in Node |
| `Index.html` | The page shell |
| `Stylesheet.html` | Styles (ELM design tokens, light and dark) |
| `JavaScript.html` | The page's script |
| `appsscript.json` | Apps Script manifest |
| `icons/` | App icon: `favicon-32.png` for the browser tab, larger sizes for a home screen |
| `tests/` | Node tests: `logic.test.js`, `server-harness.js` (fake Sheet), `click.test.js` (needs jsdom) |

Apps Script can't serve separate `.css` or `.js` files, so the styles and script live in their own HTML files and are included into `Index.html` when the page is built.

## Running the tests

```
node --test tests/logic.test.js
node tests/server-harness.js .
NODE_PATH=/path/to/node_modules node tests/click.test.js .
```

The test data uses made-up names.

## Secrets

No webhook links, IDs or emails are stored in the code. They live in the Sheet's Settings tab and the script's properties.
