# Tallylane

A daily page that stays on your own device: agenda, diary, sleep log, timer, workout planner, chess and a short lesson to think about each day.

![The workout planner in Tallylane](docs/planner.webp)

There is no account, no tracking and no ads. Nothing you write leaves your computer or phone.

## What it does

- **Workout planner:** tap muscles on a body map and get exercises for no equipment, dumbbells or a gym. Fill a week, tick off each set, note your weight or reps, and get a rest countdown between sets.
- **Chess:** play a bot with three levels, or a friend on the same screen. Your game is saved.
- **Lessons:** 40 short ideas about people, timing and staying calm, with room for your own notes.
- **Day to day:** agenda with a calendar, diary with moods, sleep and food log, timer, and your own shortcuts.
- **Yours to arrange:** light and dark mode, any accent color, and a switch for every card.
- **Back up and restore:** save everything as one file. The file is not encrypted.

## Get it

Download the app from the [website](https://aryanbl2013-del.github.io/Tallylane/) or the [releases page](../../releases/latest).

| File | For |
|---|---|
| `Tallylane.dmg` | Mac with macOS 13 or newer |
| `Tallylane.exe` | 64-bit Windows, test version |
| `Tallylane.apk` | Android 10 or newer, test version |

The Mac and Windows apps open in a window of Google Chrome or Microsoft Edge, so you need one of the two. The apps are not signed by Apple or Microsoft, so both systems warn you the first time:

- **Mac:** drag Tallylane to Applications and open it. Press Done, then go to System Settings, Privacy & Security, and press Open Anyway.
- **Windows:** press More info, then Run anyway.
- **Android:** allow your browser to install apps when Android asks.

You can also download this repository and open `index.html` in a browser.

## How it is made

The whole page is `index.html`: plain HTML, CSS and JavaScript, with no libraries and no build step. It keeps your entries in the browser's local storage, and its content security policy blocks every connection to the internet.

| File | What it is |
|---|---|
| `index.html` | The page |
| `apps/` | A small Go program that shows the page in its own window on Mac and Windows |
| `apps/android/` | A small Java app that shows the page on Android. It asks for no permissions |
| `docs/` | The website: one page with the downloads, one with the terms |
| `tests/smoke.mjs` | Uses the page like a person would, at desktop and phone size |

The Mac and Windows app serves the page on `127.0.0.1:47616`, which only your own computer can reach. It answers only its own page, and opens your shortcuts in your normal browser.

### Test it

Needs Node 22 or newer and Google Chrome.

```bash
node tests/smoke.mjs
```

### Build the apps

Mac and Windows, on a Mac with Go 1.27 and the Xcode command line tools:

```bash
bash apps/build.sh
```

Android, with the Android SDK and a JDK (17 or newer):

```bash
ANDROID_HOME="/path/to/android/sdk" bash apps/android/build.sh
```

The files land in `apps/out/`. The first Android build makes a signing key in your home folder. Keep it safe and out of git, because phones only accept updates signed with the same key.

## If something goes wrong

- **"Another program is using the address Tallylane needs":** close the program that uses port 47616, then open Tallylane again.
- **"Tallylane needs Google Chrome or Microsoft Edge":** install one of them.
- **My entries are gone:** each app and each browser keeps its own entries. Use Back up in the old place and Restore in the new one.

## Good to know

- The Windows and Android apps have not been tried on real devices yet. Please [report what breaks](https://github.com/aryanbl2013-del/Tallylane/issues/new/choose).
- The workout planner gives general tips, not medical advice. Ask a doctor first if you have an injury or a health condition, and stop if something hurts. If you are under 16, train with an adult who can check your form.
- YouTube, Spotify, Gmail and Google Drive appear only as shortcuts you can remove. They belong to their owners, who have nothing to do with Tallylane.

## License

Made by Str8yGemini. Free to use, change and share under the [MIT license](LICENSE). The Mac and Windows apps contain parts of Go, which has [its own license](apps/THIRD-PARTY.md).
