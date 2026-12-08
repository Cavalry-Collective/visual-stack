# Feature Specification: Research skill

**Feature Branch**: `research-skill`

**Created**: 2026-12-09

**Status**: Draft

**Input**: User description: "A new Visual Stack skill, Research, that turns a rough
product idea into a researched direction and an HTML mockup. The owner writes the
idea in a board page, the agent finds and screenshots about six real reference
products and places them on a two-axis plane, the owner rates them, answers three
questions that narrow the brief, and gets one live HTML mockup they can regenerate
with a comment, download, or hand to Polish or Review. The agreed UI is
`wireframes/research-reference-board.html`."

## Clarifications

### Session 2026-12-09

The owner was not questioned while the spec was written. Each answer below
was applied as the recommended option, and the owner has since confirmed or
changed it.

- Q: May a mockup run its own scripts, so tabs, menus and forms work when
  clicked, or is it HTML and CSS only? → A: Scripts are allowed. The preview
  runs isolated from the board, cannot reach the board or its link, and the
  mockup may make no network request. *Confirmed by the owner.* Reason: the brief
  asks for a mockup the owner can click in place, and an isolated preview
  keeps that safe.
- Q: Does the chosen mockup stay only in the project's per-machine working
  folder, or is it also saved to a tracked path in the repo? → A: Every round
  stays in the per-machine working folder. Download HTML gives the owner a
  copy, and a hand-off passes the round's file to Polish or Review. Nothing is
  written to a tracked path unless the owner asks in chat. *Confirmed by the
  owner.* Reason: a tracked file would change the owner's repo without being
  asked.
- Q: Should the board read in English only, or in English and Chinese with a
  switch as Polish does? → A: English and Chinese, with the EN / 中文 switch
  Polish uses. Every board string exists in both languages. The board saves
  the chosen language in its document, and the agent writes reference
  reasons, question options, notes and round summaries in that language.
  *Confirmed by the owner, changed from the assumed English only.* Reason:
  the owner works in both languages, and Polish already reads in both.
- Q: When the owner starts over, are the old board's screenshots and rounds
  kept or deleted? → A: Deleted. The two-press confirm is the owner's consent,
  and the files are per-machine working state. *Confirmed by the owner.* Reason:
  kept files would be orphaned with no board to show them.
- Decided during the wireframe review: reloading restores unsent text and
  images silently, with no "Draft restored" notice. Start over uses a
  two-press confirm.

## User Scenarios & Testing *(mandatory)*

The owner is the person with the idea. The agent is the coding agent running the
skill. The board is the page the agent opens in the owner's browser. Each story
below can be tested on its own by starting the board at that story's stage with
prepared data.

### User Story 1 - Research an idea from the scratchpad (Priority: P1)

The owner asks the agent for research. The agent opens the board at the
scratchpad, headed "What's on your mind?". The owner writes the idea, may paste
links and attach reference images, and presses **Research idea**. The board
shows the research in progress: the steps the agent is on and each reference as
it is found. When the research is done, the board shows about six real reference
products or patterns. Each has real screenshots, a one-line reason it is
relevant, a link to its source, and a place on a plane with two axes: familiar to
exploratory, and structured to open-ended.

**Why this priority**: Real references are what the skill adds over a blank
mockup. Without them there is nothing to rate or build from.

**Independent Test**: Start the board empty, write an idea and press Research
idea. The board shows progress, then references with screenshots, reasons,
source links and plane positions, all written by the agent.

**Acceptance Scenarios**:

1. **Given** an empty scratchpad, **When** the owner presses Research idea with
   no text and no image, **Then** the board asks for an idea and sends nothing.
2. **Given** a written idea, **When** the owner presses Research idea, **Then**
   the board moves to the research screen, and the agent receives the idea and
   any attached images.
3. **Given** research in progress, **When** the agent finds a reference,
   **Then** the board adds it to the list of found references, and ticks each
   research step as the agent finishes it.
