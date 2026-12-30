# JMB Driver

A route satnav for JMB Travel bus drivers. One app for iPhone, iPad, Android, Windows and Mac. Free to run, no app store, works with no signal.

## Put it live (once, about 10 minutes)

Easiest on a computer.

1. Make a free account at github.com.
2. Press **New repository**. Call it `jmb-driver`, choose **Public**, press **Create repository**.
3. Press **uploading an existing file**. Open this folder, select everything inside it, drag it in, press **Commit changes**.
4. Go to **Settings**, then **Pages**. Under Branch pick **main** (or the one that is there), press **Save**. Wait two minutes.
5. The app is now at `https://YOURNAME.github.io/jmb-driver/`

## Load the routes (once, then whenever timetables change)

1. Open the app on your own phone or computer. Go to **More**, then **Admin**. A new device asks once for the office key from GitHub, then you choose a PIN for that device.
2. Press **Load all routes** and leave the screen open for a few minutes. It fetches every JMB journey for the next four weeks, sorts them into directions and versions, puts them on the roads, and adds height, width and weight limits.
3. Look a few routes over. Fix anything odd with **Line and stops**.
4. Press **Send to drivers**. The first time it asks for a key and tells you how to make one.

The app arrives with these already in, each with one day's times: X1, X5, 5, 13, 147, 226, 229, 247, 447, 447A, and the school runs S1, S2, S3, S6, S11, S12 and S21. **Load all routes** adds every day's times and the rest of the routes. The lines already in the app have been checked, so loading keeps them. The school runs are not in bustimes.org's list for JMB, so they stay as they are.

The 247 finishes on 2 January 2027. The 447 and 447A have SPT's timetable from 3 January 2027.  The 147 changes to its new timetable by itself on 10 January 2027.

School runs only show on school days once the holidays are in: **Admin**, **School holidays**.

## New timetables

A timetable that bustimes.org already has comes in by itself with **Update all routes**, even if it starts part-way through the month. When it does not have it yet, put it in yourself:

1. **Admin**, tap the route, **New timetable**. Pick the first day. Drivers keep the old times until then and change over by themselves.
2. Put the times in, whichever way is quickest:
   - **Paste a timetable** from a website, a PDF, a spreadsheet, or text copied from a photo. Both directions and every day can go in at once. It understands "then every 20 mins until".
   - **Add buses**: first bus, every so many minutes, last bus.
   - Type in the grid. Change the first time of a bus and the rest of that bus moves with it.
3. **Save**, look at it as a driver would (Another day, then the first day), then **Send to drivers**.

Fill in **Last day** as well for a temporary timetable, like Christmas week. The normal one comes back after it.

Your own timetable always beats the loaded one. To go back to bustimes, open the route and delete yours.

You can also hand the job to Claude: send a photo or PDF of the timetable and ask for it as text to paste in. **Copy as text** gives you the current one to send along.

## Contracts starting and finishing

**Admin**, the route, **First and last day**. Drivers see "Starts 3 January" or "Last day 9 January" beside the route, and it leaves their list after its last day.

A new route needs its road before its times: **Set it up by hand**, then **Draw this direction**, or record it by driving it once.

## Give it to drivers

**Admin**, then **Give it to a driver**. Send the link, let them scan the code, or make a **Poster for the wall**.

The link opens a page that works out what phone or computer they have and shows them how to install it. The first time they open the app it asks for three things: the size of the writing, their location, and to save the map for no signal. Then it is ready.

New routes and notices arrive by themselves when the phone has internet.

## Day to day

| You want to | Go to |
| --- | --- |
| Change times | Admin, the route, New timetable, or Fix today's times |
| End a contract | Admin, the route, First and last day |
| Add a new route | Admin, Add a route. Draw it, record it by driving it, or load a GPX, KML or GeoJSON file |
| Put a line right | Admin, the route, Line and stops, Change part |
| Put on a diversion | Admin, the route, Diversion. Set the dates and drivers get it by themselves |
| Tell drivers something | Admin, Add a notice |
| Add a missing low bridge | Admin, Add or change one |
| Keep a safe copy | Admin, Save a copy |

## Please know

- It is an aid. Road signs, closures and training always come first.
- Height, width and weight limits come from OpenStreetMap. Volunteers keep it, so some signs are missing or out of date. No icon does not mean no limit.
- Someone who knows the road should check each route before drivers rely on it.
- The app sits on the open internet. Do not put private details in notices or the office contact.
- Set the route before moving off and keep the phone in a holder. Leave it alone while driving.

## What it uses

| What | From | Licence |
| --- | --- | --- |
| Journeys, stops, times | bustimes.org API (Traveline National Dataset, Bus Open Data Service) | Open Government Licence |
| Full map | OpenFreeMap, OpenMapTiles, OpenStreetMap contributors | ODbL |
| Built-in road map | OS Open Roads and OpenStreetMap, by way of the Network Planning Tool for Scotland; place names from GeoNames | Open Government Licence, ODbL, CC BY 4.0 |
| Following roads, turn names | Valhalla, hosted by FOSSGIS | Fair use |
| Limits | OpenStreetMap by Overpass | ODbL |
| Map drawing | MapLibre GL JS | BSD |
| Lettering | Rubik, Atkinson Hyperlegible Next | SIL Open Font Licence |

Contains OS data © Crown copyright and database right. © OpenStreetMap contributors.

## For whoever looks after the code

Plain HTML, CSS and JavaScript. Nothing to build. If you change any file, raise `VERSION` at the top of `sw.js` so phones pick up the new copy.

**When you update the app later, leave the `data` folder out.** It holds the live route book that the admin page writes.

`data/jmb-data.json`, in short:

- `routes[]`: `num`, `name`, `dirs[]`, and if needed `from` and `to` (first and last day), `due` (a new timetable is known to be coming but is not in yet), `next` (the loaded data changes on this day), `hidden`, `mine`.
- `dirs[].vars[]`, one for each version: `line` (encoded polyline), `len` in metres, `stops[]` as `[name, lon, lat, metres along, stop code]`, `man[]` as `[metres along, turn, road]`, `prof[]` (minutes from the start at each stop), `trips[]` as `[start minute, which prof, which cal]`. A typed timetable has `own` (the same for all its versions), `from` and `to`. A diversion has `div: {of, from, to, why}`.
- `cals[]`: `m` is a day mask, Monday is 1 and Sunday is 64. `on` is exact days counted from the book's `from`. `sch` 1 is school days, 2 is school holidays.

The loader is `js/sync.js`, timetable reading is `js/timetable.js`, the satnav is `js/drive.js`.

## Diversions, dead runs and the voice

- **Diversions** (Admin, Diversions): draw one once, give it a first and last day, and it covers every version of the route. The app offers to divert other routes on the same road.
- **Dead runs**: on the front page, from the depot or wherever the bus is to any start point or stop. Roads are checked against the height, width and weight of the bus. Admin, Dead runs sets the depot and works out the usual ones so they need no internet.
- **Voice**: on by default. The speaker button on the driving screen, or More, Voice, turns it off.
- **Admin lock**: Admin opens only on a device that holds the office's GitHub key, and then asks for its PIN. It locks itself after five minutes away.
- **Depot**: Admin, Dead runs, the depot, then Gate and yard on the map. The yard is the green area drivers see.
