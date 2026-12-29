# Bin sensing release notes

What changed in each version, newest first. Based on [Keep a Changelog](https://keepachangelog.com/en/2.0.0/), with plainer headings, the same way WSTED does it.

- **Numbers:** the first changes when bin sensing works in a very different way, the second for an update people will notice, the third for a small fix. GitHub tags spell out all three (`v0.1.0` is 0.1). Everything before 1.0 is an early concept.
- **Hardware:** has its own number, written in the notes as Hardware 0.1, because a new bracket shouldn't change the app's version. Each version says which hardware it works with.
- **Headings:** New, Improved, Fixed, Hardware, and What didn't work.
- **Words:** plain, for people who weren't in the room.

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
