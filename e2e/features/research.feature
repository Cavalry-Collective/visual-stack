Feature: An idea researched into a mockup on the research board
  Research is a flow of its own. No other feature starts from an empty idea:
  Review starts from a page and Polish from a UI that exists. The owner writes
  an idea in the board, rates the references the agent finds, answers three
  questions, and gets one mockup to regenerate or hand on. A mock agent plays
  the agent through work.json and `research.mjs sync`, the way a session does.

  Background:
    Given a research board is started for "client-portal"

  @browser
  Scenario: An idea becomes references on the plane
    When the owner opens the board
    When the owner presses Research idea with an empty brief
    Then the board refuses the empty brief
    When the owner types the idea "A portal where agency clients see project progress and approve work."
    And the owner attaches a reference image
    And the owner reloads the board
    Then the idea and the image are still in the scratchpad
    When the owner presses Research idea
    Then the board asks the agent to research the brief
    And sync moves the attached image into the subject folder
    When the agent lists 3 progress steps and ticks the first
    And the agent finds "Basecamp" and "HoneyBook"
    Then the board shows 1 of 3 steps done and lists "Basecamp" and "HoneyBook"
    When the agent finishes research with 6 references
    Then the plane shows 6 references, each in its quadrant, with no two overlapping
    And each reference shows its screenshot, reason and source
    When the board's server stops and the board is served again
    Then the board reopens on the plane
    When the owner presses Start over once
    Then nothing is sent yet
    When the owner presses Start over again
    Then the board asks the agent to start over and shows an empty scratchpad
    When the agent starts the board fresh
    Then the subject folder holds only a fresh work.json

  @browser
  Scenario: The board reads in 中文
    When the owner opens the board
    When the owner switches the board to 中文
    Then the scratchpad reads in 中文
    And the board document saves the language "zh"
    When the owner types the idea "一个让客户审批交付物的门户。"
    And the owner presses Research idea
    And the agent finishes research with 6 references
    Then the plane reads in 中文

  @browser
  Scenario: The owner rates the references
    Given the agent has finished research with 6 references
    When the owner presses Rate next
    Then the dialog shows reference 1
    When the owner likes it in the dialog
    Then the dialog shows reference 2
    When the owner comments "Too busy for clients." and dislikes it in the dialog
    Then the dialog shows reference 3
    When the owner presses Escape
    Then the dialog is closed
    When the owner opens reference 3 and goes back in the browser
    Then the dialog is closed
    When the owner likes reference 3 on its card
    Then the dialog is closed
    And reference 3 is "like" in the board document
    When the owner likes reference 3 on its card
    Then reference 3 has no vote in the board document
    When the owner rates every reference left from the dialog
    Then the dialog is closed
    And the meter reads "6 of 6 rated" and Refine is emphasised
    And reference 2 carries the comment "Too busy for clients." on its card and in the document
    And no request was raised by rating

  @browser
  Scenario Outline: The owner narrows the brief
    Given the agent has finished research with 6 references
    And the owner has voted "<votes>"
    When the owner opens the questions
    Then question 1 offers <first options>
    When the owner picks the first option
    And the owner writes "Clients and their finance contact" and presses Enter
    And the owner picks the first option
    And the owner edits answer 2 to "Clients" with Shift and Enter for a new line
    Then answer 3 is still picked
    When the owner builds the mockup
    Then the board asks the agent to build from 3 answers, the second written by the owner
    And the board shows the build progress

    Examples:
      | votes                                | first options              |
      | like,dislike,like,like,dislike,like  | the 4 liked references     |
      | dislike,dislike,dislike,dislike,dislike,dislike | the 3 agent directions |

  @browser
  Scenario: The owner gets a mockup and regenerates it
    Given the owner has asked for a mockup
    When the agent ticks the first of 3 build steps
    Then the board shows 1 of 3 steps done
    When the agent publishes round 1
    Then round 1 shows full width in a sandboxed frame whose own script runs
    When the owner regenerates with "darker, serif type"
    Then the board asks the agent to regenerate round 1 with "darker, serif type"
    And the board shows the build over round 1
    When the agent publishes round 2
    Then the mockup is round 2, labelled "darker, serif type"
    When the owner goes back
    Then the mockup is round 1
    When the owner picks round 2 from the round history
    Then the mockup is round 2, labelled "darker, serif type"
    When the owner regenerates with no comment
    Then the board asks the agent to regenerate round 2 with ""
    When the agent publishes round 3
    And the owner downloads the HTML
    Then the download is named "vstack-research-client-portal-round-3.html"
    When the agent writes a round that loads a web font
    Then sync refuses the round
    When the owner views the board at phone width
    Then the comment form and the actions stay on screen

  @browser
  Scenario: The owner hands the mockup on
    Given the owner has a mockup
    When the owner presses Continue to Polish
    Then the board asks the agent to hand round 1 to "polish"
    And the board says "Polish" is starting
    When the owner opens the hand-off menu and presses Escape
    Then the hand-off menu is closed
    When the owner opens the hand-off menu and clicks outside it
    Then the hand-off menu is closed
    When the owner opens the hand-off menu with ArrowDown and picks Review
    Then the board asks the agent to hand round 1 to "review"
    When the owner regenerates with "more space"
    Then the board asks the agent to regenerate round 1 with "more space"
