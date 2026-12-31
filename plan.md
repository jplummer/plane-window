# Plane window

Identify the planes going in and out of EUG as seen from our main windows.

## Current status

Started 2026-12-23. The goal is an e-ink display in a picture frame that names the planes outside (see "Where this is going" under Background). For now it's a web page.

- The page works on live data. Next is a week's trial on an iPad by the window. As of 2026-12-30 the server isn't running, and the last log entry is from 4:40 pm on 2026-12-29.
- No hardware has been chosen or bought. Some panels have been looked into (see Hardware under Background). The trial and the four-tone test come first, since they say whether to build a frame and what its panel has to do.
- The project page and the recorded demo are live at https://jonplummer.com/sides/plane-window/. As of 2026-12-30 the demo there still has the old map icons, and `replay/` has the new ones.
- The code is public at https://github.com/jplummer/plane-window. Notes that would give away the house's location are in plan.local.md, which Git ignores.

## Open tasks

In order. Each group helps decide whether the next is worth doing.

- [ ] Any time: copy `replay/` to jonplummer.com and deploy it, so the demo there gets the new map icons (see The replay under Background).

### 1. Run the trial

- [ ] Mount the iPad by the window, start the server, and keep the Mac awake for the week.
- [ ] On the first clear day, compare a plane you can see with its place on the page, and adjust the window center and width if it's off.
- [ ] Check whether planes just above the horizon toward EUG are visible, or whether trees and roofs hide them. This decides whether landings or departures are the main show.
- [ ] Run it for a week. Partway through, turn on "Put each plane straight above its spot on the map" and see whether it makes sense to people using the page.
- [ ] Read the log: how many planes a day, how many were easy to spot, and how many flew over. Rows from 2026-12-23 to 12-29 are already there, so start with those. From 12-24 to 12-28 it averaged about 156 crossings, 57 easy to spot, and 12 overhead a day.
- [ ] Decide whether the page earns a frame. Note whether anyone looked, and what they wanted to know.

### 2. Choose the hardware

Only if the trial says yes. The first two need no hardware.

- [ ] Draw the page at 960 × 680 in four tones with no smoothed edges, and see whether text and small planes hold up. It won't show how the panel's greys look.
- [ ] Use the log or a recording to work out how often the screen would need to redraw, and compare that with the panel's recommended wait and its life.
- [ ] Find out whether the 13.3" (K) shows grey in its quick updates (see Open questions).
- [ ] Choose a panel by price, size, and redraw speed, then the smallest computer that can run it. Check prices and stock again first.
- [ ] Get the page showing on the panel before designing the enclosure.

### 3. Make setup work for other people

Our own window is already set up, so this can wait until there's a frame worth sharing.

- [ ] Set the direction on an iPhone by tapping the map, then compare it with a direction worked out some other way. Within about 5° is good enough for other people to use.
- [ ] Look up an address when a photo has no location.
- [ ] Say what to expect, and choose the starting split, from a table of how busy the sky is.

## Maybe / for later

- Test a more crowded sky than Salt Lake City's, such as Chicago O'Hare.
- Slow down or pause the e-ink screen's updates when no one is likely to be looking, to make it last longer.
- Use the Poem/1 clock as a first e-paper screen (see ~/Projects/poem-too). It asks its server for text once a minute, two lines at a time, so it could name the plane but not draw the sky.
- A separate product: a phone app that names the plane you point at, with the label over the real sky, similar to Pointer-AR (see ~/Projects/pointer-ar). Lining a plane up with where you see it belongs there, since this page is a diagram.
- Have pointer-bot point at the plane while the screen names it (see ~/Projects/pointer-bot).
- Add a USB ADS-B receiver and antenna in the window, if the public feeds lose planes near the ground.
- Notes for getting location and heading from an iPad or phone (see "Where this is going"):
  - Safari asks permission for each, and the compass request has to come from a tap.
  - Safari's compass reading is `webkitCompassHeading`, which is nonstandard. Check on a device whether it's relative to magnetic or true north. The gap is about 15° around Eugene. ~/Projects/pointer-ar has code for the correction (`WorldMagneticModel.swift`).
  - The reading is for the top edge of the device, so account for landscape. Metal stands and magnetic covers can throw it off.
