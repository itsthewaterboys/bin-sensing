# The camera model

`model.json` finds mailers, plastic bags and boxes in a camera picture. It runs in the browser through `tf.min.js`, and the picture never leaves the device. Both files keep their own licenses, which are not this repository's.

| File | From | License |
| --- | --- | --- |
| `model.json` | [NanoDet-Plus-m](https://github.com/RangiLyu/nanodet) by RangiLyu. WaterBoys trained it further on the photos below and converted it for the browser. | Apache 2.0 |
| `tf.min.js` | [TensorFlow.js](https://github.com/tensorflow/tfjs) by Google, unchanged | Apache 2.0 |

`model.json` holds the four things it knows, in order, and the score each one needs. What each is logged as is set in [settings.ts](../../settings.ts).

The photos it learned from are not here. They came from Flickr through [YFCC100M](https://multimediacommons.wordpress.com/yfcc100m-core-dataset/) (CC BY), [COCO](https://cocodataset.org) (photos CC BY 2.0) with [LVIS](https://www.lvisdataset.org) outlines (CC BY 4.0), [Open Images V7](https://storage.googleapis.com/openimages/web/factsfigures_v7.html) (labels CC BY 4.0, photos listed as CC BY 2.0), [Amazon Berkeley Objects](https://amazon-berkeley-objects.s3.amazonaws.com/index.html) (CC BY 4.0) and [TrashNet](https://github.com/garythung/trashnet) (MIT). The list of photographers will come with the training scripts.

The Apache license is in [LICENSE-APACHE-2.0.txt](LICENSE-APACHE-2.0.txt). How well the model did is in [sensing/](../../../sensing/README.md).
