# Mavericks Aqua interface

The app implements the [Figma mockup](figma-aqua-redesign.md) on the Music Title Normalizer page in Aqua Controls: frames 01–09 and 01a, in Light and Dark. Figma is the source of truth for layout and artwork. The previous Lion-era interface and its Original UI fallback were removed on 17 December 2026; they remain in Git history before that change.

## Artwork

Every control state is exported from the Aqua Controls components at 2x PNG with its text hidden, in both themes, into `src/renderer/mavericks/art/`. `art.css` maps each image to a CSS variable under `:root` (Light) and `:root[data-theme='dark']`, so components never name a theme. `mavericks.css` paints controls with `border-image`: slice numbers are in 2x image pixels, widths in CSS pixels, and `border-image-outset` restores shadows that render outside a component's box (measured from Figma's render bounds). Text stays live HTML in Lucida Grande, resolved from the host.

### Syncing with Figma

`src/renderer/mavericks/aqua-art.json` lists how each image is exported: component set, variant properties, width, hidden layers, and the app frame instance it is cloned from when overrides matter. After a library change, ask Claude to update this app's artwork: the classic-aqua-ui skill runs the sync, fixes slices and outsets for resized images and checks the result. To run it by hand, open Aqua Controls in Figma with the Aqua runner plugin (the scripts start the bridge themselves), then run:

```bash
npm run aqua:check
```

```bash
npm run aqua:sync
```

`aqua:check` writes nothing and lists new, changed and resized images. `aqua:sync` writes them, regenerates `art.css`, and records each image's size and render outsets in `aqua-art.meta.json`. A resized image or a changed outset means its slices, outsets or background size in `mavericks.css` need checking. The scripts live in the skill (`figma/tools/app-art/`); set `AQUA_SKILL` if it isn't at `~/.claude/skills/classic-aqua-ui`.

The traffic lights are pinned. A fresh render samples them half a pixel differently (26 px instead of 25, same look), so sync reports them without overwriting them. The scroller thumb is cut into a 10 px top cap, a 2 px middle and a 10 px bottom cap, and the title bar keeps its left 200 px.

Two library defects affect exports. The Toolbar menu button's Disabled and Inactive variants do not bind their Menu indicator to `Show indicator`, so the Scan button's artwork for those states was exported with the indicator layer hidden on the instance. Figma frames also draw a 1 px window border and inset their content by one pixel; the native window draws its own border, so app captures sit 1 px up and left of the frames.

Checkbox artwork paints from `.checkbox-box::before`, positioned by the image's render outsets, because the checked Dark glyph's halo and tip extend 2 px above the box and a background would clip them.

## Windows and chrome

