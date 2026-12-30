"""Independent structure checks for the paper. Uses only the Python standard library.
No application is launched. No file from a ZIP is extracted or executed.
"""
import argparse
import collections
from datetime import datetime
import hashlib
import json
import math
from pathlib import Path
import re
import struct
from urllib.request import urlopen
import xml.etree.ElementTree as ET
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parent
MANIFEST = json.loads((ROOT / "samples.json").read_text(encoding="utf-8"))


def check(condition, detail):
    if not condition:
        raise ValueError(detail)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def sample(item, folder, fetch):
    path = folder / Path(item["path"]).name
    if fetch and not path.exists():
        url = f'https://raw.githubusercontent.com/{item["repo"]}/{item["sha"]}/{item["path"]}'
        check(item["url"] == url, "Unexpected fixture URL")
        with urlopen(url, timeout=30) as stream:
            body = stream.read(8_000_001)
        check(digest(body) == item["sha256"], f"Unexpected fixture content at {url}")
        folder.mkdir(exist_ok=True, parents=True)
        with path.open("xb") as out:
            out.write(body)
    body = path.read_bytes()
    check(digest(body) == item["sha256"], f"Checksum differs for {path.name}")
    return path.name, body


def dot(a, b):
    return sum(x*y for x, y in zip(a, b))


def cross(a, b):
    return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0])


def gem(data, records=None):
    """Sequential scan for the single-body files measured in this study."""
    cursor = 0

    def take(pattern):
        nonlocal cursor
        fields = struct.unpack_from("<"+pattern, data, cursor)
        cursor += struct.calcsize("<"+pattern)
        return fields

    def short_text():
        count, = take("B")
        return take(f"{count}s")[0].decode("cp1252")

    tiers = set()
    sides = []
    errors = []
    labels = 0
    while True:
        x, = take("d")
        if x == -99999:
            break
        y, z, tier = take("ddi")
        p = (x, y, z)
        tiers.add(tier)
        if "\t" in short_text():
            labels += 1
        v = []
        while True:
            tag, = take("i")
            if tag == 0:
                break
            check(tag == 1, f"Unexpected vertex flag at {cursor-4}")
            point = take("ddd")
            errors.append(abs(dot(p, point)-1))
            v.append(point)
        check(len(v) >= 3, "Degenerate loop")
        if records is not None:
            records.append((p, v))
        sides.append(sum(dot(p, cross(a, b)) for a, b in zip(v, v[1:]+v[:1])))
    marker = cursor-8
    order, mirror, gear, ri, unknown, reference = take("iiidid")
    for _ in range(8):
        short_text()
    check(cursor == len(data), "This survey expects no companion after the eighth text field.")
    return dict(bytes=len(data), facets=len(sides), vertices=len(errors), tiers=len(tiers),
                outward=sum(v > 0 for v in sides), tabs=labels, max_residual=max(errors),
                marker=marker, order=order, mirror=mirror, gear=gear, ri=ri,
                unknown=unknown, reference=reference)


def gcs(data):
    try:
        document = ET.fromstring(data.decode("utf-8-sig"))
    except UnicodeDecodeError:
        document = ET.fromstring(data.decode("cp1252"))
    groups = collections.Counter()
    depths, normals, alternate, polar = [], [], [], []
    tests = 0
    inconsistent = collections.Counter()
    for tier in document.findall("tier"):
        a = float(tier.get("angle"))
        d = float(tier.get("depth"))
        for face in tier.findall("facet"):
            n = [float(face.get("n"+k)) for k in "xyz"]
            for p in face.findall("vertex"):
                depths.append(abs(dot(n, [float(p.get(k)) for k in "xyz"])-d))
            polar.append(abs(math.degrees(math.atan2(math.hypot(*n[:2]), n[2]))-a))
            if math.hypot(*n[:2]) < 1e-8:
                groups["horizontal"] += 1
                continue
            key = "girdle" if abs(a-90) < 1e-8 else "pavilion" if a > 90 else "crown"
            groups[key] += 1
            sign = 1 if key == "crown" else -1
            stored = float(face.get("index_angle"))
            theta = math.degrees(math.atan2(n[0], -n[1]))
            normals.append(abs(math.remainder(stored - sign*theta, 360)))
            alternate.append(abs(math.remainder(stored + sign*theta, 360)))
            if normals[-1] > 1e-5:
                inconsistent[key] += 1
            tests += int(alternate[-1] > 1e-5)
    return dict(facets=sum(groups.values()), vertices=len(depths), groups=dict(groups),
                max_depth_error=max(depths), max_azimuth_deg=max(normals),
                max_polar_deg=max(polar), rejects_reversed=tests, inconsistent=dict(inconsistent))


