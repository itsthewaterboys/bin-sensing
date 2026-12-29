# Where the weights come from

The camera counts items, and this table turns a count into pounds. **Every weight is a published figure. We have weighed nothing yet.** The table lives in `platform/settings.ts`, and an operator can change it on the Materials screen.

| Item | Grams each | Where it comes from |
| --- | --- | --- |
| Plastic mailer | 15 to 25 | 15.5 g in a [University of Calgary thesis](https://ucalgary.scholaris.ca/server/api/core/bitstreams/3668fb4f-21da-4ead-8e0d-a59abfc09bb6/content), about 20 to 25 g in a [shipping guide](https://parcelpath.com/shipping-terms-glossary/glossary-weights-and-measurements/how-much-does-a-bubble-mailer-weigh). Both are for an 8.5 × 12 inch bubble mailer. |
| Paper mailer | 34 to 71 | About 34 to 45 g in the shipping guide, 70.6 g in the thesis. They describe two kinds of padding, which may explain part of the gap. |
| Mailer, paper or plastic | 15 to 71 | The lightest plastic one to the heaviest paper one. Used when the camera sees a mailer but can't tell which kind it is. |
| Plastic bag | 5.2 to 6.2 | A [Precious Plastic guide](https://community.preciousplastic.com/library/making-sheets-from-plastic-bags--low-cost) that uses 10 to 12 shopping bags, about 62 g. |
| Closed bags, other items, unsure | none | They are counted and never given a weight. |

- Neither source describes Amazon's own mailers.
- The same weight is used for small, medium and large items, because we only have figures for one size. Size is logged, so real figures can use it later.
- The range covers how much single items differ. It doesn't cover the camera counting wrong. The monthly hand count is for that.
- One pound is 453.59 g. The report never adds real and simulated items together.

**Next:** weigh about ten of each type and size once, on a kitchen scale, and save them on the Materials screen as a new list. Finished reports keep the weights they were made with.

## What the plastic would sell for

The Supply screen uses 4.5¢ to 13.19¢ a pound, the September 2026 range for baled plastic film reported by [Resource Recycling](https://resource-recycling.com/plastics/2026/12/08/pet-stays-low-hdpe-and-pp-grades-dip/). The worst grade sold below zero. Paper mailers have no price there, because we found none for padded paper. Change the prices in `platform/settings.ts`.
