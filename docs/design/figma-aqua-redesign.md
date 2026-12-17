# Figma Aqua mockup - 15 November 2026

This is the editable design for the next UI iteration, on the [Music Title Normalizer page in Aqua Controls](https://www.figma.com/design/NpLbSJ8BO7o6LCNmMcqpKB/Aqua-Controls?node-id=3-2). Martin's earlier screen stays as [00](https://www.figma.com/design/NpLbSJ8BO7o6LCNmMcqpKB/Aqua-Controls?node-id=273-50279) for reference. Music examples are fictional. The app implements these frames as of 17 December 2026; the [design guide](README.md) records the implementation and its verification.

## Frames

- [01 · Ready to Apply](https://www.figma.com/design/NpLbSJ8BO7o6LCNmMcqpKB/Aqua-Controls?node-id=273-98701)
- [01a · All](https://www.figma.com/design/NpLbSJ8BO7o6LCNmMcqpKB/Aqua-Controls?node-id=328-3567) (17 December 2026: adds the Status column)
- [02 · Needs Review with Song Info](https://www.figma.com/design/NpLbSJ8BO7o6LCNmMcqpKB/Aqua-Controls?node-id=273-100169)
- [03 · Action menu](https://www.figma.com/design/NpLbSJ8BO7o6LCNmMcqpKB/Aqua-Controls?node-id=273-101424)
- [04 · Apply sheet](https://www.figma.com/design/NpLbSJ8BO7o6LCNmMcqpKB/Aqua-Controls?node-id=273-103050)
- [05 · Applying](https://www.figma.com/design/NpLbSJ8BO7o6LCNmMcqpKB/Aqua-Controls?node-id=273-104618)
- [06 · History window](https://www.figma.com/design/NpLbSJ8BO7o6LCNmMcqpKB/Aqua-Controls?node-id=273-106157)
- [07 · First launch](https://www.figma.com/design/NpLbSJ8BO7o6LCNmMcqpKB/Aqua-Controls?node-id=273-106752)
- [08 · Scanning](https://www.figma.com/design/NpLbSJ8BO7o6LCNmMcqpKB/Aqua-Controls?node-id=273-107104)
- [09 · Preferences](https://www.figma.com/design/NpLbSJ8BO7o6LCNmMcqpKB/Aqua-Controls?node-id=273-92684)

### Dark

Each frame has a Dark copy directly below the Light set (17 December 2026): [01](https://www.figma.com/design/NpLbSJ8BO7o6LCNmMcqpKB/Aqua-Controls?node-id=337-74098), [01a](https://www.figma.com/design/NpLbSJ8BO7o6LCNmMcqpKB/Aqua-Controls?node-id=337-74317), [02](https://www.figma.com/design/NpLbSJ8BO7o6LCNmMcqpKB/Aqua-Controls?node-id=337-74639), [03](https://www.figma.com/design/NpLbSJ8BO7o6LCNmMcqpKB/Aqua-Controls?node-id=337-74785), [04](https://www.figma.com/design/NpLbSJ8BO7o6LCNmMcqpKB/Aqua-Controls?node-id=337-75015), [05](https://www.figma.com/design/NpLbSJ8BO7o6LCNmMcqpKB/Aqua-Controls?node-id=337-75240), [06](https://www.figma.com/design/NpLbSJ8BO7o6LCNmMcqpKB/Aqua-Controls?node-id=337-75462), [07](https://www.figma.com/design/NpLbSJ8BO7o6LCNmMcqpKB/Aqua-Controls?node-id=337-75603), [08](https://www.figma.com/design/NpLbSJ8BO7o6LCNmMcqpKB/Aqua-Controls?node-id=337-75632), [09](https://www.figma.com/design/NpLbSJ8BO7o6LCNmMcqpKB/Aqua-Controls?node-id=337-75660). They use the same linked instances with `Theme: Dark`. Colours set on the frames themselves follow the app's Dark CSS: window `#2b2c2e`, panels and footers `#292929`, rules `#1c1c1c`. Text binds to the library's Aqua / Dark text variables, which the app's Dark CSS matches: text `#e8e8e8`, secondary text `#aeaeae`, status text `#cfcfcf`, struck text `#9c9c9c` (`#fff` in a selected row).

### Parity with the app, 17 December 2026

Both themes were compared with the browser fixture and the Light frames brought in line: Show in Music is hidden in the Action menu, with Check disabled and Uncheck highlighted for a checked row; the selected filter pill hugs its label (the library's Selected scope button has a 75 px minimum width); "no change" in Song Info is primary text; the Apply sheet leaves the highlighted row as an inactive selection; the first-launch spacing is 7, 8 and 22 px; Preferences has Super Deluxe, Bonus Track checked by default and is 292 px tall. The library's `Selected inactive` Content row dims its cells to 65 %, so frame 04 overrides that to 100 % as the app draws it. Figma renders Lucida Grande a little thinner than the app, which makes light-on-dark text look dimmer in exports at the same colour.

## Structure and behavior

The main window has a toolbar, a filter bar, the song list and a status bar. The toolbar holds Scan, Apply, the Action menu, the Song Info toggle and search. The filter bar holds All, Ready, Needs Review, Not Eligible and Ignored, each with a count; All covers the first three and excludes Ignored. The status bar shows song and checked counts.

In All, a 110 px Status column (Ready, Needs Review, Not Eligible) sits after Artist, and Artist narrows from 295 to 185 px so Song and Album keep their positions. Ready, Needs Review and Not Eligible omit it, because every row in them has the same status; Ignored shows it, because its statuses are mixed. Not Eligible and ignored rows keep their text and show a disabled checkbox.

Rows are 20 px with alternating stripes, a checkbox column, and Song, Album and Artist columns. Removed fragments are struck through in secondary text. There is no inline detail pane or disclosure column. Song Info (Command-I, the ⓘ toggle or the Action menu) is a utility panel for the highlighted song: the change, a one-line review reason, track details, an Apply this change checkbox and Ignore Song.

The Apply sheet attaches below the toolbar; Cancel is the default button. While applying, the status bar shows a spinner, the count and Stop. Written rows dim and the current row shows a spinner. The first scan uses the empty list area.

History is a separate window opened from the Action menu or Command-Shift-H. It is an outline list: each batch is a row with a disclosure triangle and a song count, and its songs are indented beneath it in Song, Album and Result columns. A single Restore… button restores the selected songs or a selected batch. Songs edited in Music after a batch are marked and left alone. Preferences is a single non-resizable pane, with Clean up fields, Remove labels and Appearance, and changes take effect immediately.

## Library mapping

The frames use linked Aqua Controls instances: Window chrome, Toolbar text, menu and toggle buttons, Toolbar search, Search scope strip and button, Column header, Content row, Disclosure triangle, Scrollbar, Checkbox, Asynchronous progress indicator, Progress, Window status bar, Button, Dialog (Sheet) with Alert content, Menu panel, item and separator, Title bar (Standard and Utility), Info section, Inspector metadata row, Preferences checkbox and Selection popup. Each table cell is an auto-layout frame inside the Content row's Cells slot, stretched to the row height and vertically centered. Row checkboxes are clones of an 18 px checkbox instance, because a fresh Checkbox instance with an empty label keeps its 57 px width in the native plugin runtime.

Implementation stays in Electron/React. The product changes these frames introduce (Song Info instead of inline reasons, apply progress in the status bar, History grouped by batch, a single Preferences pane) were approved and implemented on 17 December 2026. One frame element is not implemented: Show in Music in the Action menu. Stop while scanning was added later the same day, once the Music reader could be cancelled. Super Deluxe is an extra Preferences checkbox, and Forget Batch… is in History's batch context menu.
