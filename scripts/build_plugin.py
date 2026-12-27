#!/usr/bin/env python3
"""Build the public Bob plugin package without any AI Studio token.

The public build deliberately refuses to package a non-empty apiToken default.
Each user supplies their own token in Bob's plugin settings.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
import re
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLUGIN_DIR = ROOT / "plugin"
DIST_DIR = ROOT / "dist"
PACKAGE_FILES = ("info.json", "main.js", "probe.png")
IDENTIFIER_RE = re.compile(r"^[0-9a-z.]+$")
VERSION_RE = re.compile(r"^[0-9a-z.]+$")
# Fixed timestamps make repeated builds byte-for-byte reproducible.
ZIP_DATE_TIME = (2026, 1, 1, 0, 0, 0)
ZIP_MODE = 0o100644 << 16


def load_info(plugin_dir: Path = PLUGIN_DIR) -> dict:
    return json.loads((plugin_dir / "info.json").read_text(encoding="utf-8"))


def validate_info(info: dict) -> None:
    """Reject metadata that must not ship in a public package."""
    for key in ("identifier", "version", "category", "name"):
        if not isinstance(info.get(key), str) or not info[key].strip():
            raise ValueError(f"info.json is missing required field: {key}")
    if not IDENTIFIER_RE.fullmatch(info["identifier"]):
        raise ValueError("identifier must contain only digits, lowercase letters and dots")
    if not VERSION_RE.fullmatch(info["version"]):
        raise ValueError("version must contain only digits, lowercase letters and dots")
    if info["category"] != "ocr":
        raise ValueError("category must be ocr")

    options = info.get("options")
    if not isinstance(options, list):
        raise ValueError("options must be an array")
    by_identifier = {
        option.get("identifier"): option
        for option in options
        if isinstance(option, dict)
    }
    token_option = by_identifier.get("apiToken")
    if token_option is None:
        raise ValueError("apiToken option is missing")
    if str(token_option.get("defaultValue", "") or "").strip():
        raise ValueError(
            "public build refused: apiToken.defaultValue must be empty; "
            "never put a personal access token in a distributable package"
        )
    if token_option.get("textConfig", {}).get("type") != "secure":
        raise ValueError("apiToken must use a secure text input")

    model_option = by_identifier.get("model")
    if model_option is None or model_option.get("type") != "menu":
        raise ValueError("model menu option is missing")
    values = {
        item.get("value")
        for item in model_option.get("menuValues", [])
        if isinstance(item, dict)
    }
    if model_option.get("defaultValue") not in values:
        raise ValueError("model defaultValue is not present in menuValues")


def build_package(output: Path | None = None, plugin_dir: Path = PLUGIN_DIR) -> tuple[Path, str]:
    """Validate and build the .bobplugin archive; return (path, sha256)."""
    info = load_info(plugin_dir)
    validate_info(info)
    for name in PACKAGE_FILES:
        if not (plugin_dir / name).is_file():
            raise ValueError(f"plugin file is missing: {name}")

    if output is None:
        output = DIST_DIR / f"BobAIStudioOCR-{info['version']}.bobplugin"
    output = Path(output)

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for name in PACKAGE_FILES:
            data = (plugin_dir / name).read_bytes()
            info_entry = zipfile.ZipInfo(name, date_time=ZIP_DATE_TIME)
            info_entry.compress_type = zipfile.ZIP_DEFLATED
            info_entry.external_attr = ZIP_MODE
            archive.writestr(info_entry, data)

    payload = buffer.getvalue()
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_bytes(payload)
    os.chmod(output, 0o644)
    digest = hashlib.sha256(payload).hexdigest()
    return output, digest


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--output",
        type=Path,
        help="output .bobplugin path (default: dist/BobAIStudioOCR-<version>.bobplugin)",
    )
    args = parser.parse_args()
    try:
        output, digest = build_package(args.output)
    except ValueError as error:
        parser.exit(1, f"error: {error}\n")
    print(output)
    print(f"sha256: {digest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
