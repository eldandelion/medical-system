#!/usr/bin/env python3
"""Subset material-symbols-outlined.woff2 to the pinned icon manifest.

Prunes OpenType GSUB LigatureSubst subtables BEFORE calling fontTools.subset
so layout closure does not re-include all 3,900+ icons from shared ASCII letters.
Preserves all variable axes (FILL, wght, GRAD, opsz) and ligature features.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont

SCRIPT_DIR = Path(__file__).resolve().parent
MOBILE_DIR = SCRIPT_DIR.parent
SOURCE_WOFF2 = MOBILE_DIR / "node_modules" / "material-symbols" / "material-symbols-outlined.woff2"
MANIFEST_PATH = SCRIPT_DIR / "material-symbols-icons.json"
OUTPUT_WOFF2 = MOBILE_DIR / "src" / "assets" / "fonts" / "material-symbols-outlined.subset.woff2"

MAX_EXPECTED_BYTES = 200 * 1024  # Sanity guard against GSUB closure regression


def iter_ligature_subtables(font: TTFont):
    if "GSUB" not in font:
        return
    gsub = font["GSUB"].table
    for lookup in gsub.LookupList.Lookup:
        for subtable in lookup.SubTable:
            # Handle ExtensionSubst (LookupType 7) wrapping LigatureSubst (LookupType 4)
            target = subtable.ExtSubTable if lookup.LookupType == 7 else subtable
            if getattr(target, "LookupType", None) == 4 and hasattr(target, "ligatures"):
                yield target


def main() -> int:
    if not SOURCE_WOFF2.exists():
        print(f"ERROR: Source font not found: {SOURCE_WOFF2}", file=sys.stderr)
        return 1
    if not MANIFEST_PATH.exists():
        print(f"ERROR: Icon manifest not found: {MANIFEST_PATH}", file=sys.stderr)
        return 1

    allowed_icons = sorted(set(json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))))
    allowed_set = set(allowed_icons)

    font = TTFont(SOURCE_WOFF2)
    cmap = font.getBestCmap()
    if not cmap:
        print("ERROR: Source font has no cmap table", file=sys.stderr)
        return 1

    glyph_to_char = {glyph: chr(cp) for cp, glyph in cmap.items()}

    found_icons: set[str] = set()
    kept_target_glyphs: set[str] = set()

    for subtable in iter_ligature_subtables(font):
        new_ligatures = {}
        for first_glyph, lig_list in subtable.ligatures.items():
            first_char = glyph_to_char.get(first_glyph)
            if first_char is None:
                continue
            kept_for_first = []
            for lig in lig_list:
                comp_chars = [glyph_to_char.get(g) for g in lig.Component]
                if any(c is None for c in comp_chars):
                    continue
                name = first_char + "".join(comp_chars)
                if name in allowed_set:
                    kept_for_first.append(lig)
                    found_icons.add(name)
                    kept_target_glyphs.add(lig.LigGlyph)
            if kept_for_first:
                new_ligatures[first_glyph] = kept_for_first
        subtable.ligatures = new_ligatures

    missing = sorted(allowed_set - found_icons)
    if missing:
        print(f"ERROR: {len(missing)} icon(s) not found in source font:", file=sys.stderr)
        for name in missing:
            print(f"  - {name}", file=sys.stderr)
        return 1

    ascii_chars = {ch for name in allowed_icons for ch in name}
    ascii_codepoints = [ord(ch) for ch in sorted(ascii_chars)]

    options = Options()
    options.layout_features = ["*"]
    options.flavor = "woff2"
    options.desubroutinize = False
    options.drop_tables = []

    subsetter = Subsetter(options=options)
    subsetter.populate(unicodes=ascii_codepoints, glyphs=sorted(kept_target_glyphs))
    subsetter.subset(font)

    OUTPUT_WOFF2.parent.mkdir(parents=True, exist_ok=True)
    font.save(OUTPUT_WOFF2)

    size_bytes = OUTPUT_WOFF2.stat().st_size
    glyph_count = len(font.getGlyphOrder())
    axes = [a.axisTag for a in font["fvar"].axes] if "fvar" in font else []

    print(
        f"Subset complete: {len(found_icons)} icons, {glyph_count} glyphs, "
        f"{size_bytes:,} bytes ({size_bytes / 1024:.1f} KB), axes={axes}"
    )

    if size_bytes > MAX_EXPECTED_BYTES:
        print(
            f"ERROR: Subset size {size_bytes:,} bytes exceeds {MAX_EXPECTED_BYTES:,} byte guard! "
            "GSUB pruning likely regressed.",
            file=sys.stderr,
        )
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