4. **Given** research is done, **When** the board shows the plane, **Then**
   every reference sits in the quadrant the agent placed it in, and no two
   cards cover each other or the axis labels.
5. **Given** a half-written idea, **When** the owner reloads the page,
   **Then** the scratchpad shows the same text and images, with no notice.
6. **Given** any screen with something to lose, **When** the owner presses
   **Start over** and then presses it again, **Then** the board returns to an
   empty scratchpad. A single press only arms the button, and it disarms
   after a few seconds.
7. **Given** the board, **When** the owner switches the language to 中文,
   **Then** every board string reads in Chinese, the board saves `lang` as
   `zh`, and the agent writes what it adds to the board in Chinese.

---

### User Story 2 - Rate the references (Priority: P1)

The plane is headed "Rate the N references". The owner likes or dislikes each
reference, on its card or in the reference dialog. The dialog shows the
reference's screenshots, its source, an optional comment, and the vote panel
"Would you use this pattern?". After a vote in the dialog, the board moves on to
the next unrated reference. When none are left, it returns to the plane. A meter
reads "N of 6 rated". The top bar offers **Rate next**, **Refine N likes** once
something is liked, and **Refine now** to move on before every card is rated.

**Why this priority**: Likes, dislikes and comments are the owner's taste. They
are the main input the mockup is built from.

**Independent Test**: Start the board at the plane with six prepared
references. Rate them on cards and in the dialog, add a comment, and check
that the votes and comment are saved and the meter counts them.

**Acceptance Scenarios**:

1. **Given** the plane with no votes, **When** the owner presses Rate next,
   **Then** the dialog opens on the first unrated reference.
2. **Given** the dialog is open, **When** the owner likes the reference,
   **Then** the vote shows as pressed, and after a short pause the dialog
   moves to the next unrated reference.
3. **Given** the last unrated reference, **When** the owner votes, **Then** the
   dialog closes, the meter reads "6 of 6 rated", and the Refine action is
   emphasised once.
4. **Given** a card on the plane, **When** the owner presses its like or
   dislike control, **Then** the vote is saved without opening the dialog.
5. **Given** a voted reference, **When** the owner presses the same vote again,
   **Then** the vote is cleared.
6. **Given** a comment typed in the dialog, **When** the owner leaves the
   dialog, **Then** the comment is saved and shown on the card in place of its
   reason.
7. **Given** the dialog is open, **When** the owner collapses it, presses
   Escape or presses the browser's Back, **Then** the dialog closes and the
   plane is shown.

---

### User Story 3 - Narrow the brief with three questions (Priority: P2)

After rating, the owner presses Refine. The board asks three questions, one at a
time, beside the owner's liked references:

1. Which pattern should lead the design? If nothing was liked, it asks what
   direction should replace the ideas the owner passed on.
2. Who will use this first?
3. For that audience, what is the primary action on the first screen?

Each question offers options and accepts a written answer. Answers stack as the
owner goes, and each stays editable. Disliked references are listed as what the
design avoids. After the third answer, the owner asks for the mockup.

**Why this priority**: The questions turn taste into a brief. The mockup can be
built without them, but it is more likely to be wrong.

**Independent Test**: Start the board at the questions with prepared votes and
options. Answer all three, edit the second, and check the saved answers.

**Acceptance Scenarios**:

1. **Given** at least one like, **When** the questions open, **Then** the first
   question offers the liked references as the options for the lead pattern.
2. **Given** no likes, **When** the questions open, **Then** the first question
   offers the agent's alternative directions instead.
3. **Given** an answered question, **When** the owner edits it, **Then** the
   board returns to that question with the earlier answer selected, and later
   answers are kept.
4. **Given** a written answer of several lines, **When** the owner presses
   Enter, **Then** the answer is submitted. Shift and Enter add a new line.
5. **Given** three answers, **When** the owner asks for the mockup, **Then** the
   agent receives the brief, the votes, the comments and the answers.