def dos_stamp(word):
    """Plausibility only. No inference about local time, timezone or provenance."""
    try:
        datetime(1980 + (word >> 25), word >> 21 & 15, word >> 16 & 31,
                 word >> 11 & 31, word >> 5 & 63, (word & 31)*2)
        return True
    except ValueError:
        return False


def store(data):
    magic, kind, pos, n = struct.unpack_from("<IHIH", data)
    check(magic == 0x01234567 and kind == 1001, "Unexpected store version")
    check(data[:12] == data[pos:pos+12], "Mismatched header copy")
    cursor = pos + 12
    end = 12
    for _ in range(n):
        offset, length, stamp, flags, size = struct.unpack_from("<IIIIH", data, cursor)
        cursor += 18
        name = data[cursor:cursor+size].decode("cp1252")
        cursor += size
        check(offset == end and length <= pos-offset and flags == 0, "Unexplained store span or flag")
        end = offset + length
        yield name, data[offset:end], stamp
    check(cursor == len(data) and end == pos, "Unexplained trailing bytes")


def mean(points):
    return tuple(sum(axis)/len(points) for axis in zip(*points))


def audit_thumb(data, stats):
    """Try a single grammar on each payload. Also test the orientation-bit hypothesis."""
    count, size = struct.unpack_from("<HH", data)
    points = list(struct.iter_unpack("<bbb", data[4:4+3*size]))
    check(len(points) == size and points[0] == (0, 0, 0), "No reserved origin")
    center = mean(points[1:])
    stats["points"] += size-1
    stats["slots"] += count
    coords = [c for point in points[1:] for c in point]
    stats["min"] = min(stats["min"], min(coords))
    stats["max"] = max(stats["max"], max(coords))
    pos = 4+3*size
    masks = data[pos:pos+count]
    check(len(masks) == count and max(masks) < 8, "Bad face codes")
    pos += count
    used, extended = set(), 0
    for mask in masks:
        ids = []
        while True:
            index = data[pos]
            pos += 1
            if index == 255:
                index, = struct.unpack_from("<H", data, pos)
                pos += 2
                extended += 1
                check(index >= 255, "Extended encoding of a short index")
            check(index < size, "Out-of-range vertex")
            if ids and index == ids[0]:
                break
            ids.append(index)
        if ids == [0]:
            stats["empty"] += 1
            continue
        check(0 not in ids and len(ids) == len(set(ids)) and len(ids) >= 3, "Unexpected loop")
        stats["polygons"] += 1
        stats["longest"] = max(stats["longest"], len(ids))
        stats["shortest"] = min(stats.get("shortest", len(ids)), len(ids))
        used.update(ids)
        polygon = [points[i] for i in ids]
        pairs = zip(polygon, polygon[1:]+polygon[:1])
        area = [sum(axis) for axis in zip(*(cross(a, b) for a, b in pairs))]
        length = math.hypot(*area)
        side = dot(area, [x-y for x, y in zip(mean(polygon), center)])
        if side == 0:
            stats["indeterminate"] += 1
            continue
        if side < 0:
            area = [-v for v in area]
        stats["inward" if side < 0 else "outward"] += 1
        for i, component in enumerate(area):
            if abs(component) > 0.1*length and length > 100:
                stats["trials"][i] += 1
                stats["matches"][i] += (component < 0) == bool(mask & (1 << i))
    check(used == set(range(1, size)), "Unreferenced point")
    check(data[pos:] == b"\xff", "Unexpected final byte or total length")
    stats["wide"] += extended
    stats["small"] += extended == 0
    stats["thumbs"] += 1


