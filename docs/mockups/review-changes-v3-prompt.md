# Dense song and album table prompt

Generated with the built-in image tool from v2. Fictional sample data. The image's # column is a row index; actual disc and track numbers are separate optional columns.

This remains the visual direction, not the behavioral specification. Decisions confirmed on 2026-09-06 override these parts of the generated image and prompt:

- Ready rows start unselected.
- Filters read All, Ready, Review needed and Not eligible.
- The arbitrary row index is replaced by an optional Track column.
- Shared-qualifier transfers are a later feature and do not appear in V1.
- The preview-only build shows Export Preview as its primary action. It has no Apply or History controls.
- Exact terminal edition, mastering and Extended Version labels are Ready when no concrete conflict blocks them. Recognized mastering fragments can be removed from a larger meaningful qualifier. Other mixed labels show a tentative deletion and still need review.

Keep the original prompt below unchanged so the PNG retains an honest generation record.

```text
Use case: ui-mockup. Create version 3 of the attached Mac music metadata cleanup utility mockup. Keep the understated light desktop style and simple table-centric layout, but redesign the table exactly as described. One full app window, front-on, wide landscape 1800x1000 approx, crisp readable high resolution, tiny macOS traffic lights, compact 42px titlebar and 42px filters. NO sidebars, NO inspector, NO large page headings, NO multi-line row subtitles, NO album group heading rows. It should resemble a dense professional desktop library table, NOT a roomy web dashboard. No external charts or design board annotations.

Titlebar centered "Music Title Normalizer", right compact "History", gear icon, "Scan Library".
Filter toolbar left segmented "All 18", "Ready 15", "Needs review 2", "Skipped 1"; right search "Search library". Muted tiny "Sample library" label.
TABLE COLUMNS: small checkbox, narrow "#", "Song" (wide ~490px), "Album" (wide ~590px), "Artist" (~140px), "Source" (~100px), "Status" (~135px). Critical: NO Current/Proposed columns. Every row represents ONE SONG. Edits are rendered INLINE within the corresponding Song or Album cell: OLD COMPLETE VALUE in muted gray with strikethrough, then a small arrow, then NEW VALUE in dark text. Unchanged fields show only one normal value. Distinguish old/new using strike and arrow not color alone. Font about 12-13pt, compact 30-34px row height, one single line per row. Give enough column width for inline old/new. Album edits must be repeated on EVERY song row in that album, not a collapsed group.

Use these EXACT 18 rows, checked first 15, last 3 unselected:
Rows 1-5 lightly tinted pale blue as one selected connected operation, all Artist "The Pines", Source "Uploaded", Status subtle blue "Move to album". In all 5 rows Album cell: struck "Echo Hall" → "Echo Hall (Live 1978)". Song cells respectively: struck "Arrival (Live 1978)" → "Arrival"; struck "The River (Live 1978)" → "The River"; struck "Home (Live 1978)" → "Home"; struck "Still Here (Live 1978)" → "Still Here"; struck "Goodnight (Live 1978)" → "Goodnight". Track # 1 through 5. This is the key feature and must be unmistakable. A tiny linked-chain icon can sit beside status; no extra panel.
Rows 6-10 all Artist "Mira Vale", Source "Matched", green Ready. Album EVERY ROW: struck "Blue (Deluxe)" → "Blue". Song unchanged "Morning", "Paper Moon", "Overland", "Daybreak", "Last Light", track # 1 through 5. These rows clearly demonstrate ONLY album renaming with unchanged songs.
Rows 11-15 all Artist "Sol North", Source "Apple Music", green Ready, Album unchanged "Coast". Song cells: struck "Tides (Remastered)" → "Tides"; struck "Shelter (Remastered)" → "Shelter"; struck "North (Remastered)" → "North"; struck "Waves (Remastered)" → "Waves"; struck "Home (Demo) (Remastered)" → "Home (Demo)". Track # 1 through 5. The Demo distinction must remain.
Row16 Song "Open Water", Album struck "Sea (Deluxe)" → "Sea", Artist "The Pines", Source "Matched", amber "Album conflict".
Row17 Song "Slow Motion (Live / 2020 Remaster)" unchanged, Album "Studio Sessions" unchanged, Artist "Mira Vale", Source "Uploaded", amber "Needs review".
Row18 Song "Afterglow" unchanged, Album "Tomorrow (Deluxe)" unchanged, Artist "Sol North", Source "Apple Music", gray "Unreleased".

Fine horizontal separator lines between all rows. Subtly stronger separators after row5, row10, row15 but no section headers. Table uses almost full window height, all 18 compact rows visible, realistic thin scrollbar right suggesting a long library. Sticky bottom footer narrow ~50px: left "15 tracks selected" with muted "Nothing has been changed." same line. Right small secondary "Export Preview", blue primary "Review & Apply…". No large blank areas. Main goal: visibly denser rows than reference, genuinely separate Song and Album columns, both showing inline stricken original followed by corrected value, live qualifier visibly transferred from all 5 titles into all 5 album cells. Fictional sample data, a static design concept only.
```
