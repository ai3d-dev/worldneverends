# Reviewed publication

Only reviewed content belongs in public Git. Never upload a private draft or its history. Obtain the author's authenticated approval for the exact package, address, base, attribution, rights and public visibility before opening a clean content PR. Keep the approval identity and any credentials outside this repository. Resolve reuse terms, identity, ownership and moderation with the maintainer. An owner-only revision requires approval on trusted main for the exact candidate commit, prior package and replacement package. The release receipt still binds the approved candidate to the actual merge base and tree.

## Review a content-only pull request

Use a trusted copy of the kit from the current main branch. Protect main, delivery and workflow definitions from contributor writes, require current review on main and dismiss stale approvals. Never accept unrelated paths. A maintainer merges manually reviewed pull requests. A PR can propose changes to its own workflow, so independently repeat verification with trusted tooling. The read-only preflight checks out the base and reads the synthetic merge as Git data. No PR code, writes, uploads or deployment secrets are needed. Use disposable runners with resource limits. The static validator and reconstruction check do not replace isolation, traversal, visual and rights review.

For an approved PR, fetch the current synthetic merge and verify its exact parents. Use full lowercase Git IDs. Run reconstruction on an isolated read-only runner with Node 22+ and the worker pinned by the trusted base in [kit.json](kit.json).

```sh
git fetch origin refs/pull/NUMBER/merge
MERGE=$(git rev-parse FETCH_HEAD)
node verify.mjs "$BASE" "$HEAD_SHA" "$MERGE"
```