---

### User Story 4 - Get one mockup and regenerate it (Priority: P1)

The agent builds one self-contained HTML mockup from the brief, the votes, the
comments and the answers. While it works, the board shows the build in
progress. The board then shows the mockup at full width, live, so the owner can
scroll and click inside it. Under it, "What should change?" takes a comment, and
**Regenerate** sends it to the agent, which builds the next round from the
current one. Earlier rounds stay in a round history, and the owner can go back
to any of them. **Download HTML** saves the round on screen.

**Why this priority**: The mockup is the skill's result. A direction the owner
cannot see is a research note, not a design.

**Independent Test**: Start the board at the build stage with prepared
answers. The agent's mockup appears live. Regenerate with a comment, check that
round 2 appears and round 1 is still reachable, and download the HTML.

**Acceptance Scenarios**:

1. **Given** the owner asked for the mockup, **When** the agent finishes it,
   **Then** the board shows it full width, and links and scrolling work inside
   the preview.
2. **Given** a mockup, **When** the owner writes "darker, serif type" and
   presses Regenerate, **Then** the agent receives the comment and the round
   it applies to, and the board shows the build in progress.
3. **Given** round 2 is ready, **When** the board shows it, **Then** it is
   labelled with its round number and the comment that produced it, and Back
   returns to round 1.
4. **Given** several rounds, **When** the owner picks one from the round
   history, **Then** the board shows that round, and a Regenerate from it
   builds a new round from that one.
5. **Given** a mockup on screen, **When** the owner presses Download HTML,
   **Then** the browser saves that round's HTML as a file that opens on its
   own, and the board names the file it saved.
6. **Given** an empty comment, **When** the owner presses Regenerate, **Then**
   the agent builds a visibly different variation of the current round.

---

### User Story 5 - Take the mockup further (Priority: P2)

The primary action on the mockup screen is **Continue to Polish**. Its menu also
offers **Skip to Visual Stack Review**. Polish audits the mockup and proposes
improvements. Review opens the mockup in the review workspace for comments.
Either way, the agent takes the round on screen and starts the chosen skill.

**Why this priority**: The research ends in a mockup, and the owner usually
wants to keep working on it. The hand-off saves re-explaining the context.

**Independent Test**: Start the board with a finished mockup round. Choose each
hand-off and check that the agent receives the hand-off and the round, and that
the board confirms it.

**Acceptance Scenarios**:

1. **Given** a mockup, **When** the owner presses Continue to Polish, **Then**
   the agent receives a Polish hand-off for the round on screen, and the board
   says Polish is starting.
2. **Given** a mockup, **When** the owner opens the menu and chooses Skip to
   Visual Stack Review, **Then** the agent receives a Review hand-off for the
   round on screen.
3. **Given** the menu is open, **When** the owner presses Escape or clicks
   elsewhere, **Then** the menu closes.
4. **Given** a hand-off was sent, **When** the owner returns to the board,
   **Then** the board still works, and the owner can regenerate or download.

---

### Edge Cases

- **No useful results.** If the research finds fewer than four relevant
  references, the agent shows the ones it found and says why the set is small.
  If it finds none, the board says so in one sentence, asks the owner to add
  detail or links to the idea, and offers **Retry**. The agent never pads the
  set with invented or sample references.
- **A site blocks capture or needs a sign-in.** The agent never enters
  credentials. It skips a page it cannot capture and uses another page of the
  same product, or another reference. If a reference matters and only a
  sign-in stands in the way, the agent asks the owner to sign in in their own
  browser. It never signs up for a trial or creates an account.
- **The host cannot capture screenshots.** The agent follows its host
  adapter. It still researches, and shows each reference with its name,
  reason, source link and a plain placeholder in place of the screenshots. The
  board says the screenshots are missing and why.
- **The host cannot search the web.** The agent follows its host adapter. It
  proposes references from what it knows, marks the set as not live-searched,
  and still opens each source to check it exists before showing it.
