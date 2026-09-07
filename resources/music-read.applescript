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

on protocolText(rawValue)
  if rawValue is missing value then return "N"
  set escapeCharacter to character id 29
  set recordSeparator to character id 30
  set fieldSeparator to character id 31
  set valueText to rawValue as text
  if valueText contains escapeCharacter then set valueText to my replaceText(escapeCharacter, escapeCharacter & "e", valueText)
  if valueText contains recordSeparator then set valueText to my replaceText(recordSeparator, escapeCharacter & "r", valueText)
  if valueText contains fieldSeparator then set valueText to my replaceText(fieldSeparator, escapeCharacter & "f", valueText)
  return "S" & valueText
end protocolText

on protocolNumber(rawValue)
  if rawValue is missing value then return "N"
  return "D" & (rawValue as text)
end protocolNumber

on protocolBoolean(rawValue)
  if rawValue then return "B1"
  return "B0"
end protocolBoolean

on safeText(trackRef, propertyName)
  using terms from application "Music"
    try
      if propertyName is "persistentId" then return persistent ID of trackRef
      if propertyName is "databaseId" then return database ID of trackRef as text
      if propertyName is "name" then return name of trackRef
      if propertyName is "album" then return album of trackRef
      if propertyName is "artist" then return artist of trackRef
      if propertyName is "albumArtist" then return album artist of trackRef
      if propertyName is "cloudStatus" then return cloud status of trackRef as text
      if propertyName is "trackClass" then return class of trackRef as text
      if propertyName is "mediaKind" then return media kind of trackRef as text
      if propertyName is "releaseDate" then return release date of trackRef as text
      if propertyName is "sortName" then return sort name of trackRef
      if propertyName is "sortAlbum" then return sort album of trackRef
    on error
      return missing value
    end try
  end using terms from
  return missing value
end safeText

on safeInteger(trackRef, propertyName)
  using terms from application "Music"
    try
      if propertyName is "trackNumber" then return track number of trackRef
      if propertyName is "discNumber" then return disc number of trackRef
      if propertyName is "trackCount" then return track count of trackRef
      if propertyName is "discCount" then return disc count of trackRef
      if propertyName is "duration" then return duration of trackRef
    on error
      return 0
    end try
  end using terms from
  return 0
end safeInteger

on safeBoolean(trackRef, propertyName)
  using terms from application "Music"
    try
      if propertyName is "compilation" then return compilation of trackRef
      if propertyName is "hasLocation" then
        set fileLocation to location of trackRef
        return fileLocation is not missing value
      end if
    on error
      return false
    end try
  end using terms from
  return false
end safeBoolean

on protocolRecord(trackRef)
  set fieldSeparator to character id 31
  set rowFields to {my protocolText(my safeText(trackRef, "persistentId")), my protocolText(my safeText(trackRef, "databaseId")), my protocolText(my safeText(trackRef, "name")), my protocolText(my safeText(trackRef, "album")), my protocolText(my safeText(trackRef, "artist")), my protocolText(my safeText(trackRef, "albumArtist")), my protocolText(my safeText(trackRef, "cloudStatus")), my protocolText(my safeText(trackRef, "trackClass")), my protocolText(my safeText(trackRef, "mediaKind")), my protocolText(my safeText(trackRef, "releaseDate")), my protocolText(my safeText(trackRef, "sortName")), my protocolText(my safeText(trackRef, "sortAlbum")), my protocolNumber(my safeInteger(trackRef, "trackNumber")), my protocolNumber(my safeInteger(trackRef, "discNumber")), my protocolNumber(my safeInteger(trackRef, "trackCount")), my protocolNumber(my safeInteger(trackRef, "discCount")), my protocolNumber(my safeInteger(trackRef, "duration")), my protocolBoolean(my safeBoolean(trackRef, "compilation")), my protocolBoolean(my safeBoolean(trackRef, "hasLocation"))}
  set previousDelimiters to AppleScript's text item delimiters
  set AppleScript's text item delimiters to fieldSeparator
  set rowText to rowFields as text
  set AppleScript's text item delimiters to previousDelimiters
  return rowText
end protocolRecord

on run argv
  if (count of argv) is 0 then error "Expected an allowlisted read command."
  set readCommand to item 1 of argv

  tell application "Music"
    if readCommand is "capability" then
      set libraryPlaylist to library playlist 1
      set sourceIdentity to persistent ID of libraryPlaylist
      set itemCount to count tracks of libraryPlaylist
      set fileCount to count file tracks of libraryPlaylist
      set urlCount to count URL tracks of libraryPlaylist
      set sharedCount to count shared tracks of libraryPlaylist
      return "{\"libraryId\":" & my jsonString(sourceIdentity) & ",\"count\":" & itemCount & ",\"collections\":[{\"kind\":\"file\",\"count\":" & fileCount & "},{\"kind\":\"url\",\"count\":" & urlCount & "},{\"kind\":\"shared\",\"count\":" & sharedCount & "}]}"
    end if

    if readCommand is "chunk" then
      if (count of argv) is not 4 then error "Chunk requires a track class plus numeric start and end arguments."
      set collectionKind to item 2 of argv
      set startIndex to (item 3 of argv) as integer
      set endIndex to (item 4 of argv) as integer
      if startIndex < 1 or endIndex < startIndex then error "Invalid chunk boundaries."
      set libraryPlaylist to library playlist 1
      -- Fetch one bounded array of property records. Reading individual
      -- properties from track object specifiers sends an Apple event per field
      -- and is prohibitively slow for large libraries.
      if collectionKind is "file" then
        set libraryTracks to properties of file tracks startIndex thru endIndex of libraryPlaylist
      else if collectionKind is "url" then
        set libraryTracks to properties of URL tracks startIndex thru endIndex of libraryPlaylist
      else if collectionKind is "shared" then
        set libraryTracks to properties of shared tracks startIndex thru endIndex of libraryPlaylist
      else
        error "Unsupported track collection."
      end if
      set protocolRows to {}
      repeat with trackRef in libraryTracks
        set end of protocolRows to my protocolRecord(trackRef)
      end repeat
      set previousDelimiters to AppleScript's text item delimiters
      set AppleScript's text item delimiters to character id 30
      set protocolPayload to protocolRows as text
      set AppleScript's text item delimiters to previousDelimiters
      return "MTN1" & character id 30 & protocolPayload
    end if
  end tell

  error "Unsupported read command."
end run
