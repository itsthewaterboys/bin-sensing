# Bin sensing

Bin sensing is a working concept from WaterBoys for a low-cost camera that counts shipping mailers and plastic bags in the normal trash of apartment buildings. Residents change nothing. The camera sits over the mailroom bin or beside the trash chute and logs what it sees as a line of text, and the log shows a building and its hauler how much of that material is there.

We are building it in the open, with the platform, the hardware and the process behind them in one place, so other studios, tinkerers and hobbyists can rebuild it, change it and point it at a waste stream of their own.

**Where it stands:** version 0.4 is a working platform. It runs on your own computer with a simulated camera, and a phone or laptop camera can log mailers and plastic bags. The hardware files are not here yet. [Run it for free](platform/README.md#run-it-for-free).

### What works and what is simulated

| Part | Status |
| --- | --- |
| Spotting plastic bags with a phone or laptop camera | Works. In a photo test, the model found bags in 98 of 107 photos it had never seen. |
| Logging each item as text | Works. Each line keeps the kind, a rough size, the hour, the building and how sure the camera was. No picture is saved or sent. |
| Monthly report, hand counts, sign-ins and lost connections | Work, and are tested. |
| Counting bags | Partly works. Of 173 bags outlined one by one, it got 95 right, and bags in a pile can count as one. |
| Spotting mailers with a phone or laptop camera | Partly works. In a photo test, it found them in 51 of 83 photos it had never seen, and wrongly marked one in 19 of 595 photos without any. It can't tell paper from plastic. |
| The sample buildings, their monthly counts, the hauler, the city and the trash chute | Simulated. |
| Weights | Estimated from [published figures](docs/weights.md). Nothing is weighed. |
| The camera mounts for the bin and the chute | Drawn in 3D. Nothing has been built. |

It has not been tried over a real bin or on a real phone. We also don't know yet whether a hauler or a building would act on these counts, and that is the biggest open question.

### How it is organized

```
bin-sensing/
├── platform/       The app and its back end: the log, the building and hauler views, the reports
├── hardware/       The camera mounts, parts, costs and build guide
├── sensing/        The model that spots items, how it was tested and what it gets wrong
├── docs/           The decision log, the device guide, the weights and the check we run before each push
└── CHANGELOG.md    What changed in each version
```

Each folder has a short README that says what belongs there and what exists so far. The layout may change as the full plan settles.

### Follow the process

- [CHANGELOG.md](CHANGELOG.md) says what changed in each version, in plain words.
- [docs/decisions.md](docs/decisions.md) is a dated log of what we chose, what we tried and what didn't work.

### Related

- [WSTED](https://github.com/domforgetmeknot1210/wsted-demo), the studio's neighborhood waste app
- [The Synthetic Studio](https://github.com/itsthewaterboys/synthetic-studio), how the studio works
- [Studio Notes](https://itsthewaterboys.substack.com), the studio's newsletter
- [itsthewaterboys.com](https://itsthewaterboys.com)

### License and use

The writing, images, hardware files and other non-code files here are shared under [CC BY-NC 4.0](LICENSE.md), so you can share and adapt them with credit for non-commercial use. Code is shared under the [PolyForm Noncommercial License 1.0.0](LICENSE-CODE.md). Work by other people keeps its own license, listed in the folder that uses it.

For commercial use, or to talk about the project, write to studio@itsthewaterboys.com.
