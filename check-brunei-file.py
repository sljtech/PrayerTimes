#!/usr/bin/env python3
"""Checks a yearly prayer times file before it goes online. See AGENTS.md.

    python3 check-brunei-file.py brunei-2028.txt brunei-2027.txt

The first file is checked with the same rules as the clock, which refuses the
whole file if one is broken. The second, last year's file, is what it is
compared with. Add --fix-checksum after correcting a line by hand.
"""
import datetime
import sys
import zlib

NAMES = ["Subuh", "Syuruk", "Zohor", "Asar", "Maghrib", "Isyak"]
ONE_DAY = datetime.timedelta(days=1)


def to_date(text):
    return datetime.datetime.strptime(text, "%Y%m%d").date()


def read(path):
    """Returns (year, months, {(month, day): times}, problems)."""
    data = open(path, "rb").read().replace(b"\r", b"").decode("ascii")
    body, _, end = data.rpartition("END ")
    lines = body.splitlines()
    problems = []
    if len(data) > 20000:
        problems.append("larger than 20000 bytes, the clock refuses that")
    if not data.endswith("\n"):
        problems.append("the last line must end with a new line")
    if lines[0] != "BRUNEI-TIMES 1" or not lines[1].startswith("YEAR "):
        sys.exit(path + ": not a times file")
    if end.strip() != "%08x" % zlib.crc32(body.encode()):
        problems.append("checksum does not match")
    year = int(lines[1].split()[1])

    months, days = [], {}
    expected = datetime.date(year, 1, 1)
    for number, line in enumerate(lines[2:], 3):
        kind, *values = line.split()
        if kind == "M" and not days:
            months.append((to_date(values[0]), *map(int, values[1:])))
        elif kind == "D" and len(values) == 7:
            if values[0] != expected.strftime("%m%d") or expected.year != year:
                problems.append(f"line {number}: expected {expected}, found {values[0]}")
                break
            times = [int(v[:2]) * 60 + int(v[2:]) for v in values[1:]]
            if times != sorted(set(times)) or any(int(v[2:]) > 59 for v in values[1:]):
                problems.append(f"line {number}: times out of order")
            days[expected.month, expected.day] = times
            expected += ONE_DAY
        else:
            problems.append(f"line {number}: not understood: {line}")
    if expected != datetime.date(year + 1, 1, 1):
        problems.append(f"days missing, stops before {expected}")

    for (start, month, hijri, length), after in zip(months, months[1:] + [None]):
        if length not in (29, 30):
            problems.append(f"Islamic month from {start} has {length} days")
        following = (start + length * ONE_DAY, month % 12 + 1, hijri + (month == 12))
        if after and after[:3] != following:
            problems.append(f"Islamic month after {start} should be {following}")
    if not months or months[0][0] > datetime.date(year, 1, 1):
        problems.append("Islamic months do not cover 1 January")
    elif months[-1][0] + months[-1][3] * ONE_DAY <= datetime.date(year, 12, 31):
        problems.append("Islamic months do not cover 31 December")
    return year, months, days, problems


def main():
    paths = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not paths or len(paths) > 2:
        sys.exit(__doc__)
    if "--fix-checksum" in sys.argv:
        body = open(paths[0], "rb").read().replace(b"\r", b"").rpartition(b"END ")[0]
        open(paths[0], "wb").write(body + b"END %08x\n" % zlib.crc32(body))

    year, months, days, problems = read(paths[0])
    print(f"{paths[0]}: year {year}, {len(days)} days, {len(months)} Islamic months")
    if len(paths) == 2:
        old_year, old_months, old, _ = read(paths[1])
        counts, worst = {}, []
        for key, times in days.items():
            for i, t in enumerate(times):
                change = t - old.get(key, old[2, 28])[i]
                counts[change] = counts.get(change, 0) + 1
                if abs(change) > 2:
                    worst.append(f"{key[1]}/{key[0]} {NAMES[i]}: {change:+d} minutes")
        print(f"Minutes changed since {old_year}:", dict(sorted(counts.items())))
        if worst:
            problems.append("unusually large changes, compare them with the PDF: " + "; ".join(worst[:10]))
        if year == old_year + 1:
            ours, theirs = months[0], old_months[-1]
            if ours[:3] != theirs[:3]:
                print(f"NOTE: {old_year} expected its last Islamic month from {theirs[0]}, now it is {ours[:3]}")

    for p in problems:
        print("PROBLEM:", p)
    print("DO NOT PUBLISH" if problems else "OK")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
