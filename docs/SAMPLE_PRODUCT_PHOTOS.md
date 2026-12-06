# Sample product photos

The sample products created by `db:seed-sample` start with generated colour-block images. `db:sample-photos` replaces them with these photos from [Pexels](https://www.pexels.com/). The [Pexels licence](https://www.pexels.com/license/) allows free commercial use and modification and requires no attribution. Photos showing a third-party brand logo were left out.

```powershell
npm run db:sample-photos -w server              # dry run: lists what would change
npm run db:sample-photos -w server -- --apply   # download, upload to storage, swap the images
```

How it works:

- It only touches products listed in the `sampleDataManifest` collection.
- Images go through the products service: uploaded to the configured storage (Cloudinary), recorded in the audit log, and the replaced placeholder files deleted from storage.
- For each product it adds the new photos first, then moves them to the front, then removes the old images. An active product always keeps at least one image.
- Re-running is safe. A photo already on a product is recognised by its alt text and is not uploaded twice.
- At the end it updates the manifest's image list, so `db:seed-sample -- --remove` also deletes these files.

Local runs use the production database and Cloudinary account (ADR-022), so `--apply` changes the live store. Keep this table in step with `SAMPLE_PHOTOS` in `server/scripts/replace-sample-images.js`.

| Product | Photo (cover first) | Alt text |
|---|---|---|
| Classic Ceramic Mug | [6312178](https://www.pexels.com/photo/6312178/) | Two white ceramic mugs on a grey background |
|  | [6312177](https://www.pexels.com/photo/6312177/) | Pair of plain white ceramic mugs, side view |
| Insulated Tumbler | [7815021](https://www.pexels.com/photo/7815021/) | Stainless steel insulated bottle beside ice cubes |
| Bamboo Utensil Set | [4857200](https://www.pexels.com/photo/4857200/) | Bamboo spoon and fork with eucalyptus sprigs |
|  | [4856846](https://www.pexels.com/photo/4856846/) | Two bamboo spoons and forks on a white surface |
| Stoneware Dinner Plate | [11065504](https://www.pexels.com/photo/11065504/) | Speckled stoneware plate, mug and dish on stone blocks |
|  | [6611496](https://www.pexels.com/photo/6611496/) | Rows of matte white stoneware plates |
| Woven Throw Pillow Cover | [6721079](https://www.pexels.com/photo/6721079/) | Green and checked throw pillows on a grey sofa |
|  | [1362385](https://www.pexels.com/photo/1362385/) | Patterned throw pillows on a white couch |
| Soy Wax Candle | [6634662](https://www.pexels.com/photo/6634662/) | Handmade soy wax candles in glass jars |
|  | [5933780](https://www.pexels.com/photo/5933780/) | Two cream soy wax candles in glass tumblers |
| Abaca Table Runner | [34232560](https://www.pexels.com/photo/34232560/) | Striped table runner with a dinner plate setting |
|  | [5814107](https://www.pexels.com/photo/5814107/) | Natural woven table runner on a wooden dining table |
| Everyday Cotton T-Shirt | [12025472](https://www.pexels.com/photo/12025472/) | Plain white crew-neck cotton t-shirt laid flat |
|  | [4440572](https://www.pexels.com/photo/4440572/) | Folded white t-shirt on a stack of shirts |
| Fleece Hoodie | [17076381](https://www.pexels.com/photo/17076381/) | Row of hoodies in rainbow colours on hangers |
|  | [8217518](https://www.pexels.com/photo/8217518/) | Person wearing a plain white hoodie |
| Canvas Tote Bag | [4068314](https://www.pexels.com/photo/4068314/) | Natural canvas tote bag held up by the handles |
|  | [1214212](https://www.pexels.com/photo/1214212/) | Black canvas tote bag hanging on a coat rack |
| Zip Pouch | [3731255](https://www.pexels.com/photo/3731255/) | Blue zip pouch held in front of school supplies |
|  | [6969319](https://www.pexels.com/photo/6969319/) | Orange mesh zip pouch filled with markers |
| Baseball Cap | [7562957](https://www.pexels.com/photo/7562957/) | Khaki baseball cap resting on a bench |
|  | [26956136](https://www.pexels.com/photo/26956136/) | Baseball cap with mesh back and green peak, side view |
| Handmade Coconut Soap | [9475427](https://www.pexels.com/photo/9475427/) | Two bars of handmade soap on a dark dish |
|  | [6621470](https://www.pexels.com/photo/6621470/) | Five bars of natural handmade soap in a row |
| Aloe Hand Cream | [8140899](https://www.pexels.com/photo/8140899/) | Hand cream squeezed from a white tube |
| Dot Grid Notebook | [6193320](https://www.pexels.com/photo/6193320/) | Spiral notebook and pen on a polka dot background |
|  | [30085936](https://www.pexels.com/photo/30085936/) | Dot grid notebook page with pens |
| Gel Pen Set | [5324787](https://www.pexels.com/photo/5324787/) | Pile of colourful gel pens |
|  | [6187597](https://www.pexels.com/photo/6187597/) | Colour pens arranged in a circle on orange |
