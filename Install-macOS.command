#!/bin/bash
set -e
cd -- "$(dirname -- "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Install Node.js 24 LTS from https://nodejs.org/en/download first."
  echo "Then open this file again."
  read -r -p "Press Enter to close. "
  exit 1
fi
if node scripts/install-source.mjs; then
  echo "You can close this window. Next time open PDMU Tests Source in Applications."
else
  echo "Installation failed. See the message above."
fi
read -r -p "Press Enter to close. "
