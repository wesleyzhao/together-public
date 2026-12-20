"""Check the Git index offline. Never print matching lines or file contents."""

import subprocess
import sys


# Only synthetic short links and short dummy album IDs belong in fixtures.
# This is a project-specific check, not a substitute for GitHub push protection.
PATTERNS = [
    r"photos\.app\.goo\.gl/[a-zA-Z0-9_-]{13,}",
    r"photos\.google\.com/(u/[0-9]+/)?share/[a-zA-Z0-9_-]{12,}",
    r"AF1Qip[a-zA-Z0-9_-]{20,}",
    r"lh[0-9]+\.googleusercontent\.com/[a-zA-Z0-9_/-]{32,}",
    r"-----BEGIN (RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----([[:space:]]|\\n|$)",
    r"gh[pousr]_[a-zA-Z0-9]{30,}|github_pat_[a-zA-Z0-9_]{30,}",
    r'"format"[[:space:]]*:[[:space:]]*"together-workouts"',
]


def matches(*args):
    proc = subprocess.run(["git", *args], stdout=subprocess.PIPE, check=False)
    if proc.returncode != 0 and not (args[0] == "grep" and proc.returncode == 1):
        raise SystemExit("Could not check the Git index.")
    return set(filter(None, proc.stdout.split(b"\0")))


def main():
    # Include files that were tracked before an ignore rule, or force-added.
    ignored = matches("ls-files", "-z", "--cached", "--ignored", "--exclude-per-directory=.gitignore")
    flagged = matches("grep", "--cached", "-zilaE", "-e", "|".join(PATTERNS), "--")
    for entry in matches("ls-files", "-z", "--stage"):
        meta, name = entry.split(b"\t", 1)
        if meta.split()[0] not in (b"100644", b"100755"):
            flagged.add(name)  # No symlinks or submodules.
    # Reject a private project copied in place, even if it has no signing keys.
    identifiers = {
        "capacitor.config.ts": (b"appId: 'com.example.together'", 1),
        "ios/App/App.xcodeproj/project.pbxproj": (b"PRODUCT_BUNDLE_IDENTIFIER = com.example.together;", 2),
        "ios/App/App/App.entitlements": (b"<string>iCloud.com.example.together</string>", 1),
        "ios/App/App/TogetherSync.swift": (b'containerID = "iCloud.com.example.together"', 1),
    }
    paths = matches("ls-files", "-z")
    for path, (marker, count) in identifiers.items():
        if path.encode() in paths:
            data = subprocess.check_output(["git", "show", ":" + path])
            if data.count(marker) != count:
                flagged.add(path.encode())
    if ignored or flagged:
        for name in sorted(ignored | flagged):
            reason = "ignored file" if name in ignored else "possible private content"
            print(f"{reason} in {name.decode(errors='replace')!r}", file=sys.stderr)
        raise SystemExit("Review the staged files before committing.")
    print("No ignored files or matching private data patterns in the Git index.")


if __name__ == "__main__":
    main()
