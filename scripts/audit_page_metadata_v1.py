"""Compare two local builds' HTML metadata and sitemap URLs, without network."""
import argparse
import collections
import html
import json
import re
from pathlib import Path

HEAD = re.compile(r'<head\b[^>]*>(.*?)</head>', re.I | re.S)
ATTR = re.compile(r"""([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')""")
TITLE = re.compile(r'<title(?:\s[^>]*)?>(.*?)</title>', re.I | re.S)
LOC = re.compile(r'<loc>([^<]+)</loc>')
BRAND_LEGACY = re.compile(r'\bhill\s*gpx\b', re.I)

def clean(value):
    return ' '.join(html.unescape(value or '').split())

def head_values(file):
    raw = file.read_text(encoding='utf-8')
    match = HEAD.search(raw)
    if not match:
        return {}
    head = match[1]
    result = {}
    t = TITLE.search(head)
    if t:
        result['title'] = clean(t[1])
    for tag in re.findall(r'<(?:meta|link)\b[^>]*>', head, re.I):
        attrs = {k.lower(): (a or b) for k, a, b in ATTR.findall(tag)}
        key = attrs.get('name', attrs.get('property', '')).lower()
        if attrs.get('rel', '').lower() == 'canonical':
            result['canonical'] = clean(attrs.get('href'))
        if key in {'description', 'robots', 'og:title', 'og:description','og:image', 'twitter:title',
                   'twitter:description', 'twitter:image','keywords'}:
            result[key] = clean(attrs.get('content'))
    return result

def capture(root):
    pages = {file.relative_to(root).as_posix(): head_values(file) for file in sorted(root.rglob('*.html'))}
    maps = {file.name: sorted(set(LOC.findall(file.read_text(encoding='utf-8'))))
            for file in sorted(root.glob('sitemap*.xml'))}
    return {'pages': pages,'sitemaps': maps}

def metrics(data):
    pages=data['pages']
    own = {p:v for p,v in pages.items() if not p.startswith('terra-forma-v1/')}
    indexed = {p:v for p,v in own.items() if v.get('canonical') and 'noindex' not in v.get('robots','')}
    titles=collections.Counter(v.get('title','') for v in indexed.values() if v.get('title'))
    summaries=collections.Counter(v.get('description','') for v in indexed.values() if v.get('description'))
    social=['title','og:title','twitter:title','description','og:description','twitter:description']
    return {
        'html':len(pages),'canonical_indexable_html':len(indexed),
        'indexable_duplicate_title_rows':sum(n-1 for n in titles.values() if n>1),
        'indexable_duplicate_description_rows':sum(n-1 for n in summaries.values() if n>1),
        'legacy_brand_pages': [p for p,v in own.items() if any(BRAND_LEGACY.search(v.get(k,'')) for k in social)],
        'indexable_missing_description':sum(not v.get('description') for v in indexed.values()),
        'published_shells_with_full_social':sum(all(v.get(k) for k in social) for v in own.values()),
        'meta_keywords_pages':sum(bool(v.get('keywords')) for v in own.values()),
    }

def compare(before,after):
    a,b=before['pages'],after['pages']
    same_paths=set(a)==set(b)
    control_delta=[k for k in a.keys() & b.keys() if any(a[k].get(key)!=b[k].get(key) for key in ('canonical','robots'))]
    summary={
        'before':metrics(before),'after':metrics(after),'same_html_paths':same_paths,
        'same_sitemap_location_sets':before['sitemaps']==after['sitemaps'],
        'canonical_or_robots_delta':sorted(control_delta),
        'changed_open_graph_images':sum(a[k].get('og:image')!=b[k].get('og:image') for k in a.keys() & b.keys()),
        'changed_titles':sum(a[k].get('title')!=b[k].get('title') for k in a.keys() & b.keys()),
        'changed_descriptions':sum(a[k].get('description')!=b[k].get('description') for k in a.keys() & b.keys()),
    }
    assert same_paths and summary['same_sitemap_location_sets'] and not control_delta, summary
    assert not summary['after']['legacy_brand_pages'] and not summary['after']['meta_keywords_pages'], summary
    return summary

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('dist',type=Path)
    p.add_argument('--baseline',type=Path)
    p.add_argument('--snapshot-out',type=Path)
    args=p.parse_args()
    current=capture(args.dist)
    if args.snapshot_out:
        args.snapshot_out.write_text(json.dumps(current,ensure_ascii=False),encoding='utf-8')
    print(json.dumps(compare(json.loads(args.baseline.read_text()),current) if args.baseline else metrics(current),
                     ensure_ascii=False,indent=2))
