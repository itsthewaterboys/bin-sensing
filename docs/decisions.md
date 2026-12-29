# Decision log

What we chose, what we tried and why, newest first. Add a short dated entry when a choice changes the work, and keep the failed attempts. If a decision is reversed, write a new entry and leave the old one.

## December 29, 2026

**Simulate what the camera marks, not only what it logs.** Until now the simulated camera handed finished items to the device, so nothing showed the step where items get missed. The new page starts with marks, and everything after that is the code a real camera uses. It is still a simulation: it shows that the path works, not how well a camera counts.

**Compare how items look, not only where they are.** A review showed that five mailers dropped on one spot counted as one. The camera now compares a rough color pattern, which stays on the device. The limit comes from seven photos, so it needs trying over a real bin. A pile the model marks as one thing still counts as one.

**Give the phone a key of its own, not a sign-in.** Someone could pick up a phone left over a bin. Its link only lets it send items for that one camera, and a new key on the Setup page stops it.

**Host it for free, away from WSTED's database.** Dom chose free hosting on December 29. We suggest Vercel for the app and Neon for the database, because the last free Supabase project may be needed for WSTED. Nothing is online yet.

**Ask for a setup code on a hosted copy.** The first person to open a new copy becomes its operator. On a public address that could be a stranger.

**Give the hauler nothing from the chute.** The page shows the hauler's line staying the same after a batch falls down the chute. The building's own file does get the chute's numbers, as "at least".

**Log mailers from the real camera, as one kind.** The new model finds mailers in 51 of 83 test photos, up from 20, but named only 3 of 19 plastic ones correctly. A guess at the kind would put wrong weights in the report. So the camera logs "Mailer, paper or plastic", and its weight runs from the lightest plastic mailer to the heaviest paper one. The range is wide because we don't know more than that. If a later model can tell them apart, it is one line in the settings file.

**People still count paper and plastic by hand, and only the total is compared.** They can tell the kinds apart, so we keep asking. The camera is judged on what it claims to know.

**Let the camera's mailers count toward a stop, even though it misses some.** Missed mailers make the estimate too low, and false marks push it up. Leaving them out would report zero. The monthly hand count is what shows how far off it is in a real bin, and nobody has done one yet.

**An item's kind is whatever the model said most often.** One look can call a bag a mailer. The camera now looks at least three times and takes the majority.

These are working choices made while building version 0.2. The requirements they rest on are still a draft, so each one is kept easy to change.

**Build our own small app, with the database inside it.** Anyone can run it with two commands and no account. The tables are plain Postgres, so moving to a hosted database later should only need one setting.

**One message for every source.** Cameras, buttons, scales and package logs send the same kind of line. If one line in a message is wrong, nothing from it is saved, so a device can always tell what happened. The device then sets the bad line aside and sends the rest.

**Keep the hour and never the minute.** A minute is easier to match to a person. The cost is that two bags changed within one hour are hard to tell apart.

**Never add simulated and real together.** A building can have one real and one simulated camera on the same bin. The report uses the real one as soon as it exists, and shows the other beside it.

**Add a fourth answer: "can't say".** If the camera missed more than a tenth of the month, "not yet" could be wrong. "Worth a stop" can still appear, because missing hours only make the estimate too low.

**Only mailers count toward a stop.** Bags are counted, but they weigh 5 to 6 grams. The chute never counts, because staff can only set mailers aside in the mailroom.

**A finished month doesn't change quietly.** It is saved when it ends. Late items make a new version that says what changed. New weights only apply to open months.

**Hide the camera's number during a hand count.** Two people count without seeing it or each other's count, and count again if they are more than 10% apart.

**Give the city totals for an area, and only for finished months.** An area needs at least five buildings, and none may be more than half of the total.

**Mixed mailers are "unsure".** Paper outside with plastic bubbles inside looks like a paper mailer from above.

**Tried: letting the time of the hour decide which bag an item belongs to. It failed.** A finished hand count changed when new items came in during the same hour. We now use the order in which lines arrived for that one hour.

**Tried: testing on the built-in database alone. It missed a real problem.** Two late pickups at the same moment got stuck on a normal Postgres. The rules are now tested on both.

**Tried: loading the model library as it comes. The browser blocked it.** It runs code from text, which our security rules don't allow. We found a way to load it without loosening them.

**Show haulers what built up since the last pickup, not only the month.** A month suits a report. Someone planning a stop wants to know what is there now.

**Say what the camera saw, not what is there to collect.** Staff may set aside only part of it. A weighed pickup is the only number that shows how much.

**Give the chute its own page, and keep it out of the stop decision.** It can show how many mailers skip the mailroom and when the chute is busy. Nothing can be set aside from it.

**Tried: a separate demo for people to click through. We dropped it.** A copy drifts from the real thing. The one-page version runs the platform's own code in the browser, with a small database inside, so there is only one thing to keep up.

**Show the bale value, even though it is small.** At September 2026 prices, ten sample buildings come to a few dollars a month. Hiding that would make the idea look stronger than it is.

## December 28, 2026

**Make the repository public now, before there is any code.** We thought about waiting for V1. The free hosting we plan to use can't run an app from a private repository that belongs to an organization, and going public early also shows the process from the start.

**Make a working concept that others can reinterpret.** It should be more than screens: a front end, a back end, an architecture, hardware and a form. A test in a real building can come later.

**Keep the software and hosting free.** Physical parts are costed separately.

**Publish the platform and hardware together, from the start.** Process is hard to rebuild afterwards, so versions and this log begin before the code does.

## December 25, 2026

**Tried: open photo sets to teach the model mailers. It didn't work well enough.** We looked through 1,460 mail and packaging photos and found 14 with mailers. The model spotted 6 of them. Crumpled padding looked like a plastic bag to it, and thick kraft paper looked like a box. Next, we would photograph about 60 used mailers of our own, with the labels covered.

**Tried: pasting product photos of mailers onto other photos. The score was misleading.** The model found 347 of 360 pasted mailers, then failed on most real ones. Product photos show new, flat mailers, and mailers in the trash are opened and crumpled. We don't use that score.

**Move the camera up.** The first mock-ups had it 20 cm above the bin rim. Drawn to scale, it needs about 46 cm to see the whole opening of a common 23-gallon bin.

## December 24, 2026

**Count shipping mailers first, with plastic bags and thin film.** Sorting and separating the material is a project of its own, so it is out of scope.

**Start with apartment buildings.** The people who use it are operators, such as buildings and haulers. Residents change nothing.

**Design for two places: the mailroom bin and the trash chute.** They get two forms that share the same hardware.

**Try a phone before buying a camera.** A Raspberry Pi with an AI camera comes second.

## Still open

- Is 20 lb the right line for a stop? It is an example, and no hauler has confirmed it.
- Who is the platform for first, and what is its main job? The screens for operators, staff and haulers are all there until that is settled.
- Does anyone act on the counts? We found no hauler or building asking for them in published sources, and we haven't contacted any.
- Is a hand count of one bag a good enough check on the camera? The demo assumes it is, with 20% as the bar.
- Are the current licenses right for hardware files that we want people to rebuild?
