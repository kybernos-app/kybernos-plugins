# UI boot strategy — guard the premature `readAsks` redraw

- **unit:** `node scripts/test-ui-boot.mjs` must exit 0; also `for f in packages/kybernos-db/test-*-screens.mjs; do node "$f" || exit 1; done`. Required: initial empty approvals draw zero times (`ASKSEEN='[]'`); early boot asks store without drawing until `DT[S.dt]` exists; valid documents draw once per real change, not identical polls; reset polls clear `ASKED` and draw once; non-document pages draw on change; typing stores without drawing.
- **e2e:** In the local sandbox, delay `/kybernos-db/records` >700 ms while `/kybernos-cloud/approvals` answers immediately, empty then one pending item; keep non-GET routes read-only. Load POS home at 1440, light and dark; expect no error overlay, pending stored, home intact. Click `nav:report:Ticket:pay`; expect `doc/Ticket/report`, `Tickets by Payment`, no page errors.
- **vision:** Read delayed-boot home and post-click report screenshots; no error overlay, no visual change from the empty poll, report shows `Tickets by Payment`.
- **capture:** Save home-empty, home-pending and report screenshots at 1440, light and dark, outside git.
- **maquette:** None; runtime boot race. Existing boot DOM (`#side`, `#main`) stays intact.
- **DoD:** Unit/db screen commands exit 0; manual delayed-boot checks hold in both themes; pending approvals stored then displayed once; no error overlay or page error; document and non-document pages redraw once per real change.
