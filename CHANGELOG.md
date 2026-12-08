# Changelog

## 0.1.3 (2026-12-08)

- Fixed: a block lost track of its note when the note was renamed or moved
  while the block was on screen. A daily note created in one folder and then
  moved to another showed today's list, counted from the current year, until
  the note was opened again. The block now follows its note.
- Fixed: a block in a note that was just created showed today's list for a
  moment before switching to the note's own day.
- A block you collapsed stays collapsed after its note is renamed or moved.
- Fixed: a **born** badge on a date that only fell on someone's birthday, as
  in `sent for her birthday on [[2004-09-30]]`. Words for a birthday
  ("birthday", «день рождения», 「誕生日」) now mark a birth only where they
  label the date: in `birthday: [[1990-07-04]]`, in a table cell, or on their
  own right before the link.
- Fixed: a keyword in an earlier sentence on the same line marked a later date
  as a birth or a death. The keyword now has to be in the same sentence as the
  date.
- Fixed: half of a hyphenated word, such as "Vienna-born", was read as a
  keyword in a sentence. Labels and property names such as `date-of-birth`
  are read as before.

## 0.1.2 (2026-11-14)

- Fixed: a block inside a note named after a date counted ages from the
  current year. It now counts from that note's year, so an old daily note
  keeps the point of view of its day, and later years count as future there.

## 0.1.1 (2026-11-14)

No change in behaviour.

- The Moment.js call that reads custom date formats now has its type spelled
  out, so the community directory's automated review reads the code without
  warnings.
- A contributing guide.

## 0.1.0 (2026-11-14)

First version.

- "On this day" sidebar panel listing every note that links to the selected
  calendar day in any year, with day navigation.
- `recurrent-dates` code block that embeds the same list in a note. Its header
  collapses and expands the list and shows the number of entries; the state
  is remembered per note on each device, and `collapsed: true` sets the
  starting state.
- Birth and death detection from keywords and from `[[date]] - [[date]]`
  lifespans.
- Filters for daily-note navigation lines, ignored labels, excluded folders
  and future years.
- English and Russian interface text.
