# Maintainer checks

The included workflow runs only for PRs targeting main. It checks out the exact trusted base using a pinned action with read-only repository access and no persisted credentials. It fetches the synthetic merge as Git data, checks both parent IDs, rejects changes outside one package, and reads regular blobs directly. Never check out the candidate or execute its scripts. Never give this job deployment permissions. No secrets, uploads, caches or package installation are required. Use disposable hosted runners.

To repeat with all three commits present in an isolated trusted clone at the reviewed base, run `node check-merge.mjs BASE_SHA HEAD_SHA MERGE_SHA` using full lowercase commit hashes. The test suite also exercises local Git trees and atomic reference updates.

This is preflight only. Before enabling acceptance:

* Protect main and the checker outside contributor control. Require current-base verification against the exact merge tree, maintainer review, dismissal of stale approvals and a separate trusted status tied to the candidate commit. A pull_request_target result alone can refer to the base. Check the checker revision and reject unexpected branch movement. Avoid direct pushes. Test the first external fork and publication trigger.
* Verify the human receipt, exact package digest, submitter identity, accepted ownership, reserved addresses, rights, moderation and published parent from trusted records. Git ancestry alone cannot prove publication. Owner-only edits fail closed here. Implement a separately authorized owner pathway before accepting them. Keep policy changes separate.
* Independently reconstruct in a resource-bounded sandbox without host access. Verify output, memory, draw calls, traversal, cancellation and recovery. Keep playback restricted to trusted examples while isolation remains unresolved. Review public history and grant of reuse before accepting content.
* Stage a release from the protected commit with a separate content publisher. Only advance the live index if the expected previous revision is still current. Verify direct and pinned links, lineage, removal, cache refresh and rollback. Preserve losing drafts privately.

## Distribution

This kit uses Node built-ins and browser Canvas. It includes the recipe vocabulary, static parser and composition preview. It ships no Sculta runtime, wrapper, generated geometry or private player. [Sculta v0.4.7](https://github.com/wrong-nebula/sculta/tree/72f85d57e766fcaab7cf7d23e638c77cd653566a) declares GPL-3.0-or-later. The recorded WASM digest is for identification only. Before distributing an affected build review actual licenses, notices, combined-work scope, reproducible build instructions and complete corresponding source. This baseline grants no additional reuse rights.
