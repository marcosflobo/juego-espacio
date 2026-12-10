"""Shared voxel colour palette (sRGB hex). Append new entries at the end only:
voxel models reference colours by index, so reordering breaks existing assets."""

PALETTE = [
    ("skin_light", "F2C9A0"),
    ("skin_medium", "C68E5E"),
    ("skin_dark", "7A4A2C"),
    ("hair_black", "222026"),
    ("hair_brown", "5A3A22"),
    ("hair_red", "A8442A"),
    ("hair_blonde", "E0C068"),
    ("suit_orange", "E8762C"),
    ("suit_teal", "2A9D8F"),
    ("suit_white", "E8ECEF"),
    ("suit_grey", "8A949C"),
    ("suit_dark", "3A4048"),
    ("eye_dark", "1B1B22"),
    ("eye_white", "F5F5F5"),
    ("mouth", "8C3B3B"),
    ("boot", "2E2A28"),
    ("accent_yellow", "F2C230"),
    ("glove", "D9DDE0"),
    # F4-01: wider skin range (six distinct tones with the three above) and suit colours.
    ("skin_fair", "FFE1C9"),
    ("skin_olive", "DCA877"),
    ("skin_brown", "9A5F38"),
    ("skin_deep", "4A2B1A"),
    ("suit_purple", "7B5EA7"),
    ("suit_yellow", "F2B33D"),
    ("suit_red", "C8553D"),
    ("suit_blue", "3A86FF"),
    ("suit_green", "6A994E"),
    ("hair_grey", "9A9A9E"),
]

_INDEX = {name: i for i, (name, _) in enumerate(PALETTE)}


def idx(name):
    """Palette index for a colour name (raises KeyError if unknown)."""
    return _INDEX[name]


def srgb(index):
    """(r, g, b, a) in sRGB 0..1 for a palette index."""
    h = PALETTE[index][1]
    return (int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0, 1.0)
