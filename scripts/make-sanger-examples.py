"""Writes the simulated example for 11.1 Sanger Sequence Verifier (tools/sanger-verify/examples/).

Reference: examples/pUC19-GFP.gb, a GFP CDS cloned into pUC19 (GenBank L09137) at BamHI, renumbered so the
GFP starts at base 61 (assembled once with Biopython; the GFP CDS is the one in the EcoFlex MoClo part
pBP-eGFP). The .ab1 files below are simulated, not real sequencing runs: four "clones", each read from
M13 fwd and M13 rev, built so the page shows every verdict:

  C1  both reads match; one low-quality miscall in the forward read that the reverse read overrules  -> PASS
  C2  T>C in both reads at the chromophore tyrosine codon (missense)                                  -> FAIL
  C3  a strong second peak at one position in both reads (mixed colony)                               -> REVIEW
  C4  the forward read failed; the reverse read fades early, so the GFP start is not covered          -> REVIEW

The M13 rev reads run through base 1 of the circular reference. Peaks are Gaussians on four channels,
qualities follow a typical 3730 profile. Writes ABIF (.ab1) files Biopython and the page both read.

Run from the repo root:  python3 scripts/make-sanger-examples.py      (needs biopython)
"""
import math, os, random, struct
from Bio import SeqIO

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EX = os.path.join(ROOT, "tools", "sanger-verify", "examples")
ref = SeqIO.read(os.path.join(EX, "pUC19-GFP.gb"), "genbank")
REF = str(ref.seq).upper()
L = len(REF)
COMP = {"A": "T", "C": "G", "G": "C", "T": "A", "N": "N"}
feat = {f.qualifiers["label"][0]: f for f in ref.features}
gfp0 = int(feat["GFP"].location.start)
F_START = int(feat["M13 fwd"].location.end)          # first base after the forward primer
R_START = int(feat["M13 rev"].location.start) - 1    # first template base read by M13 rev (on the minus strand)
prot = str(ref.seq[gfp0:gfp0 + 717].translate())
Y_CODON = prot.index("GYG") + 1                      # 0-based codon of the chromophore tyrosine
MUT_POS = gfp0 + 3 * Y_CODON                         # first base of that codon: TAC -> CAC (Tyr -> His)
assert REF[MUT_POS] == "T"
MIX_POS = gfp0 + 300                                 # mixed peak
NOISE_POS = gfp0 + 340                               # low-quality miscall in C1 forward


def ref_at(p):
    return REF[p % L]


def template(kind, n, start, subs):
    """bases read by a primer: forward = reference from start; reverse = complement walking down."""
    out, pos = [], []
    for i in range(n):
        p = (start + i) % L if kind == "F" else (start - i) % L
        b = subs.get(p, ref_at(p))
        out.append(b if kind == "F" else COMP[b])
        pos.append(p)
    return out, pos


def qual_profile(rng, n, good_end):
    q = []
    for i in range(n):
        if i < 10:
            v = rng.randint(4, 12)
        elif i < 28:
            v = 12 + (i - 10) * 2 + rng.randint(-2, 3)
        elif i < good_end:
            v = rng.randint(42, 59) if rng.random() > 0.04 else rng.randint(28, 40)
        else:
            v = max(3, int(45 - (i - good_end) * 0.4) + rng.randint(-5, 3))
        q.append(max(2, min(60, v)))
    return q


def make_read(rng, name, kind, n, good_end, subs=None, mix=None, noise=None, fail=False):
    subs = subs or {}
    tpl, pos = template(kind, n, F_START if kind == "F" else R_START, subs)
    q = [rng.randint(2, 9) for _ in range(n)] if fail else qual_profile(rng, n, good_end)
    calls, sec = [], []
    for i in range(n):
        b = tpl[i]
        s = {}
        err = 10 ** (-q[i] / 10)
        if fail:
            b = "N" if rng.random() < 0.4 else rng.choice("ACGT")
        elif q[i] < 15 and rng.random() < err * 3:
            b = rng.choice([c for c in "ACGTN" if c != b])
        if mix and pos[i] == mix[0]:
            other = mix[1] if kind == "F" else COMP[mix[1]]
            s[other] = 0.7
            q[i] = 22
        if noise and kind == "F" and pos[i] == noise[0]:
            true = b
            b = noise[1]
            s[true] = 0.55
            q[i] = 9
        calls.append(b)
        sec.append(s)
    # traces
    spacing = 11.5
    total = int(30 + n * spacing + 40)
    ch = {c: [0.0] * total for c in "ACGT"}
    ploc = []
    x = 24.0
    for i in range(n):
        x += spacing + rng.uniform(-1.2, 1.2)
        p = int(round(x))
        ploc.append(p)
        if fail:
            h = rng.uniform(40, 120)
        else:
            fade = 1.0 if i < good_end else max(0.08, 1 - (i - good_end) / 160)
            h = rng.uniform(550, 1400) * fade * (0.6 if i < 15 else 1)
        sig = 2.5 + 1.6 * i / n
        peaks = {}
        main = calls[i] if calls[i] in "ACGT" else rng.choice("ACGT")
        peaks[main] = h
        low = q[i] < 20 or fail
        for c in "ACGT":
            if c != main:
                peaks[c] = h * (rng.uniform(0.15, 0.5) if low else rng.uniform(0.0, 0.06))
        for c, frac in sec[i].items():
            peaks[c] = h * frac
        for c, a in peaks.items():
            for t in range(max(0, p - 12), min(total, p + 13)):
                ch[c][t] += a * math.exp(-0.5 * ((t - p) / sig) ** 2)
    for c in "ACGT":
        ch[c] = [max(0, min(32000, int(v + rng.uniform(0, 12)))) for v in ch[c]]
    return {"name": name, "seq": "".join(calls), "qual": q, "ploc": ploc, "trace": ch}


