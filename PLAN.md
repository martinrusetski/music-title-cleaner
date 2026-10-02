# Music Title Normalizer

Status: V1 preview added on 2026-09-07. Guarded Writer and History implementation added on 2026-09-08. Controlled validation edits and user-approved batches have been written and read back in Music. Product and UX decisions confirmed on 2026-09-06. Scope: song titles and album names.

The implemented V1 includes the reusable read-only AppleScript probe, pure cleanup and collision engine, private restart-persistent snapshot storage, incremental background refresh, packaged Electron interface, virtualized review table, restart-persistent cleanup settings, selection, search/filtering, expanded reasons, UTF-8 CSV export, a guarded batched writer, durable private SQLite history, interrupted-operation recovery, and conditional restore. Every checked selectable song with a displayed proposal is treated as reviewed; non-automatic proposals are identified as manual approvals in the final confirmation. Apply runs album-membership and same-name checks once against a compact fresh scan. It addresses tracks by fresh Music item IDs from that scan, verifies the active library, persistent track identity, and current field values, then dispatches no more than 25 setters at a time. Each bounded group is read back and recorded before the next group begins, which gives Music backpressure and makes progress, cancellation and interruption recovery group-scoped. Confirmed writes reconcile the visible and saved scan immediately, removing fully resolved proposals while leaving failed or partial work visible. An unfinished album rename remains in the main list as Review needed and can be completed through the normal Apply flow. Later confirmed batches count toward completing the older album group in History. The writer passed a controlled live temporary rename and verified restoration on a cloud-only matched track. Multi-track performance after bounded batching and incremental-refresh timing remain to be validated by the user. Custom rules and shared-qualifier transfers remain later stages.

## Product

A small macOS desktop app for cleaning edition labels in the user's Music library while retaining recording distinctions. The workflow is Scan -> Review -> Apply -> History. Cleanup is deterministic and local.

The first release is a personal utility for this Mac. It does not promise public distribution, Intel support or compatibility with older macOS versions. The first validated target is Apple Silicon on macOS 27 with Music 1.7. Broader support requires testing on those systems.

V1 uses fixed, curated rules and does not expose a rule editor. A later version may let users edit or add rules through a guided, simplified regular-expression system. That editor should offer suggestions, examples, validation and before/after previews. Custom rules must still pass the same preservation and collision checks as built-in rules. Raw unrestricted regular expressions do not need to be the default interface.

The first release edits only the song title and album name through Music. Artist, album artist, sort fields, artwork, ratings, dates, disc/track numbers, play counts and playlist membership are outside the mutation scope. Existing custom sort fields remain untouched and do not block title or album cleanup.

## Evidence and limits

See [Apple documentation research](docs/apple-music-research.md) for sources and limitations.

The installed Music 1.7 scripting dictionary at `/System/Applications/Music.app/Contents/Resources/com.apple.Music.sdef` exposes writable `name` and `album`, a read-only persistent ID, cloud status and release date. Its cloud status enumeration explicitly includes `prerelease`, as well as `subscription`, `matched`, `uploaded`, `purchased`, `unknown`, `ineligible`, `removed`, `error`, `duplicate`, `no longer available` and `not uploaded`. The dictionary is evidence of an interface, not evidence that setters work reliably for every track class. It provides no atomic batch transaction or per-edit cloud acknowledgement. Music does not preserve the same ordering for its bulk database-ID column as for the persistent-ID and metadata columns on this library, so the app uses persistent ID as the canonical track identity and does not trust bulk database-ID pairings.

The live read-only scan exposed two adapter constraints: AppleScript's hand-built JSON used the user's decimal separator, and row-oriented range serialization became unusably slow on a very large library. The adapter reads each allowlisted metadata field as one complete native OSA column, parses it in TypeScript, validates every column length, re-reads persistent IDs to detect same-count reordering, and checks the library identity and concrete track-class counts before and after the import. On 2026-09-09, a complete read of 98,273 tracks took 19.39 seconds and a no-change incremental refresh took 12.86 seconds on the target Mac. Saved results remain visible during that background refresh. Changed rows are fetched through one consolidated allowlisted command; change sets above the bounded threshold use the faster bulk path. The inspection confirmed an Apple Silicon host running macOS 27.0 build 26A5421a and Music 1.7. Music's installed dictionary exposes stable persistent IDs and per-track modification dates, but it does not expose a library-wide change feed or a simple track-level `downloaded` property.