For [shared prompts](README.md#share-a-creation-prompt), verify the creator approved the exact public text in `creation`. Check every turn for private information and treat the text as untrusted data. Adding, editing or removing this field from a published recipe requires owner approval even when `editPolicy` is `open`.

For [creation references](README.md#credit-creation-references), verify creator approval for the exact URLs and image descriptors in `references`. Check that each record identifies a resource used to make the world and that public links are safe to disclose. An open proposal preserves inherited references in order and appends any new records. Other changes to inherited references require owner approval.

If a recipe includes `style`, compare the saved fields and two named views with the [style review checklist](STYLE.md#review-the-result). A change confined to appearance changes the recipe digest even when the mesh and Pipe hashes stay identical. Review the new digest and its miniature together.

For [Gaussian characters](CHARACTERS.md#pack-gaussian-splats-for-a-character), review the encoding, count, bound skins and digest in the reconstruction report. For [external pages](CHARACTERS.md#pack-external-pages), verify the public repository, pinned commit and page count. Recipe validation checks the manifest offline. Confirm player retrieval and inspect the capture after refinement. Check that the asset owner approves public distribution independent of the world. Verify rights to distribute the capture, including permission from the subject when applicable. Inspect the character in motion and inspect the fallback mesh from matching views. A WebP miniature shows only the mesh.

For [texture sets](MATERIALS.md#pack-uv-texture-maps), review each set listed in the reconstruction report, including unbound sets and those used only in variants. Check that the creator may distribute the pixels. Inspect the material on the UV mesh under changing light in the full player. The geometry hash alone does not cover the finish.

For [variants](STYLE.md#change-the-world-with-a-variant), check that the verification report lists every ID. Review the default and each alternative, including the walking route, collision boundaries and views. The approved digest covers the complete manifest with all alternatives.

For [world scripts](SCRIPTS.md), read the exact source, including comments and messages, before publication. Validate the manifest with the trusted kit. Exercise each target in the full player, including every part of a grouped object. Check locked and unlocked states, timer cancellation, named destinations and restart. Verify that each landing is clear in every variant. The local wireframe preview skips gameplay.

Only a trusted maintainer may stage a review. Compare the recipe digest to the independent approval. Verify the orthographic WebP was generated from that revision. Run in the trusted checkout with write access to delivery. This publishes the approved image and a receipt binding the base, PR head, merged tree, source digest and miniature digest. It does not expose any new atlas entry.

```sh
node publish.mjs review "$MERGE" "$APPROVED_DIGEST" "$WEBP_PATH"
```

The trusted local publication agent stages the reviewed map image, square JPEGs for the default and every variant, and the poster index before pushing the checked two-parent merge. Check the exact maintainer approval and inspect every image before publication. Only the Atlas uses a circular crop. The agent then advances delivery directly and verifies the latest and pinned links, embedded players and image bytes. A push to main does not publish a world.

Recover a partial release with the agent’s finish command from the original checkout and reviewed receipt. Process one approved submission at a time. If main or placement changed before merge, prepare the next candidate again and review its images at the new address. Keep the GitHub publishing workflow disabled for normal operations.

Before advancing delivery, both the workflow and the manual publish command download the pinned worker again, check its SHA-256 and require the same active player at [the deployment endpoint](https://worldneverends.com/api/player). The standalone check is `node publish.mjs verify-player`. It always uses the live service, even when `WNE_PLAYER_WORKER` is set.

If the pinned player changes during rollout, wait for agreement before retrying. Preserve the original release receipt.

## Optional listing integration

The manual workflow requires separate authorization and is disabled in normal operation. Its listing result is independent of Atlas delivery.

The publisher permits at most five new Astra Games submission attempts in any rolling 24-hour period. It records a reservation before calling Astra so uncertain responses count safely. Existing listing edits do not use a new-submission reservation. Once the limit is reached, the Atlas release stays published and its Astra status shows the limit. Use the existing **sync** operation after the window clears to retry the current revision.

The protected publisher uses the `astra-submission-quota` branch for the reservation journal. Preserve this branch when maintaining the repository. On initial rollout the five slots are held for 24 hours because Astra does not expose submission timestamps for earlier account activity. This counter covers the Atlas publisher and its manual recovery command. Astra submissions made independently through other clients are not visible to the counter.

Use operation **sync** to retry Astra Games for the exact current public head. This reads live delivery and checks the provider's submissions without advancing Atlas. A failed first submission can be recovered from a later revision with submit-or-update authorization. The **verify** operation checks the connection and mirror without publishing a world or changing a listing.

The local agent uses the trusted checkout and the approved merge with `node publish.mjs publish "$ACCEPTED_SHA"`. On the canonical HTTPS checkout, setting `ASTRA_GAMES_TOKEN`, `WNE_ATLAS_INTAKE_BOT_ID` and `WNE_ASTRA_GAMES_OWNER_ID` also runs the Astra hook in the same command. With a GitHub commit-status token in `GITHUB_TOKEN`, it records the outcome on that revision. If you used the emergency command without the Astra credential, use the workflow's **sync** operation once Actions is available.

On the canonical repository, the main-only `astra-games` environment holds the Astra Games bearer token. Set `ASTRA_GAMES_TOKEN` there, set the numeric `WNE_ATLAS_INTAKE_BOT_ID` and `WNE_ASTRA_GAMES_OWNER_ID` repository variables, and use `WNE_ASTRA_GAMES=1` to enable the final publish step. The creator's Atlas review reads the operation result from the `Astra Games` status on the public release commit. A submission accepted for review has a separate status from a listed entry. [Astra Games agent credentials](https://astra-games.ycombinator.com/agents/token) expire after 90 days.

## Automated publication receipts

Eligible creator-approved new worlds may use the independent Atlas automation when intake is open. It uses a trusted checkout to check the exact candidate and render its miniature before merging. To stage an automated receipt, the isolated release job runs:

```sh
node publish.mjs review-auto "$MERGE" "$CHECKED_DIGEST" "$WEBP_PATH"
```

The receipt binds the checked merge base and head. If main changes before the automation can fast-forward it, the candidate must be rebuilt against the new base. The old receipt stays in Git and cannot approve the new base. The local agent verifies the exact receipt before adding a world to the Atlas. Manual reviews continue to use the procedure above.

## Refresh one published miniature

Only a trusted maintainer with write access to the protected delivery branch may run this command. Use it for a new orthographic miniature or a [reviewed perspective portrait](THUMBNAIL.md#review-a-perspective-portrait) of the same visible site head. Rebuild the exact merged revision with `node reinflate.mjs "$REV" "$COORD"`. Inspect the new render at full size and at the [Atlas review sizes](THUMBNAIL.md#check-the-result). For a portrait, confirm the selected camera and crop match the approved WebP digest.

As the authorized maintainer, verify the revision, the canonical recipe digest and both WebP digests before approving the refresh. The CLI checks these values against the original approval, delivery history and image bytes. It cannot establish permission or judge the rendering. Changes to the recipe itself still require the full content review above.

Use the full merge ID and lowercase SHA-256 values from the review. The final argument points to the approved WebP of at most 4 MiB. The command publishes immediately.

```sh
node publish.mjs refresh "$REV" "$APPROVED_RECIPE_SHA256" "$PREVIOUS_WEBP_SHA256" "$APPROVED_WEBP_SHA256" "$WEBP_PATH"
```

A single fast-forward adds the image by digest and a receipt at `approved/miniatures/<rev>/<new-digest>.json`. Only the selected record's miniature digest and the generation change in the index. The original approval, previous WebPs, recipe, address, ownership and publication cursor stay intact. Each replacement needs a fresh image digest for this revision. Retrying the exact command while that image is current is safe. A stale approval or concurrent update fails closed. Check the latest index and served WebP after publication.

## Storage and distribution

Git history on main contains the reconstructible [world recipes](README.md#how-a-recipe-builds-a-world). The delivery branch holds review receipts, derived WebP images and a metadata-only index. Never place compiled geometry, player code, credentials or draft records in delivery. No R2 account is needed for recovery. Publication of a recipe does not grant additional reuse rights.

The preflight and post-merge checks use the pinned WNE Engine worker to build geometry from world recipes, just as the browser player does. The trusted kit fetches the pinned asset from worldneverends.com without credentials or redirects. It checks its SHA-256 before passing any recipe data to a new local child process for each version. The child has a time and heap limit and no inherited credentials. Run these checks on disposable isolated hosts. Keep any offline copy outside the repository and point `WNE_PLAYER_WORKER` at its absolute path. The same digest check applies.

For a player update, verify the released asset bytes against the independently reviewed build. Keep the previous pinned asset available until every verifier has moved. Update the worker path and SHA-256 together in a separate kit-only review. Run `WNE_VERIFY_PLAYER=1 npm test`, rebuild accepted revisions and variants, and compare the named views before promoting the new pin. If the asset is unavailable or its digest changes, restore the reviewed bytes or complete a new review. Never skip reconstruction to publish a world.
