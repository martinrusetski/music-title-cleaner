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

on jsonRecord(trackRef)
  set persistentValue to my safeText(trackRef, "persistentId")
  set databaseValue to my safeText(trackRef, "databaseId")
  set jsonText to "{"
  set jsonText to jsonText & "\"persistentId\":" & my jsonString(persistentValue) & ","
  set jsonText to jsonText & "\"databaseId\":" & my jsonString(databaseValue) & ","
  set jsonText to jsonText & "\"name\":" & my jsonString(my safeText(trackRef, "name")) & ","
  set jsonText to jsonText & "\"album\":" & my jsonString(my safeText(trackRef, "album")) & ","
  set jsonText to jsonText & "\"artist\":" & my jsonString(my safeText(trackRef, "artist")) & ","
  set jsonText to jsonText & "\"albumArtist\":" & my jsonString(my safeText(trackRef, "albumArtist")) & ","
  set jsonText to jsonText & "\"cloudStatus\":" & my jsonString(my safeText(trackRef, "cloudStatus")) & ","
  set jsonText to jsonText & "\"trackClass\":" & my jsonString(my safeText(trackRef, "trackClass")) & ","
  set jsonText to jsonText & "\"mediaKind\":" & my jsonString(my safeText(trackRef, "mediaKind")) & ","
  set jsonText to jsonText & "\"releaseDate\":" & my jsonString(my safeText(trackRef, "releaseDate")) & ","
  set jsonText to jsonText & "\"sortName\":" & my jsonString(my safeText(trackRef, "sortName")) & ","
  set jsonText to jsonText & "\"sortAlbum\":" & my jsonString(my safeText(trackRef, "sortAlbum")) & ","
  set jsonText to jsonText & "\"trackNumber\":" & my safeInteger(trackRef, "trackNumber") & ","
  set jsonText to jsonText & "\"discNumber\":" & my safeInteger(trackRef, "discNumber") & ","
  set jsonText to jsonText & "\"trackCount\":" & my safeInteger(trackRef, "trackCount") & ","
  set jsonText to jsonText & "\"discCount\":" & my safeInteger(trackRef, "discCount") & ","
  set jsonText to jsonText & "\"duration\":" & my safeInteger(trackRef, "duration") & ","
  set jsonText to jsonText & "\"compilation\":" & my safeBoolean(trackRef, "compilation") & ","
  set jsonText to jsonText & "\"hasLocation\":" & my safeBoolean(trackRef, "hasLocation")
  return jsonText & "}"
end jsonRecord

on run argv
  if (count of argv) is 0 then error "Expected an allowlisted read command."
  set readCommand to item 1 of argv

  tell application "Music"
    if readCommand is "capability" then
      set libraryPlaylist to library playlist 1
      set sourceIdentity to persistent ID of libraryPlaylist
      set itemCount to count tracks of libraryPlaylist
      return "{\"libraryId\":" & my jsonString(sourceIdentity) & ",\"count\":" & itemCount & "}"
    end if

    if readCommand is "chunk" then
      if (count of argv) is not 3 then error "Chunk requires numeric start and end arguments."
      set startIndex to (item 2 of argv) as integer
      set endIndex to (item 3 of argv) as integer
      if startIndex < 1 or endIndex < startIndex then error "Invalid chunk boundaries."
      set libraryPlaylist to library playlist 1
      set libraryTracks to tracks startIndex thru endIndex of libraryPlaylist
      set jsonRows to {}
      repeat with trackRef in libraryTracks
        set end of jsonRows to my jsonRecord(trackRef)
      end repeat
      set previousDelimiters to AppleScript's text item delimiters
      set AppleScript's text item delimiters to ","
      set jsonText to jsonRows as text
      set AppleScript's text item delimiters to previousDelimiters
      return "[" & jsonText & "]"
    end if
  end tell

  error "Unsupported read command."
end run
