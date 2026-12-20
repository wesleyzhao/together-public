"""Exercise the staged-file check in a disposable local repository."""

from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest


ROOT = Path(__file__).resolve().parents[1]


class Privacy(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.repo = Path(folder.name)
        self.git("init", "--quiet")
        (self.repo / ".gitignore").write_bytes((ROOT / ".gitignore").read_bytes())
        self.git("add", ".gitignore")

    def git(self, *args):
        subprocess.run(["git", *args], cwd=self.repo, check=True, capture_output=True)

    def check(self):
        return subprocess.run([sys.executable, ROOT / "scripts/check-privacy.py"],
                              cwd=self.repo, text=True, capture_output=True)

    def test_checks_the_index_and_never_prints_a_match(self):
        file = self.repo / "notes.txt"
        file.write_text("Example")
        self.git("add", file.name)
        for sample in [
            "https://photos.app.goo.gl/" + "secret" * 3,
            "https://photos.google.com/share/" + "secret" * 6 + "?key=test",
            "-----BEGIN " + "PRIVATE KEY-----\nsecret",
            r'{"format":' + r'"together-workouts","note":"secret"}',
        ]:
            file.write_text(sample)
            self.assertEqual(self.check().returncode, 0)
            self.git("add", file.name)
            file.write_text("Example")
            result = self.check()
            self.assertNotEqual(result.returncode, 0)
            self.assertIn(file.name, result.stderr)
            self.assertNotIn("secret", result.stderr + result.stdout)
            self.git("add", file.name)

    def test_private_files_stay_ignored_even_in_subdirectories(self):
        names = ["Together-setup.txt", "Together-Workouts-2026-12-20.json",
                 "sign.p8", "sign.p12", "AuthKey.pem", "app.mobileprovision",
                 ".env.local", ".private/links", "App.xcarchive/archive", "App.dSYM/file",
                 "ci_scripts/ci_post_clone.sh", "export.xcresult/log"]
        for name in names:
            file = self.repo / "nested" / name
            file.parent.mkdir(exist_ok=True, parents=True)
            file.write_text("test")
        self.git("add", ".")
        self.assertEqual(self.check().returncode, 0)
        self.git("add", "-f", "nested")
        result = self.check()
        self.assertNotEqual(result.returncode, 0)
        for name in names:
            self.assertIn(name, result.stderr)

    def test_delivery_tools_and_links_are_rejected(self):
        names = [".github/workflows/publish.yml", "scripts/ios-archive.sh",
                 "scripts/ios-profile.py", "scripts/apple-setup.mjs", "scripts/setup-testflight.py"]
        for name in names:
            file = self.repo / name
            file.parent.mkdir(exist_ok=True, parents=True)
            file.write_text("test")
        (self.repo / "alias").symlink_to(".gitignore")
        self.git("add", "-f", "alias", *names)
        result = self.check()
        self.assertNotEqual(result.returncode, 0)
        for name in names + ["alias"]:
            self.assertIn(name, result.stderr)

    def test_checks_the_staged_apple_configuration(self):
        file = self.repo / "capacitor.config.ts"
        file.write_bytes((ROOT / file.name).read_bytes())
        self.git("add", file.name)
        self.assertEqual(self.check().returncode, 0)
        file.write_text(file.read_text().replace("com.example.", "org.invalid."))
        self.git("add", file.name)
        self.assertNotEqual(self.check().returncode, 0)
