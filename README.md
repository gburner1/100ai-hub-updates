# 100AI Hub updates

The 100AI Hub desktop app checks this repository for new versions.

- `manifest.json`: the latest version, the oldest installed app it works with (`min_shell`), and a SHA-256 checksum for every file.
- `v/<version>/`: the app code for that version (engine and screens only).

The app checks every file's checksum before using an update. If an update fails to start, the app goes back to the installed version. This repository holds no API keys or user data.