All windows use `titleBarStyle: "hidden"` with the native traffic lights hidden. The renderer draws the Mavericks title bar and traffic lights, which call `window:control` (close, minimize, zoom, and title double-click following the system's AppleActionOnDoubleClick setting). Focus and blur set `data-active` on the root, switching chrome, selection and utility panel materials to their Inactive states. The title bar and empty toolbar space are drag regions; controls opt out.

- Main window: 1120 × 640 (minimum 720 × 420). Toolbar with Scan, Apply…, flexible space, Action menu, Song Info toggle and search; scope bar; song table; status bar.
- History: 720 × 440 (minimum 520 × 300), title bar only, outline table and a footer with Restore….
- Preferences: 460 × 292, not resizable, minimize and zoom disabled. A packaged app adds an Updates row for Sparkle's automatic checks, which makes it 460 × 335.
- About: 284 × 276, title bar only, close button only. It follows the Mavericks standard About panel: a 64 pt icon, the name in Lucida Grande 14 bold, then 10 pt lines for the version and build, the credits with links to martinrusetski.com, the source and the license, and the copyright. The design isn't in Figma.

## Behavior

- Scopes: All (Ready, Needs Review and Not Eligible), Ready, Needs Review, Not Eligible and Ignored, on Command-1 to Command-5 in the View menu. The Status column shows in All and Ignored, where statuses are mixed; Artist narrows by its width so Song and Album keep their positions.
- The table is virtualized, sortable and resizable, with click, Shift and Command selection, drag selection, arrow keys, Command-A, Space to check, Escape to deselect and a context menu. Toolbar buttons never take focus from the list, and the list keeps its key selection colour while a menu is open.
- The Action menu and row context menu offer Check, Uncheck, Song Info, Ignore Song (Stop Ignoring in Ignored); the Action menu adds Export Preview… and History.
- Song Info is a utility panel in its own window, so it can be dragged anywhere, including outside the main window. It floats above the app's windows, hides while another app is active, opens without taking focus, and is left out of the Window menu. It follows the highlighted rows and offers Apply this change and Ignore Song; the main window sends it what to show over IPC and carries out its buttons. While it has focus, the main window keeps its active look.
- The first scan shows progress and Stop in the list area (frame 08). Update Library shows a spinner and a mini Stop in the status bar, like Apply. Command-period stops either; Escape also stops the first scan. Stop aborts the library read in the main process, which kills its running `osascript` reads, saves nothing and returns `code: "canceled"`. A stopped first scan returns to Scan Your Library; a stopped update keeps the saved scan.
- Apply… opens a sheet below the toolbar with Cancel as default. While applying, the selection clears, checkboxes disable, written rows dim, the current row shows a spinner, and the status bar shows progress and Stop. The writer reports `done` and `active` persistent IDs with each progress event; Stop finishes the current group. Partial results and preflight failures appear as sheets.
- History groups changes by batch. Restore… first checks the songs in Music, marks songs edited since the change, then asks for confirmation. Forget Batch… is in the batch row's context menu. Dates use the system language with the macOS region (for example `en-PL`), passed to the renderer as the `locale` query parameter.
- Preferences apply immediately and include Super Deluxe. Appearance (Follow System, Light, Dark) is stored under `music-normalizer.interface.v1`; older saves with a `style` field keep their appearance.

Not implemented: Show in Music.

## Source map

| Responsibility | Files |
| --- | --- |
| Theme, focus state and appearance preference | `src/renderer/mavericks/theme.tsx` |
| Control styles and generated artwork variables | `src/renderer/mavericks/mavericks.css`, `art.css`, `art/` |
| Shared controls (chrome, checkbox, buttons, menu, progress) | `src/renderer/mavericks/controls.tsx`, `AlertSheet.tsx` |
| Main window, table and Song Info | `src/renderer/mavericks/MainWindow.tsx`, `SongTable.tsx`, `SongInfoPanel.tsx` |
| History and Preferences | `src/renderer/mavericks/HistoryWindow.tsx`, `PreferencesWindow.tsx` |
| Native windows, menus and IPC | `electron/main.ts`, `electron/preload.cts`, `src/shared/api.ts` |

For a browser fixture with synthetic data, run Vite and open `/?preview=ui`. Append `&window=settings` or `&window=history` for the other windows, `&empty` to start unscanned, `&slow` for an eight-second Update Library to stop, or `&many` for 400 extra rows. `previewApi.ts` loads only in development and never touches Music.

## Validation, 17 December 2026

Type-check and all 206 tests passed. In the browser fixture, the main window, Song Info, Action and context menus, Apply sheet, applying progress with Stop, first launch, scanning, History with Restore… and Preferences were compared with frames 01a and 03–09 in Light, and the main window, menus and Song Info in Dark. On 17 December 2026 every frame gained a Dark copy built from the app (see the [mockup note](figma-aqua-redesign.md)). The native app was checked with the real library for the main window (inactive), Preferences and History. Positions matched the frames to the pixel apart from the frame border offset above.

Scan Stop (added the same day) matched frame 08 to the pixel in the browser fixture, where Stop and Command-period were also tested on Update Library. Against the real library, aborting a read-only scan during its four parallel column reads ended all `osascript` processes and rejected within about 40 ms. The Stop button was not clicked in the native app, because its library already has a saved scan and Update Library finishes too quickly to stop.

Not checked natively: the key-window (active) state, Dark, window dragging and resizing, and a live Apply or Restore. Background capture tools could not focus the window or open the Appearance pop-up without taking over the screen.
