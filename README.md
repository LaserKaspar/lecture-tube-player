# TUgether - Lecture Tube Player

Injects a custom player into TUWEL OpenCast pages, fixes navbar not hiding, adds shortcuts and support for watchtogether.

For watchtogether just click the button below the player and share the link.

The player will then sync progress, pause/play and speed between the clients. (The prebuilt extension will connect you to a websocket at: "wss://tugether.roisplitt.at")

Feedback for the extension is very welcome. I have only tested it in a firefox based browser, if you need another browser, open an issue.

## How it looks

![example image](media/example.png)

## What it does - Features

- Remember settings & progress (on a per video basis not globally like the original player)
- Watchtogether (all party members need the extension)
  - Cursors are synced too!
- More granular speed options
- Subtitles (Click them if they cover content, and they will move.)
- Keyboard shortcuts
  | Key             | Action                  |
  | --------------- | ----------------------- |
  | Space (` `)     | Toggle play/pause       |
  | F / F11         | Toggle fullscreen       |
  | O               | Increase playback speed |
  | U               | Decrease playback speed |
  | Arrow Right / L | Seek forward            |
  | Arrow Left / J  | Seek backward           |
  | Arrow Up        | Increase volume         |
  | Arrow Down      | Decrease volume         |
  | M               | Mute / Unmute           |

## How to get it - Building

This extension is tested with firefox, but it might also work with other browsers as extensions are somewhat standardized, if not please open an issue.

You might need to disable signatures to install unsigned extensions in about:config.
```
xpinstall.signatures.required = false
```

To build the extension, you run

```
bun run build
```

After building you will get a .zip file in the newly created dist folder.

You can also get the extension via the github release.

Add the extension in about:debugging for testing. Or install it normally via file.