# Working with the public source

Use the sample feed, generated album responses and fictional profiles for tests. Do not expose a development server through a proxy or tunnel. Anyone with a shared album link can read the album. Treat exported workouts, screenshots, device logs and invitation links as personal data.

## Before pushing

1. Use a GitHub no-reply email for Git authors, committers and web merges. Inspect every outgoing commit, including its message and metadata. Deleting a file in a later commit leaves the earlier copy in history.
2. Stage individual files. Inspect `git diff --cached` locally, including any binary files and their metadata. Run `npm run check:privacy` in the Git checkout before committing. This offline check reads the staged files. It flags ignored paths, selected link and key formats, exports, symlinks and changes to example Apple identifiers. It cannot recognize every secret or identify the people in a photo. A check on GitHub runs after publication.
3. Keep deployment scripts, signing credentials, private service connections and real album settings out of this repository. Keep examples in the source. Make personal signing changes in a separate checkout that cannot push here.

## Reviewing changes

Use standard GitHub-hosted runners with read-only repository access. Keep fork approvals enabled. Review changes to workflows, dependencies and installation scripts before running them. Do not add organization secrets, private runners or access to a signing account. Enable secret scanning and push protection when available.

The public workflow tests source only. Transfer reviewed source changes separately for a release. Verify the release tree and rebuild it in a trusted environment. Never sign binaries or reuse caches from a public workflow.

## Reporting a problem

Use **Security → Report a vulnerability** when available. Otherwise contact the maintainer privately. Describe the impact with fictional data. Never include an actual album link, token or personal photograph in a report. If a link or credential has been exposed, revoke it with its provider immediately. Check earlier commits, forks and logs for copies.
