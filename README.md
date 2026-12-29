# Shift Log

A phone app for logging work shifts and checking them against a 4-weekly payslip.

- Usual shifts fill in each week. Confirm them, change them, mark them as not worked, or add extras.
- Enter the hours and pay from a payslip to see whether they match.
- Hours and pay are saved on the phone only. Use Settings > Save a backup.
- Extra time worked in the 2 weeks up to payday is expected on the next payslip, not this one.
- Optional reminders after usual shifts. A separate private sender holds only the phone's push address and usual finish times, and sends empty messages.

No build step. `calc.js` does the sums, `app.js` the screens. Run the tests with `node --test test/calc.test.js`.
When any file changes, raise `VERSION` in `sw.js` so phones pick up the update.

The font is Bricolage Grotesque, under the licence in `FONT-LICENSE.txt`.
