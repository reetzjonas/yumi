# 0020: Recipe images are extended to the view ratios, not cropped

- Status: Accepted (alpha)
- Date: 2026-12-21

## Context

The views crop photos with `object-fit: cover`: the library card (`.recipe-card-art`, 1 / 0.86), plan
cards (square-ish) and the recipe cover (about 16:10). A wide photo, e.g. from a recipe import, loses
its sides and often the dish itself (issue #120). Cropping at upload would destroy pixels; ADR 0011
discards the original after resizing.

## Decision

- Recipe menu action "Bild anpassen" extends the photo to the target ratios. Photo pixels are never
  regenerated: the canvas grows around the centered photo, and the photo's own pixels are laid back
  on top of whatever fills the added area (`apps/api/src/recipe-image/`).
- One canvas per fit holds the photo at both view ratios; `full` is its 16:10 crop and `thumb` its
  card-ratio crop, both containing the whole photo. Both stay WebP variants in `recipe_image`, so
  every reader (views, sharing, household transfer) keeps working unchanged.
- The added area is painted by AI when the `recipe-image-fit` feature is available: masked
  outpainting through OpenRouter's Image API (`POST /images`), default model
  `black-forest-labs/flux-3-1-image` at 1K, low quality (about USD 0.011 per fit, about 7 s). The
  mask keeps the model off the photo. In a comparison on a portrait food photo extended to 16:9,
  FLUX 3.1 with mask continued table, cloth and bowl cleanly and was the cheapest; Seedream 5 Flash
  was comparable at 1.6x the price, FLUX 3 Klein drew a second bowl, Qwen Image 3 left areas
  unfilled, Nano Banana 2.1 added props. Only OpenRouter is supported for this feature; the AI SDK
  providers yumi uses for text have no masked image editing.
- Without AI, or when the call fails, the added bands mirror the photo's edges, blurred more with
  distance. No new dependency: `Bun.Image` resizes and encodes, a small PNG codec (`node:zlib`)
  gives pixel access because `Bun.Image` has none.
- AI output differs per call, so the preview is the result: `POST /recipes/:id/image/fit/preview`
  returns the canvas (header `x-image-fit-method: ai | mirror`), and `POST /recipes/:id/image/fit`
  saves exactly that canvas when the client posts it back. The server checks its size against the
  photo and lays the photo back on top, so a client cannot alter the photo itself. `DELETE`
  restores.
- `recipe_image.original` (nullable `bytea`) keeps the unfitted `full` variant while a fit is active.
  `original is not null` means "fitted"; restoring rebuilds both variants from it and clears it. A
  new upload resets it. Each save or restore gets a new image id, so cached URLs change.

## Consequences

Storage grows by one `full` variant (about 100 KB) per fitted recipe, and a fitted `full` may be up
to 1920 px wide. Household transfer and recipe sharing copy `thumb` and `full` only, so imported or
shared copies keep the fitted look but cannot be restored; this keeps the transfer size cap
unchanged. AI-painted areas are invented scenery around the dish; the photo itself stays as taken.
The mirrored fill suits photos only mildly off the target ratio; extreme ratios show large soft
bands.
