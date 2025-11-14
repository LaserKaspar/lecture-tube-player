# Lecture Tube Player

Injects a custom player into TUWEL OpenCast pages, fixes navbar not hiding, adds shortcuts and support for watchtogether.

For watchtogether just add a "tugether=roomname" urlparameter like this: 
`https://tuwel.tuwien.ac.at/mod/opencast/view.php?id=1111111&tugether=fastlearners`
and share the link.

The player will then sync progress, pause/play and speed between the clients. (The prebuilt extension will connect you to a websocket at: "tugether.roisplitt.at")

Feedback for the extension is very welcome. I have only tested it in a firefox based browser, if you need another browser, open an issue.

## Building / Debugging

Add the extension in about:debugging for testing in firefox

```
bun run build
bun run watch
```