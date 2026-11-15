# Classic Aqua interface

The [15 November 2026 Figma mockup](figma-aqua-redesign.md) is the editable next-iteration design on the app’s page in Aqua Controls. The implementation and validation record below describe the currently installed interface.

Music Title Normalizer uses the Lion-era Classic Aqua direction from the portable [Classic Aqua UI kit](../design-kits/README.md), version 1.13. Light Aqua uses silver Finder chrome, compact source-backed controls and local Lucida Grande. Dark Aqua is the approved custom Midnight Glass palette applied to the same control geometry; it is not a historical Apple dark theme. The kit contains the reusable research, references, galleries and conversion recipes for other apps.

## Appearance and rollback

Settings > General > Style > Original UI restores the previous appearance. Classic Aqua also offers Light Aqua, Dark Aqua and Follow System. Interface preferences use a separate storage key from cleanup rules and synchronize between windows. Appearance changes retain checked rows; cleanup-rule changes rebuild the preview and clear the pending selection.

The original `src/renderer/styles.css` remains unchanged, with SHA-256 `53b110bee545795fcf584839c244d6dd54be11c29dcf47590064668c05ae95ee`. The original installed app is retained locally under `.local-app-backups/2026-10-01-pre-aqua/`. Saved scans and private restore history remain in Application Support.

## Application conventions

- The 24 px title row contains the centered title and native window controls. A separate 40 px toolbar holds filters on the left and Update Library, History and Settings immediately before search on the right.
- Settings is a normal modeless window with General, Editions, Versions and Library tabs. All panes fit at its 600 by 580 px minimum size without a scrolling form. Preferences save immediately.
- Review & Apply uses a modal HTML dialog attached below the toolbar. It clips its opening and closing animation behind that edge, contains keyboard focus, supports Cancel/Escape, and returns focus to the opener. The existing explicit approval and guarded writer remain in place.
- History uses a sidebar with icons and status counts while retaining batch timestamps and result information. Library and History share sortable, resizable headers; a horizontal rail appears only when the columns overflow.
- Native application menus mirror the UI's enabled state. Command-F focuses library search; Command-comma opens Settings. Panel tabs and column resize handles support keyboard navigation.

Toolbar segments and command buttons share the Lion source material and 23 px control boxes around 22 px faces. The segment group has one outer bezel with straight interior joins. Decorative artwork stays at full opacity; only count labels retain reduced opacity. SVG dialog controls, fields, tabs and checks preserve their source proportions. Native scroll rails use the neutral Lion treatment: 15 px rails and 9 px thumbs. Cropped centers overlap their end caps to avoid fractional-width seams.

## Source map

| Responsibility | Files |
| --- | --- |
| Scoped appearance, palette and materials | `src/renderer/aqua/aqua.css`, `appearance.tsx`, `filters.tsx` |
| Source-backed control painting | `src/renderer/aqua/controls.tsx`, `PanelTabs.tsx`, `Progress.tsx` |
| Sheet and menu interaction | `src/renderer/aqua/useAttachedSheet.ts`, `useDialog.ts`, `useCommandMenu.ts` |
| Settings and shared table headers | `src/renderer/components/SettingsWindow.tsx`, `ColumnHeader.tsx` |
| Native windows, menu commands and IPC | `electron/main.ts`, `electron/preload.cts`, `src/shared/api.ts` |
| Artwork and conversion evidence | `src/renderer/aqua/artwork/lion/`, `artwork/reference/finder-lion.webp` |

The app keeps only the artwork it consumes and the matching Lion provenance records. The portable kit retains the broader catalog, original supplied references and preserved Sketch source. Lucida Grande is resolved from the host; Apple font binaries are not bundled.

For a browser fixture with synthetic data, run Vite and open `/?preview=ui`. Append `&window=settings` or `&window=history` for the other windows. `previewApi.ts` is loaded only in development and does not expose a production writer. Browser previews do not prove native window behavior. Use a fresh origin when a browser retains stale modules after reload.

## Validation and remaining work

Checkpoint validation on 2026-10-02: all 178 tests in 18 files passed, the forced TypeScript rebuild and production package build passed, and the built and installed bundles passed strict signature verification. Current documentation links, portable ZIP integrity, absence of bundled font binaries and all 14 Lion artwork source hashes were checked. Temporary drag diagnostics are absent from the packaged main process.

The redesign's recorded browser checks covered both appearances, all Settings panes at their minimum size, panel keyboard navigation, menu focus/dismissal, review-sheet focus containment and return, search, sorting, resizing, matching column boundaries and real horizontal overflow. Native checks covered the separate Settings/History windows, Original UI restoration and opening/cancelling Review & Apply. The latest native sheet check started on Cancel, cycled Tab back to Cancel and restored Review & Apply focus after Escape. No live Music Apply, Restore or Forget was performed for styling QA.

Window dragging remains open after the user's latest report. CSS drag declarations and window-cropped screenshots are not proof of movement. The latest diagnostic attempt did not establish a reliable fix; its experimental CSS reset and temporary compiled-code instrumentation are excluded from this checkpoint. Verify actual native bounds changing when dragging the title and empty toolbar, including Settings/History and after opening/closing Review, before closing this issue. Electron's [custom window interaction documentation](https://www.electronjs.org/docs/latest/tutorial/custom-window-interactions) describes the region contract.

Standalone Safari, VoiceOver, physical display-density checks and live reduced-motion preference testing remain separate. Progress uses real values, but an active live writer was not exercised during the redesign checks.

## Archived iterations

Superseded mockups, prompts, screenshots, eight old skill exports and obsolete app artwork were moved to `.local-app-backups/2026-10-02-redesign-cleanup/`, retaining their original relative paths and bytes. Its manifest verifies 174 files by SHA-256. The archive is ignored by Git and includes private Music screenshots; those are not part of the portable kit or this commit. The historical layout mockups also remain recoverable from earlier Git commits.
