#!/usr/bin/env python3
"""Probe the AI Studio hosted PaddleOCR API with your own token.

Requires PADDLEOCR_ACCESS_TOKEN in the environment. By default this uploads
the synthetic plugin/probe.png and prints the recognized texts. Never commit
an access token or a private screenshot.

Example:
    PADDLEOCR_ACCESS_TOKEN="your-token" python3 tests/api_probe.py --model PP-OCRv6

Only the Python standard library is required.
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
import secrets
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BASE = "https://paddleocr.aistudio-app.com/api/v2/ocr/jobs"
TOKEN_ENV = "PADDLEOCR_ACCESS_TOKEN"
DEFAULT_IMAGE = ROOT / "plugin" / "probe.png"


def get_token() -> str:
    token = os.environ.get(TOKEN_ENV, "").strip()
    if token.lower().startswith("bearer "):
        token = token[7:].strip()
    if not token:
        raise SystemExit(f"{TOKEN_ENV} is not set; use your own AI Studio access token")
    return token


def make_multipart(image: Path, model: str) -> tuple[bytes, str]:
    boundary = "----BobAIStudioProbe" + secrets.token_hex(16)
    optional = {
        "useDocOrientationClassify": False,
        "useDocUnwarping": False,
        "useTextlineOrientation": False,
    }
    suffix = image.suffix.lower()
    mime = mimetypes.guess_type(image.name)[0] or "application/octet-stream"
    filename = "probe" + suffix if suffix else "probe"
    parts = [
        f"--{boundary}\r\n"
        'Content-Disposition: form-data; name="model"\r\n\r\n'
        f"{model}\r\n".encode("utf-8"),
        f"--{boundary}\r\n"
        'Content-Disposition: form-data; name="optionalPayload"\r\n\r\n'
        f"{json.dumps(optional)}\r\n".encode("utf-8"),
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="file"; filename="{filename}"\r\n'
        f"Content-Type: {mime}\r\n\r\n".encode("ascii"),
        image.read_bytes(),
        f"\r\n--{boundary}--\r\n".encode("ascii"),
    ]
    return b"".join(parts), f"multipart/form-data; boundary={boundary}"


def read_response(url: str, *, method: str = "GET", headers: dict | None = None,
                  data: bytes | None = None, timeout: int = 60) -> tuple[int, bytes]:
    request = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as error:
        return error.code, error.read()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--image", type=Path, default=DEFAULT_IMAGE)
    parser.add_argument("--model", default="PP-OCRv6")
    args = parser.parse_args()

    token = get_token()
    if not args.image.is_file():
        raise SystemExit(f"image not found: {args.image}")

    body, content_type = make_multipart(args.image, args.model)
    try:
        status, raw = read_response(
            BASE,
            method="POST",
            headers={
                "Authorization": "Bearer " + token,
                "Accept": "application/json",
                "Content-Type": content_type,
            },
            data=body,
            timeout=90,
        )
        result = json.loads(raw.decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, ValueError) as error:
        print("submit failed:", type(error).__name__, str(error)[:300])
        return 1

    print("submit HTTP", status)
    print("submit code/message:", result.get("code"), str(result.get("msg") or result.get("message") or "")[:300])
    data = result.get("data") if isinstance(result.get("data"), dict) else {}
    job_id = data.get("jobId")
    if not job_id:
        print("no jobId; response keys:", list(result))
        return 1
    print("job accepted")

    started = time.time()
    while time.time() - started < 150:
        try:
            status, raw = read_response(
                BASE + "/" + urllib.parse.quote(str(job_id), safe=""),
                headers={"Authorization": "Bearer " + token},
                timeout=45,
            )
            body_json = json.loads(raw.decode("utf-8"))
        except (urllib.error.URLError, TimeoutError, ValueError) as error:
            print("poll failed:", type(error).__name__, str(error)[:300])
            return 1
        state_data = body_json.get("data") if isinstance(body_json.get("data"), dict) else {}
        state = state_data.get("state")
        print(f"poll {time.time() - started:5.1f}s HTTP {status} state={state}")
        if state == "done":
            urls = state_data.get("resultUrl") or {}
            json_url = urls.get("jsonUrl")
            if not json_url:
                print("done without jsonUrl; keys:", list(urls))
                return 1
            # Pre-signed object-storage URLs must not receive the API token.
            try:
                download_status, downloaded = read_response(str(json_url), timeout=120)
            except (urllib.error.URLError, TimeoutError) as error:
                print("download failed:", type(error).__name__, str(error)[:300])
                return 1
            print("download HTTP", download_status, "bytes", len(downloaded))
            if download_status != 200:
                return 1
            for line in downloaded.decode("utf-8").splitlines():
                if not line.strip():
                    continue
                item = json.loads(line)
                result_obj = item.get("result", item)
                print("result keys:", list(result_obj))
                ocr_results = result_obj.get("ocrResults") or []
                print("ocrResults count:", len(ocr_results))
                for page in ocr_results:
                    pruned = page.get("prunedResult") if isinstance(page, dict) else None
                    if not isinstance(pruned, dict):
                        pruned = page if isinstance(page, dict) else {}
                    print("recognized texts:", pruned.get("rec_texts"))
            return 0
        if state == "failed":
            print("failed detail:", str(state_data.get("errorMsg") or "")[:500])
            return 1
        time.sleep(1.5)
    print("timed out waiting for job")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
