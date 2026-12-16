# PDMU Tests

Create and host quizzes on your own computer. No AI, Telegram, payments, or access codes required.

## Download the app

| Platform | Download |
| --- | --- |
| Windows 10/11, Intel/AMD x64 | [Windows installer](https://github.com/lazorenkoo/automatic_test_parser/releases/latest/download/PDMU-Tests-Windows-x64.exe) |
| Mac with Apple Silicon (M1 or newer) | [Apple Silicon app](https://github.com/lazorenkoo/automatic_test_parser/releases/latest/download/PDMU-Tests-macOS-arm64.dmg) |
| Mac with an Intel processor | [Intel app](https://github.com/lazorenkoo/automatic_test_parser/releases/latest/download/PDMU-Tests-macOS-x64.dmg) |

**Windows:** open the installer. **Mac:** open the DMG and drag the app into Applications. The ready-made app does not require Node.js.

Builds are generated from this repository using GitHub Actions. SHA-256 checksums are included with the downloads. The app does not have a commercial signing certificate, so your operating system may ask you to approve its first launch. On macOS, use **System Settings → Privacy & Security → Open Anyway** if that option is offered.

## Install from source

1. Install [Node.js 24 or newer](https://nodejs.org/en/download).
2. [Download the source ZIP](https://github.com/lazorenkoo/automatic_test_parser/archive/refs/heads/main.zip) and extract it into a permanent folder.
3. Run **Install-Windows.cmd** or **Install-macOS.command**.

The setup downloads dependencies, creates a **PDMU Tests Source** shortcut, and opens the app. It does not use our prebuilt EXE. Keep the source folder: the shortcut needs it.

[Full installation instructions and Git commands](docs/INSTALL.md)

## Use the app

The app interface is currently in Ukrainian. Uploaded questions and answers keep their original language.

1. Add a PDF, DOCX, DOC, TXT, or JSON file, up to 30 MB.
2. Choose the number of answer options and the correct option position, or upload a separate answer key.
3. Review the extracted questions and answers. Highlighting and asterisks do not automatically determine the answer key. PDFs must contain selectable text; scanned-page OCR is not included.
4. Choose an expiration period: 1, 3, 7, or 30 days, or no expiration. Create the quiz and copy its public link.
5. Use the quiz list to open, rename, pause, or delete quizzes.
6. To combine quizzes, select two or more using their checkboxes and click the merge button. Set a name and expiration period for the new quiz. Questions follow the order of the quizzes in the list; repeated questions and correct answers are preserved. The original quizzes remain available.

Visitors can open public links on their phones using any internet connection. They do not need an account or app. A single server and connection serve all quizzes. Management access is restricted to the desktop app using a random local key; quiz visitors cannot edit your library.

### Hosting and temporary links

**Your computer must stay on and connected to the internet.** Quizzes become unavailable while it is asleep, shut down, or offline. Public addresses can change after reconnection; copy the current links from the app.

The app checks Cloudflare Quick Tunnel and the free localhost.run service through system SSH, selects the first working connection, and stops the other. It repeats this process after a connection failure. No account or personal SSH keys are required. Both services provide temporary addresses without availability guarantees and may limit bandwidth. The online status appears only after the public address has been checked.

### Settings

- **Start at login:** launch the app after you sign in. On Mac, keep the installed app in Applications.
- **Prevent sleep while running:** prevent automatic sleep while the app runs. The display can still turn off. This does not override manual sleep or closing a laptop lid.

Closing the window keeps the server running in the background. To stop it, quit from the PDMU Tests tray or menu bar icon. Quitting releases sleep prevention.

### Local data

- Windows: `%APPDATA%/PDMU Tests/library.json`
- macOS: `~/Library/Application Support/PDMU Tests/library.json`

To back up your quizzes, quit the app and copy this file. Expired quizzes remain in the library until deleted. Older server data in `data/` is preserved but is not imported automatically.

## Development

Node.js 24+:

```sh
npm ci
npm run desktop:prepare
npm start
```

```sh
npm test
npm run desktop:build
```

The build downloads the official `cloudflared` binary, verifies its SHA-256 against GitHub release metadata, and includes it in the installer. `vendor/` and `release/` are not committed. Build output is placed in `release/`. Build Windows packages on Windows and Mac packages on a Mac with the matching architecture.

For server debugging, use `npm run server`: loopback only, without browser management access or an automatic tunnel. Use `npm start` for the desktop app.

## Releases

`.github/workflows/desktop.yml` builds Windows x64, Mac Intel, and Mac Apple Silicon. Manual workflow runs produce downloadable Actions artifacts. Pushing a version tag, such as `v2.0.0`, publishes EXE/DMG files after all three platforms pass their builds and checks. End users do not need Cloudflare accounts or API keys.

cloudflared is distributed under [Apache-2.0](https://github.com/cloudflare/cloudflared/blob/master/LICENSE).

Optional live connection check: `npm run smoke:internet`. Local-only check: `node scripts/smoke-desktop.mjs --local`. Check the fallback service: `node scripts/smoke-desktop.mjs --fallback`.
