Feature: Writing under review
  Any text file opens in the same workspace as a page does. The reviewer marks
  the words themselves, and from the second version on sees what changed.

  Background:
    Given a text file is under review
      """
      # One inbox

      Every support request goes into one shared inbox from Monday.

      Managers get a weekly summary of what customers asked about.
      """
    And the reviewer opens the workspace

  @browser
  Scenario: T1 — a text file opens as writing, with nothing to compare yet
    Then the text shows line 3 as "Every support request goes into one shared inbox from Monday."
    And the workspace offers no page controls
    And the text is shown "clean"
    When the reviewer looks at the text "Unified"
    Then the text is shown "clean"

  @browser
  Scenario: T2 — a comment lands on exactly the words dragged across
    When the reviewer drags across "one shared inbox" and writes "Name it"
    Then the words "one shared inbox" carry a mark
    When the reviewer presses Send
    And the agent takes delivery
    Then the brief says "line 3, characters 33–48 of v1: “one shared inbox”"
    And the brief says "# Text review"

  @browser
  Scenario: T3 — a click comments on the whole line
    When the reviewer clicks the line "Managers get" and writes "Is this true?"
    Then the words "Managers get a weekly summary of what customers asked about." carry a mark

  @browser
  Scenario: T4 — Delete strikes the words without needing a note
    When the reviewer picks the "delete" tool
    And the reviewer drags across " from Monday"
    Then the review holds a delete of " from Monday"
    And the words " from Monday" carry a mark

  @browser
  Scenario: T5 — a selection runs across paragraphs and nothing is cut short
    When the reviewer drags from "Every support" to "asked about" and writes "Merge these"
    Then the comment "Merge these" quotes "Every support request goes into one shared inbox from Monday." and "Managers get a weekly summary of what customers asked about"

  @browser
  Scenario: T6 — the next version opens showing what changed
    When the agent rewrites "from Monday" as "from 1 February" and publishes "Date fixed"
    And the reviewer takes the new version
    Then the text is shown "unified"
    And the comparison counts "1 change"
    And "Monday" is shown as taken out
    And "1 February" is shown as put in
    When the reviewer looks at the text "Side by side"
    Then the text is shown "split"
    When the reviewer looks at the text "Clean"
    Then the text is shown "clean"

  @browser
  Scenario: T7 — words from the earlier version can be commented on, not deleted
    When the agent rewrites "from Monday" as "from 1 February" and publishes "Date fixed"
    And the reviewer takes the new version
    And the reviewer drags across "Monday" and writes "Bring this back"
    Then the comment "Bring this back" is on words from v1
    When the reviewer picks the "delete" tool
    And the reviewer drags across "Monday"
    Then the reviewer is told the words are from the earlier version

  @browser
  Scenario: T8 — a mark follows its words into the next version and every look
    When the reviewer drags across "weekly summary" and writes "Monthly?"
    And the agent adds a line above and publishes "New opening"
    And the reviewer takes the new version
    Then the words "weekly summary" carry a mark
    When the reviewer looks at the text "Side by side"
    Then the words "weekly summary" carry a mark in the "after" column
    When the reviewer looks at the text "Clean"
    Then the words "weekly summary" carry a mark

  @browser
  Scenario: T9 — side by side, a drag stays in the column it began in
    When the agent rewrites "from Monday" as "from 1 February" and publishes "Date fixed"
    And the reviewer takes the new version
    And the reviewer looks at the text "Side by side"
    And the reviewer drags from "Every support" to "asked about" and writes "Merge these"
    Then the comment "Merge these" is only on words from the current text

  @browser
  Scenario: T10 — the timeline shows an earlier version, read only
    When the agent rewrites "from Monday" as "from 1 February" and publishes "Date fixed"
    And the reviewer takes the new version
    And the reviewer steps back a version
    Then the text shows line 3 as "Every support request goes into one shared inbox from Monday."
    And the text is shown "clean"

  @browser
  Scenario: T11 — clearing the history leaves the text alone, with nothing to compare
    When the agent rewrites "from Monday" as "from 1 February" and publishes "Date fixed"
    And the reviewer takes the new version
    And the reviewer drags across "1 February" and writes "Which year?"
    And the reviewer clears the history
    And the reviewer opens the workspace
    Then the text is shown "clean"
    And the words "1 February" carry a mark

  @browser
  Scenario: T12 — a phone shows the whole width of the text and no side-by-side view
    When the agent rewrites "from Monday" as "from 1 February" and publishes "Date fixed"
    And the reviewer takes the new version
    And the reviewer looks at the text "Side by side"
    And the window narrows to a phone
    Then the text is shown "unified"
    And no part of the text runs past the edge of the window
