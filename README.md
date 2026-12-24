# HuntPDF test app

Try the HuntPDF app before it reaches the app stores, and tell us what does not work.

## Try it

| Your device | How |
|---|---|
| Any phone, tablet or computer | Open **https://huntpdf.com/app** in your browser. Nothing to install. |
| iPhone or iPad | Open https://huntpdf.com/app in Safari, tap Share, then **Add to Home Screen**. |
| Android phone or tablet | Download `HuntPDF-test.apk` from [Releases](../../releases). Android will ask you to allow the install. |

The Android test file is signed with a test key. When the store version comes, remove the test app first. Save your files outside the app before you remove it.

## Report a problem

Open [Issues](../../issues/new/choose) and pick **Report a problem**. No GitHub account? Write to get@huntpdf.com.

**Reports are public. Do not attach private documents**, passwords, or pictures that show personal details. Tell us what kind of file it was instead.

## What to test

- Open, read, merge, split, compress and sign a PDF
- Scan paper with the camera: pages are straightened, turned the right way up and cleaned by themselves
- Lock a PDF with a password and open it again
- Use the app with the internet off
- Close the app in the middle of a job and open it again
- Press the microphone in the search box and say what you want to do
- Your own language, large letters and dark mode

## What is in this project

- `dist`: the finished app, the same files that huntpdf.com/app gives your browser
- `android` and `ios`: the shells that put it on a phone
- `tests`: automatic checks on Android and iOS

Most tools work on your device. Tools marked as online send your file to HuntPDF's server, which deletes it after processing.

© HuntPDF. You may install and test the app. Other use of the HuntPDF name, design or code needs permission. Open-source parts keep their own licences.
