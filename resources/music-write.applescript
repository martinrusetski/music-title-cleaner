-- Narrow Apple Music mutation bridge. It reads one track or conditionally changes
-- approved name and album fields, with a batch path that resolves the library once.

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

on resolveTrack(persistentIdentity, itemIdentity, databaseIdentity)
  tell application "Music"
    if itemIdentity is not "" then
      try
        set numericItemIdentity to itemIdentity as integer
      on error
        return {missing value, "identity_mismatch"}
      end try
      set itemTrack to missing value
      try
        set itemTrack to some track of library playlist 1 whose id is numericItemIdentity
      end try
      if itemTrack is not missing value then
        if (persistent ID of itemTrack as text) is not persistentIdentity then return {missing value, "identity_mismatch"}
        return {itemTrack, "found"}
      end if
    end if
    if databaseIdentity is not "" then
      try
        set numericDatabaseIdentity to databaseIdentity as integer
      on error
        return {missing value, "identity_mismatch"}
      end try
      set databaseMatches to (every track of library playlist 1 whose database ID is numericDatabaseIdentity)
      if (count databaseMatches) is 1 then
        set databaseTrack to item 1 of databaseMatches
        if (persistent ID of databaseTrack as text) is persistentIdentity then return {databaseTrack, "found"}
      else if (count databaseMatches) is greater than 1 then
        return {missing value, "identity_mismatch"}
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

on resultPayload(statusText, resultValue)
  set payload to "{\"status\":" & my jsonString(statusText)
  if resultValue is not missing value then set payload to payload & ",\"value\":" & my jsonString(resultValue)
  return payload & "}"
end resultPayload

on resultsPayload(operationResults)
  set payload to "["
  repeat with resultIndex from 1 to (count operationResults)
    if resultIndex is greater than 1 then set payload to payload & ","
    set payload to payload & item resultIndex of operationResults
  end repeat
  return payload & "]"
end resultsPayload

on batchPayload(argv)
  if (count argv) is less than 8 or ((count argv) - 2) mod 6 is not 0 then error "Batch requires complete write operations."
  set expectedLibraryIdentity to item 2 of argv
  tell application "Music"
    set currentLibraryIdentity to persistent ID of library playlist 1
    if (id of currentLibraryIdentity) is not equal to (id of expectedLibraryIdentity) then
      set operationResults to {}
      set operationCount to ((count argv) - 2) div 6
      repeat operationCount times
        set end of operationResults to my resultPayload("library_mismatch", missing value)
      end repeat
      return my resultsPayload(operationResults)
    end if
  end tell

  set operationResults to {}
  set operationTracks to {}
  set operationFields to {}
  set operationIntendedValues to {}
  set argumentIndex to 3
  repeat while argumentIndex is less than or equal to (count argv)
    set persistentIdentity to item argumentIndex of argv
    set itemIdentity to item (argumentIndex + 1) of argv
    set databaseIdentity to item (argumentIndex + 2) of argv
    set fieldName to item (argumentIndex + 3) of argv
    set expectedValue to item (argumentIndex + 4) of argv
    set intendedValue to item (argumentIndex + 5) of argv
    set operationResult to missing value
    set operationTrack to missing value

    set resolved to my resolveTrack(persistentIdentity, itemIdentity, databaseIdentity)
    set resolutionStatus to item 2 of resolved
    if resolutionStatus is not "found" then
      set operationResult to my resultPayload(resolutionStatus, missing value)
    else
      set targetTrack to item 1 of resolved
      tell application "Music"
        if fieldName is "name" then
          set currentValue to name of targetTrack
        else if fieldName is "album" then
          set currentValue to album of targetTrack
        else
          error "Unsupported writable field."
        end if

        if (id of currentValue) is not equal to (id of expectedValue) then
          set operationResult to my resultPayload("stale", currentValue)
        else
          set operationTrack to targetTrack
        end if
      end tell
    end if

    set end of operationResults to operationResult
    set end of operationTracks to operationTrack
    set end of operationFields to fieldName
    set end of operationIntendedValues to intendedValue
    set argumentIndex to argumentIndex + 6
  end repeat

  tell application "Music" to set currentLibraryIdentity to persistent ID of library playlist 1
  if (id of currentLibraryIdentity) is not equal to (id of expectedLibraryIdentity) then
    repeat with operationIndex from 1 to (count operationResults)
      if item operationIndex of operationResults is missing value then set item operationIndex of operationResults to my resultPayload("library_mismatch", missing value)
    end repeat
    return my resultsPayload(operationResults)
  end if

  tell application "Music"
    ignoring application responses
      repeat with operationIndex from 1 to (count operationTracks)
        set targetTrack to item operationIndex of operationTracks
        if targetTrack is not missing value then
          set fieldName to item operationIndex of operationFields
          set intendedValue to item operationIndex of operationIntendedValues
          if fieldName is "name" then
            set name of targetTrack to intendedValue
          else
            set album of targetTrack to intendedValue
          end if
        end if
      end repeat
    end ignoring

    set currentLibraryIdentity to persistent ID of library playlist 1
    if (id of currentLibraryIdentity) is not equal to (id of expectedLibraryIdentity) then error "The active Music library changed after the batch was dispatched."

    repeat with operationIndex from 1 to (count operationTracks)
      set targetTrack to item operationIndex of operationTracks
      if targetTrack is not missing value then
        set fieldName to item operationIndex of operationFields
        set intendedValue to item operationIndex of operationIntendedValues
        if fieldName is "name" then
          set verifiedValue to name of targetTrack
        else
          set verifiedValue to album of targetTrack
        end if
        if (id of verifiedValue) is equal to (id of intendedValue) then
          set item operationIndex of operationResults to my resultPayload("applied", verifiedValue)
        else
          set item operationIndex of operationResults to my resultPayload("stale", verifiedValue)
        end if
      end if
    end repeat
  end tell
  return my resultsPayload(operationResults)
end batchPayload

on run argv
  if (count argv) is 0 then error "Expected an allowlisted writer command."
  set writerCommand to item 1 of argv
  if writerCommand is "batch" then return my batchPayload(argv)
  if (count argv) < 4 then error "Expected a track identity and library identity."
  set persistentIdentity to item 2 of argv
  set databaseIdentity to item 3 of argv
  set expectedLibraryIdentity to item 4 of argv
  tell application "Music" to set currentLibraryIdentity to persistent ID of library playlist 1
  if (id of currentLibraryIdentity) is not equal to (id of expectedLibraryIdentity) then return "{\"status\":\"library_mismatch\"}"
  set itemIdentity to ""
  if writerCommand is "write" and (count argv) is 8 then set itemIdentity to item 8 of argv
  set resolved to my resolveTrack(persistentIdentity, itemIdentity, databaseIdentity)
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
