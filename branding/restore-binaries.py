#!/usr/bin/env python3
"""Khôi phục file icon nhị phân từ branding/b64/*.json.

GitHub API (push_files) chỉ nhận file text UTF-8 nên icon được mã hóa
base64 vào JSON; script này giải mã về đúng vị trí trước khi build.
Chạy từ thư mục gốc repo: python3 branding/restore-binaries.py
"""
import base64
import glob
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main() -> None:
    for manifest in sorted(glob.glob(os.path.join(ROOT, "branding", "b64", "*.json"))):
        with open(manifest, encoding="utf-8") as f:
            entries = json.load(f)
        for rel_path, b64 in entries.items():
            dest = os.path.join(ROOT, rel_path)
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            with open(dest, "wb") as out:
                out.write(base64.b64decode(b64))
            print("restored", rel_path)


if __name__ == "__main__":
    main()