The planning documents were preserved in a documentation-only baseline commit before implementation. `.DS_Store` and private local scan data remain ignored.

## Cleanup policy

Recognize complete trailing qualifiers with case-insensitive matching. V1 accepts terminal parentheses, terminal square brackets and an explicitly spaced terminal dash form such as `Song - Deluxe Edition`. It does not process matching text inside a title, bare matching words, colon forms, slash-separated phrases, unbalanced delimiters or nested syntax automatically.

Repeatedly remove trailing blocks only when every removed block is fully understood and removable. Preserve an earlier meaningful block such as `(Demo)`. If removable and preserved or unknown content share one block, send the row to review. Prevent empty or whitespace-only results. Outside the removed suffix, preserve the original characters, capitalization, punctuation, Unicode form and spacing. Only remove whitespace made redundant by deleting the suffix.

| Input | Proposed result | Default treatment |
| --- | --- | --- |
| Album (Deluxe Edition) | Album | Suggest if no edition collision |
| Album [Expanded Edition] | Album | Suggest if no edition collision |
| Song (Extended Version) | Song | Suggest if no title collision |
| Album (50th Anniversary Deluxe Edition) | Album | Treat the complete compound label as removable |
| Song (2011 Remaster) | Song | Suggest if no title collision |
| Song - Remastered 2020 | Song | Suggest if no title collision |
| Song (Demo) (2011 Remaster) | Song (Demo) | Preserve Demo; suggest remaster removal |
| Song (Extended Dance Mix, 2018 Remastered Version) | Song (Extended Dance Mix) | Remove only the mastering fragment |
| Song (2002 Remastered / Edit) | Song (Edit) | Preserve the Edit label |
| Song (XX Anniversary RemiXX) | Song, shown as a tentative deletion | Unrecognized mixed label needs review |
| Song (Live at Wembley, 1986) | Unchanged | Preserve full performance information |
| Song (Live / 2011 Remaster) | Unchanged initially | Mixed qualifier needs review |
| Live / Deluxe / Remastered | Unchanged | Bare words may be actual titles |
| Song (2023 Mix) | Unchanged | Mix can identify a different recording |
| Album (25th Anniversary Edition) | Album | Suggest if no edition collision |

Automatic vocabulary: Deluxe, Super Deluxe, Expanded, Remaster, Remastered, Digital Remaster, Re:Masters, mastering-year forms, Anniversary, Reissue, Collector's Edition, Bonus Track and the exact `Extended Version` label. Years and anniversary numbers are variable. Tested compound bundles such as `50th Anniversary Deluxe Edition`, `Remastered Deluxe Box Set`, `40th Anniversary / Super Deluxe`, `Deluxe Expanded Edition` and `Remastered and Expanded` are removed when every category they use is enabled. Do not remove generic `(Edition)` or `(Version)` qualifiers by themselves.

Always preserve the recording information carried by Live, Demo, Acoustic, Unplugged, Instrumental, A Cappella, Karaoke, Remix, Mix, Radio Edit, Single Version, Mono, Stereo, explicit/clean distinctions, rerecordings, alternate versions/takes, sessions, venues, dates attached to performances, featured artists, parts and movements. When a terminal block combines one of these values with a recognized mastering fragment, remove only the mastering fragment and its separator. Unknown mixed blocks containing a supported cleanup label receive a tentative whole-block deletion and remain Review needed until the user checks them and confirms the deletion in Review & Apply. Nested, malformed or empty-result cases without a concrete proposal do not appear in the actionable table. A later version may move a shared recording qualifier from song titles into the album name under the linked-operation policy below. V1 does not execute that transformation.

## Collision and album checks

- Compare proposed titles with unchanged tracks and other proposed edits inside the destination album group after all proposed album changes. Do not compare unrelated artists and albums merely because they share a title. Detect newly ambiguous versions even when only part of the preview is selected. Do not invent distinguishing labels automatically.
- Detect separate original album groups that would acquire the same album name and album artist. Removing Deluxe from one edition must not silently combine it with a standard edition already present.
- For current album cleanup, group every scanned song with the same normalized album name, album artist and compilation flag. Missing or inconsistent track-count metadata does not block the rename. Every eligible scanned member must still receive the same album change, and a separate destination album remains a collision.
- Show every song as a separate row, repeating the album rename in each affected Album cell. For any future Apply operation, internally link album-wide changes and block an automatic album rename if any member is skipped or unavailable. Read-only preview export checks remain per-song. Released tracks may still have independent title cleanup on a pre-added album.
- Show the specific conflicting records and retained original values. Checking a song approves every concrete displayed proposal on that row; non-automatic proposals are labeled as manual approvals in Review & Apply. Final collision, target-identity, current-value, and complete-album checks still stop unsafe writes. V1 has no force switch or per-row custom editor.