def audit_wmf(data, stats, opcodes):
    """Count selected styles directly from MS-WMF records without rendering the pictures."""
    placed = data.startswith(bytes.fromhex("d7cdc69a"))
    if placed:
        checksum = 0
        for word in struct.unpack_from("<11H", data):
            checksum ^= word
        check(checksum == 0, "Bad placeable checksum")
    pos = 22 if placed else 0
    kind, header, version, words = struct.unpack_from("<HHHI", data, pos)
    check((kind, header, version) == (1, 9, 0x300), "Unexpected WMF header")
    check(pos+words*2 == len(data), "Incorrect WMF length")
    capacity, = struct.unpack_from("<H", data, pos+10)
    check(0 < capacity <= 1024, "Unexpected WMF object count")
    objects, selected = {}, {}
    pos += 2*header
    while True:
        n, op = struct.unpack_from("<IH", data, pos)
        arg = data[pos+6:pos+n*2]
        pos += n*2
        check(n >= 3 and pos <= len(data), "Bad WMF span")
        opcodes[f"{op:04X}"] += 1
        stats["records"] += 1
        pen, brush, font = 0x02FA, 0x02FC, 0x02FB
        if op in (pen, brush, font):
            slots = set(range(capacity)) - objects.keys()
            check(slots, "Object table is full")
            objects[min(slots)] = (op, arg)
        elif op in (0x012D, 0x01F0):
            index, = struct.unpack("<H", arg)
            kind, value = objects[index]
            if op == 0x012D:
                selected[kind] = index
            else:
                check(selected.get(kind) != index, "Deletion of active resource")
                del objects[index]
        elif op in (0x0324, 0x0325, 0x0538):
            style, = struct.unpack_from("<H", objects[selected[pen]][1])
            check(style in (0, 5), "Unexpected pen style")
            stats["stroked"] += style == 0
            if op != 0x0325:
                style, = struct.unpack_from("<H", objects[selected[brush]][1])
                check(style in (0, 1), "Unexpected brush style")
                stats["filled"] += style == 0
        elif op == 0x0521:
            check(selected.get(font) in objects, "Missing font selection")
            stats["labels"] += 1
        if op == 0:
            check(n == 3 and pos == len(data), "Unexpected end of WMF")
            break
    stats["wmf"] += 1
    stats["placed"] += placed


