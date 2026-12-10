# Chrome Web Store listing — Saber Recorder

## Store listing tab
- **Name:** Saber Group Recorder (comes from the manifest)
- **Summary (≤132 chars):** Record Saber Group Academy online lectures and upload them to the lecture's Drive folder. Academy staff only.
- **Category:** Education
- **Language:** Arabic
- **Description:**

  إضافة تسجيل المحاضرات الأونلاين الخاصة بأكاديمية Saber Group.
  بتسجّل الشاشة وصوت الجهاز والمايك، وبتحفظ نسخة على جهاز المدرّب، وبترفع التسجيل تلقائياً على Drive الأكاديمية في فولدر المحاضرة الصح.

  ⚠️ الإضافة شغالة لموظفي ومدرّبي الأكاديمية بس. لازم يكون عندك حساب في نظام التدريب (training.sabergroupacademy.com) وتربطه بالإضافة.

  Online lecture recorder for Saber Group Academy. Records the screen, system audio and microphone, keeps a copy on the trainer's device, and uploads it to the academy Drive in the right lecture folder. Works only for academy staff with a linked account in the academy training system.

- **Icon:** icons/icon128.png
- **Screenshots:** at least 1, 1280×800 (or 640×400). Take one of the recorder window during a test lecture.
- **Small promo tile:** 440×280 (optional).

## Privacy tab
- **Single purpose:** Record the academy's online lectures and upload each recording to the correct lecture folder in the academy Google Drive.
- **Permission justifications:**
  - `tabCapture`: capture the lecture tab's video and audio when the trainer presses Record.
  - `activeTab`: pick the tab the trainer is on (the Meet lecture) as the recording source.
  - `scripting`: check inside the Meet tab whether the trainer is still in the call, to stop or warn correctly.
  - `storage`: keep the account link and recording settings.
  - `unlimitedStorage`: buffer long recordings (2+ hours) locally until upload finishes, so nothing is lost if the connection drops.
  - `downloads`: save the local copy of the recording to the trainer's Downloads folder.
  - `notifications`: tell the trainer when an upload finishes or a recording is interrupted.
  - Host `https://www.googleapis.com/*`: upload the recording to the academy Google Drive.
  - Host `https://us-central1-sg-tms-v2.cloudfunctions.net/*`: the academy training system API (account link, lecture list, upload sessions).
- **Remote code:** No, all code is in the package.
- **Data usage:** check "Personally identifiable information" (staff name/email from the linked account) and "Website content" (the recorded lecture). Check all three certifications (not sold, not used for unrelated purposes, not for credit).
- **Privacy policy URL:** https://github.com/SaberGD/saber-recorder/blob/main/store/PRIVACY.md

## Distribution tab
- **Visibility:** Public (anyone can find it; it only works with a linked academy account). Unlisted if it should not show in search.
- **Regions:** all.

## After the first publish
The Store gives the extension a new ID (the store refuses the `key` field). Add that ID to `VITE_RECORDER_EXTENSION_IDS` in the training system build so training.sabergroupacademy.com can talk to the Store copy, then deploy the site.
