#!/usr/bin/env python3
"""Ни одна строка дизайн-системы не потеряна (#5111).

    python3 scripts/dsLineProof.py <git-ref> [--removed "## 24."]

Берёт все *.md в design/gorix-ds/ на <git-ref> и в рабочей копии (без changelog/) и сравнивает
непустые строки с учётом повторов. Строки разделов, названных в --removed, считаются убранными
намеренно. Всё прочее, чего больше нет, печатается; код выхода 1.
"""
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path

DIR = "design/gorix-ds"


def split_removed(text, prefixes):
    """строки текста: (оставшиеся, из разделов с заголовком на один из prefixes)"""
    kept, removed, level, fence = [], [], 0, False
    for line in text.split("\n"):
        if line.startswith("```"):
            fence = not fence
        head = None if fence else re.match(r"^(#{1,6}) ", line)
        if head:
            if level and len(head.group(1)) <= level:
                level = 0
            if not level and line.startswith(tuple(prefixes)):
                level = len(head.group(1))
        if line.strip():
            (removed if level else kept).append(line)
    return kept, removed


def git(*args):
    return subprocess.check_output(["git", *args], text=True)


def main(argv):
    ref = argv[0]
    prefixes = [argv[i + 1] for i, a in enumerate(argv) if a == "--removed"]
    old_files = [f for f in git("ls-tree", "--name-only", ref, DIR + "/").split("\n") if f.endswith(".md")]
    old, dropped = Counter(), 0
    for f in old_files:
        kept, removed = split_removed(git("show", f"{ref}:{f}"), prefixes or ["\0"])
        old.update(kept)
        dropped += len(removed)
    new = Counter()
    for f in sorted(Path(DIR).glob("*.md")):
        new.update(x for x in f.read_text().split("\n") if x.strip())
    lost = old - new
    added = new - old
    print(f"было строк: {sum(old.values()) + dropped}; убрано разделами: {dropped}; "
          f"не найдено: {sum(lost.values())}; добавлено: {sum(added.values())}")
    for line, n in lost.items():
        print(f"- [{n}] {line}")
    for line, n in added.items():
        if "--added" in argv:
            print(f"+ [{n}] {line}")
    return 1 if lost else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
