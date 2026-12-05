"""Independent reference for tools/sanger-verify (11.1 Sanger Sequence Verifier).

1. Reads the ABIF test traces in tests/fixtures/sanger/*.ab1 with Biopython (Bio.SeqIO "abi") and writes
   the called bases, Phred qualities, peak positions, sample name and a checksum of each trace channel.
2. Builds random reference/read pairs (substitutions, insertions, deletions, a read that runs off the
   reference) and scores them with Biopython's PairwiseAligner using the page's scoring: match +2,
   mismatch -3, ambiguous-but-compatible 0, gap open -5 (first gap base), extend -2; every read base is
   aligned, reference bases before/after the read are free (query end gaps 0).

Writes tests/fixtures/sanger/biopython.json, read by tests/sanger-core.test.js.
Run from the repo root:  python3 tests/sanger_reference.py      (needs biopython >= 1.80)

The .ab1 files come from Biopython's own test suite (Tests/Abi), see tests/fixtures/sanger/NOTICE.txt.
"""
import json, os, random
from Bio import SeqIO
from Bio.Align import PairwiseAligner, substitution_matrices

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FIX = os.path.join(ROOT, "tests", "fixtures", "sanger")

out = {"abif": {}, "align": []}

# ---------------------------------------------------------------- 1. ABIF
for f in sorted(os.listdir(FIX)):
    if not f.endswith(".ab1"):
        continue
    r = SeqIO.read(os.path.join(FIX, f), "abi")
    raw = r.annotations["abif_raw"]
    order = raw["FWO_1"].decode()
    ch = {}
    for i, b in enumerate(order):
        d = raw["DATA%d" % (9 + i)]
        ch[b] = {"n": len(d), "sum": int(sum(d)), "first": list(d[:20])}
    out["abif"][f] = {
        "seq": str(r.seq),
        "qual": r.letter_annotations["phred_quality"],
        "ploc": list(raw["PLOC2"]),
        "name": raw["SMPL1"].decode(),
        "order": order,
        "trace": ch,
    }

# ---------------------------------------------------------------- 2. alignment scores
IUPAC = {"A": "A", "C": "C", "G": "G", "T": "T", "R": "AG", "Y": "CT", "S": "CG", "W": "AT", "K": "GT", "M": "AC",
         "B": "CGT", "D": "AGT", "H": "ACT", "V": "ACG", "N": "ACGT"}
alpha = "ACGTRYSWKMBDHVN"
m = substitution_matrices.Array(alphabet=alpha, dims=2)
for a in alpha:
    for b in alpha:
        if a == b and a in "ACGT":
            s = 2
        elif a in "ACGT" and b in "ACGT":
            s = -3
        elif set(IUPAC[a]) & set(IUPAC[b]):
            s = 0
        else:
            s = -3
        m[a, b] = s

al = PairwiseAligner()
al.mode = "global"
al.substitution_matrix = m
al.open_gap_score = -5
al.extend_gap_score = -2
# target = reference, query = read. Gaps in the query at its ends (reference overhang) are free.
al.open_end_deletion_score = 0
al.extend_end_deletion_score = 0
al.open_end_insertion_score = -5
al.extend_end_insertion_score = -2

rng = random.Random(111)


def rseq(n):
    return "".join(rng.choice("ACGT") for _ in range(n))


def mutate(s, k):
    s = list(s)
    for _ in range(k):
        i = rng.randrange(len(s))
        x = rng.random()
        if x < 0.5:
            s[i] = rng.choice([c for c in "ACGT" if c != s[i]])
        elif x < 0.7:
            del s[i:i + rng.randint(1, 4)]
        elif x < 0.85:
            s[i:i] = list(rseq(rng.randint(1, 3)))
        else:
            s[i] = rng.choice("NRYKM")
    return "".join(s)


cases = []
for k in range(40):
    ref = rseq(rng.randint(80, 400))
    a = rng.randint(0, len(ref) // 3)
    b = rng.randint(a + 30, len(ref))
    read = mutate(ref[a:b], rng.randint(0, 8))
    if k % 7 == 3:
        read = rseq(5) + read            # bases before the reference start
    if k % 9 == 4:
        read = read + rseq(4)
    cases.append((ref, read))
cases.append(("ACGTACGTACGTAAAAAAAACGTACGT", "ACGTACGTAAAAAAACGTAC"))      # homopolymer deletion
cases.append(("GGGGGATTACAGATTACAGGGGG", "GATTACAAGATTACA"))              # insertion
for ref, read in cases:
    out["align"].append({"ref": ref, "read": read, "score": al.score(ref, read)})

with open(os.path.join(FIX, "biopython.json"), "w") as fh:
    json.dump(out, fh, separators=(",", ":"))
print("wrote", len(out["abif"]), "traces and", len(out["align"]), "alignments")
