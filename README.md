# Plane window

Names the planes you can see out of one particular window. It draws the sky from where you sit, puts each plane where you should see it, and tells you what it is, where it's from or going, and where to look. When a plane flies right over, it names that one, and keeps the name up for a few minutes.

Below the sky is a map from above, turned so the way you look is up. The light wedge is what the window sees, and it opens into the picture above it. Planes outside the wedge are the ones you can hear or miss. Planes in the window are drawn smaller the farther away they are. One you can't see from the window is grey, in both views, whether it's off to the side, behind a hill, too low, above the clouds, or too far away. If it's the way the window looks, tap it to see why. The grey in the sky is cloud: the lower it reaches, the lower the clouds. Tap any plane to read about it, and tap it again to deselect it.

It started in Eugene, Oregon, but it works across the US. Tell it where you are and which way your window looks, and it works out the rest: the airports around you, the ground height, the hills, the weather station, and where to search for planes. It works with several airports nearby, or none.

## Try it

You need Node 18.11 or newer. There are no packages to install.

```
node plane-window.mjs --demo
```

Open the address it prints. The demo uses made-up planes, seen from the Utah State Capitol in Salt Lake City. It never uses your own location.

## Use it for your window

1. Run `node plane-window.mjs` and open the address it prints on your phone, on the same network.
2. Stand at the window and take a photo with the Camera app, then pick it on the setup page. Any photo you took there will do. In the iPhone's photo picker, tap Options and check that Location is on.
3. Look out from where you usually sit or stand. On the map, tap what's straight ahead, then what's at the left edge of the view, then the right edge. A dot in a circle marks something that sticks up, such as a hill, a water tower, or a tall building, to help you get your bearings. Tap where you're looking, even if that's beside the mark. Farther things work better. If the house marker is in the wrong place, drag it. Then save.

The photo gives your location, and it never leaves the phone. The ground height comes from public elevation maps. Without a photo, copy `plane-window-settings.example.json` to `plane-window-settings.json` and fill it in: `facing` is the compass direction your window looks, and `width` is how many degrees you can see across. If you're well above the ground, add `elevFt` to `home` with your height above sea level in feet.

If planes show up to one side of where you see them, or you move, open "Adjust the view" and choose "Change where the window is or which way it looks". It opens the same map.

"Adjust the view" also has a slider for how much of the screen the window view gets. "Put each plane straight above its spot on the map" makes the two views agree from side to side. It squeezes the middle of the window view and stretches the sides. Each screen you open the page on keeps its own settings for both.

Anyone on your network can open the page. Don't put it on the open internet: its map shows where you live.

## Work on it

Run `npm run dev`. When you save a change to the code, the server restarts and any open page reloads itself. Run `npm test` for the tests.

## Make a replay

`node record.mjs` records an hour of real traffic at the demo's viewpoint. `node build-replay.mjs recordings/<file>` turns that into a page that any web host can serve, with nothing running behind it. To see it on your own computer, run `npm run replay` and open http://localhost:8791. Private planes' tail numbers stay out of the page. Recordings come from [adsb.lol](https://adsb.lol), whose data is under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/) license, so keep the credit. An hour takes 300 of the 500 requests it allows in a day.

Without more help, the count for the day starts at zero when the recording does. To start it from midnight, download [adsb.lol's history](https://github.com/adsblol/globe_history_2026/releases) for that day (about 3.4 GB, out the following evening) and run `history.mjs`. The top of that file says how.

## Keep your location private

The plane feeds never receive your location. They get the airport's, or a point rounded to a quarter of a degree.

Your settings file, the log (`plane-window-log.csv`), and the saved skyline (`plane-window-skyline.json`) all reveal where you live. Git ignores them. A screenshot of the page can give it away too, since it shows your hills, how far off each plane is, and where the airport lies from your house. Take screenshots to share from the demo.

## Where the data comes from

- Plane positions: [adsb.fi](https://adsb.fi), or [adsb.lol](https://adsb.lol) if that fails. adsb.fi's data is for personal, non-commercial use.
- Routes: the [Virtual Radar Server list](https://github.com/vradarserver/standing-data) (VRS), hosted by adsb.lol, then [adsbdb](https://www.adsbdb.com), which also supplies airline names. Planes don't broadcast where they're going, and route tables go stale, so the script hides any route the plane's own movement contradicts.
- Hills: the public [terrain tiles on AWS](https://registry.opendata.aws/terrain-tiles/), fetched once per location. They show bare ground, without trees or buildings.
- Airports: [OurAirports](https://ourairports.com/data/), with altitude corrections from the [National Geodetic Survey](https://geodesy.noaa.gov/). They ship in `airports.json`, and `build-airports.mjs` refreshes it.
- Map and landmarks during setup: [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. Your phone fetches the map around your house, so that service can tell roughly where you are. The script asks the [Overpass service](https://overpass-api.de) for landmarks in a rounded-off area about 14 miles across.
- Cloud base: [aviationweather.gov](https://aviationweather.gov).

Run one copy at a time. Two can trip adsb.fi's rate limit.

Some small planes don't broadcast their position and won't appear.

## License

MIT. See `LICENSE`.

## Credit

The idea came from [Paul Lagier's e-paper ship tracker](https://www.youtube.com/watch?v=lsG5w9Y8AuI).
