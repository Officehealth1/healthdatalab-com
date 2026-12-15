#!/usr/bin/env python3
"""Plan 118 T6: build blueprint v62 from a v61-shaped export (LIVE or the STBY fenced copy).

Old road (email_only absent or not "1"): every v61 module is kept as exported; the one change is a second
condition on module 29's filter (email_only is not "1"). New road (email_only = "1"): a fifth route on router
23 with copies of 29 (filter: stage1 and email_only = "1"), the practitioner's PDF chain 265 -> 266 -> 267, and
router 37's three branches: the new client letter (module 41's settings, the new HTML, no attachment), the
practitioner letter 40 and the callback 258 (both pointing at the copied PDF modules). The client's PDF chain
42 -> 33 -> 34 has no copy, so no client PDF is made on the new road.

Usage: make_v62.py <in.blueprint.json> <out.blueprint.json> <letter-v62.html> <image base, https> <name>
"""
import copy, json, re, sys

src, out, tpl_path, img, name = sys.argv[1:6]
assert img.startswith('https://') and not img.endswith('/'), 'image base: https, no trailing slash'
bp = json.load(open(src))


def walk(flow):
    for m in flow:
        yield m
        for r in m.get('routes', []) or []:
            yield from walk(r['flow'])


mods = {m['id']: m for m in walk(bp['flow'])}
r23 = bp['flow'][1]
assert r23['module'] == 'builtin:BasicRouter' and r23['id'] == 23
route0 = r23['routes'][0]['flow']
ids0 = [m['id'] for m in route0]
assert ids0 == [29, 42, 33, 34, 265, 266, 267, 37], ids0
r37 = route0[-1]
assert [[m['id'] for m in r['flow']] for r in r37['routes']] == [[41], [40], [258]]
assert not any(m.get('mapper') and 'email_only' in json.dumps(m) for m in walk(bp['flow'])), 'already a v62'

# ---- the new letter's HTML ----
m41 = mods[41]
h61 = m41['mapper']['html']
yt = h61[h61.index('"https://img.youtube.com/vi/" + '):h61.index('+ "/maxresdefault.jpg"') + len('+ "/maxresdefault.jpg"')]
yt = yt.replace('/maxresdefault.jpg', '/hqdefault.jpg')  # every YouTube film has this one; maxres is missing on some
caption = 'if(contains(1.band_video_url; "youtu"); "Matthew explains your result (5 min)"; if(contains(1.offer_video_url; "youtu"); "Matthew on why the Full Report (1 min)"; "Matthew explains your result"))'
foot_at = h61.rfind('<tr><td', 0, h61.rfind('Powered by'))
footer = h61[foot_at:h61.index('</td></tr>', foot_at) + len('</td></tr>')]
assert 'NOT MEDICAL ADVICE' in footer and '{{' not in footer


def film_block(thumb):
    # A picture of the film that opens the film's page (an e-mail cannot play a film), as v61 does.
    return ('"<tr><td class=\'x-pad\' style=\'padding:0 32px;\'><a href=\'" + 1.offer_url + "\' style=\'display:block;text-decoration:none;\'>'
            '<img src=\'" + ' + thumb + ' + "\' alt=\'Play the film: Matthew explains your result\' width=\'536\' '
            'style=\'width:100%;max-width:536px;height:auto;display:block;border:0;border-radius:10px;\' /></a>'
            '<p style=\'margin:8px 0 24px;font-family:Inter,Arial,sans-serif;font-size:13px;line-height:1.6;color:#4a5568;text-align:center;\'>&#9654;&nbsp;" + '
            + caption + ' + "</p></td></tr>"')


video = 'if(contains(1.band_video_url; "youtu"); 1.band_video_url; 1.offer_video_url)'
film = ('{{if(contains(1.band_video_thumb_url; "http"); ' + film_block('1.band_video_thumb_url') + '; '
        'if(contains(' + video + '; "youtu"); ' + film_block(yt) + '; ""))}}')
