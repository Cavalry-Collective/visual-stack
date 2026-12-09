# Quickstart: validate the Research skill

These steps prove the feature works end to end. Commands run from the
repository root unless a step says otherwise.

## 1. Automated checks

```bash
node plugins/vstack/skills/research/tests/research.mjs      # pure rules
node plugins/vstack/skills/review/tests/workdir.mjs         # TOOL.research resolves
node plugins/vstack/skills/review/tests/host-profiles.mjs   # profiles unchanged and valid
node plugins/vstack/lib/build-shell.mjs check               # board.html carries the current shell
claude plugin validate . --strict
claude plugin validate ./plugins/vstack --strict
cd e2e && npm ci && npx cucumber-js features/research.feature
VSTACK_HOST=codex npx cucumber-js features/research.feature
```

Expected: every command exits 0, and the research feature passes under both
hosts. Then run the full suites listed in CLAUDE.md, *Commands*.

## 2. No sample data ships

```bash
grep -rnE "Basecamp|HoneyBook|Mobbin|Are\.na|Miro" plugins/vstack/skills/research/
grep -nE "data:image" plugins/vstack/skills/research/assets/board.html plugins/vstack/skills/research/SKILL.md
```

Expected: no match (SC-008, FR-023).

## 3. A real run in Claude Code

```bash
claude --plugin-dir ./plugins/vstack
```

In a scratch project, ask: `/vstack:research A portal where agency clients see
progress and approve work.`

Expected, in order:

1. The board opens on the scratchpad, and the link dot reads Linked.
2. Type half a sentence and reload. The text is back, with no notice.
3. Press Research idea. The steps tick, and found references appear by name.
4. The plane shows 4 to 8 real references with screenshots. Each source link
   loads (SC-002, SC-003).
5. Rate every reference, mixing cards and the dialog. The meter reaches "N of
   N rated".
6. Refine, then answer the three questions. Edit the second answer.
7. Build. The mockup appears live, and its links and scrolling work.
8. Regenerate with "darker, serif type". Round 2 appears, and Back returns to
   round 1.
9. Download HTML. Open the file with the network off. It looks the same
   (SC-007).
10. Choose Skip to Visual Stack Review. A Review workspace opens on the round,
    and the board still works.
11. Close the board tab. The agent says the link is closed. Ask to continue.
    The board reopens at the mockup.
12. Press Start over twice. The board is empty, and
    `.vstack/local/research/<subject>/` no longer holds the old files.

## 4. The same run in Codex

Re-copy the plugin as CLAUDE.md, *Commands*, describes, start a new thread,
and repeat step 3 with `$vstack:research`. Expected: the same, with pull
delivery. If web search is off in Codex, the board shows the note
"References were not found by a live search."

## 5. Degraded hosts

Ask the agent to run without screenshots, for example on a host with
`browser: false`. Expected: cards show placeholders, and the note reads
"No screenshots: <reason>."
