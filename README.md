# Music Title Cleaner

A Mac app that cleans up song and album names in Apple Music. It finds the labels that reissues and streaming catalogs pile on, such as "2016 Remaster", "Deluxe Edition", "25th Anniversary Edition" and "Bonus Track", shows you every change before it makes it, and can undo any of them later.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/main-window-dark.png">
  <img src="docs/images/main-window-light.png" alt="The main window, listing songs such as Nickelback's Photograph and Crazy Frog's Axel F with the labels it would remove struck through">
</picture>

The songs in the screenshot are real. The labels are made up, and no cleanup will fix the music itself.

## Install

Music Title Cleaner runs on macOS 13 or later, on Macs with Apple silicon.

With Homebrew:

```bash
brew tap martinrusetski/tap
brew trust martinrusetski/tap
brew install --cask martinrusetski/tap/music-title-cleaner
```

Or download the DMG from the [latest release](https://github.com/martinrusetski/music-title-cleaner/releases/latest) and drag Music Title Cleaner to Applications.

The app is signed but not notarized by Apple, so macOS blocks the downloaded copy the first time you open it. Go to System Settings › Privacy & Security and click **Open Anyway**, or run this in Terminal. Homebrew does it for you.

```bash
xattr -dr com.apple.quarantine "/Applications/Music Title Cleaner.app"
```

The second time you open the app, it asks whether to check for updates automatically. **Music Title Cleaner › Check for Updates** checks right away, and Preferences has the switch.

## Using the app

Open Music, then click the round arrow at the left of the toolbar, or choose **File › Scan Library** (Command-R). The first time, macOS asks whether Music Title Cleaner may control Music. It needs that to read your library and rename songs. Scanning only reads. Nothing in Music changes until you click **Apply…** and confirm.

The list shows every song the app would rename. The part it would remove is struck through, so "Northern Lights ~~(2016 Remaster)~~" becomes "Northern Lights". Songs with nothing to remove don't appear. Each song gets one of these statuses:

- **Ready** songs match a label the app knows well. Tick them and apply.
- **Needs Review** songs have a label mixed with something worth keeping, such as "(Deluxe / Studio Session)", or something the app can't confirm, like a song whose file Music can't find. You can still tick one and approve it in the Apply sheet.
- **Not Eligible** songs can't be changed. Music won't let you rename some songs, for example ones it marks as no longer available or prerelease.
- **Ignored** songs are ones you asked the app to leave alone. Right-click a song, or use Song Info, to ignore it or stop ignoring it.

Album names change only when every song on the album can change the same way, so an album never ends up split in two. The app also won't give a song the same name as another song on its album, or an album the same name as another album by that artist.

Command-I opens Song Info, which explains why a song has its status. Command-1 to Command-5 switch between the lists. Click, Shift-click and Command-click select songs as in Finder, and Space ticks the selected ones.

**Apply…** renames the ticked songs a few at a time. Before each one, it checks that the song still has the name it had when you scanned. If you edited it in Music since, the app leaves it alone. Click Stop to finish the songs in progress and leave the rest.

### Undo

Before changing anything, the app writes down each song's original name. **View › History** lists every batch you applied. Select a batch, or some songs in it, and click **Restore…** to put the old names back. A song you renamed yourself after the cleanup keeps your name.

### Preferences

Preferences chooses whether to clean up song names, album names or both, and which labels to remove: Deluxe, Super Deluxe, Expanded, Anniversary, Reissue, Collector's Edition, Bonus Track, Remastered and Extended Version. All of them are on at first. Turn one off to keep that label, for example if you like to see which albums are the Deluxe ones. Appearance switches between Light and Dark or follows the system.

### Privacy

The app keeps its saved scan, settings and history on your Mac, in `~/Library/Application Support/Music Title Cleaner`. It connects to the internet only to check for updates on GitHub, and sends nothing about your library. **File › Export Preview…** saves the list as a CSV file, without file paths.

## Build

Building needs Node.js 26, Xcode's command-line tools and a Mac with Apple silicon.

```bash
npm install
node node_modules/electron/install.js
npm test
npm run dev
```

`npm run dev` runs the app from source. Add `?preview=ui` to the address in a browser at `http://localhost:5173` to see the interface with made-up songs, without Music.

```bash
npm run build
```

This builds `dist/mac-arm64/Music Title Cleaner.app` with Sparkle inside. It signs the app with your Apple Development certificate, or the identity in `SIGNING_IDENTITY`. macOS ties the permission to control Music to the signature, so without a certificate the build is signed ad hoc and macOS asks for that permission again after every build. `./install.sh` builds the app and puts it in Applications. `npm run dmg` packs it into `dist/MusicTitleCleaner-vX.Y.Z.dmg`, the same way a release does.

Sparkle is an Objective-C framework, so a small Node-API addon in [native/sparkle-bridge.m](native/sparkle-bridge.m) lets the Electron main process start it. `scripts/build-app.sh` downloads the pinned Sparkle release, checks its checksum and compiles the addon with clang.

To release, run this on main with everything committed:

```bash
scripts/release.sh patch        # or minor, major, or a version such as 1.0.0
```

It runs the tests, drafts release notes from the commits since the last release and opens them in your editor, then sets `VERSION`, commits, tags and pushes. The release workflow builds the app, signs it with the Apple Development certificate in the repository's secrets, and publishes the DMG, then the appcast Sparkle reads, then the Homebrew cask. The script waits for it and checks all three. `--dry-run` runs the checks and shows the notes without changing anything, and `--notes FILE` takes the notes from a file. Running the workflow by hand on GitHub only builds and checks the DMG.

With Music open, these read your library without changing it:

```bash
npm run benchmark:import
npm run probe -- capability
```

The first prints only the number of songs and how long reading them took. `npm run benchmark` times the preview on a large made-up library instead.

## More

- [PLAN.md](PLAN.md) records the product decisions and the safety rules for writing to Music.
- [docs/apple-music-research.md](docs/apple-music-research.md) covers what Music's scripting interface allows and where it falls short.
- [docs/design/README.md](docs/design/README.md) describes the Mavericks-style interface and how its artwork syncs from Figma.

Music Title Cleaner is free under the [MIT License](LICENSE). Made by [Martin Rusetski](https://martinrusetski.com).
