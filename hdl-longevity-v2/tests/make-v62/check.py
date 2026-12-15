#!/usr/bin/env python3
"""v62 (plan 118) is v61 plus the e-mail-only road, and reads as v61 when the plugin sends no email_only.

Usage: python3 check.py <v61.blueprint.json> <v62.blueprint.json>
Exit 0 = pass. Run against v61 itself and it must fail.

  1  Every v61 module is in v62 as exported, except module 29's filter (one more condition: email_only is not
     "1") and router 23 (one more route). The old road still makes the client's PDF and attaches it.
  2  The new route runs only for stage1 with email_only "1"; it holds copies of 29, the practitioner's PDF
     chain (265, 266, 267), router 37, the practitioner letter 40 and the callback 258, each equal to its
     original but for its id, the PDF ids it reads and its place on the canvas. It reads nothing of the
     client's PDF chain (42, 33, 34).
  3  The new client letter keeps module 41's to, reply-to, subject and account (so a test site's fence holds),
     attaches nothing, opens Stripe from both buttons (offer_buy_url twice, offer_buy_timeline_url once), takes
     its prices from the payload, escapes the visitor's name, and says nothing of a PDF, "48 hours" or "$10".
"""
import copy
import json
import re
import sys

fails = []
A = json.load(open(sys.argv[1], encoding="utf-8"))
B = json.load(open(sys.argv[2], encoding="utf-8"))


def walk(flow, out):
    for m in flow:
        out[m["id"]] = m
        for r in m.get("routes", []) or []:
            walk(r["flow"], out)
    return out


MA, MB = walk(A["flow"], {}), walk(B["flow"], {})
COND = {"a": "{{1.email_only}}", "b": "1", "o": "text:notequal"}

# 1 -- the old road
for i, m in MA.items():
    b = MB.get(i)
    if b is None:
        fails.append(f"1 module {i} missing")
        continue
    a, b = copy.deepcopy(m), copy.deepcopy(b)
    if i == 29:
        conds = b["filter"]["conditions"][0]
        if conds[-1] != COND or conds[:-1] != a["filter"]["conditions"][0] or len(b["filter"]["conditions"]) != 1:
            fails.append("1 module 29's filter is not v61's plus email_only is not 1")
        b["filter"]["conditions"][0] = conds[:-1]
    if "routes" in a:
        extra = len(b["routes"]) - len(a["routes"])
        if extra != (1 if i == 23 else 0):
            fails.append(f"1 router {i} gained {extra} routes")
        b["routes"] = b["routes"][: len(a["routes"])]
        a["routes"] = b["routes"] = None  # the modules inside are compared one by one
    if json.dumps(a, sort_keys=True) != json.dumps(b, sort_keys=True):
        fails.append(f"1 module {i} differs from v61")
if "{{34.data}}" not in json.dumps(MB.get(41, {}).get("mapper", {}).get("attachments")):
    fails.append("1 the old letter no longer attaches the client's PDF")

# 2 -- the new route
new_route = B["flow"][1]["routes"][-1]["flow"] if len(B["flow"][1].get("routes", [])) > len(A["flow"][1]["routes"]) else []
NEW = walk(new_route, {})
if not new_route:
    fails.append("2 no new route on router 23")
else:
    f = new_route[0].get("filter", {}).get("conditions")
    if f != [[{"a": "{{1.report_type}}", "b": "stage1", "o": "text:equal"}, {"a": "{{1.email_only}}", "b": "1", "o": "text:equal"}]]:
        fails.append("2 the new route's filter is not stage1 and email_only = 1")
    kinds = [MA.get(29), MA.get(265), MA.get(266), MA.get(267), MA.get(37)]
    if [m["module"] for m in new_route] != [k["module"] for k in kinds if k]:
        fails.append("2 the new route is not 29, 265, 266, 267, 37 in that order")
    ids = {m["id"]: o for m, o in zip(new_route, (29, 265, 266, 267, 37))}
    branches = [r["flow"] for r in new_route[-1].get("routes", [])]
    if [len(b) for b in branches] != [1, 1, 1]:
        fails.append("2 the new router has not three one-module branches")
    else:
        ids.update({branches[1][0]["id"]: 40, branches[2][0]["id"]: 258})
    back = {n: o for n, o in ids.items() if o in (29, 265, 266, 267)}
    for n, o in ids.items():
        if o in (29, 37):
            continue
        c = re.sub(r"(?<![\w.])(\d+)\.", lambda r: "%d." % back.get(int(r.group(1)), int(r.group(1))), json.dumps(NEW[n]))
        c = json.loads(c)
        c["id"] = o
        c["metadata"]["designer"] = MA[o]["metadata"]["designer"]
        if json.dumps(c, sort_keys=True) != json.dumps(MA[o], sort_keys=True):
            fails.append(f"2 the copy of {o} differs from it")
    if re.search(r"(?<![\w.])(29|42|33|34|265|266|267)\.[A-Za-z_`]", json.dumps(new_route)):
        fails.append("2 the new route reads a module outside it (the client's PDF chain or an original)")

# 3 -- the new letter
L = new_route[-1]["routes"][0]["flow"][0]["mapper"] if new_route and new_route[-1].get("routes") else {}
o41 = MA.get(41, {}).get("mapper", {})
for k in ("to", "replyTo", "subject", "from", "sender", "cc", "bcc", "contentType"):
    if L.get(k) != o41.get(k):
        fails.append(f"3 the letter's {k} is not module 41's")
h = L.get("html", "")
want = {"{{1.offer_buy_url}}": 2, "{{1.offer_buy_timeline_url}}": 1, "{{1.offer_today}}": 2, "{{1.offer_timeline_today}}": 1,
        "{{1.offer_timeline_list}}": 1, "{{1.gauge_url}}": 1, "{{1.rate_of_ageing}}&times;": 1, "{{1.biological_age}}": 1,
        "{{1.chronological_age}}": 1, "escapeHTML(if(contains(1.client_name": 1}
for k, n in want.items():
    if h.count(k) != n:
        fails.append(f"3 the letter holds {k} {h.count(k)} times, not {n}")
if L.get("attachments") != []:
    fails.append("3 the letter attaches something")
for gone in ("attached", "48 hours", "$10"):
    if gone.lower() in h.lower():
        fails.append(f"3 the letter still says {gone!r}")
if "NOT MEDICAL ADVICE" not in h or "keep them in the loop" not in h.lower():
    fails.append("3 the small print or the doctor line is missing")
for src in re.findall(r'src="([^"{]+)"', h):
    if not src.startswith("https://"):
        fails.append(f"3 a picture is not https: {src}")

print("FAIL\n  " + "\n  ".join(fails) if fails else "PASS")
sys.exit(1 if fails else 0)
