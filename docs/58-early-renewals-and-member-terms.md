# Early renewals and member terms

**Renewals.** Approving the same plan again before it ends adds the new days after the current end date
(`plan-renewal.js`). The same applies to extension access and virtual football licences. A different tier or
different Premium games starts today. In Owner tools, untick "Keep the days they have left" to start today
instead, for example to correct a mistake. Access cannot run more than 366 days ahead.

**Terms and Privacy.** Both pages now start with the member rules; the Google Drive backup sections follow
them, because Google's app approval links to these pages. Update the Privacy page when a new outside service
or a new kind of member data is added.

Tests: `test_password_reset_contact.js` (plan approvals on a real server), `test_virtual_automation.js`.
