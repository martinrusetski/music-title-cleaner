# Music Title Normalizer

A local macOS utility that scans Apple Music metadata and prepares a careful, read-only preview of removable edition labels. V1 never writes to the Music library.

## V1

- Explicit, user-started Music scan through a read-only AppleScript allowlist
- Automatic preview rules for exact terminal edition, mastering, anniversary, reissue, collector, bonus-track, and Extended Version labels, including tested compound forms
- Partial mastering cleanup that preserves meaningful mix, edit, demo, live, attribution, and other version text in the same qualifier
- Actionable review proposals for unrecognized mixed labels, while rows without any proposed change stay out of the table
- Album and title collision checks plus incomplete-album safeguards
- Dense virtualized review table with sortable and resizable columns, filtering, search, mouse and keyboard range selection, right-click batch checking, and inline explanations
- Private local snapshots in the app's Application Support directory with restrictive permissions
- UTF-8 CSV preview export without media paths
- No Apply, History, writer, or background cleanup

The product decisions and safety model are documented in [PLAN.md](PLAN.md). Apple integration evidence and its limits are in [docs/apple-music-research.md](docs/apple-music-research.md).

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

The packaged app is written to `dist/mac-arm64/Music Title Normalizer.app`. This local V1 uses an ad-hoc signature instead of a distribution certificate; stable distribution signing is required before a future metadata writer is shipped.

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
