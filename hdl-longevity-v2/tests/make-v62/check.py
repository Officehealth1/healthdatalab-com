#!/usr/bin/env python3
"""v62 (plan 118) is v61 without the client's Stage 1 PDF, with one new letter box for the free check.

Usage: python3 check.py <v61.blueprint.json> <v62.blueprint.json>
Exit 0 = pass. Run against v61 itself and it must fail.

  1  The Stage 1 route is v61's without 42, 33 and 34 (the client's PDF); nothing reads them. Every other v61 module
     is in v62 as exported, except module 41 (one more filter condition: offer_show is not "1"; no attachment; its
     HTML is v61's without the one PDF-attached sentence) and router 37 (one more route, first).
  2  The new letter box keeps module 41's to, reply-to, subject and account (so a test site's fence holds), runs only
     for offer_show "1", attaches nothing, opens Stripe from both buttons with today's page as the fallback, takes its
     prices from the payload, escapes the visitor's name, and says nothing of a PDF, "48 hours" or "$10".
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
GONE = (42, 33, 34)

# 1 -- the old modules
if [m["id"] for m in B["flow"][1]["routes"][0]["flow"]] != [29, 265, 266, 267, 37]:
    fails.append("1 the Stage 1 route is not 29, 265, 266, 267, 37")
if any(i in MB for i in GONE) or re.search(r"(?<![\w.])(42|33|34)\.[A-Za-z_`]", json.dumps(B)):
    fails.append("1 a client PDF box is still there or still read")
for i, m in MA.items():
    if i in GONE:
        continue
    b = MB.get(i)
    if b is None:
        fails.append(f"1 module {i} missing")
        continue
    a, b = copy.deepcopy(m), copy.deepcopy(b)
    if i == 41:
        conds = b["filter"]["conditions"][0]
        if conds[-1] != {"a": "{{1.offer_show}}", "b": "1", "o": "text:notequal"} or conds[:-1] != a["filter"]["conditions"][0]:
            fails.append("1 module 41's filter is not v61's plus offer_show is not 1")
        b["filter"] = a["filter"]
        if b["mapper"].get("attachments") != []:
            fails.append("1 module 41 still attaches something")
        gone_line = re.search(r"<p[^>]*>Your detailed PDF report is attached\.[^<]*</p>", a["mapper"]["html"])
        if not gone_line or b["mapper"]["html"] != a["mapper"]["html"].replace(gone_line.group(0), ""):
            fails.append("1 module 41's HTML is not v61's minus the PDF sentence")
        for k in ("html", "attachments"):
            b["mapper"][k] = a["mapper"][k]
        b["metadata"] = a["metadata"]
    if "routes" in a:
        extra = len(b["routes"]) - len(a["routes"])
        if extra != (1 if i == 37 else 0):
            fails.append(f"1 router {i} gained {extra} routes")
        a["routes"] = b["routes"] = None  # the modules inside are compared one by one
    if json.dumps(a, sort_keys=True) != json.dumps(b, sort_keys=True):
        fails.append(f"1 module {i} differs from v61")

# 2 -- the new letter
new_ids = [i for i in MB if i not in MA]
if len(new_ids) != 1 or MB[new_ids[0]]["module"] != "email:ActionSendEmail":
    fails.append(f"2 not exactly one new letter box: {new_ids}")
L = MB[new_ids[0]] if len(new_ids) == 1 else {"mapper": {}, "filter": {}}
o41 = MA[41]["mapper"]
for k in ("to", "replyTo", "subject", "from", "sender", "cc", "bcc", "contentType"):
    if L["mapper"].get(k) != o41.get(k):
        fails.append(f"2 the letter's {k} is not module 41's")
if L.get("filter", {}).get("conditions") != [MA[41]["filter"]["conditions"][0] + [{"a": "{{1.offer_show}}", "b": "1", "o": "text:equal"}]]:
    fails.append("2 the new letter does not run for offer_show 1 only")
h = L["mapper"].get("html", "")
want = {"{{ifempty(1.offer_buy_url; 1.offer_url)}}": 2, "{{ifempty(1.offer_buy_timeline_url; 1.offer_url)}}": 1, "{{1.offer_today}}": 2,
        '{{ifempty(1.offer_timeline_today; "$17")}}': 1, '{{ifempty(1.offer_timeline_list; "$27")}}': 1, "{{1.gauge_url}}": 1,
        "{{1.rate_of_ageing}}&times;": 1, "{{1.biological_age}}": 1, "{{1.chronological_age}}": 1, "escapeHTML(if(contains(1.client_name": 1}
for k, n in want.items():
    if h.count(k) != n:
        fails.append(f"2 the letter holds {k} {h.count(k)} times, not {n}")
if L["mapper"].get("attachments") != []:
    fails.append("2 the letter attaches something")
for gone in ("attached", "48 hours", "$10"):
    if gone.lower() in h.lower():
        fails.append(f"2 the letter still says {gone!r}")
if "NOT MEDICAL ADVICE" not in h or "keep them in the loop" not in h.lower():
    fails.append("2 the small print or the doctor line is missing")
for src in re.findall(r'src="([^"{]+)"', h):
    if not src.startswith("https://"):
        fails.append(f"2 a picture is not https: {src}")

print("FAIL\n  " + "\n  ".join(fails) if fails else "PASS")
sys.exit(1 if fails else 0)
