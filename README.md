# CLAN 9QR — Launcher Updates

This public repository is used only to distribute signed-off Windows launcher update releases for CLAN 9QR.

## For users

Install the latest setup package from the [Releases page](https://github.com/abdualhmead/clan-9qr-updates/releases). Once a launcher build configured for this repository is installed, it can check GitHub Releases for newer versions and download compatible updates automatically.

## Release publishing

Publish Windows NSIS builds from the launcher source repository using `electron-builder` with the GitHub publisher configured for owner `abdualhmead` and repo `clan-9qr-updates`. Each release must include the generated installer and update metadata files (`latest.yml` and referenced blockmap files, when generated).

Do not upload source code, credentials, tokens, or private configuration to this repository.
