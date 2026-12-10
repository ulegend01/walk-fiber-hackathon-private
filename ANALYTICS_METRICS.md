# Walk analytics: what is real today (2026-12-11)

## Derived from existing database records (historical, trustworthy)
Registrations (4 accounts: all unclassified, none labelled independent), communities (2), accepted friendships (1), free challenges (1), sponsored campaigns (2, both funded), reward claims (2 paid), wallet deposits credited (1), withdrawals paid (1), feedback items. These cannot tell you who is *active*.

## Collected only from this release onward (events)
App opens/screen views, onboarding, Health Connect connection, first sync, goal set, first challenge, community/friend/challenge actions, wallet and faucet screens, sync failures and API errors. Events begin when Candidate 12 (1.4.1) is installed and send events; Alpha 2 phones send none. Nothing earlier is reconstructed. Until the first event arrives, Walk Admin shows **Insufficient data** for these.

## Definitions
- **Active user:** an account/install that sent `app_open` or `screen_view` in the window (1/7/30 days). Background API polling and server-side requests are not counted; only events sent by the app UI.
- **Returning user:** active on a later day than their first event (visible once at least two days of tracking exist).
- **Download request:** a GET of the Android download link, counted once per request with a salted visitor hash. It is NOT an install and repeated downloads by one person are not installs. Note: the one request recorded so far was the operator's own checksum verification.
- **Retention D1/D7/D30:** shown only after more than N days of tracking; never estimated.
- **Cohorts:** every account is "unclassified" until an administrator labels it development, owner_test, synthetic or independent. Fixture/synthetic accounts and the owner's own accounts must be labelled so; only "independent" counts as genuine external users (currently 0).
- **Privacy:** events carry a random install code and a short allow-list of labels. No steps, health records, location, invoices, passwords or free text.
