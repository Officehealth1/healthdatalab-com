#!/usr/bin/env python3
"""Check a v61 blueprint against its v60 source (plan 95, T1 e).

Usage: python3 check.py <v60.blueprint.json> <v61.blueprint.json>   Exit: 0 all pass, 1 any fail

  - modules 41, 84, 17: the reply address of plan 95; nothing else in them changes but 84's and 17's reply line
  - the reply line of 84 and 17 is printed only with a reply address, in v60's words when there is one
    (a small evaluator for the three guarded pieces renders the line from made-up payloads)
  - module 63 and every other module: equal as JSON to the source; the scenario's name says v61
"""
import copy
import json
import re
import sys

FAILS = []
PASSES = []


def check(label, ok):
    print(("  PASS  " if ok else "  FAIL  ") + label)
    (PASSES if ok else FAILS).append(label)


def walk(flow, out):
    for m in flow:
        out[m["id"]] = m
        for r in m.get("routes", []):
            walk(r["flow"], out)
        walk(m.get("onerror", []), out)
    return out


V60_LINE = ('<p style="font-size:13.5px;line-height:1.65;color:#888888;margin:0;">Questions? Just reply to this email '
            '&mdash; {{first(split(1.practitioner_name; ))}} will see it.</p>')


def field(expr, p):
    """1.x, or ifempty(1.a; 1.b), against payload p (a missing key reads as empty)."""
    m = re.fullmatch(r"ifempty\((1\.\w+); (1\.\w+)\)", expr)
    if m:
        return field(m.group(1), p) or field(m.group(2), p)
    assert re.fullmatch(r"1\.\w+", expr), expr
    return p.get(expr[2:], "") or ""


def first_word(name):
    return name.split(" ")[0] if name else ""


def render(html, p):
    """Render v61's guarded pieces and v60's bare name; leave the rest as it is."""
    def one(m):
        empty = field(m.group(1), p) == ""
        arg = m.group(2)
        if empty:
            return ""
        if arg.startswith('"'):
            return arg[1:-1].replace('""', '"')
        n = re.fullmatch(r"first\(split\((.+); \)\)", arg)
        return first_word(field(n.group(1), p))
    html = re.sub(r'\{\{if\(ifempty\(((?:ifempty\(1\.\w+; 1\.\w+\))|1\.\w+); ""\) = ""; ""; ("(?:[^"]|"")*"|first\(split\([^{}]*?; \)\))\)\}\}', one, html)
    return html.replace("{{first(split(1.practitioner_name; ))}}", first_word(p.get("practitioner_name", "")))


def line_of(html, p):
    out = render(html, p)
    m = re.search(r'<p style="[^"]*">Questions\? Just reply[^<]*</p>', out)
    return m.group(0) if m else ""


if __name__ == "__main__":
    src_bp = json.load(open(sys.argv[1], encoding="utf-8"))
    out_bp = json.load(open(sys.argv[2], encoding="utf-8"))
    src, out = walk(src_bp["flow"], {}), walk(out_bp["flow"], {})

    check("the scenario's name says v61", "v61" in out_bp.get("name", "") and "v60" not in out_bp.get("name", ""))
    check("the same modules, same ids", sorted(src) == sorted(out))
    replies = {41: "{{1.practitioner_email}}", 84: "{{1.practitioner_email}}", 17: "{{ifempty(1.reply_to_email; 1.practitioner_email)}}"}
    for mid, want in replies.items():
        check("module %d: reply address is %s" % (mid, want), out[mid]["mapper"].get("replyTo") == want)
    check("module 63: equal as JSON to the source (row 1 waits for the header read)", out[63] == src[63])

    # Nothing else changed: put back the changed fields and compare the whole scenario.
    back = copy.deepcopy(out_bp)
    bm = walk(back["flow"], {})
    for mid in replies:
        bm[mid]["mapper"]["replyTo"] = src[mid]["mapper"]["replyTo"]
    for mid in (84, 17):
        bm[mid]["mapper"]["html"] = src[mid]["mapper"]["html"]
    back["name"] = src_bp["name"]
    check("every other field of every module: equal as JSON to the source", back == src_bp)

    # Module 41's body invites no reply, before and after.
    check("module 41: body unchanged and invites no reply", out[41]["mapper"]["html"] == src[41]["mapper"]["html"] and "reply to this email" not in out[41]["mapper"]["html"].lower())

    who = {"practitioner_name": "Ada Lark", "practitioner_email": "ada@example.test"}
    v60_with = V60_LINE.replace("{{first(split(1.practitioner_name; ))}}", "Ada")
    for mid in (84, 17):
        html = out[mid]["mapper"]["html"]
        check("module %d: no unguarded reply line left" % mid, V60_LINE not in html)
        check("module %d: v60's other text unchanged" % mid, re.sub(r"\{\{if\(ifempty\(.*? will see it\.</p>\"\)\}\}", V60_LINE, html, count=1, flags=re.S) == src[mid]["mapper"]["html"])
        check("module %d: with the practitioner's address, the line reads as v60" % mid, line_of(html, who) == v60_with and line_of(src[mid]["mapper"]["html"], who) == v60_with)
        check("module %d: with no address, no reply line" % mid, line_of(html, {"practitioner_name": "Ada Lark"}) == "" and line_of(html, {}) == "")
    auto = {"practitioner_name": "", "practitioner_email": "", "reply_to_name": "Nora Quill", "reply_to_email": "nora@example.test"}
    check("module 17, automation path: the line names reply_to_name", line_of(out[17]["mapper"]["html"], auto) == V60_LINE.replace("{{first(split(1.practitioner_name; ))}}", "Nora"))
    check("module 84 ignores reply_to_* (its payload never carries them)", line_of(out[84]["mapper"]["html"], auto) == "")

    print("\nPASS=%d FAIL=%d" % (len(PASSES), len(FAILS)))
    sys.exit(1 if FAILS else 0)
