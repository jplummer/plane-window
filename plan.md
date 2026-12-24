# Plane window

Identify the planes going in and out of EUG as seen from our main windows.

## Current status

Started 2026-12-23. The web page works on live data and is ready for a week's trial on a tablet by the window. No hardware chosen. The code is public at https://github.com/jplummer/plane-window. Notes that would give away the house's location are in plan.local.md, which Git ignores.

## Open tasks

- [ ] Check whether planes just above the horizon toward EUG are visible, or whether trees and roofs hide them. This decides whether landings or departures are the main show.
- [ ] Compare a plane you can see with its place on the page, and adjust the window center and width if it's off.
- [ ] Run it for a week.
- [ ] Read the log: how many planes a day, how many were easy to spot, and how many flew over. Note whether anyone looked.

## Maybe / for later

- E-paper version: a wide strip with EUG fixed at the center and planes closing in or heading out on either side.
- Use the Poem/1 clock as a first e-paper screen (see ~/Projects/poem-too). It asks its server for text once a minute, two lines at a time, so it could name the plane but not draw the sky.
- Have pointer-bot point at the plane while the screen names it (see ~/Projects/pointer-bot).
- Add a USB ADS-B receiver and antenna in the window, if the public feeds lose planes near the ground.
- Get location and direction from the iPad itself (idea from 2026-12-23). A "Use this iPad" button could fill in the settings, or the view could follow the iPad as you turn it.
  - Safari allows both, but only over HTTPS, and it asks permission for each. The compass request has to come from a tap. The page is plain HTTP on the local network today, so it needs a trusted certificate first.
  - Safari's compass reading is `webkitCompassHeading`, which is nonstandard. Check whether it's relative to magnetic or true north. The gap is about 15° around Eugene. ~/Projects/pointer-ar has code for the correction (`WorldMagneticModel.swift`).
  - The reading is for the top edge of the iPad, so account for landscape and for the screen facing into the room. Metal stands and magnetic covers can throw it off.
  - To follow the iPad to a new place, the server would need to work out planes and hills per viewer. Today it assumes one location.

## Open questions

- Which spacing is better for the window view: even, or lined up with the map? Even is the default. Try both, then keep one.
- Does the map's scale work on real traffic? It gives near distances more room than far ones, so a plane's path can look slightly bent.
- How often do the public feeds lose planes low on approach?
- How far away can we spot small planes? The script guesses 6 miles.
- What counts as overhead? The script guesses within 1.5 miles and below 10,000 ft. The `overhead` rows in the log will help correct it.
- Where should it run long term? The trial needs the Mac awake.

## Settled

- 2026-12-24: Route sources and the landing and departure guesses have to work at most domestic airports, not only EUG. Check changes against LAX, SEA, EUG, XNA, and STS.
- 2026-12-24: Don't explain in words what the window view and map already show, such as where a plane is. Save the words for facts about the plane, and for why you can't see it.
- 2026-12-24: No buttons for marking planes right, wrong, or not seen. A viewer can't know a plane is the wrong one, and "can't see it" isn't worth the space. Adjust the "easy to spot" limits by hand when they seem off.
- 2026-12-24: The house sits where the wedge's edges reach the window view's bottom corners, so the map leads into the view. The map is turned to match the window, with north wherever it falls.
- 2026-12-24: Publicity shots come from the demo, which is set in Salt Lake City.
- 2026-12-23: The home location lives in plane-window-settings.json, outside the repo. The feeds are searched around the airport, so they don't receive it either.
- 2026-12-23: MIT license, public repo.
- 2026-12-23: The project lives in ~/Projects/plane-window.

## Background

### Geometry

- The runways run north–south. Landings from the south come in from the left, landings from the north from the right.
- Planes on approach are only a degree or two above the horizon.

### Data

