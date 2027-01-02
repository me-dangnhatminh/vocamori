import html
import re
import unicodedata


def clean(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub("<[^>]*>", "", s))).strip()


def technical(raw):
    raw = re.sub(r"(?ms)^ *(```|~~~).*?^ *\1.*?$|<!--.*?-->", "", raw)
    for block in re.split(r"\n *\n", raw):
        block = re.sub(
            r"(?m)^.*(?:!\[|<img |<svg |^#|^\[.+?\]:|^\||^    |^[-=]{3}).*$", "", block
        )
        block = re.sub(r"\[([^\]]*)\](?:\([^)]*\)|\[[^\]]*\])", r"\1", block)
        block = re.sub(r"(?m)^ *(?:[-*+] |\d+\. )", "", block)
        block = clean(block.replace("`", "").replace("**", ""))
        if len(block) >= 70 and "http" not in block and re.search(r"[.!?]", block):
            yield block


def split(raw, domain):
    raw = raw.replace("\r", "").replace("\ufeff", "").replace("\u2060", "")
    if domain == "prose":
        raw = re.sub(
            r"<(header|hgroup|footer)\b[^>]*>.*?</\1>|<blockquote[^>]*epigraph[^>]*>.*?</blockquote>",
            "",
            raw,
            flags=re.S,
        )
        lines = [clean(p) for p in re.findall(r"<p\b[^>]*>(.*?)</p>", raw, re.S)]
    elif domain == "technical":
        lines = list(technical(raw))
    else:
        lines = [
            clean(line)
            for line in raw.splitlines()
            if not re.search(
                r"--> |^\s*\d+\s*$|^WEBVTT|^NOTE|^Kind:|^Language:|^\[.*\]$",
                line.strip(),
            )
        ]
    text = unicodedata.normalize(
        "NFC", ("\n" if domain == "subtitles" else " ").join(filter(None, lines))
    ).strip()
    for _ in range(3):
        end = re.search(
            r"""(?<!Mr)(?<!Mrs)(?<!Dr)(?<!Ms)[.!?][”’"'\)]*(?=\s|$)""", text[185:]
        )
        if not end:
            return
        cut = 185 + end.end()
        yield text[:cut]
        text = text[cut:].strip()