- Address lookup: the US Census geocoder is free, needs no key, and worked in a test.
- Maps: setup uses OpenStreetMap's own tiles. Their rules allow ordinary viewing with a visible credit, but forbid fetching ahead for offline use, and access can be withdrawn without notice. If frames go to other people, find another source. OpenFreeMap needs no key and allows products, but would probably need the MapLibre package.
- Landmarks: the Overpass service is public and shared, so ask it rarely. OpenStreetMap often leaves out heights, so `landmarks.mjs` guesses them by kind. It doesn't know what trees or hills hide.

## Open questions

- Which spacing is better for the window view: even, or with each plane straight above its spot on the map? Even is the default. Try both, then keep one.
- Does the map's scale work on real traffic? It gives near distances more room than far ones, so a plane's path can look slightly bent.
- How often do the public feeds lose planes low on approach?
- How far away can we spot small planes? The script guesses 6 miles.
- What counts as overhead? The script guesses within 1.5 miles and below 10,000 ft. The `overhead` rows in the log will help correct it.
- Can the 13.3" (K) panel show grey in its quick updates, or only black and white? If only black and white, hidden planes could be outlines, in both views. Find out before buying.
- Is the cloud base drawn the right way, and what should happen to planes above it? Still experimenting.
- Does how far up and down you can see through the window matter? Setup asks only for the direction and width.

## Settled

- 2026-12-30: The map's icons come from the same 3D shapes as the window's, seen from straight above, so there's one set to keep up. A tilted view was tried, and turned to mush at the map's size.
  - A few parts are changed for the map only: propellers and rotor blades are thicker, the small jet's and turboprop's engines sit farther out, the small plane's wing is slimmer, and the skids and upright tails are left out.
  - Size follows the plane's length, gently: 16 times as long is drawn twice as big, so a jumbo is 24 pixels and a small plane 14. Stronger differences were tried with sliders and looked weird. Distance doesn't change the size, since the rings show it.
- 2026-12-29: Compass letters belong to the window view, on the same baseline as the airport's label, and give way to it. The map has its own north arrow. The letters used to sit at the top of the map, where they looked like they explained both, but with even spacing they were only right for the window.
- 2026-12-29: Draw planes in the window for the way they're flying, at eight headings, climbing, level, or descending. A side view can only point left or right, and a plane coming straight in looked like it was leaving. In the Salt Lake City hour only 23% were close to side-on. Each kind is one rough 3D shape in `aircraft.mjs`, and the page works out the outline.
  - In silhouette, coming and going look the same end-on, so they share a drawing and the map settles which it is.
  - Near wings are drawn raised, as if seen from below. Most planes are so low that a true view would show the wings as lines.
  - No landing gear, and propellers only from the side. Helicopters keep one drawing end-on, since a climb doesn't show.
  - Under 20 pixels, only side and end-on. That was 71% of planes in the Salt Lake City hour.
  - The shapes ignore how far up you're looking. Only 3% were more than 15° up. If high ones look wrong, add a view from well below.