## Track eligibility

Read source, cloud status, track class and local-file evidence separately. A subscription song without a local file can be valid; a local file does not establish whether a track is uploaded or matched. Until the probe establishes stronger meanings, use the user-facing states `Local file exposed`, `No local file exposed` and `Unresolved`. Do not infer `Downloaded` or `Streaming` from the absence or presence of a scripting property.

| Track class | Initial policy |
| --- | --- |
| Released Apple Music subscription track, with or without an exposed local file | Selectable; Music may still reject a setter for an individual track |
| Matched or uploaded track | Selectable; recommend an original-media backup |
| Purchased track | Selectable |
| Local-only owned track | Selectable; do not equate it with unavailable music |
| Prerelease track | Not eligible; explain and rescan after release |
| No longer available, removed, error, duplicate, ineligible, not uploaded | Not eligible; explain the specific reason |
| Unknown status, missing expected file, unreadable metadata | Review needed; no automatic writes |

A future release date is a caution signal, not proof that a track is unavailable: an upcoming album can contain already released singles. Confirm whether the scripting interface exposes prerelease placeholders consistently. Do not promise complete pre-add detection until actual examples have been inspected. Never test availability by playing every song.

There is no established guarantee that pre-add edits work or survive release. Support for editing unreleased tracks is excluded from the first version. Any future experiment needs a specifically selected test record and observation through its release date.

## Music integration and recovery

Start with a reusable TypeScript command-line probe, not an Electron shell or a disposable script. Keep the macOS Music integration behind the same small adapter planned for the app. The probe must use an explicit allowlist of read operations and contain no generic script execution or property setters. Do not toggle Music's writable `fixed indexing` property. Validate AppleScript through a subprocess first, then evaluate another bridge only if evidence requires it.

After the probe succeeds, use Electron with React and TypeScript for the interface and shared cleanup engine. Run Music automation asynchronously in an isolated serial worker. No Swift application code is planned. Avoid UI click automation, direct Music database access and separate file retagging. Package the eventual writer with a stable identity and the required automation permission description.

1. Open the last complete private scan immediately. If Music is already open, compare stable persistent IDs, per-track modification dates and local-file evidence in the background, fetch only changed or new rows, remove missing rows, and verify library identity and ordering before replacing the snapshot. An older snapshot without change markers receives one full refresh. Never open Music automatically. A user can explicitly update the library or start the first full scan. If the library changes during enumeration, keep the last complete snapshot and report that the update failed.
2. Save snapshots atomically with restrictive permissions and compute proposals. Keep this data out of the repository. Reconcile confirmed Apply and Restore operations into both the current and saved scan. Build an explicit plan from user-selected eligible changes, bound to the active library identity and rule version.
3. Before each real write, recommend backing up the Music library and original owned media, including external folders. Music can rename local media when organization is enabled. The metadata journal does not restore file paths or replace a media backup. The app does not inspect, verify or require backups, and this warning does not block Apply.
4. Allow only one writer for this library. Re-resolve each track by stable identity and compare current fields, eligibility and grouping with the reviewed snapshot immediately before writing. If another edit or a library switch occurred, stop and rescan.
5. Persist each operation's original and intended value durably before sending it. Write one field at a time and read it back. Record partial success when title succeeds but album fails. Avoid a broad retry that can overwrite later user changes.
6. Write checked changes serially without a fixed song-count limit. Batch size and delays are tunable implementation choices, not documented Apple guarantees. Stop on errors, uncertain outcomes or prolonged responses. `Pause After Current Track` and `Stop After Current Track` take effect between operations; an already sent edit may still finish.
7. A timeout means outcome unknown. Reconcile the journal with current Music values before retrying or continuing. After an app crash or restart, pending operations must enter recovery rather than run again automatically.
8. Undo resolves original IDs and restores a field only if it still has the app's written value. Leave later manual changes alone and report conflicts. Recovery also inspects operations interrupted after sending but before confirmation.
9. Run a later rescan for reversion. Distinguish local verification from restart persistence and observed cross-device sync. Never label a batch cloud-synced merely because local readback succeeded.

