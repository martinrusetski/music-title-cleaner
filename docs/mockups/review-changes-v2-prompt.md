# Simplified review screen prompt

Generated with the built-in image tool. Revision of v1 following user feedback: remove sidebars, move scope to Settings, and open History separately.

Historical artifact. The v3 table direction and the confirmed decisions in `PLAN.md` supersede this layout and behavior. Keep this prompt only as design provenance.

```text
Edit this macOS app UI mockup to simplify it substantially. Preserve the native macOS light appearance, exact six fictional sample rows, meaningful Demo/Live qualifiers, before/after comparison, status indicators, and selection state. Produce one polished high resolution straight-on app window, about 1450x850 aspect ratio. No external annotations or charts.

Remove the ENTIRE left navigation sidebar and the ENTIRE right details inspector. The comparison table now spans the FULL window width, making the Current and Proposed columns much wider. Remove the large "Review changes" heading and subtitle. Remove scope controls "Song titles" and "Album names": these belong in Settings, not on this screen. No explanatory panels, metric cards or wasted blank regions.

Top compact native titlebar: macOS traffic lights left, centered "Music Title Normalizer". At right, compact "History" clock icon button, a gear icon Settings button, and "Scan Library" button. History opens a secondary window conceptually; do not draw it.

Below titlebar a single compact filter toolbar: left segmented filter "All 6", "Ready 3", "Needs review 2", "Skipped 1". Right search field "Search changes". No additional large headers. Then FULL WIDTH table with selection checkbox, Current, Proposed, Status columns. Six rows, generous enough for each title plus secondary line, native thin separator rules. Row contents:
1 blue checked checkbox and selected pale blue row. Current "Night Drive (2011 Remaster)" with ONLY "(2011 Remaster)" red strikethrough; Proposed "Night Drive"; secondary "Mira Vale · Song title · Matched"; green check Ready.
2 blue checked checkbox. Current "Paper Moons (Demo) (Remastered)" with ONLY "(Remastered)" red strikethrough; Proposed "Paper Moons (Demo)"; secondary "Mira Vale · Song title · Uploaded"; green check Ready.
3 blue checked checkbox and small album disclosure chevron. Current "Northern Lights (Expanded Edition)" with ONLY "(Expanded Edition)" red strikethrough; Proposed "Northern Lights"; secondary "The Pines · Album name · 12 tracks · Apple Music"; green check Ready.
4 disabled empty checkbox and small disclosure chevron. Current "Open Water (Deluxe Edition)"; Proposed "Open Water"; secondary "The Pines · Album name"; amber warning "Album conflict". Conflict details can expand inline but keep row collapsed here. No reason sidebar.
5 disabled empty checkbox. Current "Slow Motion (Live / 2020 Remaster)"; Proposed "Unchanged"; secondary "Mira Vale · Song title"; amber "Mixed qualifier".
6 disabled empty checkbox. Current "Afterglow (Deluxe Edition)"; Proposed "Unchanged"; secondary "Sol North · Album name · Apple Music"; muted gray "Unreleased".

A modest blank space after rows is acceptable but keep window compact. Bottom slim fixed footer: left "3 changes selected · 14 tracks" and smaller gray "Nothing has been changed." Right secondary button "Export Preview" and primary blue "Review & Apply…". Crisp SF Pro style text, restrained spacing, utilitarian professionally designed Mac utility. No tabs are necessary because History is in secondary window; do not add a navigation sidebar, inspector, extra heading or scope toggle. Make the table the overwhelmingly dominant visual element.
```
