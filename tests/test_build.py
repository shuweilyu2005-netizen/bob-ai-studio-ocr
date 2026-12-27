#!/usr/bin/env python3
"""Build-guard tests. Run with: python3 -m unittest discover -s tests -p 'test_*.py'."""

from __future__ import annotations

import json
import shutil
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scripts import build_plugin  # noqa: E402


class BuildTests(unittest.TestCase):
    def test_public_build_has_no_token_and_only_runtime_files(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "plugin.bobplugin"
            path, digest = build_plugin.build_package(output)

            self.assertEqual(path, output)
            self.assertEqual(digest, __import__("hashlib").sha256(output.read_bytes()).hexdigest())
            with zipfile.ZipFile(output) as archive:
                self.assertEqual(archive.namelist(), ["info.json", "main.js", "probe.png"])
                info = json.loads(archive.read("info.json"))
                token = next(option for option in info["options"] if option["identifier"] == "apiToken")
                self.assertEqual(token.get("defaultValue", ""), "")
                self.assertEqual(token["textConfig"]["type"], "secure")
                self.assertEqual(
                    archive.read("main.js"),
                    (ROOT / "plugin" / "main.js").read_bytes(),
                )

    def test_build_is_reproducible(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            first = Path(tmp) / "one.bobplugin"
            second = Path(tmp) / "two.bobplugin"
            _, first_digest = build_plugin.build_package(first)
            _, second_digest = build_plugin.build_package(second)
            self.assertEqual(first_digest, second_digest)

    def test_build_refuses_non_empty_token_default(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            source = ROOT / "plugin"
            copied = Path(tmp) / "plugin"
            shutil.copytree(source, copied)
            info_path = copied / "info.json"
            info = json.loads(info_path.read_text(encoding="utf-8"))
            token = next(option for option in info["options"] if option["identifier"] == "apiToken")
            token["defaultValue"] = "this-must-never-be-packaged"
            info_path.write_text(json.dumps(info), encoding="utf-8")

            output = Path(tmp) / "plugin.bobplugin"
            with self.assertRaisesRegex(ValueError, "apiToken.defaultValue must be empty"):
                build_plugin.build_package(output, plugin_dir=copied)
            self.assertFalse(output.exists())


if __name__ == "__main__":
    unittest.main()