- **The owner closes the tab.** The agent says the link is closed. Everything
  sent so far is kept. When the owner asks to continue, the agent serves the
  board again and it opens at the last saved stage.
- **The owner reloads mid-research or mid-build.** The board reconnects and
  shows the progress so far. The agent's work is not interrupted.
- **The owner presses Start over during research or a build.** The agent
  stops that work, and its results are not shown on the new board.
- **A second tab is open on the same board.** The other tab says the draft
  changed elsewhere and offers to open the latest one. It does not save over
  the newer copy.
- **A mockup fails to build.** The board shows one sentence saying what went
  wrong and a Retry. The previous round stays on screen.
- **A hand-off cannot be sent**, for example because the link is lost. The
  board says so and offers Try again. Polish and Review open their own tabs,
  so the board opens no pop-up.

## Requirements *(mandatory)*

### Functional Requirements

**Opening and linking**

- **FR-001**: The skill MUST open the board in the owner's browser and keep a
  live link to it, so the owner's actions reach the agent and the agent's
  results reach the board without a reload by the owner.
- **FR-002**: The board MUST show whether an agent session is listening, as
  other Visual Stack pages do.
- **FR-003**: The skill MUST use only operations its host adapter provides,
  and follow the adapter where an operation is unavailable.

**Scratchpad**

- **FR-010**: The scratchpad MUST accept free text, pasted links and reference
  images in common image formats.
- **FR-011**: The board MUST keep unsent text and images when the page
  reloads, and restore them in place without a notice.
- **FR-012**: Research idea MUST require text or at least one image.
- **FR-013**: Start over MUST need two presses within a few seconds. The first
  press MUST change the label to say a second press starts over.
- **FR-014**: Start over MUST discard the board's references, screenshots,
  votes, answers and rounds, and stop any research or build in progress.

**Research**

- **FR-020**: The agent MUST research the idea with the host's web and
  browser tools, and find about six real products or patterns relevant to it.
- **FR-021**: Each reference MUST have a name, a pattern title, a one-line
  reason it is relevant, a source link, and a position on both axes. It MUST
  have one to three captured screenshots with captions whenever the host can
  capture them. Otherwise it shows a placeholder, as in the edge cases.
- **FR-022**: The board MUST show research progress: the steps, which step is
  current, and each reference as it is found.
- **FR-023**: The shipped skill MUST contain no sample references, sample
  screenshots or sample mockups.
- **FR-024**: The agent MUST write the three questions' options for the
  audience and the primary action, and alternative directions for the case
  with no likes, before the owner reaches the questions.
- **FR-025**: The agent MUST NOT enter credentials, sign up for trials, create
  accounts, or submit forms on reference sites.

**Rating**

- **FR-030**: The owner MUST be able to like, dislike or clear a vote on each
  reference, on its card or in its dialog.
- **FR-031**: The dialog MUST show the reference's screenshots, source link,
  vote panel and an optional comment.
- **FR-032**: A vote in the dialog MUST advance to the next unrated reference,
  or close the dialog when all are rated.
- **FR-033**: The board MUST show a meter of how many references are rated.
- **FR-034**: The board MUST offer Rate next, Refine with the number of likes
  once something is liked, and Refine now.
- **FR-035**: Votes and comments MUST be saved so they survive a reload and a
  closed tab.

**Refine**

- **FR-040**: The board MUST ask the three questions in order, each with
  options and a written answer.
- **FR-041**: Answers MUST stack and stay editable.
- **FR-042**: The board MUST list disliked references, with their comments, as
  what the design avoids.

**Mockup**

- **FR-050**: The agent MUST build one self-contained HTML mockup per round
  from the brief, votes, comments and answers.
- **FR-051**: The board MUST show the round at full width and live, without
  letting the mockup reach the board or its link.
