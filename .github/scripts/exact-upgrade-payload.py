#!/usr/bin/env python3
"""Compact byte-exact APK transforms for a one-time encrypted CI transfer."""
from __future__ import annotations

import argparse
import base64
import hashlib
import io
import json
import struct
import zlib
from pathlib import Path
from zipfile import ZipFile


def sha(data):
    return hashlib.sha256(data).hexdigest()


def spans(raw):
    """Locate compressed bytes, not the decompressed ZIP contents."""
    with ZipFile(io.BytesIO(raw)) as archive:
        result = {}
        for entry in archive.infolist():
            offset = entry.header_offset
            if raw[offset:offset + 4] != b'PK\x03\x04' or entry.filename in result:
                raise ValueError('Invalid or ambiguous local ZIP header')
            name, extra = struct.unpack_from('<HH', raw, offset + 26)
            start = offset + 30 + name + extra
            stop = start + entry.compress_size
            if stop > archive.start_dir:
                raise ValueError('ZIP member extends beyond data')
            result[entry.filename] = (start, stop)
        return result


def pack(unsigned, signed):
    before = spans(unsigned)
    after = sorted(spans(signed).items(), key=lambda item: item[1])
    chunks = []
    pos = 0
    for name, (start, stop) in after:
        old = before.get(name)
        if old is None or stop <= start or unsigned[slice(*old)] != signed[start:stop]:
            continue
        if start < pos:
            raise ValueError('Overlapping ZIP members')
        if start > pos:
            chunks.append(base64.b64encode(signed[pos:start]).decode('ascii'))
        chunks.append(list(old))
        pos = stop
    if pos < len(signed):
        chunks.append(base64.b64encode(signed[pos:]).decode('ascii'))
    return {'source': sha(unsigned), 'output': sha(signed), 'size': len(signed), 'chunks': chunks}


def unpack(unsigned, recipe):
    if sha(unsigned) != recipe['source'] or not 1 <= recipe['size'] <= 64 * 1024**2:
        raise ValueError('Unexpected unsigned APK or target size')
    output = bytearray()
    for chunk in recipe['chunks']:
        if isinstance(chunk, str):
            output.extend(base64.b64decode(chunk, validate=True))
        else:
            start, stop = chunk
            if not (0 <= start < stop <= len(unsigned)):
                raise ValueError('Invalid unsigned byte range')
            output.extend(unsigned[start:stop])
        if len(output) > recipe['size']:
            raise ValueError('Recipe produced too many bytes')
    if len(output) != recipe['size'] or sha(output) != recipe['output']:
        raise ValueError('Reconstructed APK does not match the signed digest')
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=['pack', 'unpack'])
    parser.add_argument('payload', type=Path)
    parser.add_argument('old_unsigned', type=Path)
    parser.add_argument('old_signed', type=Path)
    parser.add_argument('new_unsigned', type=Path)
    parser.add_argument('new_signed', type=Path)
    args = parser.parse_args()
    pairs = ((args.old_unsigned, args.old_signed), (args.new_unsigned, args.new_signed))
    if args.mode == 'pack':
        recipes = [pack(source.read_bytes(), target.read_bytes()) for source, target in pairs]
        args.payload.write_bytes(zlib.compress(json.dumps(recipes, separators=(',', ':')).encode(), 9))
    else:
        stream = zlib.decompressobj()
        plaintext = stream.decompress(args.payload.read_bytes(), 2 * 1024**2)
        if not stream.eof or stream.unused_data:
            raise ValueError('Invalid or oversized APK transform')
        recipes = json.loads(plaintext)
        if not isinstance(recipes, list) or len(recipes) != len(pairs):
            raise ValueError('Expected exactly two APK transforms')
        for (source, target), recipe in zip(pairs, recipes):
            target.write_bytes(unpack(source.read_bytes(), recipe))


if __name__ == '__main__':
    main()
