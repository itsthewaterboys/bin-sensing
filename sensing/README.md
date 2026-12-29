# Sensing

This is where the model that spots items will go, with how it was trained, how it was tested and what it gets wrong.

**So far:** the first model runs inside the browser and is kept with the app, in [platform/public/model/](../platform/public/model/README.md). The training scripts have not been added yet.

### Photo test, December 25, 2026

A photo counts as found when the model marks that item anywhere in it, at 40% sure or higher.

| Item | Found in photos it had never seen | Likely range |
| --- | --- | --- |
| Plastic bags | 98 of 107 (92%) | 85 to 96% |
| Boxes | 207 of 241 (86%) | 81 to 90% |
| Letters and small envelopes | 16 of 26 (62%) | 43 to 78% |
| Real mailers | 6 of 14 (43%) | 21 to 67% |

- None of the test photos look down into an apartment building's bin, so this isn't how well it would count in a mailroom.
- Plastic mailers haven't been tested on real photos.
- Finding a photo with bags is easier than counting them. Of 173 bags outlined one by one, it got 95 right.

### What it was built from

| Source | Used for | License |
| --- | --- | --- |
| [YOLOX-Nano](https://github.com/Megvii-BaseDetection/YOLOX) | The starting model | Apache 2.0 |
| [Open Images V7](https://storage.googleapis.com/openimages/web/factsfigures_v7.html) | Photos of bags, boxes and envelopes | Labels CC BY 4.0, photos listed as CC BY 2.0 |
| [Amazon Berkeley Objects](https://amazon-berkeley-objects.s3.amazonaws.com/index.html) | Product photos of mailers | CC BY 4.0 |
| [TrashNet](https://github.com/garythung/trashnet) | Glass and metal to ignore | MIT |
| [TensorFlow.js](https://github.com/tensorflow/tfjs) | Running the model in a browser | Apache 2.0 |

Each one keeps its own license. The credits and license for the model file sit beside it.
