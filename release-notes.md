See CHANGELOG.md for the v0.2.3 entry.

**Three portable builds, one file each, nothing to install.** Each carries its own
Python runtime and the prerendered pages; on first launch it unpacks into the user's cache
directory, starts the server on `127.0.0.1:8722` and opens the browser. Every file is
published with its SHA-256.

| System | File | First launch |
| --- | --- | --- |
| Windows x64 | `PVScale.exe` | Double-click. Unsigned, so SmartScreen asks once. |
| Linux x86_64 | `PVScale-x86_64.AppImage` | `chmod +x`, then double-click; without FUSE, `--appimage-extract-and-run`. |
| macOS Apple Silicon | `PVScale-macos-arm64.zip` | Unzip, then right-click → Open on `PVScale.app`: ad-hoc signed, not notarised. |

Made with <3 by Lasout and AI
