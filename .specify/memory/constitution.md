<!--
Sync Impact Report
- Version change: template → 1.0.0 (first ratification)
- Principles: seven defined, each derived from a section of CLAUDE.md
- Added sections: Constraints, Development Workflow, Governance
- Removed sections: none
- Templates: plan-template.md reads this file at run time through its
  Constitution Check gate; no template edits needed
- Deferred TODOs: none
-->

# Visual Stack Constitution

This constitution exists so Spec Kit's plan and analysis gates check work
against the rules in `CLAUDE.md`. It names each rule and points to the section
that owns it. It does not restate them.

## Core Principles

### I. Contracts, engine, adapters, profiles

- Skills and the engine MUST depend only on `plugins/vstack/contracts/`.
- Engine code and pages MUST NOT name a host product except as data from a
  Host profile.
- Host-specific tools MUST appear only in `skills/review/hosts/*.md`.
- Owner: CLAUDE.md, *Architecture → Contracts / engine / adapters / profiles*.

### II. Self-contained pages with the stamped shell

- Every page MUST work over http, off disk and inside an Artifact that blocks
  external requests. Nothing is linked at run time.
- The shared shell MUST be stamped from `lib/shell/` with `build-shell.mjs`.
  Stamped regions are never hand-edited, and new pages register in `PAGES`.
- Owner: CLAUDE.md, *Architecture → Self-contained pages and the stamped shell*.

### III. Plain Node, standard library only

- Code MUST run on Node 18 or later as ES modules, with the standard library
  only. No package.json, build step, bundler or linter in the plugin.
- Per-machine state MUST go under `.vstack/local/<tool>/`, resolved through
  `lib/workdir.mjs`.
- Owner: CLAUDE.md, *What this is* and *Architecture → On-disk state*.

### IV. Tests organised by user flow

- Before adding a test, find the test that covers the user flow and extend it.
- A new test case or feature file MUST justify why no existing flow fits.
- Pure rules get unit tests grouped by rule.
- Owner: the user's global *Tests* rules and CLAUDE.md, *Commands*.

### V. Versioning and changelog ship with the change

- A pull request that touches `plugins/` MUST raise `version` in both host
  manifests and add a `CHANGELOG.md` entry in the same branch.
- The three manifests MUST stay consistent.
- Owner: CLAUDE.md, *Distribution and releases*.

### VI. Simplicity first

- Write the minimum that solves the problem. No unrequested features,
  single-use abstractions or speculative configuration.
- Change the right layer, and touch only what the change needs.
- Owner: CLAUDE.md, *Principles* and *Coding standards*.

### VII. Verified means observed

- A change is done only when it has been run and the evidence has been seen.
  Drive a skill end to end in a real host before calling it shipped.
- Owner: CLAUDE.md, *Principles → Goal-driven execution*.

## Constraints

- Servers bind to `127.0.0.1` only.
- A skill never enters credentials. The owner signs in.
- Documentation follows CLAUDE.md, *Documentation style*.

## Development Workflow

- Specs, plans and tasks live in `specs/<feature>/`.
- Before a merge, run the test suites, `build-shell.mjs check` and both
  `claude plugin validate --strict` commands listed in CLAUDE.md, *Commands*.
- Ship through the steps in CLAUDE.md, *Shipping a change when asked*.

## Governance

- CLAUDE.md is the authority. Where this constitution and CLAUDE.md disagree,
  CLAUDE.md wins, and this file is corrected to match it.
- Amend this file in the same pull request that changes the CLAUDE.md rule it
  points to.
- Version this file by semver: MAJOR for a removed or redefined principle,
  MINOR for a new one, PATCH for wording.
- Spec Kit's plan and analysis phases check every feature against these
  principles. A violation is either fixed or justified in the plan's
  Complexity Tracking table.

**Version**: 1.0.0 | **Ratified**: 2026-12-09 | **Last Amended**: 2026-12-09
