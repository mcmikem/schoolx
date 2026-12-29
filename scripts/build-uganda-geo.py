#!/usr/bin/env python3
"""Split the national administrative-unit list into one small file per district.

Source: github.com/buyonjederrick/Uganda.AdministrativeUnits (MIT), taken from
the Electoral Commission register of July 2022.
Usage: build-uganda-geo.py <uganda-administrative-units-2022-07.json.gz>
"""
import gzip, json, pathlib, re, sys

SMALL = {"TC": "TC", "II": "II", "III": "III", "IV": "IV", "VI": "VI", "LC": "LC"}


def title(name):
    name = " ".join(name.split())
    return re.sub(r"[A-Za-z]+('[A-Za-z]+)?", lambda m: SMALL.get(m.group(0).upper(), m.group(0).capitalize()), name)


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


source = json.load(gzip.open(sys.argv[1]))
out = pathlib.Path(__file__).resolve().parent.parent / "public" / "geo" / "ug"
out.mkdir(parents=True, exist_ok=True)
districts, counts = [], [0, 0, 0]
for district in source["districts"]:
    tree = {}
    for county in district["constituencies"]:
        for sub in county["subcounties"]:
            parishes = tree.setdefault(title(sub["name"]), {})
            for parish in sub["parishes"]:
                villages = parishes.setdefault(title(parish["name"]), set())
                villages.update(title(v["name"]) for v in parish["villages"])
    tree = {s: {p: sorted(v) for p, v in sorted(ps.items())} for s, ps in sorted(tree.items())}
    name = title(district["name"])
    districts.append(name)
    counts[0] += len(tree)
    counts[1] += sum(len(p) for p in tree.values())
    counts[2] += sum(len(v) for p in tree.values() for v in p.values())
    (out / f"{slug(name)}.json").write_text(json.dumps(tree, separators=(",", ":")))
(out / "districts.json").write_text(json.dumps(sorted(districts), separators=(",", ":")))
print(len(districts), "districts", counts[0], "subcounties", counts[1], "parishes", counts[2], "villages")
