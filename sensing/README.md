# Sensing

This is where the model that spots items will go, with how it was trained, how it was tested and what it gets wrong.

**So far:** the second model runs inside the browser and is kept with the app, in [platform/public/model/](../platform/public/model/README.md). The training scripts have not been added yet.

### Photo test, December 29, 2026

A photo counts as found when the model marks that item anywhere in it. A mailer needs a score of 60% or more, a bag or box 40%. Those lines were picked on other photos, not on these.

| Item | First model | Second model | Wrongly marked by the second model |
| --- | --- | --- | --- |
| Mailers | 20 of 83 (24%) | 51 of 83 (61%) | 19 of 595 photos without one |
| Plastic bags | 98 of 107 (92%) | 98 of 107 (92%) | 15 of 266 |
| Boxes | 207 of 241 (86%) | 219 of 241 (91%) | 19 of 132 |

- **It can't tell paper from plastic.** It named 3 of 19 plastic mailers correctly, so the platform logs one kind.
- **It misses** small mailers in a pile, bright printed plastic ones, and ones that are mostly covered. Flat brown boxes and labels sometimes pass for mailers.
- None of the test photos look down into an apartment building's bin, so this isn't how well it would count in a mailroom.
- One reader, Claude, decided what counts as a mailer in each photo.
- Finding a photo with bags is easier than counting them. Of 173 bags outlined one by one, the first model got 95 right. The second hasn't had that test.

The first model's own test, on December 25, had 14 photos with mailers and found 6. The 83 above include those 14.

### What it was built from

| Source | Used for | License |
| --- | --- | --- |
| [NanoDet-Plus](https://github.com/RangiLyu/nanodet) | The starting model | Apache 2.0 |
| [YFCC100M](https://multimediacommons.wordpress.com/yfcc100m-core-dataset/) | Flickr photos of mailers, and lookalikes to ignore | Photos CC BY for training. Some test photos are CC BY-SA. |
| [COCO](https://cocodataset.org) with [LVIS](https://www.lvisdataset.org) outlines | Bags, boxes and bin scenes | Outlines CC BY 4.0, photos CC BY 2.0 |
| [Open Images V7](https://storage.googleapis.com/openimages/web/factsfigures_v7.html) | Photos of bags, boxes and envelopes | Labels CC BY 4.0, photos listed as CC BY 2.0 |
| [Amazon Berkeley Objects](https://amazon-berkeley-objects.s3.amazonaws.com/index.html) | Product photos of mailers | CC BY 4.0 |
| [TrashNet](https://github.com/garythung/trashnet) | Glass and metal to ignore | MIT |
| [TensorFlow.js](https://github.com/tensorflow/tfjs) | Running the model in a browser | Apache 2.0 |

Each one keeps its own license. The list of photographers will come with the training scripts. The credits and license for the model file sit beside it.
