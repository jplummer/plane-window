# Agent memory

Learnings accumulated by agents while working on this repo. `.agents/rules/memory.md` points here so this file is read on demand rather than loaded into every session.

When you encounter a mistake that could recur, or learn something important about this project, append it under the relevant heading. Keep entries concise. Remove entries that turn out to be wrong or outdated.

### Project structure

### Workflow preferences

### Gotchas

### What worked

- To compare two versions of the page at the same moment of the recording, add a script before `replay.js` in each `page.html` that fixes `Date.now` to one value. The replay picks its frame from the clock.
- Look at map icons at their drawn size, about 14 to 24 pixels, before judging them. Details that look right when large can merge: the turboprop's two propellers read as one blade through the body until there was a gap on each side.
- To check the page by eye without the Chrome extension: serve `replay/` with `python3 -m http.server`, then run Chrome with `--headless=new --virtual-time-budget=4000 --window-size=1180,820 --screenshot=…` on `page.html`. Try a short window too (1180 × 520), since that flattens the map. `--timeout` doesn't wait for the replay's data, so some shots come out saying "Looking for planes."
