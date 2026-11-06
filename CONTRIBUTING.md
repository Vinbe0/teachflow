# How we work

## Branches

- `main` always runs. Nobody pushes to it directly.
- One branch per task, named `name/what`, for example `ademi/nod-detection` or `adiyar/whiteboard-circle`.
- Keep branches short. Merge within a few days so others are not working on old code.

## Pull requests

1. Pull the latest `main` before you start: `git pull origin main`.
2. Commit small steps with clear messages: `Add nod detection from nose landmarks`, not `update`.
3. Open a pull request into `main` and link the issue it closes (`Closes #4`).
4. Ask one other member to review. The reviewer runs the app locally and tries the feature.
5. Merge only when the app starts without errors in the console.

## Rules that keep us from stepping on each other

- Work in the files you own (see the table in the README). If you need something from another module, ask its owner or open an issue.
- Talk to the rest of the app only through events (`emit` / `on` in `core/events.js`) and commands (`register` in `core/commands.js`).
- New event types go into the comment at the top of `core/events.js`, so everyone knows they exist.
- Keep the keyboard and mouse stand-ins working, so the others can test without a camera.

## Before you open a pull request

- [ ] `python3 -m http.server` in `app/`, open the app in Chrome, no red errors in the console
- [ ] All four modes still open and the typed commands still work
- [ ] Your `TODO(name)` items that are done are removed from the file and ticked in `TASKS.md`
