Feature: A Polish report answered in its own tab
  The review opens as its own page, served over the JSON bridge. The reviewer
  picks a level, watches the audit, then answers each section of the report,
  sends, and sees when a steered section is revised.

  Rule: The reviewer starts the review in the page

  Background:
    Given a Polish review is started on its own
    And the reviewer opens the review

  @browser
  Scenario: a host that cannot set its workers' effort hides the setting
    Given a Polish review is started on its own with host "grok"
    When the reviewer opens the review
    Then the options offer agents at once and no effort

  @browser
  Scenario: R0 — a level picked in 中文 becomes a report in the same tab
    When the reviewer switches the review to 中文
    Then the level panels read in 中文
    When the agent recommends the level "refined"
    Then the panel "refined" shows as recommended
    When the agent finds no design guide
    Then the Design guide option reads "未找到" and offers "设置路径"
    When the agent finds the design guide "design/"
    Then the Design guide option reads "已找到 design/" and offers "换一份"
    When the reviewer sets the design guide path "docs/brand.html" and picks a level before typing it
    Then the review opens the options and asks for the design guide's path before the level is picked
    When the reviewer chooses Report only
    And the reviewer sets the effort to "high", runs 4 agents at once and turns on failure handling and Proofread
    Then the effort hint names the model for "high"
    And Done folds the options into one line under the panels, on a phone as well
    When the reviewer picks the level "refined"
    Then the answers file holds the level "refined" in "zh"
    And the answers file asks for a report
    And the answers file follows the design guide "docs/brand.html"
    And the answers file runs at "high" effort with 4 agents at once, with only failure handling and Proofread on
    When the agent lists 3 tasks and ticks the first
    Then the review shows 1 of 3 tasks done
    When the agent stops with a problem
    And the reviewer presses Retry
    Then the answers file asks the agent to retry
    When the agent publishes the report
    Then the same tab shows the report in 中文
    When the reviewer approves the section "f-example"
    And the reviewer sends the answers
    Then the answers file approves "f-example"
    And the answers file still holds the level "refined"

  @browser
  Scenario: R0b — an in-depth review covers pages and workflows in one stepped run
    When the reviewer turns on In depth and chooses to cover "workflows"
    Then the options summary says In depth covers "Workflows", with the rail on "Level"
    When the reviewer chooses to cover "both" and picks the level "clean"
    Then the answers file covers "both" at the level "clean"
    When the agent publishes a site map of a page with a modal, a panel and a sign-in workflow
    Then the same tab shows step 1, "Pick the pages", with all 3 pages switched on and the rail on "Map"
    When the reviewer rests the pointer on "s-signin"
    Then the preview beside the map shows "s-signin"
    When the reviewer closes the page "s-home" in the map
    Then the map hides what opens on "s-home"
    When the reviewer switches off "s-cart"
    And the reviewer moves on to the workflows
    Then step 2, "Pick the workflows", shows "w-signin" with its 2 steps
    When the reviewer steers "w-signin" with "Start from the cart" and adds "Contact the team"
    Then the answers file asks to steer "w-signin" and add "Contact the team", and Review waits
    When the agent redraws the workflows with "w-contact" added
    Then the map offers "Review 2 pages and 2 workflows"
    When the reviewer removes the workflow "w-contact"
    Then the map offers "Review 2 pages and 1 workflow"
    When the reviewer presses "Review 2 pages and 1 workflow"
    Then the answers file excludes "s-cart,w-contact"
    And the map is back on step 1, at the first page under review
    When the agent marks "s-home" done with 3 findings
    Then the map shows 1 of 3 done, with the rail on "Review"
    When the agent walks "w-signin" to step 2
    Then the workflow "w-signin" shows step 2 of 2 under review
    When the agent publishes the first findings while "s-signin" and "w-signin" are still under review
    Then the same tab shows the report, with the rail on "Report"
    And the report lists 2 still under review, and Approve & finish waits for them
    When the agent finds nothing on "s-signin"
    Then the report lists 1 still under review, and Approve & finish waits for them
    When the agent adds the finding "f-flow" from "w-signin"
    Then the page announces 1 new finding
    When the reviewer shows the revision
    Then the report shows the section "f-flow"
    And the report lists nothing still under review

  Rule: The reviewer answers the report

  Background:
    Given a Polish report is served on its own
    And the reviewer opens the report

  @browser
  Scenario: R1 — the reviewer answers one section at a time
    Then the findings list groups the sections by page, with 0 of 3 answered
    When the reviewer reads the findings by category
    Then the findings list groups the sections by category, and "f-slider" names "Pricing · Mobile · 375 wide"
    When the reviewer approves the section "f-example"
    Then the report shows the section "f-variants"
    And the answers file approves "f-example"
    When the reviewer opens a picture full size and goes back
    Then the picture closes and the report stays open
    When the reviewer presses the right arrow key
    Then the report shows the section "f-slider"
    When the reviewer steers the section "f-slider" with "Make the handle bigger"
    And the reviewer sends the answers
    Then the answers file approves "f-example"
    And the answers file steers "f-slider" with "Make the handle bigger"
    When on a phone the reviewer picks "f-example" from the findings drawer
    Then the drawer closes on the section "f-example"

  @browser
  Scenario: R2 — a revised section asks for a fresh answer
    When the reviewer steers the section "f-slider" with "Make the handle bigger"
    And the reviewer sends the answers
    Then the closing box points at "f-slider" while it is revised, in place of Approve & finish
    When the agent revises the section "f-slider"
    Then the page announces the revision of "f-slider"
    When the reviewer shows the revision
    Then the section "f-slider" shows the revision, quoting "Make the handle bigger"

  @browser
  Scenario: R3 — Approve & finish sends and closes the link
    When the reviewer approves the section "f-example"
    And the reviewer opens the ▾ menu and presses Esc
    Then the ▾ menu is closed
    And the closing box points at "f-variants" while it is unanswered, in place of Approve & finish
    When the reviewer approves the rest of "Home" with two presses
    And the reviewer rejects "f-slider" with the reason "Our visitors expect a plain slider"
    Then the closing slide counts "Home" as 2 approved and "Pricing" as 1 rejected
    When the reviewer presses Approve & finish twice on the last slide, building 2 approved
    Then the answers file approves "f-example"
    And the answers file approves "f-variants"
    And the answers file rejects "f-slider" with the reason "Our visitors expect a plain slider"
    And the report server has closed
    And the page shows the review filed with 2 approved

  @browser
  Scenario: R4 — a sent steer closes its box
    When the reviewer steers the section "f-slider" without a note
    And the reviewer sends the answers
    Then the report asks for a note on "f-slider"
    When the reviewer adds the note "Make the handle bigger" to "f-slider"
    And the reviewer sends the answers
    Then the steer box on "f-slider" is closed, quoting "Make the handle bigger"
    And the pictures of "f-slider" wait behind a blur
    When the reviewer approves the section "f-slider"
    Then steering "f-slider" again starts with an empty note

  @browser
  Scenario: R5 — approving a section with variations records the one on show
    When the reviewer shows the variation "Band" of "f-variants"
    Then Approve on "f-variants" says only Approve
    When the reviewer approves the section "f-variants"
    And the reviewer sends the answers
    Then the answers file approves "f-variants" with the variation "Band"

  @browser
  Scenario: R6 — one press asks for more variations
    Then the bar offers Approve and Reject, with Steer as a link
    When the reviewer asks for more variations of "f-example"
    Then the page confirms the request for more variations
    And the report shows the section "f-variants"
    And the answers file asks for more variations of "f-example"

  @browser
  Scenario: R10 — a bounded wait hears each send and says how to wait again
    When the agent waits 1 second for an answer
    Then the wait ends IDLE with a command that resumes from seq 0
    When the reviewer approves the section "f-example"
    And the agent runs the wait command it was given
    Then the wait reports the send, with a command that resumes from it

  Rule: A review can find nothing to change

  @browser
  Scenario: R7 — a report with no sections says so
    Given a Polish report with no sections is served
    When the reviewer opens the empty report
    Then the report says there is nothing to change

  Rule: A report-only review hands over a report

  @browser
  Scenario: R8 — the handoff report shows every approved section, with nothing to answer
    Given a design report handoff is served
    When the reviewer opens the handoff report
    Then every section shows at once, with nothing to answer

  Rule: A report opened without a server copies a brief for another agent

  @browser
  Scenario: R9 — Copy decisions carries everything another agent needs
    Given a Polish report is opened off disk
    When the reviewer approves the section "f-example"
    And the reviewer steers the section "f-slider" with "Make the handle bigger"
    And the reviewer sends the answers
    Then the copied brief carries the context, the reason and the spec of "f-example"
    And the copied brief steers "f-slider" with "Make the handle bigger" and leaves "f-variants" unanswered
