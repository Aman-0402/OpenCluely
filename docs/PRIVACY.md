# GhostCue Privacy Policy (draft)

> Draft for review. Have a lawyer check it before you publish it or sell the app, and fill in the bracketed parts.

Last updated: [date]

GhostCue is a desktop app. It runs on your computer. The publisher ([your name or company], [contact email]) does not run a server that receives your data, and the app has no analytics or telemetry.

## What stays on your computer
- Your settings and your Gemini API key, stored in a file called `.env` in the app's data folder.
- Your chat history and session memory.
- Speech recognition when you use local Whisper: audio is transcribed on your PC and is not sent anywhere for that step.
- Log files in `.GhostCue/logs` in your user folder. They can include the first part of recent questions and transcripts. Delete the folder at any time.

## What is sent to other services, and why
- **Google Gemini**: the text you type or speak, and screenshots you capture, are sent to Google to produce answers. Google's terms and privacy policy apply to that data. Use your own API key; usage is billed to or limited by your Google account.
- **Microsoft Azure Speech** (only if you choose it): your audio is sent to Microsoft to be transcribed.
- **GitHub** (installed builds): the app checks GitHub for new versions. GitHub sees a normal web request from your IP address.
- **Downloads during setup**: Python (python.org), PyTorch (pytorch.org), and Whisper model files are downloaded from their official sources when you approve the install.

## Screen capture and audio
GhostCue captures your screen or system audio only when you ask it to (capture button, area select, or by starting listening). Nothing is captured in the background.

## Your choices
- Delete the app's data folder and `.GhostCue` folder to remove local data.
- Revoke your Gemini key at aistudio.google.com/apikey at any time.
- Turn off update checks by setting the environment variable `GHOSTCUE_DISABLE_UPDATES=1`.

## Contact
[contact email]
