# Music Title Normalizer

A local macOS utility that scans Apple Music metadata, previews removable edition labels, and applies checked Ready or manually reviewed changes with private local restore history.

## V1

- A private saved scan opens immediately after restart; when Music is open, stable IDs and per-track change dates update only changed or newly added rows in the background
- Automatic preview rules for exact terminal edition, mastering, anniversary, reissue, collector, bonus-track, and Extended Version labels, including tested compound forms
- Partial mastering cleanup that preserves meaningful mix, edit, demo, live, attribution, and other version text in the same qualifier
- Actionable review proposals for unrecognized mixed labels, while rows without any proposed change stay out of the table
- Checked Needs Review proposals can be explicitly approved in the Apply confirmation; collision and album-safety blockers cannot be overridden
- Album and title collision checks plus incomplete-album safeguards
- Dense virtualized review table with sortable and resizable columns, filtering, search, mouse and keyboard range selection, right-click batch checking, and per-song explanations in Song Info
- Cleanup settings persist across app restarts; malformed or older saved settings safely merge with current defaults
- Ignore one song or a highlighted range from the row context menu or Song Info; ignored songs move to the Ignored scope per Music library, where Stop Ignoring returns them
- Private local snapshots in the app's Application Support directory with restrictive permissions
- Confirmed Apply and Restore results update the saved and visible scan immediately, so fully resolved rows leave the change list while failed or partial changes remain
- UTF-8 CSV preview export without media paths
- A bounded batched writer for checked selectable tracks, with fresh library, identity, album-integrity, and same-name checks, followed by small queued setter groups and verified readback between groups
- Conditional title and album setters that verify the current value before writing and read the result back afterward
- Durable private SQLite history written before each Apple Music command, with interrupted-operation recovery
- A separate History window with guarded track-level restore; values changed after cleanup are never overwritten automatically, and incomplete album renames remain recoverable
- No background cleanup or automatic Music launch

The product decisions and safety model are documented in [PLAN.md](PLAN.md). Apple integration evidence and its limits are in [docs/apple-music-research.md](docs/apple-music-research.md).

The interface follows the Mavericks Aqua design in Figma, in Light and Dark (Preferences > Appearance). The [design guide](docs/design/README.md) records the implementation and validation; the [portable style kit](docs/design-kits/README.md) preserves the earlier Lion-era research for reuse in other apps.

## Develop

Requires the current Node.js release used by this project, macOS, and Apple Music.

```sh
npm install
npm test
npm run dev
```

Build the local Apple Silicon app:

```sh
npm run build
```

To build and install it in `/Applications`, quit Music Title Normalizer and run:

```sh
./install.sh
```

The script installs the locked dependencies, builds and verifies the app, and replaces any existing installation. It asks for an administrator password only if needed. Saved scans, settings, and history remain in Application Support.

The packaged app is written to `dist/mac-arm64/Music Title Normalizer.app`. This local V1 uses an ad-hoc signature instead of a distribution certificate. Do not distribute the writer until it has a stable signing identity and the controlled live Music pilot has passed.

Run the synthetic large-library benchmark:

```sh
npm run benchmark
```

With Music already open, run the real read-only import benchmark. It prints only the track count, elapsed time, and throughput:

```sh
npm run benchmark:import
```

Run the read-only command-line capability probe only while Music is already open:

```sh
npm run probe -- capability
```

The probe does not open Music automatically. A full scan is available as `npm run probe -- scan`, but it reads real library metadata and should be run only as an explicit user action.
