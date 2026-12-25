# Early renewals and member terms

**Renewals.** Approving the same plan again before it ends adds the new days after the current end date
(`plan-renewal.js`). The same applies to extension access and virtual football licences. A different tier or
different Premium games starts today. In Owner tools, untick "Keep the days they have left" to start today
instead, for example to correct a mistake. Access cannot run more than 366 days ahead.

**Reminders before a plan ends** (`plan-reminders.js`). A member gets one email per end date, 3 days before a
plan, extension or virtual football licence ends (1.5 days for a weekly plan). Things that end together share
one email. Emails go out from 08:00 to 20:00 Nigeria time, and a failed one is tried again hourly, five times
at most. **Nothing is sent until the owner switches it on** in Owner tools, Overview. Members can opt out on
their account page. Signed-in members also see a line under the header, whether or not emails are on.
Tests: `test_plan_reminders.js`.

**Terms and Privacy.** Both pages now start with the member rules; the Google Drive backup sections follow
them, because Google's app approval links to these pages. Update the Privacy page when a new outside service
or a new kind of member data is added.

Tests: `test_password_reset_contact.js` (plan approvals on a real server), `test_virtual_automation.js`.
