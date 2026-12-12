# D-019 framing evidence (post-settle, live camera)

- Capture mode: `window.__game.settleCamera()` + wait for `framingReport(...).cameraSettled === true`.
- Viewport reviewed visually: **1366x768**.
- Planets reviewed visually (requested): **Venus, Mercury, Saturn, Neptune**.
- Evidence files: `*-1366x768.png` for all NPCs in those planets.

The framing report is now measured from the **live camera** after settle, not from the cached candidate pose.
