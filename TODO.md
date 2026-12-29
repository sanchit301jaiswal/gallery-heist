# TODO

## Must finish for a shippable build

- [ ] Automated browser test of the thief loop end to end (photo → forge modal → swap → bank)
      and of the security loop (inspect → rehang → arrest) driven through the real UI.
- [ ] Visual polish pass on the museum: wall detail, stronger light contrast, painting
      spotlights, better carpet and ceiling read.
- [ ] Verify the reconnection path (server holds a seat 60s, client rejoins from
      sessionStorage) in a real browser.
- [ ] PeerJS host-authoritative transport for the static build (seam already exists).
- [ ] Deployment: static front end + socket server host, or the peer build.

## Should do

- [ ] Balance pass: target value, suspicion rates, timer length, arrest radius.
- [ ] Better arrest feedback for the thief (why was I arrested?).
- [ ] Spectator view for players who join after the start.
- [ ] Mobile/touch fallback (currently desktop only).
- [ ] Performance measurement on real hardware; the test box is software-rendered.

## Known non-issues

- The 350 ms action cooldown is intentional (anti-spam); tests fast-forward it.