Album edits are not atomic. Cancellation, failure or a Music crash can leave a partially renamed album. History must show the incomplete group and provide reconciliation and conditional undo. The main list must keep the unfinished members visible as Review needed, and a manually approved normal Apply may finish them without discarding the earlier History record.

Do not edit in the background after the app appears to close. If the user quits during a batch, offer `Keep Working` or `Quit After Current Group`; finish no more than the active bounded group before stopping. Do not automatically toggle Sync Library, delete/re-add tracks, redownload originals, consolidate media, restart Music mid-write or modify its internal database as a repair strategy.

## Shared recording qualifiers

This is a later feature. Do not show its setting or generate executable transfers in V1. The data model may reserve a linked-operation type, but the first cleanup engine and preview do not need to expose it.

When implemented, offer an album-wide transformation only when every member of a confidently identified album group shares the same standalone recording qualifier. Example: `Arrival (Live 1978)` on `Echo Hall` becomes `Arrival` on `Echo Hall (Live 1978)`. Each song remains visible as its own row, with both field changes in that row. This also supports the case where the album already contains the exact qualifier: do not append it twice.

- Evaluate the entire album group in the completed library scan, not merely visible, searched or selected rows. A partial scan cannot establish a shared qualifier. If album completeness cannot be established from available metadata, keep the proposal in review rather than assume the owned subset represents the whole release.
- Require the same standalone qualifier on every member. Keep different venues, dates, takes, mixes, and unique Demo or Acoustic labels attached to the appropriate songs. Do not infer a common label from vaguely similar text or discard extra information in mixed qualifiers.
- Reject mixed studio/live albums, inconsistent dates or venues, unavailable members, ambiguous release grouping, destination-album collisions and title collisions after the move. Do not transfer artist credits, arbitrary text or title words that happen to match.
- Treat the title and album edits across the entire group as one selection dependency. Selecting or deselecting a linked change affects all its member rows, including hidden matches. Show the total affected count and let the user reveal those rows before confirmation. If either required field is disabled in Settings, do not generate an executable transfer plan.
- Before stripping any title qualifiers, write the destination album name for every member and verify all of those writes. Recheck each track's destination album before its title edit. If the album phase fails, leave all original title qualifiers intact. Interrupted execution can temporarily duplicate a qualifier, but should not remove its only stored occurrence.
- Reverse in the safe order during undo: restore all affected titles before restoring album names. If a conflict prevents restoring a title, retain its album qualifier and report the incomplete operation. Persist the dependency stages in the journal, and reconcile current field values on recovery.
- Explain once in the confirmation for this operation that song-only views and playlists may no longer display the live label. The version distinction will live in the album name. This is a user-selected presentation change, not a claim that every Music view displays equivalent information.
- Repeated scanning and applying must be idempotent. Test already-labelled albums, punctuation/case variants, multi-disc albums, partial ownership, hidden selected rows, album membership changes and failures at every stage.

## Architecture and large libraries

Use TypeScript for the probe and shared domain code, then Electron and React for the packaged interface. Keep normalization, collision detection, preview and journal models separate from a small library-adapter interface. Start with the macOS Music adapter only. A future platform needs its own verified library-access adapter and packaging; portable UI code does not imply Music editing support elsewhere. Avoid speculative platform code now.

