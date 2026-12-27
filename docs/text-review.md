# Text review

To make reviewing writing as quick as reviewing a screen, VStack Review opens any text in one
standard reading page. The reviewer marks the words themselves, and compares any version with an
earlier one.

**Status: design under review.** The clickable design is `wireframes/text-review.html`. Nothing is
built until it is approved.

## What stays the same

- The View and Annotate modes, the toolbar, the note on the canvas, the comment list and its threads.
- Send, the one-at-a-time queue, versions and the timeline. The agent makes the edits; a mark is an
  instruction and never changes the text by itself.
- Reviews of wireframes and running apps. Text behaviour applies only to a text review.

## When it opens

- The agent starts a review of a text file and the reading page opens by itself.
- The file type does not matter. The page shows the exact characters in the file, with headings in
  bold, and formats nothing else.
- HTML files open as a wireframe, as they do today.
- The agent saves a draft written in chat to a file first.
- The agent publishes the original as v1 before it edits existing writing, so the first review is
  already a comparison.

## Marking text

| Tool | Key | Drag | Click |
|---|---|---|---|
| Comment | c | comments on exactly those words | comments on the paragraph |
| Move | m | moves the sentence; the handle moves the paragraph, or a heading's whole section | nothing |
| Delete | d | strikes exactly those words | strikes the paragraph |
| Replace | r | strikes the words and takes the new wording | does the same for the paragraph |

- A selection may cross paragraphs. No length limit cuts the words the agent receives.
- The + in the comment list comments on the whole document.
- A comment on deleted text is allowed, for example to ask for it back.

## Comparing versions

- **Clean** shows the version alone. **Unified** shows changes in one text. **Side by side** shows
  the earlier version on the left.
- The reviewer chooses which earlier version to compare with. One round can produce several
  versions, because the agent answers one comment at a time.
- Changes are found by word inside a paragraph. A moved paragraph is labelled as moved.
- Colour behind the words is what the agent changed. Lines and numbered pins are what the reviewer
  wants changed. Signs in the margin repeat the colours for readers who cannot tell them apart.
- v1 of a new draft has nothing to compare with, so it opens in Clean.
- A phone shows Clean and Unified only.

## Release order

1. The reading page and the four tools.
2. The comparison views.

Each release passes every existing suite under both hosts, new text scenarios, and a browser check
of a wireframe review and a running-app review.

## Left for later

- Opening Word or Google Docs files directly. The agent can save their text to a file.