- **FR-052**: Regenerate MUST send the comment and the round it applies to.
  The agent MUST build the next round from that round.
- **FR-053**: The board MUST keep every round, label each with its number and
  the comment that produced it, and let the owner return to any round.
- **FR-054**: Download HTML MUST save the round on screen as a single file.
- **FR-055**: The board MUST show build progress while the agent works on a
  round.
- **FR-056**: A mockup MUST make no request outside itself when opened. It
  MAY run its own scripts, so tabs, menus and forms work when clicked, and
  the preview MUST keep those scripts from reaching the board or its link.

**Hand-off**

- **FR-060**: The mockup screen MUST offer Continue to Polish as its primary
  action and Skip to Visual Stack Review in its menu.
- **FR-061**: A hand-off MUST start the chosen skill on the round on screen,
  in the same agent session.
- **FR-062**: After a hand-off, the board MUST keep working.
- **FR-063**: Every round MUST be kept in the project's per-machine working
  folder. The skill MUST NOT write a round to a tracked path unless the owner
  asks in chat.

**Resume and safety**

- **FR-070**: The board MUST reopen at the last saved stage when the agent
  serves it again for the same idea.
- **FR-071**: The skill MUST write only inside the project, and send nothing
  beyond what the host's own web tools send.
- **FR-072**: The board MUST read in English and Chinese, with the shell's
  EN / 中文 switch. Every board string MUST exist in both languages in one
  copy table in the page. The board MUST save the chosen language in its
  document as `lang`.
- **FR-074**: The agent MUST write the text it shows on the board, such as
  reference reasons, pattern titles, question options, progress steps, notes,
  problems and round summaries, in the board's saved `lang`.
- **FR-073**: The skill MUST be discoverable as a skill of its own, and its
  release MUST be a minor version.

### Key Entities

- **Research board**: one idea's whole session. It holds the stage, the
  language, the brief, attached images, references, votes, comments, answers,
  rounds and any problem to show.
- **Brief**: the owner's idea text, links and attached images.
- **Reference**: a real product or pattern. It has a name, a pattern title, a
  reason, a source link, screenshots with captions, and a position on the two
  axes.
- **Vote**: like or dislike on one reference, with an optional comment.
- **Question**: one of three, with options and the owner's answer.
- **Round**: one mockup. It has a number, the round it grew from, the comment
  that produced it, and its HTML.
- **Request**: the owner's latest ask of the agent: research, build,
  regenerate, retry, start over or hand off.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An owner goes from a one-paragraph idea to a first mockup on
  screen in under 15 minutes of elapsed time, with no chat message after the
  first.
- **SC-002**: At least 5 of 6 references in a typical run have at least one
  real screenshot.
- **SC-003**: Every reference shown links to a source that loads.
- **SC-004**: Rating six references takes under 2 minutes.
- **SC-005**: A reload at any stage returns the owner to the same screen with
  no sent input lost.
- **SC-006**: A regenerated round appears in under 5 minutes, and earlier
  rounds stay one action away.
- **SC-007**: A downloaded mockup opens off disk, with no network, and looks
  the same as it did on the board.
- **SC-008**: The released skill contains no sample references or sample
  screenshots.

## Assumptions

- The flow, screens, copy and motion follow the wireframe as it stands at
  commit `64bfe4f`: one mockup per round, regenerated with a comment.
- The wireframe's local "Polish your mockup" quick-fix screen is not part of
  the skill. Continue to Polish starts the real Polish skill.
- The agent aims for six references and accepts four to eight. The board's
  counts use the number found.
- Screenshots are captured at a desktop width and kept on this machine only.
- The research runs in one agent session. A closed tab ends the link, not the
  research.
- A new run for a different idea starts a new board. Earlier boards are kept.
- Free-trial sign-ups, accounts, and anything that writes outside the project
  or transmits beyond the host's own web tools are out of scope for v1.
- The skill ships as a new skill in the existing plugin, discoverable like
  Polish and Review.
