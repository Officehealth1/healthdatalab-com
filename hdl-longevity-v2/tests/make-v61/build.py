#!/usr/bin/env python3
"""Make blueprint v61: a client's Reply reaches the practitioner (plan 95 v2, Planner's addition 1).

Usage: python3 build.py <v60.blueprint.json> <v61.blueprint.json> --env live|stby

Three client letters change, nothing else (check.py asserts it):
  41 (free result letter)  reply address: none -> the payload's practitioner_email.
  84 ("Your Why")          reply address: none -> practitioner_email; its "Questions? Just reply ..." line is
                           printed only when that address is not empty.
  17 (Final Report)        reply address: practitioner_email -> reply_to_email, else practitioner_email (the
                           automation path empties practitioner_* for the PDF and sends reply_to_* instead); its
                           line is printed only when that address is not empty, and names reply_to_name, else
                           practitioner_name. A plugin that sends no reply_to_* reads exactly as v60.
Module 63 (the shop's Full Report letter) is left as it is: it already replies to practitioner_email.
The guard uses only `if(a = b; x; y)` and `ifempty()`, both already used in this scenario.
"""
import json
import re
import sys

NAMES = {
    "live": "Longevity v2 — v61 (reply address on every client letter)",
    "stby": "STBY — Longevity v2 — v61 (email-fenced, reply address on every client letter)",
}
SENTENCE = re.compile(
    r'<p style="font-size:13\.5px;line-height:1\.65;color:#888888;margin:0;">Questions\? Just reply to this email &mdash; '
    r'\{\{first\(split\(1\.practitioner_name; \)\)\}\} will see it\.</p>'
)
OPEN = '<p style=""font-size:13.5px;line-height:1.65;color:#888888;margin:0;"">Questions? Just reply to this email &mdash; '
REPLY = {
    41: "{{1.practitioner_email}}",
    84: "{{1.practitioner_email}}",
    17: "{{ifempty(1.reply_to_email; 1.practitioner_email)}}",
}
GUARD = {  # (the address the line depends on, the name it prints)
    84: ("1.practitioner_email", "1.practitioner_name"),
    17: ("ifempty(1.reply_to_email; 1.practitioner_email)", "ifempty(1.reply_to_name; 1.practitioner_name)"),
}


def walk(flow, out):
    for m in flow:
        out[m["id"]] = m
        for r in m.get("routes", []):
            walk(r["flow"], out)
        walk(m.get("onerror", []), out)
    return out


def guarded(address, name):
    """The v60 line, printed only when `address` is not empty; the same words when it is set."""
    empty = 'ifempty(' + address + '; "") = ""'
    return (
        '{{if(' + empty + '; ""; "' + OPEN + '")}}'
        + '{{if(' + empty + '; ""; first(split(' + name + '; )))}}'
        + '{{if(' + empty + '; ""; " will see it.</p>")}}'
    )


def build(bp, env):
    mods = walk(bp["flow"], {})
    for mid, reply in REPLY.items():
        mp = mods[mid]["mapper"]
        assert mods[mid]["module"] == "email:ActionSendEmail", mid
        mp["replyTo"] = reply
    for mid, (address, name) in GUARD.items():
        mp = mods[mid]["mapper"]
        assert len(SENTENCE.findall(mp["html"])) == 1, ("sentence count", mid)
        mp["html"] = SENTENCE.sub(lambda _m: guarded(address, name), mp["html"])
    bp["name"] = NAMES[env]
    return bp


if __name__ == "__main__":
    src, dst, env = sys.argv[1], sys.argv[2], sys.argv[sys.argv.index("--env") + 1]
    bp = build(json.load(open(src, encoding="utf-8")), env)
    json.dump(bp, open(dst, "w", encoding="utf-8"), ensure_ascii=False, indent=4)
    print("wrote", dst)