def abif(read):
    order = "GATC"
    entries = []

    def add(tag, num, etype, esize, data, nelem=None):
        entries.append((tag, num, etype, esize, nelem if nelem is not None else len(data) // esize, data))

    add("PBAS", 1, 2, 1, read["seq"].encode())
    add("PBAS", 2, 2, 1, read["seq"].encode())
    add("PCON", 1, 2, 1, bytes(read["qual"]))
    add("PCON", 2, 2, 1, bytes(read["qual"]))
    pl = struct.pack(">%dh" % len(read["ploc"]), *read["ploc"])
    add("PLOC", 1, 4, 2, pl)
    add("PLOC", 2, 4, 2, pl)
    for k, c in enumerate(order):
        d = struct.pack(">%dh" % len(read["trace"][c]), *read["trace"][c])
        add("DATA", 9 + k, 4, 2, d)
    add("FWO_", 1, 2, 1, order.encode())
    nm = read["name"].encode()
    add("SMPL", 1, 18, 1, bytes([len(nm)]) + nm)
    add("MODL", 1, 2, 1, b"3730")
    add("SVER", 1, 18, 1, bytes([28]) + b"labmate.tools simulated read")

    body = bytearray(b"\0" * 128)
    dirents = []
    for tag, num, etype, esize, nelem, data in entries:
        if len(data) <= 4:
            off = int.from_bytes((data + b"\0" * 4)[:4], "big")
        else:
            off = len(body)
            body += data
        dirents.append(struct.pack(">4siHHiii", tag.encode(), num, etype, esize, nelem, len(data), off) + b"\0\0\0\0")
    dir_off = len(body)
    for d in dirents:
        body += d
    head = struct.pack(">4sH4siHHiii", b"ABIF", 101, b"tdir", 1, 1023, 28, len(dirents), len(dirents) * 28, dir_off) + b"\0\0\0\0"
    body[0:len(head)] = head
    return bytes(body)


rng = random.Random(1105)
reads = [
    make_read(rng, "C1_M13F", "F", 880, 760, noise=(NOISE_POS, "A" if ref_at(NOISE_POS) != "A" else "G")),
    make_read(rng, "C1_M13R", "R", 900, 800),
    make_read(rng, "C2_M13F", "F", 870, 750, subs={MUT_POS: "C"}),
    make_read(rng, "C2_M13R", "R", 890, 790, subs={MUT_POS: "C"}),
    make_read(rng, "C3_M13F", "F", 860, 760, mix=(MIX_POS, {"A": "G", "G": "A", "C": "T", "T": "C"}[ref_at(MIX_POS)])),
    make_read(rng, "C3_M13R", "R", 880, 780, mix=(MIX_POS, {"A": "G", "G": "A", "C": "T", "T": "C"}[ref_at(MIX_POS)])),
    make_read(rng, "C4_M13F", "F", 120, 0, fail=True),
    make_read(rng, "C4_M13R", "R", 640, 500),
]
for r in reads:
    path = os.path.join(EX, r["name"] + ".ab1")
    with open(path, "wb") as fh:
        fh.write(abif(r))
    back = SeqIO.read(path, "abi")
    assert str(back.seq) == r["seq"] and back.letter_annotations["phred_quality"] == r["qual"], r["name"]
print("GFP codon %d (Tyr) -> His at base %d; mixed peak at base %d; noise at base %d" % (Y_CODON + 1, MUT_POS + 1, MIX_POS + 1, NOISE_POS + 1))
print("wrote", len(reads), "reads to", os.path.relpath(EX, ROOT))
