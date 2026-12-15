# Website capture provenance

The three JPEGs are privacy-safe captures of the Walk interface on an authorized Android device. They replace the private screenshots excluded from this separate repository. The approved website layout and styling are unchanged.

The capture build used a distinct application ID and a loopback-only, isolated Walk API and SQLite database. A dedicated demonstration account was registered through the app. No activity records, transactions or rewards were seeded. Health Connect permission was not granted to the capture app. The images therefore show the genuine no-activity and permission states. The challenge list contains the app’s built-in free challenge definitions.

Only the image crop and JPEG encoding were changed to remove Android system bars and image metadata. No activity values or chart bars were invented. The isolated app and its local port forwarding were removed after capture. The original Walk installation and its data were retained.

Copies under `website-lab/site/img` and `backend/public/site/img` are byte-identical. No live website deployment was changed.
