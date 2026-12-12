# Owner checklist (things only you can do)

One short list. None of it blocks development; I keep working while you do these. Tick off in this order (most valuable first).

## Decisions and approvals
1. **Done, no action:** backend deployed 11 Dec 19:37 (safe restart, snapshot kept); the three Round test campaigns are now development visibility.
2. **Done, no action:** the live Wallet claim journey was verified on your phone (11 Dec): 395 new steps approved, Wallet showed 0.25 CKB ready, Claim credited milestones 2 and 3, the balance rose by 0.25 CKB and the row became "In wallet".
2b. **Publish 1.4.8?** Not before the checks and your explicit approval. The current candidate is not published.
3. **Repository access for judges** (code may stay private but must be available to them): choose how. Nothing has been uploaded.
4. **Register on CKBoost** and watch for the "final quest" that opens in the last week.

## Things only you can do on a phone (one sitting, ~30 minutes)
5. **Sponsor-side review screen on a real device.** Needs a second phone, or a disposable account on yours. The review data and the new "If you approve" summary are tested through the API and automated tests, but I have not seen the screen on a device, because that needs a second account signed in and I will not enter any password. Easiest: register a throw-away account on another phone, create a small fixed-reward campaign (from Walk Wallet), let your main account join, walk, submit, then review with the throw-away account.
6. **Signed-out and returning**: Profile → Sign out, open a campaign link, confirm the guest page, create or sign in, confirm you land back on the campaign. (I cannot type your password.)
7. **Large font**: Settings → Display → Font size to largest, open Walk, check Home, a campaign and the wallet. **Offline**: airplane mode with Walk open; check it explains instead of failing. Switch back afterwards. I did not touch phone-wide settings.
8. **Health Connect revoke and recovery**: Settings → Health Connect → Walk → remove steps permission, reopen Walk, confirm the prompts, restore it.
9. **Account switching and session expiry**: sign out and sign in as a second account and back; leave a session unused for a long period or after a password change and confirm the sign-in prompt.
10. **Install-and-return from a shared link on a phone without Walk** (second person/phone): scan a campaign QR, install, register, check you land on the campaign.
11. **Real sharing**: from the share sheet, share an image to WhatsApp/Messages and a link as a message; confirm the other person receives and opens them.

## For the submission
12. **Record the demo video** showing the direct Fiber payout (follow `DIRECT_PAYOUT_EVIDENCE.md`).
13. **Edit the README, the story/business text and the submission summary in your own words** (the organisers penalise unedited AI text) and read `FOUNDER_LEARNING_GUIDE.md`.
14. **Talk to 3–5 real potential sponsors or users** and write down what they actually say. Nothing counts as traction until independent people use Walk (`TESTER_KIT.md`).
15. **Keep the laptop awake and on power**, and test the public address from mobile data on submission day. No reboot happens without your approval.
16. **Send me Neon's wording if it contains anything beyond what you pasted**, so I can add it to `HACKATHON_GUIDANCE.md`.

## Budget
6.3 of 10 CKB gross counted; 3.7 left. No further payment is made unless it is inside that cap.

## 1.4.9 verification (needs a phone)
1. Plug the phone in (USB debugging) so 1.4.9 can be installed over 1.4.8 keeping data; check goal, wallet and campaigns are unchanged.
2. On a second phone (or a friend's), install 1.4.9 fresh: Create account → pick goal → Connect Health Connect (you grant it) → Home. Open Profile: it must show you signed in. Close and reopen Walk: still signed in.
3. Only then mark the three feedback items resolved and approve publishing 1.4.9.
