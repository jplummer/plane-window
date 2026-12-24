# Project: Plane window

Names the planes visible from Jon's windows, which look toward EUG. For now it's a web page on a tablet, served by one Node script. If the page earns its place, the end goal is a dedicated e-paper display. See plan.md for status and open questions.

Run `node plane-window.mjs` for live planes, or add `--demo` for made-up ones.

## Key Principles

- Answer "what's that, right there?" before anything else. Browsing flights comes second.
- Don't show a route the plane's own movement contradicts. Say less instead.
- Keep it to one file with no packages until there's a reason not to.
- Stay a polite guest on the free feeds: adsb.fi allows one request a second, is for personal use only, and must be credited with a link.
- This repo is public. Never put the home's coordinates, or its distance or compass bearing from EUG, in a tracked file or a commit message. The location goes in plane-window-settings.json, and notes about it go in plan.local.md. Git ignores both.

## Rules

@.agents/rules/web-frontend.mdc
@.agents/rules/javascript.mdc
@.agents/rules/markdown.mdc
@.agents/rules/content.mdc
@.agents/rules/testing.mdc
@.agents/rules/memory.mdc

## Commands

Agent commands live in `.agents/commands/`. Claude Code can invoke them as slash commands via the `.claude/commands` symlink.

## Reference Docs

@plan.md
