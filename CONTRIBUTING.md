# Contributing

Bug reports and small fixes are welcome. For something bigger, open an issue first so nobody does work twice.

1. Change `index.html`, or the app code in `apps/`.
2. Run `node tests/smoke.mjs`. For the Go code, copy `index.html` to `apps/web/`, then run `go vet .` and `go test .` in `apps/`.
3. Open a pull request that says what changed and how you tested it.

House rules for the code:

- No libraries, trackers or requests to other servers.
- Old saves must keep working. Clean anything read from storage or a backup before using it.
- Text people typed goes in with `textContent`, never `innerHTML`.
- Only add text, pictures and sounds you made yourself or may share under the MIT license.

Be kind and stay on topic. Insults, harassment and sharing someone's private details are not allowed, and such posts are removed.
