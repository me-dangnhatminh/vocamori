"""Create separate unlabelled inputs and provisional labels for local evaluation."""

import argparse
import hashlib
import json
from pathlib import Path
from urllib.request import urlopen

from extract import split

HERE = Path(__file__).resolve().parent


def sha(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def json_lines(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]


def passages(raw, download):
    labels = {r["id"]: r for r in json_lines(HERE / "passages.jsonl")}
    for meta in json.loads((HERE / "manifest.json").read_text(encoding="utf-8")):
        name = meta["cluster"]
        path = raw / name
        if not path.exists() and download:
            with urlopen(meta["url"], timeout=45) as response:
                source = response.read().decode("utf-8-sig")
            if sha(source) != meta["sha256"]:
                raise ValueError(f"Source changed for {name}")
            path.write_bytes(source.encode())
        source = path.read_bytes().decode("utf-8")
        if sha(source) != meta["sha256"]:
            raise ValueError(f"Wrong source snapshot for {name}")
        for n, text in enumerate(split(source, meta["domain"]), 1):
            row = labels.pop(f"{name}-{n}")
            if (
                sha(text) != row["digest"]
                or row["cluster"] != name
                or row["domain"] != meta["domain"]
            ):
                raise ValueError(f"Excerpt mismatch for {name}")
            yield dict(row, text=text)
    if labels:
        raise ValueError(f"Missing passages: {labels.keys()}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    parser.add_argument(
        "--raw", type=Path, help="Include readings using cached snapshots"
    )
    parser.add_argument(
        "--download", action="store_true", help="Download missing public snapshots"
    )
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    rows = json_lines(HERE / "cases.jsonl")
    if args.raw or args.download:
        raw = args.raw or args.out / "raw"
        raw.mkdir(exist_ok=True, parents=True)
        rows.extend(passages(raw, args.download))
    for name, records in [
        ("inputs", [dict(id=r["id"], text=r["text"]) for r in rows]),
        ("answers", rows),
    ]:
        blob = json.dumps(records, ensure_ascii=False, separators=(",", ":")) + "\n"
        (args.out / (name + ".json")).write_bytes(blob.encode())
        print(sha(blob), name + ".json", len(records))


if __name__ == "__main__":
    main()
