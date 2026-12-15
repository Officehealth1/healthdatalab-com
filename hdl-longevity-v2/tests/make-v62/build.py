#!/usr/bin/env python3
"""Plan 118 T6: build blueprint v62 from a v61-shaped export (LIVE or the test site's fenced copy).

Quim, 2026-12-15: "just remove the flow where the Stage 1 generates the PDF file and change the module where it
created the new Email template". So, on the Stage 1 route only:
  - the client's PDF boxes 42 -> 33 -> 34 are removed (no client PDF is made for anyone; the practitioner's PDF
    265 -> 266 -> 267, their letter 40 and the record's callback 258 are untouched);
  - module 41 keeps today's letter for a visitor without the offer (a practitioner's invite), minus the sentence
    that says a PDF is attached, and attaches nothing; it now runs only when offer_show is not "1";
  - one new letter box on router 37 (module 41's settings, the new HTML) runs when offer_show is "1".
The buttons fall back to today's Full Report page and the prices to $27 / $17 while the plugin sends no Stripe
links, so Make may go live before the plugin without a dead button.

Usage: build.py <in.blueprint.json> <out.blueprint.json> <letter-v62.html> <image base, https> <name>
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
route0 = r23['routes'][0]['flow']
assert [m['id'] for m in route0] == [29, 42, 33, 34, 265, 266, 267, 37], [m['id'] for m in route0]
r37 = route0[-1]
assert [[m['id'] for m in r['flow']] for r in r37['routes']] == [[41], [40], [258]]
m41 = mods[41]
h61 = m41['mapper']['html']
PDF_LINE = re.search(r'<p[^>]*>Your detailed PDF report is attached\.[^<]*</p>', h61)
assert PDF_LINE, 'the PDF sentence of the letter without the offer'

# ---- the new letter's HTML ----
yt = h61[h61.index('"https://img.youtube.com/vi/" + '):h61.index('+ "/maxresdefault.jpg"') + len('+ "/maxresdefault.jpg"')]
yt = yt.replace('/maxresdefault.jpg', '/hqdefault.jpg')  # every YouTube film has this one; maxres is missing on some
caption = 'if(contains(1.band_video_url; "youtu"); "Matthew explains your result (5 min)"; if(contains(1.offer_video_url; "youtu"); "Matthew on why the Full Report (1 min)"; "Matthew explains your result"))'
foot_at = h61.rfind('<tr><td', 0, h61.rfind('Powered by'))
footer = h61[foot_at:h61.index('</td></tr>', foot_at) + len('</td></tr>')]
assert 'NOT MEDICAL ADVICE' in footer and '{{' not in footer
footer = footer.replace('<span style="color:#8a9098;font-weight:600;letter-spacing:0.02em;">NOT MEDICAL ADVICE.</span>', '<span style="color:#8a9098;font-weight:600;letter-spacing:0.02em;">NOT MEDICAL ADVICE.</span> None of this replaces your doctor: keep them in the loop.', 1)
assert 'replaces your doctor' in footer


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
               '<td align="center" bgcolor="#c45d2c" style="background:#c45d2c;border-radius:6px;"><a href="{{ifempty(1.offer_buy_url; 1.offer_url)}}" '
               'style="display:block;padding:16px 34px;font-size:19px;font-weight:700;line-height:1.3;color:#ffffff;text-decoration:none;border-radius:6px;">'
               'Get My Full Longevity Report</a></td></tr></table>')
price_line = ('<p style="margin:14px 0 0;font-size:14px;line-height:1.5;color:#F0EBE3;">Founding Offer (First 100 people) &nbsp;-&nbsp; '
              '<span style="font-size:22px;font-weight:700;color:#ffffff;">{{1.offer_today}}</span> <s style="color:#F0EBE3;">$97</s> &nbsp;-&nbsp; 6 mins</p>')


def row(m):
    pic, alt, words = m.group(1).split('|', 2)
    return ('<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 18px;"><tr>'
            '<td class="x-stack" width="150" valign="top"><img src="@@IMG@@/' + pic + '" alt="' + alt + '" width="140" '
            'style="width:140px;max-width:100%;height:auto;display:block;border:0;" /></td>'
            '<td class="x-stack" valign="middle" style="padding:0 0 0 18px;font-size:15px;line-height:1.6;color:#4a5568;">' + words + '</td></tr></table>')


html = open(tpl_path).read()
html = re.sub(r'@@ROW:(.*?)@@', row, html)
html = (html.replace('@@FILM@@', film).replace('@@BUTTON_FULL@@', button_full).replace('@@PRICE_LINE@@', price_line)
        .replace('@@FOOTER@@', footer).replace('@@IMG@@', img))
assert '@@' not in html and '$10' not in html and 'attached' not in html.lower()

# ---- the blueprint ----
r23['routes'][0]['flow'] = [m for m in route0 if m['id'] not in (42, 33, 34)]
m41['mapper']['html'] = h61.replace(PDF_LINE.group(0), '')
m41['mapper']['attachments'] = []
m41['metadata'].setdefault('restore', {}).setdefault('expect', {})['attachments'] = {'mode': 'chose', 'items': []}
offer_on = {'a': '{{1.offer_show}}', 'b': '1', 'o': 'text:equal'}
m41['filter']['conditions'][0].append(dict(offer_on, o='text:notequal'))
new = copy.deepcopy(m41)
new['id'] = max(mods) + 1
new['filter'] = {'name': 'Free check: the e-mail-only letter (plan 118)', 'conditions': [m41['filter']['conditions'][0][:-1] + [offer_on]]}
new['mapper']['html'] = html
new['metadata']['designer'] = {'x': m41['metadata']['designer']['x'], 'y': m41['metadata']['designer']['y'] - 300}
r37['routes'].insert(0, {'flow': [new]})
bp['name'] = name

assert not re.search(r'(?<![\w.])(42|33|34)\.[A-Za-z_`]', json.dumps(bp)), 'nothing reads the removed PDF boxes'
json.dump(bp, open(out, 'w'), ensure_ascii=False, indent=4)
print('ok', out, 'new letter id', new['id'], 'html chars', len(html))
