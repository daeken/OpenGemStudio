"""Compare the library exports from libraries.mjs against local originals.
Requires Pillow for an independent decoder. Only aggregate data is written.
"""
from pathlib import Path
import argparse
import json
import xml.etree.ElementTree as ET
from PIL import Image


def fields(path):
    root = ET.parse(path).getroot()
    if root.tag != 'GemCutStudio_materials':
        raise ValueError('Unexpected materials XML root')
    numbers = ['ri', 'dispersion', 'clarity', 'density']
    return [[e.attrib['name'], e.attrib['color'], *[float(e.attrib[k]) for k in numbers]]
            for e in root.findall('material')]


def compare(source, copies):
    a, b = (fields(folder/'materials.xml') for folder in (source, copies))
    if not a or len(a) != len(b):
        raise ValueError('Missing or unmatched material entries')
    different = sum(x != y for row, copy in zip(a, b) for x, y in zip(row, copy))
    changed, pixels, count, indexed = 0, 0, 0, 0
    for path in sorted((source/'LightingModels').iterdir()):
        if path.suffix.lower() != '.png':
            continue
        with Image.open(path) as original, Image.open(copies/path.name) as copy:
            if original.size != (256, 256) or copy.size != original.size or copy.mode != 'RGB':
                raise ValueError(f'Unexpected image format on {path.name}')
            if (copies/path.name).read_bytes()[24:26] != bytes([8, 2]):
                raise ValueError(f'Expected 8-bit, truecolor PNG for {path.name}')
            indexed += original.mode == 'P'
            a1 = original.convert('RGB').tobytes()
            b1 = copy.tobytes()
            changed += sum(a1[i:i+3] != b1[i:i+3] for i in range(0, len(a1), 3))
            pixels += len(a1)//3
            count += 1
    if not count:
        raise ValueError('No lighting maps')
    return dict(entries=len(a), fields_per_entry=6, different_fields=different, images=count,
                palette_images=indexed, pixels=pixels, different_pixels=changed)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('copies', type=Path)
    opts = parser.parse_args()
    res = compare(opts.source, opts.copies)
    print(json.dumps(res, indent=2))
    if res['different_fields'] or res['different_pixels']:
        raise SystemExit(1)
