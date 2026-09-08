-- Narrow Apple Music mutation bridge. It can only read one track or conditionally
-- set that track's name or album after verifying both identity and current value.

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

on resolveTrack(persistentIdentity, databaseIdentity, libraryIndex)
  tell application "Music"
    if libraryIndex is not "" then
      set allTracks to every track of library playlist 1
      set numericIndex to libraryIndex as integer
      if numericIndex is greater than 0 and numericIndex is less than or equal to (count allTracks) then
        set indexedTrack to item numericIndex of allTracks
        if (persistent ID of indexedTrack as text) is persistentIdentity then return {indexedTrack, "found"}
      end if
    end if
    set matches to (every track of library playlist 1 whose persistent ID is my persistentIdentity)
    if (count matches) is not 1 then return {missing value, "missing"}
    set targetTrack to item 1 of matches
    return {targetTrack, "found"}
  end tell
end resolveTrack

on readPayload(targetTrack)
  tell application "Music"
    return "{\"status\":\"found\",\"persistentId\":" & my jsonString(persistent ID of targetTrack) & ¬
      ",\"databaseId\":" & my jsonString(database ID of targetTrack) & ¬
      ",\"name\":" & my jsonString(name of targetTrack) & ¬
      ",\"album\":" & my jsonString(album of targetTrack) & ¬
      ",\"artist\":" & my jsonString(artist of targetTrack) & ¬
      ",\"albumArtist\":" & my jsonString(album artist of targetTrack) & ¬
      ",\"cloudStatus\":" & my jsonString(cloud status of targetTrack) & ¬
      ",\"trackClass\":" & my jsonString(class of targetTrack) & ¬
      ",\"releaseDate\":" & my jsonString(release date of targetTrack) & "}"
  end tell
end readPayload

on run argv
  if (count argv) is 0 then error "Expected an allowlisted writer command."
  set writerCommand to item 1 of argv
  if (count argv) < 4 then error "Expected a track identity and library identity."
  set persistentIdentity to item 2 of argv
  set databaseIdentity to item 3 of argv
  set expectedLibraryIdentity to item 4 of argv
  tell application "Music" to set currentLibraryIdentity to persistent ID of library playlist 1
  if (id of currentLibraryIdentity) is not equal to (id of expectedLibraryIdentity) then return "{\"status\":\"library_mismatch\"}"
  set libraryIndex to ""
  if writerCommand is "write" and (count argv) is 8 then set libraryIndex to item 8 of argv
  set resolved to my resolveTrack(persistentIdentity, databaseIdentity, libraryIndex)
  set resolutionStatus to item 2 of resolved
  if resolutionStatus is not "found" then return "{\"status\":" & my jsonString(resolutionStatus) & "}"
  set targetTrack to item 1 of resolved

  if writerCommand is "read" then return my readPayload(targetTrack)
  if writerCommand is not "write" or (count argv) is not 8 then error "Unsupported writer command."

  set fieldName to item 5 of argv
  set expectedValue to item 6 of argv
  set intendedValue to item 7 of argv
  if fieldName is not "name" and fieldName is not "album" then error "Unsupported writable field."

  tell application "Music"
    if fieldName is "name" then
      set currentValue to name of targetTrack
    else
      set currentValue to album of targetTrack
    end if
    if (id of currentValue) is not equal to (id of expectedValue) then return "{\"status\":\"stale\",\"value\":" & my jsonString(currentValue) & "}"

    if fieldName is "name" then
      set name of targetTrack to intendedValue
      set verifiedValue to name of targetTrack
    else
      set album of targetTrack to intendedValue
      set verifiedValue to album of targetTrack
    end if
  end tell

  if (id of verifiedValue) is not equal to (id of intendedValue) then error "Music did not retain the requested value."
  return "{\"status\":\"applied\",\"value\":" & my jsonString(verifiedValue) & "}"
end run