def collection(path):
    check(digest(path.read_bytes()) == MANIFEST["collection"]["sha256"], "This is a different ZIP.")
    summary, names, payloads, versions = {}, [], [], collections.Counter()
    thumbs = collections.Counter(trials=[0, 0, 0], matches=[0, 0, 0])
    figures, opcodes = collections.Counter(), collections.Counter()
    picture_names, picture_hashes = collections.defaultdict(set), collections.defaultdict(set)
    with ZipFile(path) as archive:
        table = archive.read("Datavue/DLIST.DBF")
        n, start, size = struct.unpack_from("<IHH", table, 4)
        fields = {}
        for pos in range(32, start-1, 32):
            check(table[pos+11] == ord("C"), "Expected text column")
            fields[table[pos:pos+11].split(b"\0")[0].decode()] = table[pos+16]
        check(sum(fields.values())+1 == size and table[start-1] == 13, "Bad dBASE record size")
        rows = [table[i:i+size] for i in range(start, start+size*n, size) if table[i] != 42]
        for file in sorted(archive.namelist()):
            if not re.fullmatch(r"Datavue/G[A-Z0-9]+\.STO", file):
                continue
            data = archive.read(file)
            entries = list(store(data))
            name = Path(file).name
            summary[name] = dict(records=len(entries), bytes=len(data), directory=struct.unpack_from("<I", data, 6)[0],
                                 valid_dos=sum(dos_stamp(stamp) for _, _, stamp in entries))
            for key, cut, _ in entries:
                kind = key.upper().split(".")[-1]
                if kind in ("WMF", "THB"):
                    picture_names[kind].add(key)
                    picture_hashes[kind].add(digest(cut))
                    if kind == "WMF":
                        audit_wmf(cut, figures, opcodes)
                    else:
                        audit_thumb(cut, thumbs)
                    continue
                check(kind == "ASC", "Unclassified archive member")
                names.append(key)
                payloads.append(digest(cut))
                version = re.search(rb"GemCad\s+([0-9.]+)", cut[:45], re.I)
                versions[version.group(1).decode() if version else "no banner"] += 1
    for kind, counters in (("THB", thumbs), ("WMF", figures)):
        counters["names"] = len(picture_names[kind])
        counters["contents"] = len(picture_hashes[kind])
    have = set(names)
    unmatched, aliased, direct = [], 0, 0
    for row in rows:
        code = row[1:9].strip().decode().upper()
        target = "PC" + code.replace(".", "") + ".ASC"
        picture = row[135:147].strip().decode().upper()
        alt = "PC"+picture[2:].split(".")[0]+("W" if picture.startswith("GX") else "")+".ASC"
        if target in have:
            direct += 1
        elif alt in have:
            aliased += 1
        else:
            unmatched.append(code)
    return dict(header=start, row_size=size, rows=n, live=len(rows), fields=fields,
                outlines=len({row[1:3] for row in rows}), direct=direct, by_image=aliased,
                unmatched=unmatched, stores=summary, schedules=len(names),
                thumbnails=dict(thumbs), figures=dict(figures), opcodes=dict(opcodes),
                distinct_names=len(have), distinct_contents=len(set(payloads)), versions=dict(versions))


def desktop(folder):
    """Match the native and binary exports in a single, common coordinate system."""
    xml = (folder/"StudioRef.gcs").read_bytes()
    binary = (folder/"StudioRef.gem").read_bytes()
    records = []
    stats = gem(binary, records)
    planes = []

    def reflect(node, prefix=""):
        x, y, z = (float(node.get(prefix+axis)) for axis in "xyz")
        return x, -y, z

    for tier in ET.fromstring(xml).findall("tier"):
        d = float(tier.get("depth"))
        for face in tier.findall("facet"):
            p = tuple(a/d for a in reflect(face, "n"))
            planes.append((p, [reflect(v) for v in face.findall("vertex")]))
    check(len(planes) == len(records), "The two saves have different numbers of faces")
    residuals = [abs(dot(p, v) - 0.81) for p, loop in records for v in loop]
    # Are both sets of coordinates 0.9 times those derived from the XML?
    def error(x, y):
        return math.dist(x, tuple(0.9*a for a in y))

    plane_errors, point_errors = [], []
    for p, vs in records:
        pair = min(planes, key=lambda e: error(p, e[0]))
        planes.remove(pair)
        q, ws = pair
        check(len(vs) == len(ws), "Mismatched loops")
        plane_errors.append(error(p, q))
        for v in vs:
            w = min(ws, key=lambda x: error(v, x))
            ws.remove(w)
            point_errors.append(error(v, w))
    return dict(gem=stats, gcs=gcs(xml), max_081_error=max(residuals),
                plane_fit=max(plane_errors), vertex_fit=max(point_errors))


