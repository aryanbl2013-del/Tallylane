# Notes for AI helpers

- `index.html` is the whole page. No libraries, no build step, no network requests.
- Run `node tests/smoke.mjs` after every change to it, and add a check for new behavior.
- Never rename the `dash_*` storage keys, the address `127.0.0.1:47616`, the Android package `app.tallylane` or its page address. People's entries are filed under them.
- Everything read from storage or a backup goes through `BACKUP_CLEANERS` or a cleaner like `cleanFitness`.
- The version is in `apps/version.txt`, in the footer of `index.html`, in `CHANGELOG.md` and in `docs/about.html`. Change all four together.
- Write plain, short text for people. No em dashes, no emoji, no hype.
- Never commit keys, personal details or built apps.