- 2026-12-28: The count for the day says only what a person could have seen: "Today: 468 planes you could have seen from here, and 30 that flew over." Counts of planes crossing, and of repeat crossings, made people wonder why the numbers were what they were. The log still keeps every crossing.
- 2026-12-28: With more than 12 planes on the map, small planes and helicopters you can't see lose their labels and keep their shapes, until there are fewer than 10. Over Salt Lake City that cut the labels on the map from about 28 to 8. Tapping one brings its label back. One flying over the house keeps its label. An "Unknown type" never gets one. A switch for hiding kinds of aircraft was considered and can wait.
- 2026-12-27: There's no home airport to set or choose. Whether to show one city or two is decided plane by plane. A plane using the only airport with airline service on the map shows just its other end ("from Dallas"). Where there are several, name both ends ("Dallas to BUR"). Anything passing by shows both cities.
- 2026-12-27: Visitors to jonplummer.com get a recording of real traffic, seen from the demo's viewpoint in Salt Lake City. It needs no server. Live planes would need one, and adsb.fi's terms say personal use only. The replay looks and reads exactly like the live page (2026-12-28), and its count for the day climbs as planes cross. The count starts from what the window would have seen since midnight. So the page around it has to say it's a recording, and when it was made. It keeps its landscape shape on a phone, since the frame will be landscape. Tail numbers of private planes stay out of it.
- 2026-12-26: Four tones at most, with no see-through colors, so the design can move to a four-tone e-ink screen.
- 2026-12-27: One rule for planes in both views: solid if you should be able to see it from this window, dark grey if not. That includes planes off to the side or behind you, even one right over the house. Never remove a hidden plane, and keep its name clear (except in a crowd, see 2026-12-28). Tapping one in the window's direction says why you can't see it. If the grey is hard to tell apart, or a screen can't show it, switch to outlines in both views. Stripes, and small hills or clouds in front of the plane, were tried and dropped.
- 2026-12-26: Show the cloud base as solid grey starting above the map's 5-mile ring, with thin lines above the 10- and 20-mile rings. A low base brings the grey down to the horizon.
- 2026-12-26: Draw our own aircraft. The sets found were GPL or noncommercial, which don't fit this repo's MIT license, or a few loose drawings in different styles. At equal size, bigger aircraft should look heavier, and every engine should touch the plane.
- 2026-12-26: Draw planes in the window by their length and their straight-line distance, height included. True scale would leave most of them as specks, so size falls off slowly with distance. Since 2026-12-29, eight times as far looks half as big. It was four times, which made a jumbo taking off five miles away look huge.
- 2026-12-26: Taps on the setup map stay where they land and don't snap to landmarks. A landmark is almost never dead center or right at an edge, so it's there to help people get their bearings.
- 2026-12-25: The direction and width come from three taps: straight ahead, the left edge, and the right edge. The middle of the view is halfway between the edges. Nobody has to think in degrees.
- 2026-12-25: On the setup map, mark things that stick up with a dot in a circle, as survey maps do. Start zoomed out, so the accurate choice is the easy one.
- 2026-12-24: Location, direction, and width are set on one map, the same for first setup and later changes. The photo only gives the location. The split and spacing stay on the main page, where their effect shows.
- 2026-12-24: Reveal planes that eyes can't see: behind trees or hills, above the clouds, below the horizon. The page's advantage is that it knows they're there. Say what hides them.
- 2026-12-24: At setup, tell people what to expect when it matters, such as mostly high planes passing over. Where that's so, start with mostly map.
- 2026-12-24: When two airports are equally likely and there's no route to settle it, name neither.
- 2026-12-24: Your own airport goes by its code ("Landing at EUG"). Others go by city ("Landing at Burbank"), unless two share one.
- 2026-12-24: Route sources and the landing and departure guesses have to work at most domestic airports, not only EUG. Check changes against LAX, SEA, EUG, XNA, and STS.
- 2026-12-24: Don't explain in words what the window view and map already show, such as where a plane is. Save the words for facts about the plane, and for why you can't see it.
- 2026-12-24: No buttons for marking planes right, wrong, or not seen. A viewer can't know a plane is the wrong one, and "can't see it" isn't worth the space. Adjust the "easy to spot" limits by hand when they seem off.
- 2026-12-24: The house sits where the wedge's edges reach the window view's bottom corners, so the map leads into the view. The map is turned to match the window, with north wherever it falls.
- 2026-12-24: Publicity shots come from the demo, which is set in Salt Lake City.
- 2026-12-23: The home location lives in plane-window-settings.json, outside the repo. The feeds are searched around the airport, or a rounded-off point when none is near, so they don't receive it either.
- 2026-12-23: MIT license, public repo.
- 2026-12-23: The project lives in ~/Projects/plane-window.

## Background

### Where this is going

Written 2026-12-24, while still thinking it through. The phases are now the groups under Open tasks.

