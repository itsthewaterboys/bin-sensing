# Platform

The app and its back end. A device sends a line of text for each item, the platform keeps it, and each building gets a monthly report that says whether its loose mailers are worth a stop.

**Version 0.5** runs from start to finish on a simulated camera, on your own computer. It isn't hosted anywhere.

### Run it for free

You need [Node.js](https://nodejs.org) 22 or newer. There is no account, database or key to set up.

```sh
cd platform
npm install
npm run seed            # twelve made-up buildings and three months of simulated items
DEMO=1 npm run dev      # then open http://localhost:3000
```

`DEMO=1` adds a list of sample people to the sign-in page, so you can look around as an operator, building staff or a hauler. Leave it out anywhere other people can reach. Without `npm run seed`, the first visit asks you to set up your own operator.

Everything is stored in `platform/.data`. Delete that folder to start again.

### What each part does

| Part | What it is |
| --- | --- |
| `app/` | The screens: buildings, stops, supply, the monthly report, the record, hand counts, pickups, devices, people and materials |
| `server/` | The rules: who may see what, what a message may contain, how a weight and an answer are worked out |
| `device/` | What runs on a device: the waiting list for lost connections, the simulated camera and the browser camera |
| `db/` | The tables, in plain Postgres |
| `settings.ts` | The name, colors, materials, weights, cities, limits, and which screen each kind of person sees first. Change these to point it at another waste stream. |
| `preview/` | Packs the whole platform into one web page to click through. See [its notes](preview/README.md). |
| `tests/`, `e2e/` | The checks. `e2e/attack.spec.ts` tries to break it. |

### Try it with a device

- **On the page:** sign in as the operator and open Devices, then "Use this browser as a device". A simulated device gives you buttons.
- **The whole path at once:** open Devices, then "Follow items from camera to report". It drops made-up items past a simulated camera and shows what happens at every step, for the bin and the chute.
- **From the command line:** add a simulated device to a building, copy its key, then run `BIN_KEY=bin_… npm run device`. Type `wifi` and Enter to cut the connection and bring it back.
- **With a real camera:** add a device marked as real, then start it on the same page. It logs mailers and plastic bags. It outlines boxes but doesn't log them. A phone only allows the camera on a page with `https`.
- **With your own hardware:** follow [docs/message.md](../docs/message.md).

### What is real and what is simulated

| Part | Status |
| --- | --- |
| Database, sign-ins, permissions, reports, hand counts, files | Real, and tested |
| The path from a camera's marks to the report and files | Real code from the tracker onward. The marks themselves are made up: `device/scene.ts` uses the photo-test rates, which don't come from a bin. |
| Lost connections, repeats, late items | Real, and tested |
| Spotting a plastic bag through a browser camera and logging it | Real. Tested with a film of one photo of a bag, not yet on a phone, with a real bag or over a bin. |
| Spotting a mailer the same way | Real, but it misses many: it found them in 51 of 83 test photos. It logs one kind, "Mailer, paper or plastic", because it can't tell which. Tested with films of single photos. |
| Mailers in the sample buildings | Simulated |
| The twelve buildings, their people, pickups and hand counts | Made up, and marked as simulated |
| The trash chute | Simulated. It never counts toward a stop. |
| Weights | Estimated from published figures. See [docs/weights.md](../docs/weights.md). |
| The stop weight of 20 lb | An example. No hauler has confirmed it. |
| What the Supply screen says about more buildings | A what-if. The share staff set aside is a guess. |
| The city and nano factory files | Samples. Nobody receives them. |

Simulated items stay marked for good, and are never added to real ones.

### Check it

```sh
npm test                                  # the rules, on the built-in database
npm run types
npm run build && npm run test:screens     # every screen in a browser, and the attacks
```

- Set `TEST_DATABASE_URL` to also run the rules on a normal Postgres. Some timing problems only show up there.
- Set `CHROME=/path/to/chrome` to use a browser you already have, and `FAKE_VIDEO=/path/to/film.y4m` to play a film into the camera test.

### If you put it online

Nobody has done this yet. These are the things to know first.

- Set `DATABASE_URL` to a Postgres database, with `MIGRATE=1` for the first start. A free Supabase project should work, because the tables use nothing special. We tested on Postgres 16, not on Supabase.
- Open the site yourself straight away, because the first visitor sets up the first operator.
- Leave `DEMO` off, and use `https`.
- Old items are deleted when a device sends something or a screen is open. If neither happens for weeks, neither does the deleting, so a hosted copy needs a daily visit or a scheduled one.

### Known limits

- Staff can look at the camera's record before they start a hand count. It is hidden only while a count is open, so the guess depends on people being honest.
- The city file needs five buildings in an area. If one building joins or leaves between two months, comparing the files could still hint at its share.
- Someone who knows a sign-in name can block it for 15 minutes with wrong passwords.
- A stolen device key can add false items to one building until someone replaces it. It can't read anything.
- A device whose clock runs more than five minutes fast can have an item set aside near the top of an hour.
- Cities need a time zone that is a whole number of hours from UTC.

### Other people's work

[Next.js](https://github.com/vercel/next.js), [React](https://github.com/facebook/react), [Zod](https://github.com/colinhacks/zod) and [node-postgres](https://github.com/brianc/node-postgres) are MIT. [PGlite](https://github.com/electric-sql/pglite) is Apache 2.0. [Instrument Sans](https://github.com/Instrument/instrument-sans) is under the SIL Open Font License. The camera model and TensorFlow.js are credited in [public/model/](public/model/README.md).
