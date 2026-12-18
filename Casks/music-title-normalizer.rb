cask "music-title-normalizer" do
  version "0.1.0"
  sha256 "0000000000000000000000000000000000000000000000000000000000000000"

  url "https://github.com/martinrusetski/music-title-normalizer/releases/download/v#{version}/MusicTitleNormalizer-v#{version}.dmg"
  name "Music Title Normalizer"
  desc "Remove labels such as Remastered and Deluxe Edition from Apple Music song and album names"
  homepage "https://github.com/martinrusetski/music-title-normalizer"

  auto_updates true
  depends_on arch: :arm64
  depends_on macos: :ventura

  app "Music Title Normalizer.app"

  # Signed with an Apple Development certificate and not notarized, matching the DMG's instructions.
  postflight_steps do
    run "/usr/bin/xattr", args: ["-dr", "com.apple.quarantine", "{{appdir}}/Music Title Normalizer.app"]
  end

  # Application Support holds the saved scan, settings and the history that undoes changes.
  zap trash: [
    "~/Library/Application Support/music-title-normalizer",
    "~/Library/Caches/com.martinrusetski.musictitlenormalizer",
    "~/Library/HTTPStorages/com.martinrusetski.musictitlenormalizer",
    "~/Library/Preferences/com.martinrusetski.musictitlenormalizer.plist",
    "~/Library/Saved Application State/com.martinrusetski.musictitlenormalizer.savedState",
  ]
end
