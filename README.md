# Shift Log

A phone app for logging work shifts and checking them against a 4-weekly payslip.

- Usual shifts fill in each week. Confirm them, change them, mark them as not worked, or add extras.
- Enter the hours and pay from a payslip to see whether they match.
- Everything is saved on the phone only. Nothing is sent anywhere. Use Settings > Save a backup.

No build step. `calc.js` does the sums, `app.js` the screens. Run the tests with `node --test test/calc.test.js`.
When any file changes, raise `VERSION` in `sw.js` so phones pick up the update.

The font is Bricolage Grotesque, under the licence in `FONT-LICENSE.txt`.
