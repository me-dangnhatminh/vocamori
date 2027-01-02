import argparse, hashlib, json, re, subprocess, unicodedata
from urllib.request import urlopen
from pathlib import Path


# Only fetch missing public sources with explicit --download.
def local(path, url, download):
    if not path.exists() and download:
        with urlopen(url, timeout=45) as response:
            path.write_bytes(response.read())
    return path.read_bytes()


def passages(raw, download):
    tracks = subprocess.check_output(
        ["git", "show", "411859c:packages/dictionary/scripts/dictionary-captions.ts"],
        text=True,
    )
    sources = []
    for book, start in [(1342, 706), (45, 87), (1400, 113), (55, 112), (120, 153)]:
        url = f"https://www.gutenberg.org/cache/epub/{book}/pg{book}.txt"
        content = local(raw / str(book), url, download)
        text = " ".join(content.decode("utf-8-sig").splitlines()[start - 1 :])
        sources.append(("prose", str(book), text, 4))
    for name, digest in re.findall(r"\['(\w+)', '([a-z0-9]{64})'\]", tracks):
        prefix = re.search("const source = '([^']+)'", tracks)[1]
        content = local(raw / name, prefix + name + "_SRT_Captions-en_US.vtt", download)
        if hashlib.sha256(content).hexdigest() != digest:
            raise ValueError(name)
        lines = [
            re.sub("^Narrator: *", "", s.strip())
            for s in content.decode("utf-8-sig").splitlines()
            if s.strip()
            and not s.strip().isnumeric()
            and "-->" not in s
            and s.strip() != "Music"
            and not s.startswith("WEBVTT")
        ]
        sources.append(("subtitles", name, "\n".join(lines), 2))
    for name in ["coding", "security", "ui", "testing", "documentation"]:
        md = subprocess.check_output(
            ["git", "show", f"411859c:docs/standards/{name}.md"], text=True
        )
        body = md.split("---\n", 2)[2]
        text = " ".join(
            re.sub(r"^(?:- |\d+\. )", "", s)
            for s in body.splitlines()
            if not s.startswith(("#", "|"))
        )
        text = (
            re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)
            .replace("**", "")
            .replace("`", "")
        )
        sources.append(("technical", name, text, 4))
    for domain, name, text, count in sources:
        text = unicodedata.normalize("NFC", re.sub(r" +", " ", text).strip())
        for index in range(count):
            cut = re.search(
                r"""(?<!Mr)(?<!Mrs)(?<!Dr)[.!?]["’”']?(?=\s|$)""", text[235:]
            )
            end = 235 + cut.end() if cut else len(text)
            item, text = text[:end], text[end:].strip()
            if not 0 < len(item) <= 2000:
                raise ValueError(name)
            yield dict(
                id=f"{domain}-{name}-{index + 1}",
                domain=domain,
                cluster=name,
                text=item,
            )


def snapshot(rows):
    # Preserve the exact representation hashed before scoring.
    lines = ("  " + json.dumps(row, ensure_ascii=False) for row in rows)
    return "[\n" + ",\n".join(lines) + "\n]\n"


def prepare():
    parser = argparse.ArgumentParser(
        description="Build isolated pattern comparison inputs and answers in an ignored local directory."
    )
    parser.add_argument("destination", type=Path)
    parser.add_argument(
        "--raw", type=Path, help="Local directory of the 15 pinned sources"
    )
    parser.add_argument(
        "--download", action="store_true", help="Fetch missing sources explicitly"
    )
    args = parser.parse_args()
    dest = args.destination
    dest.mkdir(parents=True, exist_ok=True)
    corpus = Path(__file__).resolve().parent
    rows = [
        json.loads(line) for line in (corpus / "cases.jsonl").read_text().splitlines()
    ]
    (dest / "cases.json").write_text(snapshot(rows), encoding="utf-8")
    if args.raw or args.download:
        raw = args.raw or dest / "raw"
        raw.mkdir(parents=True, exist_ok=True)
        labels = (corpus / "passages.jsonl").read_text().splitlines()
        for text, line in zip(passages(raw, args.download), labels, strict=True):
            row = json.loads(line)
            if (
                row["id"] != text["id"]
                or row["digest"] != hashlib.sha256(text["text"].encode()).hexdigest()
            ):
                raise ValueError(
                    f"Source changed for {text['id']}. Do not re-label the test automatically."
                )
            rows.append({**text, **row})
        (dest / "passages.json").write_text(snapshot(rows[-len(labels):]), encoding="utf-8")
    inputs = [dict(id=row["id"], text=row["text"]) for row in rows]
    (dest / "inputs.json").write_text(snapshot(inputs), encoding="utf-8")
    (dest / "answers.json").write_text(snapshot(rows), encoding="utf-8")
    print(f"{len(rows)} inputs. Run inference on inputs.json only.")


if __name__ == "__main__":
    prepare()
