cask "music-title-cleaner" do
  version "0.1.0"
  sha256 "0000000000000000000000000000000000000000000000000000000000000000"

  url "https://github.com/martinrusetski/music-title-cleaner/releases/download/v#{version}/MusicTitleCleaner-v#{version}.dmg"
  name "Music Title Cleaner"
  desc "Remove labels such as Remastered and Deluxe Edition from Apple Music song and album names"
  homepage "https://github.com/martinrusetski/music-title-cleaner"

  auto_updates true
  depends_on arch: :arm64
  depends_on macos: :ventura

  app "Music Title Cleaner.app"

  # Signed with an Apple Development certificate and not notarized, matching the DMG's instructions.
  postflight_steps do
    run "/usr/bin/xattr", args: ["-dr", "com.apple.quarantine", "{{appdir}}/Music Title Cleaner.app"]
  end

  # Application Support holds the saved scan, settings and the history that undoes changes.
  zap trash: [
    "~/Library/Application Support/Music Title Cleaner",
    "~/Library/Caches/com.martinrusetski.musictitlecleaner",
    "~/Library/HTTPStorages/com.martinrusetski.musictitlecleaner",
    "~/Library/Preferences/com.martinrusetski.musictitlecleaner.plist",
    "~/Library/Saved Application State/com.martinrusetski.musictitlecleaner.savedState",
  ]
end