The finished product is a picture frame on the wall. Inside are an e-ink display and a small Wi-Fi computer that does everything itself. No web service or other computer runs behind it, only the public sources it looks things up in. The iPad page is the step before that, and the place to work out the experience.

Setup should feel like a product:

- A location and a heading are enough. Everything else follows from them: which airports are in view, ground height, hills, the weather station, and where to search for planes.
- Never ask which airport to watch. Work it out, and allow for several in view or none.
- Get the location and heading automatically where possible. Ask only when that fails.
- Moving to a new home, or to another window, should be as easy as the first setup.
- The device serves the whole setup. Nothing may depend on an outside page or app.
- Some windows have no airport in view, and some have several. Keep the split between window and map adjustable, since people will want different amounts of each.

What makes that hard:

- A frame has no GPS or compass of its own. A phone has both, so the phone is the likely setup tool.
- Browsers share location and compass readings only with secure (HTTPS) pages. A page served by the frame or the Mac is plain HTTP.
- The frame's heading isn't the window's. What matters is the way the window looks.
- Compasses can be off indoors, so the person needs a way to check and correct the heading.
- Trees and buildings shape what a person sees more than hills do, and we have no data on them. So "turn the wedge until it matches your view" is a hard thing to ask. Tapping something straight ahead on a street map is easier, and setup now works that way.
- A photo of the view could show the trees and roofs. It can supply the location too. Tested 2026-12-24 on Jon's iPhone, on a plain HTTP page: a photo picked from the library kept its location and direction. A photo taken through the page kept neither. The direction was about 100° off for a landscape photo, so setup ignores it. So ask for a photo taken with the Camera app, and have an address as the fallback, since location can be switched off in the photo picker.
- Looking up a location from nearby Wi-Fi networks is possible, but free coverage is patchy, and it sends the network list to someone else.
- E-ink is slow, and may have only four tones. On the page, planes slide smoothly to each new position. On e-ink they'll jump, and only as often as the screen can redraw. There may also be nothing to tap.
- Much later, the frame will need to update itself over Wi-Fi. The settings have to survive that, so keep them apart from the code.
- The home location stays private. The plane feeds never receive it, and setup shouldn't change that.

### Geometry

- The runways run north–south. Landings from the south come in from the left, landings from the north from the right.
- Planes on approach are only a degree or two above the horizon.

### Data

- Positions: adsb.fi, falling back to adsb.lol for a minute at a time. No key needed. Polled every 5 seconds with the page open, every 15 without.
- Routes: the Virtual Radar Server list hosted by adsb.lol, then adsbdb, looked up by flight number. The first lists every leg and is kept current. adsbdb supplies airline names, but its routes are often old: on 2026-12-24 it had a usable route for 4 of 37 airline flights at EUG, against 32 with both. ADS-B doesn't broadcast origin or destination, and the table goes stale, so the script checks each route against the plane's movement.
- Airports: `airports.json`, 929 US airports with a runway of 4,000 feet or more, built by `build-airports.mjs` from OurAirports. The altitude corrections come from the National Geodetic Survey, which gave wrong answers when asked for several at once, so the script asks one at a time.
- Cloud base: the nearest weather report from aviationweather.gov, every 10 minutes. The service has slow spells, so after a failure the script retries in 1, 2, 4, then 8 minutes and keeps the last report for two hours.
- Limits: adsb.lol allows 500 requests a day per address without a key (its docs, read 2026-12-27). At one every 5 seconds, that's about 40 minutes of standing in for adsb.fi.
- Some small planes may not broadcast ADS-B at all, and won't appear.

### Where it would be dull

Checked 2026-12-24 with ADS-B Exchange's free hourly snapshots for 2026-07-01 and 2026-12-01, at the center of every Census tract in the lower 48, from 7 am to 10 pm. The score is how often a 120° window has a plane that's easy to spot at any given moment. It assumes clear skies.

