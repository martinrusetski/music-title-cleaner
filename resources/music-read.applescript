-- Read-only Apple Music adapter. This file intentionally contains no setters,
-- generic script execution, playback commands, or destructive commands.

on replaceText(findText, replacementText, sourceText)
  set previousDelimiters to AppleScript's text item delimiters
  set AppleScript's text item delimiters to findText
  set sourceParts to text items of sourceText
  set AppleScript's text item delimiters to replacementText
  set resultText to sourceParts as text
  set AppleScript's text item delimiters to previousDelimiters
  return resultText
end replaceText

on jsonString(rawValue)
  if rawValue is missing value then return "null"
  set valueText to rawValue as text
  set valueText to my replaceText("\\", "\\\\", valueText)
  set valueText to my replaceText(quote, "\\\"", valueText)
  set valueText to my replaceText(return, "\\r", valueText)
  set valueText to my replaceText(linefeed, "\\n", valueText)
  set valueText to my replaceText(tab, "\\t", valueText)
  return quote & valueText & quote
end jsonString

on run argv
  if (count of argv) is 0 then error "Expected an allowlisted read command."
  set readCommand to item 1 of argv

  tell application "Music"
    set libraryPlaylist to library playlist 1

    if readCommand is "capability" then
      set sourceIdentity to persistent ID of libraryPlaylist
      set itemCount to count tracks of libraryPlaylist
      set fileCount to count file tracks of libraryPlaylist
      set urlCount to count URL tracks of libraryPlaylist
      set sharedCount to count shared tracks of libraryPlaylist
      return "{\"libraryId\":" & my jsonString(sourceIdentity) & ",\"count\":" & itemCount & ",\"collections\":[{\"kind\":\"file\",\"count\":" & fileCount & "},{\"kind\":\"url\",\"count\":" & urlCount & "},{\"kind\":\"shared\",\"count\":" & sharedCount & "}]}"
    end if

    if readCommand is "identity" then
      set sourceIdentity to persistent ID of libraryPlaylist
      set itemCount to count tracks of libraryPlaylist
      return "{\"libraryId\":" & my jsonString(sourceIdentity) & ",\"count\":" & itemCount & "}"
    end if

    if readCommand is "column" then
      if (count of argv) is not 2 then error "Column requires one allowlisted field name."
      set fieldName to item 2 of argv

      -- Each branch is one bulk Apple event. osascript's native source-format
      -- serializer is substantially faster than looping over records here.
      if fieldName is "persistentId" then return persistent ID of every track of libraryPlaylist
      if fieldName is "itemId" then return id of every track of libraryPlaylist
      if fieldName is "databaseId" then return database ID of every track of libraryPlaylist
      if fieldName is "name" then return name of every track of libraryPlaylist
      if fieldName is "album" then return album of every track of libraryPlaylist
      if fieldName is "artist" then return artist of every track of libraryPlaylist
      if fieldName is "albumArtist" then return album artist of every track of libraryPlaylist
      if fieldName is "cloudStatus" then return cloud status of every track of libraryPlaylist
      if fieldName is "trackClass" then return class of every track of libraryPlaylist
      if fieldName is "mediaKind" then return media kind of every track of libraryPlaylist
      if fieldName is "releaseDate" then return release date of every track of libraryPlaylist
      if fieldName is "modificationDate" then return modification date of every track of libraryPlaylist
      if fieldName is "sortName" then return sort name of every track of libraryPlaylist
      if fieldName is "sortAlbum" then return sort album of every track of libraryPlaylist
      if fieldName is "trackNumber" then return track number of every track of libraryPlaylist
      if fieldName is "discNumber" then return disc number of every track of libraryPlaylist
      if fieldName is "trackCount" then return track count of every track of libraryPlaylist
      if fieldName is "discCount" then return disc count of every track of libraryPlaylist
      if fieldName is "duration" then return duration of every track of libraryPlaylist
      if fieldName is "compilation" then return compilation of every track of libraryPlaylist

      -- Location exists only on file tracks. The adapter joins these two
      -- columns by persistent ID and discards the actual path immediately.
      if fieldName is "filePersistentId" then return persistent ID of every file track of libraryPlaylist
      if fieldName is "fileLocation" then return location of every file track of libraryPlaylist

      error "Unsupported read column."
    end if

    if readCommand is "rows" then
      if (count of argv) is less than 2 then error "Rows requires at least one track index."
      set allTracks to every track of libraryPlaylist
      set rowTexts to {}
      repeat with argumentIndex from 2 to count of argv
        set trackIndex to (item argumentIndex of argv) as integer
        if trackIndex is less than 1 or trackIndex is greater than count of allTracks then error "A selected track index is outside the library."
        set targetTrack to item trackIndex of allTracks
        set rowText to "[" & my jsonString(name of targetTrack) & "," & my jsonString(album of targetTrack) & "," & my jsonString(artist of targetTrack) & "," & my jsonString(album artist of targetTrack) & "," & my jsonString(cloud status of targetTrack) & "," & my jsonString(class of targetTrack) & "," & my jsonString(media kind of targetTrack) & "," & my jsonString(release date of targetTrack) & "," & my jsonString(sort name of targetTrack) & "," & my jsonString(sort album of targetTrack) & "," & my jsonString(track number of targetTrack) & "," & my jsonString(disc number of targetTrack) & "," & my jsonString(track count of targetTrack) & "," & my jsonString(disc count of targetTrack) & "," & my jsonString(duration of targetTrack) & "," & my jsonString(compilation of targetTrack) & "," & my jsonString(modification date of targetTrack) & "]"
        set end of rowTexts to rowText
      end repeat
      set previousDelimiters to AppleScript's text item delimiters
      set AppleScript's text item delimiters to ","
      set resultText to rowTexts as text
      set AppleScript's text item delimiters to previousDelimiters
      return "[" & resultText & "]"
    end if
  end tell

  error "Unsupported read command."
end run
