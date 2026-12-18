"""Writes public/sample-plan.pdf: an invented two-floor community centre, one page per floor."""
from pathlib import Path

W, H = 792, 520

def line(x1, y1, x2, y2, width=7):
    return f"{width} w {x1} {H - y1} m {x2} {H - y2} l S"

def text(x, y, s, size=13):
    return f"BT /F1 {size} Tf {x - len(s) * size * 0.26:.1f} {H - y - size * 0.35:.1f} Td ({s}) Tj ET"

def walls(front_door):
    out = []
    # Outer wall, with the front door on the ground floor.
    out += [line(30, 30, 762, 30), line(762, 30, 762, 490), line(762, 490, 30, 490)]
    out += [line(30, 30, 30, 232), line(30, 278, 30, 490)] if front_door else [line(30, 30, 30, 490)]
    # Corridor walls with doorways.
    for y in (220, 300):
        for a, b in ((30, 130), (168, 372), (410, 612), (650, 762)):
            out.append(line(a, y, b, y))
    out += [line(274, 30, 274, 220), line(518, 30, 518, 220), line(274, 300, 274, 490), line(518, 300, 518, 490)]
    return out

FLOORS = [
    (True, [(152, 120, "Reception"), (396, 120, "Clinic"), (640, 120, "Gym"), (152, 400, "Cafe"), (396, 400, "Restroom"),
            (640, 400, "Workshop"), (396, 260, "Lobby"), (74, 262, "Entrance"), (232, 260, "Stair A"), (706, 260, "Elevator")]),
    (False, [(152, 120, "Library"), (396, 120, "Art Studio"), (640, 120, "Quiet Room"), (152, 400, "Room 201"),
             (396, 400, "Restroom"), (640, 400, "Room 202"), (396, 260, "Upper Hall"), (232, 260, "Stair A"), (706, 260, "Elevator")]),
]

streams = ["\n".join(["0 0 0 RG 0 0 0 rg 2 J"] + walls(door) + [text(*label) for label in labels]) for door, labels in FLOORS]

objects = ["<< /Type /Catalog /Pages 2 0 R >>", None, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
kids = []
for s in streams:
    page = len(objects) + 1
    kids.append(f"{page} 0 R")
    objects.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {W} {H}] /Resources << /Font << /F1 3 0 R >> >> /Contents {page + 1} 0 R >>")
    objects.append(f"<< /Length {len(s)} >>\nstream\n{s}\nendstream")
objects[1] = f"<< /Type /Pages /Kids [{' '.join(kids)}] /Count {len(kids)} >>"

pdf, offsets = "%PDF-1.4\n", []
for i, body in enumerate(objects, 1):
    offsets.append(len(pdf))
    pdf += f"{i} 0 obj\n{body}\nendobj\n"
xref = len(pdf)
pdf += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n" + "".join(f"{o:010d} 00000 n \n" for o in offsets)
pdf += f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n"
Path(__file__).parent.parent.joinpath("public", "sample-plan.pdf").write_bytes(pdf.encode("latin-1"))