Electron has a larger runtime footprint than a native app. Responsiveness must be measured rather than assumed. Scanning, disk work and CPU-heavy normalization must not block the renderer or Electron main process. Use asynchronous integration calls and a background worker for parsing, rules and collision calculations. These choices follow [Electron's performance guidance](https://www.electronjs.org/docs/latest/tutorial/performance).

Use a virtualized table, provisionally TanStack Table with TanStack Virtual: render the visible rows and a small overscan buffer, with stable row identities. The table library and virtualization are separate pieces, as described in [TanStack's virtualization guide](https://tanstack.com/table/latest/docs/framework/react/guide/virtualization). Keep row selection in the data model, never in mounted row components.

Read and deliver library metadata in bounded chunks; avoid per-cell scripting calls, synchronous subprocesses, unbounded parallel requests and repeated whole-library copies between processes. The probe may use a versioned local stream format before the app adopts SQLite. Keep the packaged app's indexed snapshots and durable operation history in private Application Support storage, separated by library identity. Cached results are explicitly dated and must be revalidated before mutation. Compute album/title collision indexes once per snapshot and update affected groups when rules change, rather than comparing every track with every other track.

Use restrictive local file permissions. Do not add custom application-level encryption in V1. Operational logs may contain counts, timings, status classes and pseudonymous IDs, but not song names, album names or media paths. A preview export is UTF-8 CSV with the app row ID, Music persistent ID, original and proposed song/album values, artist, source summary, cloud status, local-file evidence, eligibility, action type and reason. Exclude media paths by default. Preview exports are not rollback files.

Search and sorting operate on the full snapshot, independent of rendered rows. Cancel or supersede stale computations and preserve scroll/selection by stable ID. Limit progress-message frequency so scanning does not flood UI updates. Sorting by a changed field should not reorder rows during an active batch. The Music writer keeps setters ordered and dispatches bounded groups of no more than 25 fields. Each group resolves fresh Music item IDs, validates persistent IDs, queues its setters, verifies its results and records progress before the next group starts. If any field is not confirmed, the writer stops before dispatching another group.

Performance acceptance uses 10,000, 50,000 and 100,000 synthetic tracks, including long Unicode metadata and very large albums. On the target Mac, aim for smooth scrolling near the display refresh rate, selection feedback within 100 ms and typical search/filter updates within 200 ms after input settles. These are targets, not measured results. Record memory usage, startup, scan throughput and worst-case filtering; verify that rendered element counts stay tied to the viewport as the library grows. Test keyboard navigation and accessible row counts with virtualization. Report actual Music scan speed separately from local preview speed.

## Interface

Current visual direction and validation: [Classic Aqua interface](docs/design/README.md). The original dense Song and Album layout mockup is retained in the ignored local redesign archive and earlier Git history. It used fictional data and was a layout reference; the confirmed decisions below override its checked-by-default rows, row index, filter names, linked-transfer status and Apply controls.

The app opens directly to the main window. Before the first scan, show a compact empty state: `Find removable edition labels in song and album names. Scanning is local and nothing changes without your approval.` Its primary action is `Scan Library`; there is no onboarding carousel. If Music is closed, explain why it is needed and offer an explicit `Open Music` action.

Scanning is one user action even though it contains an internal capability check and full inventory. Use the progress stages `Connecting to Music`, `Reading songs`, `Checking albums` and `Preparing changes`. Show progress and counts, but do not show proposals until the full scan completes. An interrupted or inconsistent scan shows `This scan is incomplete. Your library was not changed.` with `Scan Again`.

The review screen is a full-width table with compact single-line rows, targeting 30-32 CSS pixels at default scale. Columns are selection, optional Track, Song, Album, Artist, Source and Status. Track shows a meaningful track number or disc-track form such as `2-03`, not an arbitrary row index. Each row is exactly one song. Columns are resizable by dragging their header edge or using the keyboard. No collapsed album summary rows, secondary-text stacks, sidebars or permanent inspector.

Song and Album cells show each value once, with only the suffix proposed for deletion struck through. An unchanged field appears without decoration. Repeat an album proposal in every affected song row. A blocked row may show its hypothetical result, but the styling and status must make its need for review clear. Resizable and optional columns plus horizontal scrolling preserve the dense default. Full text and reasons must be available without hovering.

The toolbar contains All, Ready, Review needed and Not eligible filters plus search. Counts refer to tracks, not album groups or field edits. Search covers original and proposed song names, original and proposed album names, artist, source and status reason. Indicate when a row matched text that is visible only in its expanded explanation.

Default order is Ready, Review needed and Not eligible. Within each status, keep albums together and order by artist, album, disc and track. Users may change the sort. Exceptions expand inline beneath their row and show the reason, conflicting records and why the result needs review or cannot be included. Keep text or icons in addition to color.

Nothing is checked after a scan. Highlighted table rows and checked rows are separate states. Click or drag highlights rows; Shift-click and Shift-Arrow extend a range; Command-A highlights the current filtered view. Space, a checkbox, or `Check Selected` and `Uncheck Selected` applies one check state to the highlighted rows. Right-clicking a highlighted range keeps the range intact and offers Check and Uncheck actions for its eligible songs; right-clicking outside it targets that song only. Each eligible row is checked independently, including Ready rows that share one album proposal. `Check Ready` checks only automatically safe rows in the current filter and search, while `Uncheck Visible` removes checks from that view. Checking a Review needed row approves its concrete displayed proposal for Review & Apply. Not eligible rows remain disabled, and final writer safety checks can still reject an unsafe batch. Checks persist when rows become hidden. The footer reports both total and hidden checked tracks and offers `Show Checked`. Changing settings or replacing the snapshot clears all checks and highlights and requires a fresh review.

Settings uses five sections:

- Fields: Song names and Album names, both enabled by default.
- Edition labels: Deluxe, Super Deluxe, Expanded, Anniversary, Reissue, Collector's Edition and Bonus Track.
- Mastering labels: Remaster, including years, Digital Remaster, Remastered Version, compound forms and partial cleanup inside a larger label.
- Version labels: the exact complete Extended Version label.
- Still flagged for review: unrecognized mixed labels with a tentative deletion and concrete album, title or grouping conflicts.

Each setting includes a before/after example. Changes take effect only after `Update Preview`, which explains that it will clear the current selection. Do not show a shared-qualifier setting until that feature is supported. V1 has no custom-rule editor, though the roadmap includes a guided simplified pattern editor.

The preview-only build has `Export Preview` as its primary footer action. It does not show a disabled Apply button or an empty History button. Follow the system light/dark appearance. Support full table navigation, Shift-Arrow range highlighting, Space to check or uncheck the highlighted rows, Return to expand details, Command-A to highlight the filtered view, Command-F to search and Escape to clear the row highlight, search or details in that order.

### Later Apply and History experience

Add Apply and History only after the writer and recovery system pass controlled tests. `Review & Apply` opens a focused confirmation with track, field and album counts, hidden selections, a link to inspect every selected row and a non-blocking recommendation to back up Music and original media. The final action names the exact count, such as `Apply 5 Tracks`.

Apply stays in the main window. Show completed, remaining and current items. Use `Pause After Current Track` and `Stop After Current Track`. If Music does not confirm an outcome, pause immediately and offer `Check Current Value`. A mixed completion screen reports confirmed, skipped, failed, unresolved and incomplete album results instead of showing a generic success state.

Report `Saved on this Mac`, `Still present after Music restart` and `Cross-device result not verified` as separate states. On restart after an interrupted operation, enter recovery before allowing another scan or Apply. Classify each interrupted item as confirmed, not applied, changed elsewhere or unresolved.

History opens in a separate window with batches in reverse chronological order. Each batch shows its date, scope, result and counts. Expanded rows show the original value, intended value, verified outcome and current undo eligibility. Offer `Undo Batch` and `Undo Selected Changes`, always with a preview. Undo leaves later manual changes untouched and reports them as conflicts. `Forget History` permanently removes recovery and undo information; never automatically prune unresolved or partial batches.

No background automatic cleanup, AI classification, arbitrary metadata editor or custom-rule editor ships in V1.

## Delivery stages and acceptance

1. Repository baseline: ignore `.DS_Store` and all private scan artifacts, then commit the current planning documents before adding implementation files.
2. Read-only feasibility probe: inspect representative real tracks from every source, cloud-status and local-file-evidence class, plus prerelease examples and album groupings. Confirm permission behavior, active-library identification, unique-track enumeration, duplicate playlist-reference handling, complete and interrupted scans, exact cloud statuses, track class/location behavior and scan performance. Record the macOS and Music versions. Deliver a private qualifier inventory and redacted fixtures before building the packaged preview.
3. Pure cleanup engine: test the exact automatic edition and mastering vocabulary, meaningful version preservation, matching words inside real titles, punctuation, nesting, repeated suffixes, mixed qualifiers, idempotence, empty-result prevention, subset selection, track collisions and album merging. Use synthetic or redacted fixtures. Shared-qualifier transfers are outside V1 engine acceptance.
4. Preview app: scan, filter, review and export a proposed change list. Validate the packaged interface on this Mac and the 10k/50k/100k performance fixtures. The preview app contains no writer, Apply control or History window.
5. Writer and recovery: implement durable journaling, single-writer ownership, conditional writes, readback, interruption recovery and undo. Use a fake adapter for failures at each boundary, including uncertain outcomes and a changed active library.
6. Approved live pilot: begin with a small explicitly reviewed batch even though the interface does not enforce a fixed limit. Check local results, Music restart persistence and another synced device separately. Undo and verify original values, track identity, playlists, play counts and artwork. Inspect local files where applicable. A setter failure is recorded against the affected operation and does not silently mark it as applied. Recommend a backup in the confirmation, but do not inspect or require one.
7. Gradual rollout: expand only after pilot results, with pause/resume, progress and a later reversion scan. Large-library operation is not considered verified from unit tests or a successful app build alone.

Decisions still requiring evidence: which automation bridge performs reliably, how Music exposes unavailable placeholders on this system, how confidently releases can be grouped, and what pacing the user's library tolerates. Public documentation does not settle these questions.
