# Bin sensing release notes

What changed in each version, newest first. Based on [Keep a Changelog](https://keepachangelog.com/en/2.0.0/), with plainer headings, the same way WSTED does it.

- **Numbers:** the first changes when bin sensing works in a very different way, the second for an update people will notice, the third for a small fix. GitHub tags spell out all three (`v0.1.0` is 0.1). Everything before 1.0 is an early concept.
- **Hardware:** has its own number, written in the notes as Hardware 0.1, because a new bracket shouldn't change the app's version. Each version says which hardware it works with.
- **Headings:** New, Improved, Fixed, Hardware, and What didn't work.
- **Words:** plain, for people who weren't in the room.

## 0.5 (not public yet)

You can now follow one batch of items the whole way, from the camera to the files a building and a hauler would receive. The camera is simulated. Works with no hardware yet, or with a phone or laptop camera.

### New

- **A page that follows items from camera to report.** Drop twenty made-up items into a mailroom bin or a trash chute. It shows how many the camera marked, how many were logged, sent, stored and added to the report, and which lines changed in the files.
- **A simulated camera that misses things.** Its marks go through the same code that decides what a real camera logs. It misses mailers and bags as often as the model did in the photo test. The rate for closed bags is a placeholder.
- **A link for a phone in the mount.** Setup gives each camera a link that holds only its own key, so nobody stays signed in on a phone over a bin. The camera still needs a page with `https`, which needs hosting.
- **Steps for free hosting**, with a setup code so a stranger can't claim a new copy. Nothing is online yet.
- **A lost connection on that page.** Items wait on the simulated device and arrive once it is back.

### Improved

- The camera tells two different-looking items on the same spot apart, and remembers an item for ten seconds, so a hand in front doesn't count it twice. Two that look alike on the same spot still count as one.
- The camera reports a blocked view after a full minute of one even tone.
- Reports no longer say a real camera was "0% unsure", or that a quiet day means nothing was thrown out. The camera can't know either.

### Fixed

- A hand count ignored a real camera installed during the same hour, and showed 0 beside the count.
- Items logged after a pickup in the same hour never showed up on Stops.

### What didn't work

- **One rate for the bin and the chute.** Something falling down a chute is gone in a few blurred looks, and an item needs three marks to be logged. The chute gets its own scene and misses more.

## 0.4 (not public yet)

The real camera logs mailers for the first time. It still misses many, so its count needs a hand count beside it. Works with no hardware yet, or with a phone or laptop camera.

### New

- **Mailers from a real camera.** The camera page runs a new model that found mailers in 51 of 83 test photos, up from 20. It wrongly marked one in 19 of 595 photos that had none.
- **A kind called "Mailer, paper or plastic".** The model can't tell which it sees, so the weight covers both, from 15 to 71 grams.

### Improved

- The camera looks at an item at least three times and logs the kind it named most often.
- Boxes are named on screen. They are still not logged.
- A hand count compares only the total when the camera can't tell the kinds apart.
- A database from an earlier version gets the new kind by itself. Weights you changed stay as they are.

### What didn't work

- **Telling paper mailers from plastic ones.** The model named 3 of 19 plastic mailers correctly.
- **More training.** A second round found one more mailer photo and more than doubled the false marks, so it isn't used.

## 0.3 (not public yet)

The screens now follow the design mock-ups, haulers get a page of their own, and the trash chute has a fuller part. You can also click through the whole platform in one web page. Works with no hardware yet, or with a phone or laptop camera for plastic bags.

### New

- **Stops**, for haulers and operators. It shows what cameras saw go into each mailroom bin since its last pickup, and which building is worth a stop. Logging a pickup starts that building over.
- **Supply**, for operators. Sliders show what more buildings, more mailers or more careful sorting by staff would add, and what the plastic would sell for. The answer is a few dollars a month.
- **A monthly receipt** beside each report, with a button to share its text.
- **Trash chutes on their own page.** It shows how many mailers skipped the mailroom, and when each chute is busiest. All of it is simulated.
- **Filters on the record** for the bin, the chute and unsure items, beside the last hand count.
- **A version to click through** in a browser or on a phone, with nothing to install. It runs the platform's own code on made-up buildings, and forgets everything when you reload.
- **A file for haulers**, with one line for each building they serve.

### Improved

- Reports open with what was seen, such as "At least 300 mailers seen in this building in November", instead of only the building's number.
- Simulated numbers are still hatched, now in the color they would have if they were real. That makes bags, mailers and closed bags easier to tell apart.
- Which screen each kind of person sees first is one line in the settings file.
- The city and nano factory samples moved to Supply, next to what each one leaves out.

### What didn't work

- **Calling it mailers "waiting".** The camera sees what goes into the bin, not what staff set aside, so the page says "since the last pickups" instead.
- **A driving route.** The mock-up drew stops in route order. The platform keeps no addresses, so it can only group them by area.

## 0.2 (not public yet)

The platform runs from start to finish for the first time, on a simulated camera. Works with no hardware yet, or with a phone or laptop camera for plastic bags.

### New

- **A back end** that takes one line of text for each item, from any device. It refuses pictures, minutes and anything it doesn't know.
- **A monthly report** for each building. It opens with one answer: worth a stop, close, not yet, or can't say, when the camera missed more than a tenth of the month. It prints on one page and downloads as a spreadsheet file.
- **A record** of every item, with its hour, kind and how sure the camera was. Items are deleted after 90 days, and the monthly totals stay.
- **Hand counts.** Staff write down a guess, two people count the same bag, and only then does the camera's number appear, even when it is wrong.
- **Sign-ins** for operators, building staff and haulers. Each sees only their own buildings.
- **Full bins and weighed pickups**, logged by the people who handle them.
- **A simulated camera** you can run in a browser or from the command line. Cut its connection and nothing is lost.
- **A real camera page** that spots plastic bags in the browser and logs them. No picture leaves the device.
- **The trash chute**, simulated. Its counts say "at least" and never count toward a stop.
- **Sample files** for the city and the nano factory, which hold back any area where one building could be picked out.
- **Twelve made-up buildings** with three months of simulated items, to look around in.
- **A guide** to sending items from your own device, and a page that says where every weight comes from.

### Improved

- Unlike the first demo, items go through one tested back end, whether they are simulated or real.
- A finished month is saved. If items arrive late, the report gets a new version that says what changed.

### Fixed

Our own attempts to break it found these before release:

- Two late pickups saved at the same moment could block each other, and one was lost with an error.
- During a hand count, the building list still gave away the camera's answer.
- A hand count left open for weeks could finish after its items were deleted, and score the camera too low.
- Changing the material list in the middle of a hand count gave a wrong average.
- Items from before a building agreed to take part were accepted. They are now refused.
- The day a building agreed could be set in the future, and the form suggested tomorrow in the evening.
- Old records were deleted only when a device sent something. Now an open screen does it too.
- Correct sign-ins counted toward the limit on wrong ones, so a busy office could lock itself out.
- A mistyped address or a tampered form showed a server error.
- A month with no items said its busiest day was "undefined".

### Hardware

- Still no files here, so there is no Hardware 0.1.

### What didn't work

- **Rounding the clock to the hour everywhere.** A finished hand count changed when new items fell in the same hour. The platform now also uses the order in which lines arrived.
- **Testing only on the small built-in database.** It does one thing at a time, so it can't show two people getting in each other's way. A normal Postgres did.
- **The camera page at first.** The browser's security rules blocked the model library. We changed how it loads and kept the rules.
- **Spotting mailers.** The model still can't, so every mailer here is simulated.

## 0.1 (not public yet)

The starting point: a place for the platform, the hardware and the process.

### New

- A README that says what works, what is simulated and what we don't know yet.
- Folders for the platform, hardware, sensing model and docs.
- A decision log that starts with the choices made since December 24, 2026.
- Licenses for the code and for everything else.

### Hardware

- No files yet. The two camera mounts are drawn but not built, so there is no Hardware 0.1.