def inspect_surface(folder):
    """A second path through just the three plain text files in the reference trial."""
    xml = ET.parse(folder/"StudioRef.gcs")
    known = {tuple(float(v.get(k)) for k in "xyz") for v in xml.findall(".//vertex")}
    obj, faces, triples = [], [], []
    for line in (folder/"StudioRef.obj").read_text().splitlines():
        if line.startswith("v "):
            obj.append(tuple(map(float, line.split()[1:])))
        if line.startswith("f "):
            faces.append(tuple(obj[int(i)-1] for i in line.split()[1:]))
    for line in (folder/"StudioRef.stl").read_text().splitlines():
        if line.strip().startswith("vertex "):
            triples.append(tuple(map(float, line.split()[1:])))
    stl = [tuple(triples[i:i+3]) for i in range(0, len(triples), 3)]
    dxf = []
    lines = (folder/"StudioRef.dxf").read_text().splitlines()
    groups = [(int(code), value.strip()) for code, value in zip(lines[::2], lines[1::2], strict=True)]
    for i, group in enumerate(groups):
        if group == (0, "3DFACE"):
            fields = {}
            for code, value in groups[i+1:]:
                if not code:
                    break
                fields[code] = value
            corners = [tuple(float(fields[axis+j]) for axis in (10, 20, 30)) for j in range(4)]
            check(corners[2] == corners[3], "Unexpected DXF quadrilateral")
            dxf.append(tuple(corners[:3]))

    def nearest(a, b):
        return max(min(math.dist(p, q) for q in b) for p in a)

    results = {}
    for kind, triangles in (("obj", faces), ("stl", stl), ("dxf", dxf)):
        points = {v for tri in triangles for v in tri}
        edges = collections.Counter()
        for tri in triangles:
            check(len(tri) == len(set(tri)) == 3, "Expected three distinct vertices")
            for a, b in zip(tri, tri[1:]+tri[:1]):
                edges[tuple(sorted([a, b]))] += 1
        check(set(edges.values()) == {2}, "Bad triangle edge count")
        check(len(points)-len(edges)+len(triangles) == 2, "Unexpected Euler characteristic")
        results[kind] = dict(points=len(points), edges=len(edges), triangles=len(triangles),
                             raw_error=max(nearest(known, points), nearest(points, known)))
    return results


def illustration(folder, output):
    """Face-up illustration of our own test pear. Exclude desktop and external data."""
    root = ET.parse(folder/"Arrow.gcs").getroot()
    faces = []
    for tier in root.findall("tier"):
        for f in tier.findall("facet"):
            if float(f.get("nz")) <= 1e-5:
                continue
            faces.append([[round(float(v.get(axis)), 6) for axis in "xy"] for v in f.findall("vertex")])
    check(len(faces) == 31, "Unexpected number of crown facets")
    output.write_text(json.dumps(faces, separators=(",", ":"))+"\n", encoding="utf-8")