- Positions: adsb.fi, falling back to adsb.lol. No key needed. Polled every 5 seconds with the page open, every 15 without.
- Routes: the Virtual Radar Server list hosted by adsb.lol, then adsbdb, looked up by flight number. The first lists every leg and is kept current. adsbdb supplies airline names, but its routes are often old: on 2026-12-24 it had a usable route for 4 of 37 airline flights at EUG, against 32 with both. ADS-B doesn't broadcast origin or destination, and the table goes stale, so the script checks each route against the plane's movement.
- Cloud base: the EUG weather report from aviationweather.gov, every 10 minutes, or a minute after a failure.
- Some small planes may not broadcast ADS-B at all, and won't appear.

### Files it creates

- `plane-window-settings.json`: the home location, plus the window center and width saved from the page.
- `plane-window-skyline.json`: the hills around the house, worked out once by `terrain.mjs` from public elevation maps. Bare ground only.
- `plane-window-log.csv`: a `crossed` row when a plane enters the window, a `spottable` row when it should be easy to see (close enough, below the clouds, not behind a hill), an `overhead` row when one flies over, at its closest.

### Prior art

- Paul Lagier's e-paper ship tracker, the starting idea: https://www.youtube.com/watch?v=lsG5w9Y8AuI. Raspberry Pi Zero W, Waveshare 7.5" e-paper display, two rotary encoders, 3D-printed case.

## Done

- [x] 2026-12-24: Stop calling a plane ours when it's using a neighboring airport. Checked on live traffic at LAX.
- [x] 2026-12-24: Move the headline to the top of the map, next to the window view, and let the map show behind the footer.
- [x] 2026-12-24: Add a second, more current source for routes, so most landings and departures show a city.
- [x] 2026-12-24: Drop the captions and directions that the two views already show.
- [x] 2026-12-24: Say "Passing over" only when a high plane's path crosses the 5-mile ring, with the minutes until it does. Otherwise say "Passing by."
- [x] 2026-12-24: Add an option to space the window view the way the map does.
- [x] 2026-12-24: Ghost planes that are the right way but behind the hills or too low to see, until they land. They don't count as crossing the window.
- [x] 2026-12-24: Put the airport marker's point exactly on the airport's direction, with the label beside it.
- [x] 2026-12-24: Remove the three marking buttons and what they logged.
- [x] 2026-12-24: Add a slider for how the screen is split. On a short map everything flattens, so the wedge still reaches the corners.
- [x] 2026-12-24: Deselect a plane by tapping it again. The page stays quiet until it would pick a different plane.
- [x] 2026-12-24: Shade the map outside the wedge instead of inside, drop the wedge's heavy edges, and move statistics and sources to the right.
- [x] 2026-12-24: Add a map under the window view, in place of the Nearby list. Labels may overlap, as on an air traffic display.
- [x] 2026-12-24: Name planes that fly over the house, from any direction, and keep the name up for three minutes after.
- [x] 2026-12-24: Retry failed hill maps and weather reports within a minute, and run without hills until the maps arrive.
- [x] 2026-12-24: Make the airport a setting, and run the demo from the Utah State Capitol, looking toward SLC.
- [x] 2026-12-24: Never run the demo from the home location, and keep it from saving over the real window settings.
- [x] 2026-12-23: Say "Out of view" in the Nearby list only when another plane in the list is in view.
- [x] 2026-12-23: Show both cities on planes flying past. Landings and departures still show one, since EUG is the other end.
- [x] 2026-12-23: Restart the server and reload open pages when the code changes (`npm run dev`).
- [x] 2026-12-23: Show an icon for the kind of aircraft, on the sky and in the Nearby list.
- [x] 2026-12-23: Name and count every plane in the window, including ones that are hard to see. Before this, the page could say "Nothing in view" while drawing a plane, and the count stayed at zero.
- [x] 2026-12-23: Caption planes with where they're from or going.
- [x] 2026-12-23: Publish the repo.
- [x] 2026-12-23: Draw the hills behind the planes.
- [x] 2026-12-23: Move the location out of the script and the shared notes.
- [x] 2026-12-23: Build the web page and try it on live planes.