- With an open horizon, 0.3% of people live where that's under 5% of the time.
- With trees up to 15° and nothing counted past 12 miles, it's 4%, and 13% of people are under 10%.
- Dullest places: the southern Oregon coast, the far north coast of California, northern New England, and parts of the Dakotas, Montana, eastern New Mexico, and the Texas border.
- What the window can see matters more than the town. With the horizon blocked to 15°, planes below 10,000 feet are in view under 2% of the time for 37% of people, against 4.5% with an open one.
- Limits: two days, 48 snapshots, no clouds or hills, and small planes without ADS-B are missing. Remote areas may look emptier than they are, because receivers there are sparse.

### Hardware

Looked into 2026-12-27, then parked. Prices are from that day.

Leading choice: the Waveshare 13.3" HAT (K), run by a Raspberry Pi Zero 2 W. A rough guess for everything, frame included, is $200–250.

| Panel | Pixels | Greys | Full redraw | Price with driver board |
|---|---|---|---|---|
| [Waveshare 13.3" (K)](https://www.waveshare.com/13.3inch-e-paper-hat-k.htm) | 960 × 680 | 4 | 5 s | $145 |
| [Waveshare 10.3"](https://www.waveshare.com/10.3inch-e-paper-hat.htm) | 1872 × 1404 | 16 | under 1 s | $203 |
| [Waveshare 13.3"](https://www.waveshare.com/13.3inch-e-paper-hat.htm) | 1600 × 1200 | 16 | under 1 s | $408 |

- A 31.2" panel runs roughly $1,430–1,630 by one price guide, plus about $350 for a driver.
- The (K) shows an area of 275 × 195 mm, a bit smaller than a sheet of paper. At 88 pixels per inch, small text will look coarse up close.
- [Its manual](https://www.waveshare.com/wiki/13.3inch_e-Paper_HAT_(K)_Manual) recommends at least 3 minutes between refreshes, gives a life of about a million, and says to keep it out of direct sun. At 16 hours a day, a refresh every 30 seconds uses that up in about 1.4 years, and every 3 minutes in over 8. So redraw only when something worth showing changes.
- The panel's tones are fixed, so the design picks among four and doesn't set their values.
- The Pi can run the script mostly as is. A full browser would be a squeeze in its 512 MB, so the new work is drawing the picture directly and sending it to the panel. The Pi lists at $15, but stock was scarce.
- An ESP32 board uses less power but means rewriting the script. The frame will have a cord anyway.
- E-ink has no light of its own, so it needs a lit room at night.

### The replay

- jonplummer.com serves a copy of `replay/`, kept in the jonplummer-11ty repo at `src/assets/demos/plane-window/`. After a rebuild, copy it there again and deploy the site. The project page is `src/sides/plane-window.md` in that repo.
- `record.mjs` saves what adsb.lol sends, plus weather and routes, to `recordings/`. Git ignores that folder, since it holds tail numbers. It won't start unless adsb.lol has enough requests left for the whole recording. adsb.lol's data is under the ODbL license, so credit it.
- `build-replay.mjs` runs a recording through the same code as live planes and writes a page to `replay/` that any web host can serve. It reuses the live page as is, so a design change only needs a rebuild.
- `history.mjs` works out the day before a recording, from adsb.lol's history and that day's weather reports, so the count starts from midnight. The history is one file for the whole world (3.4 GB for 2026-12-28), and keeps fewer points per plane than the live feed sends. Thinning the recorded hour to a point a minute changed its count from 97 planes to 95. The history stops at midnight UTC, so the 5 minutes before this recording are missing.
- `index.html` scales the page to fit. `page.html` is the page. Visitors land partway through, by the clock, and it repeats.

### Files it creates

- `plane-window-settings.json`: the home location (height is optional), the previous one in case a move was a mistake, plus the window center and width saved from the page.
- `plane-window-skyline.json`: the hills around the house, worked out once by `terrain.mjs` from public elevation maps. Bare ground only.
- `plane-window-log.csv`: a `crossed` row when a plane enters the window, a `spottable` row when it should be easy to see (close enough, below the clouds, not behind a hill), an `overhead` row when one flies over, at its closest.

### Prior art

- Paul Lagier's e-paper ship tracker, the starting idea: https://www.youtube.com/watch?v=lsG5w9Y8AuI. Raspberry Pi Zero W, Waveshare 7.5" e-paper display, two rotary encoders, 3D-printed case.

## Done

- [x] 2026-12-30: Draw the map's icons from the window's 3D shapes, sized by length.
- [x] 2026-12-30: Publish the project page and the recorded demo on jonplummer.com.
- [x] 2026-12-29: Group each setting with its explanation.
- [x] 2026-12-29: Draw near planes smaller in the window, and give the small jet two separate engines on the map.
- [x] 2026-12-29: Add a north arrow to the map, and move the compass letters into the window view.
- [x] 2026-12-29: Draw planes in the window for the way they're flying.
- [x] 2026-12-29: Make the replay's pages pass jonplummer.com's checks on HTML and page titles.
- [x] 2026-12-29: Leave the setup link out of the replay's page, since it needs the server.
- [x] 2026-12-28: Cut the count for the day to one plain sentence.
- [x] 2026-12-28: Keep the replay the right size inside another page.
- [x] 2026-12-28: Save the finished replay in `replay/`.
- [x] 2026-12-28: Start the replay's count from the day's real traffic since midnight: 658 planes by 5:05 pm.
- [x] 2026-12-28: Draw the Diamond DA20 as a small plane, not a small jet.
- [x] 2026-12-28: Drop some labels when it's crowded, and always for an "Unknown type".
- [x] 2026-12-28: Make the replay read exactly like the live page.
- [x] 2026-12-28: Leave out an "Unknown type" within 0.6 miles and 500 feet of a named plane. It's usually ground radar seeing the same one.
- [x] 2026-12-28: Make the replay's margins follow the day and night colors.
- [x] 2026-12-28: Record an hour of real traffic for the replay, and show its cloud height.
- [x] 2026-12-28: Give about 45 more aircraft types their everyday names, and shorten "United Parcel Service" and two others.
- [x] 2026-12-28: Never show a height below zero ("-0 ft").
- [x] 2026-12-28: Check that enough requests are left before recording.
- [x] 2026-12-28: Go back to adsb.fi after a minute on adsb.lol. Before this, one failure kept the page on adsb.lol until its 500 requests a day ran out.
- [x] 2026-12-27: Use one rule for solid and grey planes in both views, and drop the map's outlines.
- [x] 2026-12-27: Move the airport's triangle and label into the window view, on one baseline just above the line.
- [x] 2026-12-27: Name the local airport on a plane's label where several have airline service.
- [x] 2026-12-27: Record real traffic, and turn a recording into a page that needs no server.
- [x] 2026-12-27: Draw planes you can't see in dark grey, in place of the small hills and clouds in front of them.
- [x] 2026-12-26: Cut the page to four tones, and redraw the aircraft so their weight matches their size.
- [x] 2026-12-26: Show the cloud base in the window, and partly cover the planes you can't see.
- [x] 2026-12-26: Draw seven kinds of aircraft instead of five, on the window and the map, adding wide-body and four-engine jets. Size them in the window by distance.
- [x] 2026-12-25: Count planes and crossings separately in the day's statistics.
- [x] 2026-12-25: Set the window up on OpenStreetMap, with landmarks marked and the width taken from the edges of the view.
- [x] 2026-12-25: Rename the spacing option to say what it does: "Put each plane straight above its spot on the map."
- [x] 2026-12-25: Log a slow spell at the weather service once when it starts and once when it ends, and retry less often.
- [x] 2026-12-24: Set the direction by tapping a street map, in place of matching a photo to an aerial picture. The same map replaces the center and width boxes on the main page.
- [x] 2026-12-24: Set up from a photo of the view: check the wedge on an aerial photo, turn it if needed, save. Moving works the same way, without a restart.
- [x] 2026-12-24: Draw hidden planes in full ink instead of faint grey.
- [x] 2026-12-24: Test whether a photo can supply location and heading on a plain page.
- [x] 2026-12-24: Work everything out from a location and a heading: airports, ground height, altitude correction, weather station, and search area. Checked on live traffic at LAX, SEA, XNA, and STS. EUG had only planes passing over.
- [x] 2026-12-24: Write down where the project is headed.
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