button_full = ('<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr>'
               '<td align="center" bgcolor="#c45d2c" style="background:#c45d2c;border-radius:999px;"><a href="{{1.offer_buy_url}}" '
               'style="display:block;padding:16px 34px;font-size:19px;font-weight:700;line-height:1.3;color:#ffffff;text-decoration:none;border-radius:999px;">'
               'Get My Full Longevity Report</a></td></tr></table>')
price_line = ('<p style="margin:14px 0 0;font-size:14px;line-height:1.5;color:#F0EBE3;">Founding Offer (First 100 people) &nbsp;-&nbsp; '
              '<span style="font-size:22px;font-weight:700;color:#ffffff;">{{1.offer_today}}</span> <s style="color:#F0EBE3;">$97</s> &nbsp;-&nbsp; 6 mins</p>')


def row(m):
    pic, alt, words = m.group(1).split('|', 2)
    return ('<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 18px;"><tr>'
            '<td class="x-stack" width="200" valign="top"><img src="@@IMG@@/' + pic + '" alt="' + alt + '" width="200" '
            'style="width:100%;max-width:200px;height:auto;display:block;border:0;border-radius:8px;" /></td>'
            '<td class="x-stack" valign="middle" style="padding:0 0 0 18px;font-size:15px;line-height:1.6;color:#4a5568;">' + words + '</td></tr></table>')


html = open(tpl_path).read()
html = re.sub(r'@@ROW:(.*?)@@', row, html)
html = (html.replace('@@FILM@@', film).replace('@@BUTTON_FULL@@', button_full).replace('@@PRICE_LINE@@', price_line)
        .replace('@@FOOTER@@', footer).replace('@@IMG@@', img))
assert '@@' not in html and '$10' not in html and 'attached' not in html.lower()

# ---- the blueprint ----
cond = {'a': '{{1.email_only}}', 'b': '1', 'o': 'text:notequal'}
route0[0]['filter']['conditions'][0].append(cond)
next_id = max(mods) + 1
new = {}
for old in (29, 265, 266, 267, 37, 41, 40, 258):
    new[old] = next_id
    next_id += 1


def clone(m):
    c = copy.deepcopy(m)
    c['id'] = new[m['id']]
    # Every reference to a copied module, also inside a formula (265 reads 29's variables as `replace(29.x; …)`).
    s = re.sub(r'(?<![\w.])(29|265|266|267)\.', lambda r: '%d.' % new[int(r.group(1))], json.dumps(c))
    c = json.loads(s)
    d = c.setdefault('metadata', {}).setdefault('designer', {})
    d['y'] = d.get('y', 0) + 1500
    return c


c29 = clone(mods[29])
c29['filter'] = {'name': 'Stage 1, e-mail only (plan 118)', 'conditions': [[
    {'a': '{{1.report_type}}', 'b': 'stage1', 'o': 'text:equal'}, {'a': '{{1.email_only}}', 'b': '1', 'o': 'text:equal'}]]}
c41 = clone(m41)
c41['mapper']['html'] = html
c41['mapper']['attachments'] = []
c41['metadata'].setdefault('restore', {}).setdefault('expect', {})['attachments'] = {'mode': 'chose', 'items': []}
c37 = clone({k: v for k, v in r37.items() if k != 'routes'} | {'routes': []})
c37['routes'] = [{'flow': [c41]}, {'flow': [clone(mods[40])]}, {'flow': [clone(mods[258])]}]
r23['routes'].append({'flow': [c29, clone(mods[265]), clone(mods[266]), clone(mods[267]), c37]})
bp['name'] = name

s = json.dumps(bp, ensure_ascii=False)
assert not re.search(r'(?<![\w.])(29|42|33|34|265|266|267)\.[A-Za-z_`]', json.dumps(r23['routes'][-1])), 'the new road reads only its own copies'
json.dump(bp, open(out, 'w'), ensure_ascii=False, indent=4)
print('ok', out, 'new ids', new, 'html chars', len(html))