def check_outline(readings):
    # Transcribed from DataVue view, GCS 1.1.0. Only displayed precision is known.
    observations = [(1.433, 41), (1.379, 47), (1.146, 63), (1.388, 37),
                    (1.516, 29), (1.784, 47), (1.784, 47), (1.540, 48),
                    (1.672, 47), (1.027, 36), (1.605, 47)]
    compared = []
    for i, (ratio, count) in enumerate(observations, 2):
        row = readings[f"PC43{i:03d}.ASC"]
        compared.append(dict(code=f"43.{i:03d}", gcs_ratio=ratio, gcs_count=count,
                             long_short=max(row['ratio'],1/row['ratio']), **row))
    return compared


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("folder", type=Path, help="private folder with the 17 sample files")
    ap.add_argument("--fetch", action="store_true", help="get missing samples at pinned public repository revisions")
    ap.add_argument("--datavue", type=Path, help="optional local DataVue ZIP from the study")
    ap.add_argument("--illustration", type=Path, help="save drawing coordinates for the original test pear")
    ap.add_argument("--desktop", type=Path, help="optional folder with the StudioRef exports")
    ap.add_argument("--sample-results", type=Path, help="optional OGS_SAMPLE_REPORT JSON")
    ap.add_argument("--note-control", type=Path, help="ASC adapter comparison from compare-notes.mjs")
    ap.add_argument("--collection-results", type=Path, help="optional OGS_DV_REPORT JSON")
    ap.add_argument("--surface-results", type=Path, help="optional OGS_SURFACE_REPORT JSON")
    ap.add_argument("--drawing-results", type=Path, help="optional OGS_DRAWINGS_REPORT JSON")
    ap.add_argument("--library-results", type=Path, help="optional libraries.py aggregate")
    args = ap.parse_args()
    result = {"gem": {}, "gcs": {}}
    for item in MANIFEST["samples"]:
        name, data = sample(item, args.folder, args.fetch)
        ext = name.split(".")[-1]
        if ext == "gem":
            result["gem"][name] = gem(data)
        if ext == "gcs":
            result["gcs"][name] = gcs(data)
    if args.datavue:
        result["datavue"] = collection(args.datavue)
    if args.desktop:
        result["desktop"] = desktop(args.desktop)
        if all((args.desktop/("StudioRef."+s)).exists() for s in ("obj", "stl", "dxf")):
            result["surfaces"] = inspect_surface(args.desktop)
        if args.illustration:
            illustration(args.desktop, args.illustration)
    if args.sample_results:
        cases = json.loads(args.sample_results.read_text(encoding="utf-8"))
        check(set(cases["files"]) == {Path(x["path"]).name for x in MANIFEST["samples"]}, "Sample list differs")
        result["samples"] = cases
        for name, model in result.get("surfaces", {}).items():
            if name in cases["desktop"]:
                browser = cases["desktop"][name]
                check(model["points"] == browser["points"] and model["triangles"] == browser["polygons"],
                      "Inconsistent mesh counts")
    if args.collection_results:
        tested = json.loads(args.collection_results.read_text(encoding="utf-8"))
        check(not tested["problems"], "Review failures before reporting results")
        result["reconstructed"] = tested["report"]
        if "outline43" in tested:
            result["comparison43"] = check_outline(tested["outline43"])
        messages = tested["review"]
        def count_warning(part):
            return sum(len(v) for k, v in messages.items() if part in k)

        result["warnings"] = dict(assumed_ri=count_warning("Preview RI"),
                                  text=count_warning("free text"),
                                  wrapped=count_warning("wrapped tier note"),
                                  padding=count_warning("NUL padding"))
        check(len({name for group in messages.values() for name in group}) == tested["report"]["warnings"],
              "Check the number of distinct inputs with diagnostics")
    if args.note_control:
        control = json.loads(args.note_control.read_text(encoding="utf-8"))
        if args.datavue:
            check(control["schedules"] == result["datavue"]["schedules"], "Incomplete note comparison")
        if args.collection_results:
            w = result["warnings"]
            check(control["restored"] == w["wrapped"], "Unexpected number of restored notes")
            check(control["diagnostics"] == w["wrapped"] + w["padding"], "Check changed warnings")
        check(control["after"] == digest((ROOT.parent/"src/optics/bindings/pleochroma_bg.wasm").read_bytes()),
              "Note control uses a different adapter")
        result["note_control"] = control
    if args.surface_results:
        tested = json.loads(args.surface_results.read_text(encoding="utf-8"))
        check(set(tested["summary"]) == {"obj", "stl", "dxf"}, "Missing surface format")
        for run in tested["summary"].values():
            check(run["ok"]+run["exceptions"] == tested["files"], "Incomplete surface results")
            check(run["faceMatches"] <= run["ok"], "Impossible surface counts")
        if args.datavue:
            check(tested["files"] == result["datavue"]["schedules"], "Model sample size differs")
        result["surface_returns"] = tested["summary"]
        result["surface_issues"] = {issue: len(cases) for issue, cases in tested["problems"].items()}
    if args.drawing_results:
        tested = json.loads(args.drawing_results.read_text(encoding="utf-8"))
        check(not tested["failures"], "Review drawing failures before reporting results")
        report = tested["report"]
        if args.datavue:
            for field in ("stroked", "filled", "labels"):
                check(field in report, f"Missing drawing count for {field}")
            check(report["skippedRecords"] == 0, "Review unhandled drawing records")
            for group in ("thumbnails", "figures"):
                for key, n in result["datavue"][group].items():
                    if key in report:
                        check(n == report[key], f"Inconsistent count for {key}")
        result["drawings"] = report
    if args.library_results:
        result["libraries"] = json.loads(args.library_results.read_text(encoding="utf-8"))
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
