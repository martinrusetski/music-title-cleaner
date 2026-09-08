# Apple Music metadata editing: feasibility and safety

Researched 2026-09-05 against Apple documentation. This is design research, not proof from a live library. No library edits were performed.

## Confirmed by Apple

- Music on Mac lets users change song, artist and album information through Get Info and edit a shared field across multiple selected items. When "Keep Media folder organized" is enabled, information changes can also change filenames. This means a library edit is not necessarily isolated from local files. Apple does not give a per-source editability matrix on this page. [Change song and CD information](https://support.apple.com/en-us/guide/music/mus2561f46f8/mac).
- Sync Library works with either Apple Music or iTunes Match. Apple explicitly says Apple Music is not a backup service, recommends backing up before changes, and provides an Updating Cloud Library progress indicator. The page does not promise a metadata propagation deadline or expose a per-edit cloud acknowledgement. [Use Sync Library](https://support.apple.com/en-us/118285).
- iTunes Match scans for matches and uploads the library from Music; interrupted uploads resume. Apple separately warns that iTunes Match is not a backup service. [Subscribe to iTunes Match](https://support.apple.com/en-us/108935).
- Matched songs are available from the cloud at 256 kbps DRM-free AAC; other songs are available at their original quality. Therefore a re-download must not be treated as an exact backup of an original matched file. [Access your music library on all your devices](https://support.apple.com/en-us/guide/music/musa3dd5209/mac).
- Pre-add adds an upcoming release to the listener’s library or playlists and allows streaming when the album becomes available. Apple does not document whether editing unreleased track metadata is supported or survives release. [Apple Music pre-adds](https://artists.apple.com/support/1118-apple-music-pre-adds).
- Gray status has multiple causes: restrictions, hidden songs, authorization and withdrawn catalog content. Cloud Status and Cloud Download columns help diagnosis. Apple documents Update Cloud Library, but toggling Sync Library off removes downloaded music. That troubleshooting procedure must not become an automatic retry in a tag cleaner. [Missing or grayed-out songs](https://support.apple.com/en-us/118287).
- Music distinguishes missing files, ineligible uploads, duplicate cloud versions and matching still in progress. "Not downloaded" alone is not the same as unavailable or unreleased. [Symbols used in Music](https://support.apple.com/en-gb/guide/music/mus131245dbe/1.6/mac/26).
- An XML playlist/library export contains information, not audio. Importing a playlist includes only items already in the library and drops unavailable items. Export/import is therefore not a complete rollback mechanism. [Save a copy of a playlist](https://support.apple.com/en-us/guide/music/mus27cd5060f/mac).
- Imported files can remain in external locations instead of the Music media folder. A backup must cover actual media locations as well as the library database. [Change where music files are stored](https://support.apple.com/en-us/guide/music/mus69248042d/mac).
- MusicKit’s Song.title is get-only. Its documented MusicLibrary mutations concern adding items and creating/editing playlists, not renaming library songs or albums. These APIs do not provide the required tag setter. [Song.title](https://developer.apple.com/documentation/musickit/song/title), [MusicLibrary](https://developer.apple.com/documentation/musickit/musiclibrary).

## What is not established

Apple’s public documentation reviewed here does not establish reliable pre-release edits, immunity from catalog metadata refreshes, exact sync timing, an atomic batch metadata transaction, a safe maximum batch size, or guaranteed persistence for every combination of catalog subscription, matched, uploaded and download state. A successful local write/readback is evidence of a local edit only. Claims that any of these guarantees hold need controlled live validation on the target macOS/Music version.

Do not infer "uploaded through iTunes Match" from local-file presence: subscription source, cloud state, and local availability need separate fields. Do not use a future album date alone as definitive proof of every track's unavailability; pre-release albums can contain playable singles.

## Current target inspection

A read-only environment inspection on 2026-09-06 did not launch Music, send Apple events or read library contents. It established this baseline:

- Apple Silicon (`arm64`), macOS 27.0 build 26A5421a.
- Music 1.7 build 1.7.0.
- Installed dictionary: `/System/Applications/Music.app/Contents/Resources/com.apple.Music.sdef`, SHA-256 `ebc83706f8b3b5b2db66dd0adcaac96abaad5fdd2c67b1c2fe185d510f65e664`.
- The dictionary exposes writable `name` and `album`, read-only persistent and database IDs, cloud status, duration, release date, disc/track numbers, compilation state, album artist, media kind, modification date and sort fields.
- The exact cloud states are `unknown`, `purchased`, `matched`, `uploaded`, `ineligible`, `removed`, `error`, `duplicate`, `subscription`, `prerelease`, `no longer available` and `not uploaded`.
- The main library may contain file, URL and shared tracks. Sources expose library, subscription and user playlists.
- There is no track-level `downloaded` property. `file track.location` exists, but the dictionary does not establish how location behaves for streaming, matched, uploaded and downloaded subscription tracks.
- Music exposes destructive commands and writable application properties alongside reads. The feasibility probe must use a strict read allowlist and must not toggle `fixed indexing`.

Music preferences identify the configured library bundle and media folder, but they do not prove whether Sync Library or media organization is enabled. The current Time Machine inspection reported both configured targets as excluded, and the latest external backup could not be verified. Local APFS snapshots exist but are not an independent backup. This is a real risk for later writes. The product decision is to recommend backups in Apply confirmation without inspecting, verifying or requiring them.

This inspection confirms the installed schema only. It does not prove complete enumeration, stable identity across library switches, source classification, setter reliability or scan performance.

## Recommended product behavior (engineering judgments)

1. Use Music’s own scripting interface for edits after inspecting its installed dictionary. Avoid direct library-database changes and standalone file retagging as the primary path for a mixed cloud library.
2. Start with a read-only scan and a before/after preview. Record stable local identity, original title/album and relevant version/source fields; preserve a durable change journal before writing.
3. Default to treating unreleased or unavailable tracks, missing files, and matching/upload work still in progress as Not eligible. If availability cannot be classified confidently, show Review needed. Rescan after release; never claim pre-add safety merely because a setter returned success.
4. Separate source from download state. Validate small cohorts of released catalog streaming tracks, catalog downloads, matched files, and uploaded files. Do not require downloading the entire subscription library merely to edit library metadata.
5. Serialize writes; use bounded small batches with read-before-write conflict detection and per-field readback. A timeout has an uncertain outcome: re-read before retrying. Stop on repeated failures, support cancellation between writes, and persist progress so restart does not blindly repeat completed changes.
6. Distinguish "saved in Music on this Mac" from "observed on another synced device." Perform a later rescan for reversion rather than promising cloud completion from a local success result.
7. Undo only when the current value still equals the value written by this app; otherwise report a conflict. It is a best-effort compensating edit, not an atomic transaction or cloud disaster recovery.
8. Preserve recording distinctions such as Live, Demo, Acoustic, Instrumental, Mix/Remix, Edit, Mono/Stereo, takes and session/location details. Exact terminal edition, mastering and Extended Version labels are automatic cleanup candidates, including the tested compound forms. If a terminal block combines meaningful version text with a recognized mastering fragment, remove only the mastering fragment. Unrecognized mixed blocks get a tentative deletion for review. Nested or malformed cases without a concrete proposal stay out of the actionable table. Every automatic removal still needs collision checks across proposed album grouping and track titles because collapsing separate editions into identical labels loses information.
9. Recommend backing up the library and original owned media before writing. The app does not verify or require a backup. Keep the metadata journal as an additional recovery layer. Do not automatically toggle Sync Library, delete/re-add tracks, replace files, or consolidate media to repair an edit failure.

## Minimum live acceptance evidence before broad edits

- Record macOS and Music versions, active library identity and organization settings.
- Confirm planned edits on a few user-selected examples spanning each real source/download class; confirm local readback, Music restart persistence, and another synced device separately.
- Verify an undo restores each original field without changing play counts, playlist membership, identity, artwork or version qualifiers.
- Test cancellation and resume, interrupted/uncertain writes, concurrent manual edits, and album/title collision rejection.
- Keep pre-added unreleased examples read-only until an explicit limited experiment is approved; follow any such experiment through the actual release transition before enabling that class broadly.
