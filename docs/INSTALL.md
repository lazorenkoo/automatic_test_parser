# Install from source

This option runs the project’s open source code instead of downloading our prebuilt EXE/DMG. Electron and other dependencies come from npm. cloudflared comes from Cloudflare’s official repository and is checked using SHA-256.

## Using a ZIP download

1. Install [Node.js 24 or newer](https://nodejs.org/en/download).
2. [Download the source ZIP](https://github.com/lazorenkoo/automatic_test_parser/archive/refs/heads/main.zip).
3. Extract it into a permanent folder, such as Documents/PDMU. Do not run setup from inside the ZIP.
4. On Windows, double-click `Install-Windows.cmd`. On Mac, double-click `Install-macOS.command`.
5. Wait for setup to finish. The app opens and a **PDMU Tests Source** shortcut is created on your Windows desktop or in `~/Applications` on Mac.

If macOS does not open the `.command` file by double-clicking, open Terminal in the project folder and run:

```sh
bash Install-macOS.command
```

You can close the setup window when it finishes. The shortcut launches the app without a terminal window. Start-at-login and sleep-prevention settings are available just as in the prebuilt app.

**Keep the source folder in its current location.** The shortcut and start-at-login entry use it. Installation and public links require internet access; document processing and local quizzes work offline.

The app interface remains in Ukrainian. These instructions describe the controls in English; your questions and answer options are not translated.

## Using Git

Install Git and Node.js 24+, then run:

```sh
git clone https://github.com/lazorenkoo/automatic_test_parser.git
cd automatic_test_parser
npm run install:source
```

To run manually without creating a shortcut:

```sh
npm ci
npm run desktop:prepare
npm start
```

On Windows, you can run npm commands in Command Prompt. If PowerShell restricts `npm.ps1`, use `npm.cmd` instead of `npm`.

## Updating

Quit the app using its tray or menu bar icon. For a Git installation, run `git pull`, then `npm run install:source`. For a ZIP installation, download a fresh copy into a new permanent folder and run its setup script to update the shortcut. If needed, turn start-at-login off and on again so it uses the new folder. Your quizzes are stored separately in your user profile.

The prebuilt app and source installation share the same local library. Only one instance can run at a time.
