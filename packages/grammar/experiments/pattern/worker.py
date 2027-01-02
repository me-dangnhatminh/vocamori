"""One JSON line per passage. The tagger never uses parser output."""
from hashlib import sha256
import json
from pathlib import Path
import resource
import sys
import time

import en_core_web_sm
import spacy
from spacy.tokens import Doc

PARSE = sys.argv[1] == "C"
if (spacy.__version__, en_core_web_sm.__version__) != ("3.8.11", "3.8.0"):
    raise RuntimeError("Check the versions in requirements.txt")

MODEL = Path(en_core_web_sm.__file__).parent / "en_core_web_sm-3.8.0"
for component, digest in {
    "tok2vec": "e84fc06eb319c94d28e460fc334e292120b01f18baa5dc8b50c977459820a090",
    "tagger": "1ec3d93f38cebe172f2b5c89d84be72856ce42c8f1a64f1699f1d98a771f36b7",
    "parser": "e0098910535a863d430082ece57455d5fa071cd4ca3a0054e80582076c752b1e",
}.items():
    if sha256((MODEL / component / "model").read_bytes()).hexdigest() != digest:
        raise RuntimeError(f"Wrong weights for {component}")

MODEL_BYTES = sum(p.stat().st_size for p in MODEL.rglob("*") if p.is_file())
nlp = en_core_web_sm.load(exclude=["ner", "senter", "lemmatizer"] + ([] if PARSE else ["parser"]))
# POS can depend on dependency relations in spaCy's default pipeline.
# Run both models with the attribute ruler immediately after the tagger.
ruler = nlp.get_pipe("attribute_ruler")


def annotate(text, sentences):
    # Traverse the unmodified text, including all whitespace between baseline tokens.
    utf16 = [0]
    for char in text:
        utf16.append(utf16[-1] + (2 if ord(char) > 0xFFFF else 1))
    cursor = 0
    docs, rows = [], []
    for sentence in sentences:
        offsets, spaces = [], []
        for word in sentence:
            start = text.index(word, cursor)
            cursor = start + len(word)
            offsets.append((utf16[start], utf16[cursor]))
            spaces.append(text[cursor:cursor+1].isspace())
        docs.append(Doc(nlp.vocab, words=sentence, spaces=spaces,
                        sent_starts=[True] + [False] * (len(sentence) - 1)))
        rows.append(offsets)
    for name in ("tok2vec", "tagger"):
        docs = list(nlp.get_pipe(name).pipe(docs))
    for doc in docs:
        ruler(doc)
    if PARSE:
        docs = list(nlp.get_pipe("parser").pipe(docs))
    for doc, offsets in zip(docs, rows, strict=True):
        for token, (start, end) in zip(doc, offsets, strict=True):
            tag = dict(start=start, end=end, text=token.text, pos=token.pos_ or "X", tag=token.tag_)
            if PARSE:
                tag.update(head=token.head.i, dep=token.dep_)
            offsets[token.i] = tag
    return rows


for line in sys.stdin:
    request = json.loads(line)
    result = {"id": request["id"]}
    try:
        result["sentences"] = annotate(request["text"], request["sentences"])
    except Exception as exc:
        print(f"Annotation error: {type(exc).__name__}", file=sys.stderr)
        result["error"] = "model"
    result["cpuUs"] = time.process_time_ns() // 1000
    result["maxRSS"] = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    result["modelBytes"] = MODEL_BYTES
    print(json.dumps(result, separators=(",", ":")), flush=True)
