# Visual Stack Polish

[← Back to Visual Stack](../README.md)

## A design audit, with before-and-after previews.

Polish audits your UI, identifies what could be improved, and shows each proposed fix with before-and-after screenshots.

Give your agent a screen to review. It checks the layout, interactions, and visual consistency, then presents its findings. You can approve, steer, or reject each fix. Nothing in your code changes without your approval.

<img src="assets/polish-demo.gif" alt="A Polish audit. The owner picks the Showcase level, the checks tick off, the findings arrive as before-and-after slides, and three fixes are approved." width="600">

## Run it

| Host | Command |
|---|---|
| Claude Code | `/vstack:polish Audit the checkout page on localhost:3000.` |
| Codex | `$vstack:polish Audit the checkout page on localhost:3000.` |

Codex support is experimental. See [Get started](../README.md#get-started) for details.

### What it works on

- **Your own app.** Provide its address, and your agent implements the fixes you approve.
- **Any website.** Choose *Report only* to turn approved fixes into a shareable report. On sites you don't own, your agent never submits forms, makes payments, or sends messages.

## What you can do

### Choose how deep the audit goes

| Level | What your agent does |
|---|---|
| **Clean** | Checks whether the hierarchy, labels and layout make it clear where to look and what to do next. Reviews distinct menus, tabs and form states in scope. |
| **Refined** | Everything in Clean, plus a walk through the tasks in scope. Checks navigation, unnecessary steps, validation, recovery, and whether the user can tell a task succeeded. |
| **Showcase** | Everything in Refined, plus the finishing touches that make a site stand out. Adds animations, parallax effects, smooth transitions, scroll interactions, and playful details that bring the design to life. |

For web apps, Polish starts with the main task on desktop and checks representative screens and essential controls on a phone. For websites, it reviews both desktop and phone layouts. Specify a different device if that is what users primarily use. The report prioritises issues that make tasks harder to find or complete.

## Why Polish?

Ask a coding agent to make a screen look better, and you might get vague feedback like "the spacing feels inconsistent". Or an overconfident redesign nobody asked for.

Polish shows you each proposed fix in a before-and-after screenshot, so you can judge the result for yourself.

---

See also [Review](review.md), a Figma-like feedback layer for AI coding agents.
