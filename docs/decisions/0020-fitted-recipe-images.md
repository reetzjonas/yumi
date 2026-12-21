# 0020: Recipe images are extended to the view ratios, not cropped

- Status: Accepted (alpha)
- Date: 2026-12-21

## Context

The views crop photos with `object-fit: cover`: the library card (`.recipe-card-art`, 1 / 0.86), plan
cards (square-ish) and the recipe cover (about 16:10). A wide photo, e.g. from a recipe import, loses
its sides and often the dish itself (issue #120). Cropping at upload would destroy pixels; ADR 0011
discards the original after resizing.

## Decision

- Recipe menu action "Bild anpassen" extends the photo to the target ratios. It never regenerates or
  alters photo pixels: the canvas grows and the added bands mirror the photo's edges, blurred more
  the further they are from the photo (`apps/api/src/recipe-image/`). No AI and no new dependency:
  `Bun.Image` resizes and encodes, a small PNG codec (`node:zlib`) gives pixel access because
  `Bun.Image` has none. AI outpainting is left out: the AI provider abstraction only covers text
  and vision input, not image generation.
- One extended image per view class, not per view: `thumb` is extended to the card ratio and `full`
  to 16:10. Both stay WebP variants in `recipe_image`, so every reader (views, sharing, household
  transfer) keeps working unchanged.
- `recipe_image.original` (nullable `bytea`) keeps the unfitted `full` variant while a fit is active.
  `original is not null` means "fitted"; restoring rebuilds both variants from it and clears it. A
  new upload resets it. Each save or restore gets a new image id, so cached URLs change.
- Preview is `GET /recipes/:id/image/fit` (computed, not stored); `POST` saves, `DELETE` restores.

## Consequences

Storage grows by one `full` variant (about 100 KB) per fitted recipe. Household transfer and recipe
sharing copy `thumb` and `full` only, so imported or shared copies keep the fitted look but cannot
be restored; this keeps the transfer size cap unchanged. The fill suits photos only mildly off the
target ratio; extreme ratios show large soft bands.
