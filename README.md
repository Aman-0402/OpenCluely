<div align="center">

# GhostCue

**An AI copilot that hears the question and writes the answer, on an overlay screen sharing cannot see.**

_Formerly OpenCluely and Echoly._

<p>
  <a href="https://github.com/Aman-0402/GhostCue/releases/latest"><img src="https://img.shields.io/github/v/release/Aman-0402/GhostCue?style=for-the-badge&label=Latest&color=111111&labelColor=000000" alt="Latest release" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-Apache%202.0-111111?style=for-the-badge&labelColor=000000" alt="Apache 2.0 license" /></a>
  <img src="https://img.shields.io/badge/Platform-Windows%2010%20%7C%2011-111111?style=for-the-badge&labelColor=000000" alt="Windows 10 and 11" />
</p>

<a href="https://aman-0402.github.io/GhostCue/">Website</a> &nbsp;|&nbsp;
<a href="#how-it-works">How it works</a> &nbsp;|&nbsp;
<a href="#tech-stack">Tech stack</a>

</div>

## Demo

https://github.com/user-attachments/assets/896a7140-1e85-405d-bfbe-e05c9f3a816b

## What it is

GhostCue is a Windows desktop app for technical interviews, lectures and practice sessions. It puts a small set of floating windows on your screen. Zoom, Google Meet, Microsoft Teams, Discord and OBS do not capture them, so you can read the answer while the call sees nothing.

It listens to the call audio or your microphone, works out which sentences are questions, and streams an answer from Google Gemini into the overlay and a chat panel. You can also grab a screenshot or a region of the screen and ask about what is on it.

Speech recognition can run entirely on your own PC. The only thing that leaves your machine is the question you send to the AI provider.

## What it does

- **Answers only the questions.** In live listening mode it follows a conversation, ignores statements and small talk, and replies to a question once the speaker pauses.
- **Hears the other side.** It captures system audio (what the interviewer says through your headphones) as well as your microphone.
- **Reads your screen.** Full-screen and area capture go straight to Gemini as images, with no slow OCR step.
- **Stays out of the capture.** Windows are excluded from screen sharing and recording, and can hide themselves the moment a share starts.
- **Remembers the conversation.** Follow-ups, edge cases and optimisations keep their context.
- **Fits the task.** Answer styles for programming, data structures and algorithms, and business and AI topics, with the language you pick for code.
- **Sets itself up.** A first-run wizard checks your CPU, memory and GPU, recommends a speech model that suits the PC, and walks you through getting a free Gemini key.
- **Clear with Undo.** Clearing the chat is instant, and an Undo button stays for a few seconds.

## How it works

```mermaid
flowchart LR
    A[Call audio<br/>or microphone] --> B[Voice activity<br/>detection]
    B --> C[Whisper<br/>speech to text]
    S[Screenshot or<br/>area capture] --> E
    C --> D{Is it a<br/>question?}
    D -- no --> X[Ignored]
    D -- yes --> E[Gemini<br/>with session memory]
    E --> F[Streamed answer in<br/>overlay and chat]
```

1. **Capture.** The app records system audio through Windows loopback capture, or your microphone. Voice-activity detection finds where an utterance starts and stops, so sentences are not cut at fixed intervals. A screenshot or area capture can be sent instead.
2. **Transcribe.** A persistent Python worker runs OpenAI Whisper locally, on the GPU when CUDA is available. Azure Speech is an optional cloud alternative.
3. **Decide.** In listening mode the prompt tells Gemini to reply with a marker when the speaker did not ask a question. The app keeps the UI quiet in that case, and waits for a short pause (1 to 3 seconds, configurable) before answering a real question.
4. **Answer.** Gemini receives the text or image together with the whole conversation so far, and the reply streams token by token into the overlay, the chat window, or both. Code comes back in highlighted blocks.
5. **Hide.** Every window uses the operating system's capture-exclusion flag, so it appears on your display but not in recordings or shares.

## Tech stack

| Area | Technology |
|---|---|
| Desktop shell | Electron 29, Node.js (CommonJS) |
| Interface | Plain HTML, CSS and JavaScript windows, Tailwind CSS, Font Awesome, no framework or bundler |
| AI | Google Gemini through the `@google/genai` SDK, streaming responses and image input |
| Speech to text | OpenAI Whisper in a long-lived Python worker (optional CUDA acceleration), or Azure Speech |
| Audio capture | Windows loopback capture through Electron's display-media handler, plus the Web Audio API for the microphone |
| Rendering | `marked` for Markdown, Prism for syntax highlighting |
| System checks | Hardware, driver and runtime detection to recommend a Whisper setup |
| Logging | `winston` with daily rotating files |
| Packaging | `electron-builder` (NSIS installer), `electron-updater` for updates |
| Tests | Node's built-in test runner |
| Website | Static HTML and CSS on GitHub Pages |

## Keyboard shortcuts

| Action | Shortcut |
|---|---|
| Screenshot capture | `Ctrl + Shift + S` |
| Area capture | `Ctrl + Shift + A` |
| Start or stop listening | `Alt + R` |
| Show or hide all windows | `Ctrl + Shift + V` |
| Toggle click-through | `Ctrl + Shift + I` or `Alt + A` |
| Open chat | `Ctrl + Shift + C` |
| Clear session memory | `Ctrl + Shift + \` |
| Settings | `Ctrl + ,` |

## Privacy

GhostCue has no analytics and sends no telemetry. Speech recognition runs on your PC when you use local Whisper, and your conversation history stays on your device. The questions and screenshots you ask about are sent to Google Gemini to produce an answer (and audio goes to Azure only if you choose Azure Speech). Packaged builds also check GitHub for new versions.

## Limitations

- Windows 10 and 11 only. Capture exclusion and system-audio capture rely on Windows features, and macOS and Linux are not supported.
- Gemini is the only AI provider wired in today.
- Local Whisper needs Python on the machine and a download of a few hundred megabytes up to a few gigabytes, depending on the model.

## Responsible use

GhostCue is built for learning and practice. You are responsible for following the rules of any interview, exam or meeting you use it in, and the policies of the organisations involved.

## License and credits

Released under the Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).

GhostCue is a modified version of [OpenCluely](https://github.com/TechyCSR/OpenCluely) by TechyCSR, redesigned and extended by Aman. Thanks also to Google Gemini, OpenAI Whisper, Azure Speech and Electron, and to [Vysper](https://github.com/varun-singhh/Vysper) for early UI inspiration.

<div align="center">

Built by [Aman](https://github.com/Aman-0402)

</div>
