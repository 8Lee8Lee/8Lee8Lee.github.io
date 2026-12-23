"""Read the public 'Influencer' tab and cache one cover image per post for the home page video row.

Covers that the live site already serves are reused, so each post is looked up only once.
"""
import argparse
import csv
import hashlib
import html
import io
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import re
import sys
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
DESTINATION = ROOT / 'data' / 'influencer.json'
SITE = 'https://8lee8lee.github.io/'
SHEET_ID = '17N9Gwr_GdWPi_4X0ZGtGJazht98LAMS3ByglgRCs6gE'
SHEET_NAME = 'Influencer'
MAX_POSTS = 40
MAX_COVER_BYTES = 5 * 1024 * 1024
USER_AGENT = 'Junglemaker-Website/2.0'
# Keep these in step with POST_LINKS in assets/influencer-core.js.
POST_LINKS = (
    ('tiktok', re.compile(r'^https://(?:www\.|m\.)?tiktok\.com/(?:@[\w.-]+/(?:video|photo)|v|embed/v2|player/v1)/(\d{8,25})', re.I | re.A)),
    ('youtube', re.compile(r'^https://(?:www\.|m\.)?youtube\.com/(?:shorts/|embed/|live/|watch\?(?:[^#]*&)?v=)([\w-]{11})(?![\w-])', re.I | re.A)),
    ('youtube', re.compile(r'^https://youtu\.be/([\w-]{11})(?![\w-])', re.I | re.A)),
    ('instagram', re.compile(r'^https://(?:www\.)?instagram\.com/(?:[\w.]+/)?(?:p|reels?|tv)/([\w-]{5,40})', re.I | re.A)),
)
VIDEO_FILE = re.compile(r'''^https://[^\s"'<>]+\.(?:mp4|webm)(?:\?[^\s"'<>]*)?$''', re.I)
SHORT_LINK = re.compile(r'^https://(?:(?:vt|vm)\.tiktok\.com/|(?:www\.)?tiktok\.com/t/)[\w/-]+', re.I | re.A)
COVER_HEADERS = ('커버', '썸네일', 'cover', 'thumbnail')
AUTHOR_HEADERS = ('id', '계정', '아이디', 'account')
OFF_VALUES = ('0', 'false', 'n', 'no')


def fetch(url, limit=MAX_COVER_BYTES, timeout=20):
    request = urllib.request.Request(url, headers={'User-Agent': USER_AGENT})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        content = response.read(limit + 1)
        if len(content) > limit:
            raise ValueError('response is too large')
        return content, response.headers.get('Content-Type', ''), response.geturl()


def parse_post(url):
    for platform, pattern in POST_LINKS:
        match = pattern.match(url)
        if match:
            return {'platform': platform, 'id': match[1], 'url': url}
    return {'platform': 'file', 'id': url, 'url': url} if VIDEO_FILE.match(url) else None


def parse_rows(rows):
    """Take the first post link of each row, whichever column holds it, so plain link lists work."""
    header = [cell.strip().lower() for cell in rows[0]] if rows else []
    cover_column = next((i for i, name in enumerate(header) if any(word in name for word in COVER_HEADERS)), None)
    author_column = next((i for i, name in enumerate(header) if name in AUTHOR_HEADERS), None)
    active_column = header.index('활성화') if '활성화' in header else None
    posts, seen = [], set()
    for row in rows:
        cells = [cell.strip() for cell in row]
        if active_column is not None and active_column < len(cells) and cells[active_column].lower() in OFF_VALUES:
            continue
        for index, cell in enumerate(cells):
            if index == cover_column:
                continue
            post = {'platform': 'short', 'id': cell, 'url': cell} if SHORT_LINK.match(cell) else parse_post(cell)
            if post:
                break
        else:
            continue
        cover = cells[cover_column] if cover_column is not None and cover_column < len(cells) else ''
        author = cells[author_column] if author_column is not None and author_column < len(cells) else ''
        if post['url'] not in seen:
            seen.add(post['url'])
            posts.append({**post, 'author': '' if author.startswith('https://') else author, 'cover_source': cover if cover.startswith('https://') else ''})
    return posts[:MAX_POSTS]


def read_sheet():
    url = f'https://docs.google.com/spreadsheets/d/{SHEET_ID}/gviz/tq?tqx=out:csv&headers=0&sheet={urllib.parse.quote(SHEET_NAME)}'
    content, content_type, _ = fetch(url)
    if 'text/csv' not in content_type:
        raise ValueError(f'{SHEET_NAME}: the sheet is not shared for public viewing.')
    return list(csv.reader(io.StringIO(content.decode('utf-8-sig'))))


def image_extension(content):
    if content.startswith(b'\xff\xd8\xff'):
        return 'jpg'
    if content.startswith(b'\x89PNG\r\n\x1a\n'):
        return 'png'
    if content.startswith(b'RIFF') and content[8:12] == b'WEBP':
        return 'webp'
    raise ValueError('the cover is not a JPEG, PNG or WebP image')


def drive_download(url):
    match = re.match(r'https://drive\.google\.com/file/d/([\w-]{10,})', url)
    return f'https://drive.google.com/uc?export=download&id={match[1]}' if match else url


def cover_candidates(post):
    """Return image addresses in order of preference."""
    if post['cover_source']:
        return [drive_download(post['cover_source'])]
    if post['platform'] == 'tiktok':
        # TikTok's oEmbed answer no longer carries a thumbnail, so read the cover from the public post page.
        content, _, _ = fetch(post['url'])
        page = content.decode('utf-8', 'replace')
        found = {name: json.loads(f'"{value}"') for name, value in re.findall(r'"(cover|originCover)":"(https:[^"]+)"', page)}
        if not found:
            raise ValueError('TikTok did not return a cover; add one in the 커버 column')
        return [found[name] for name in ('originCover', 'cover') if name in found]
    if post['platform'] == 'youtube':
        base = f"https://i.ytimg.com/vi/{post['id']}/"
        return [base + 'oardefault.jpg', base + 'maxresdefault.jpg', base + 'hqdefault.jpg']
    if post['platform'] == 'instagram':
        content, _, _ = fetch(f"https://www.instagram.com/p/{post['id']}/")
        match = re.search(r'<meta property="og:image" content="([^"]+)"', content.decode('utf-8', 'replace'))
        if not match:
            raise ValueError('Instagram did not return a cover; add one in the 커버 column')
        return [html.unescape(match[1])]
    return []


def save_cover(post, content):
    extension = image_extension(content)
    key = hashlib.sha256(f"{post['platform']}:{post['id']}".encode()).hexdigest()[:10]
    relative = f"assets/managed/influencer-{key}-{hashlib.sha256(content).hexdigest()[:8]}.{extension}"
    path = ROOT / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    return relative


def restore_cover(item):
    """Copy a cover from the live site into this build."""
    relative = item.get('cover', '')
    if not re.fullmatch(r'assets/managed/influencer-[\w.-]+', relative, re.A):
        raise ValueError('no cached cover')
    path = ROOT / relative
    if not path.exists():
        content, _, _ = fetch(SITE + relative)
        image_extension(content)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)


def prepare(post, previous):
    old = previous.get(post['url'])
    if old and old.get('coverSource', '') == post['cover_source']:
        try:
            restore_cover(old)
            return {**old, 'author': post['author']}
        except Exception:
            pass
    item = {'url': post['url'], 'cover': '', 'author': post['author'], 'coverSource': post['cover_source']}
    try:
        if post['platform'] == 'short':
            resolved = parse_post(fetch(post['url'])[2].split('?')[0])
            if not resolved:
                raise ValueError('the short link does not lead to a post')
            post = {**post, **resolved}
        addresses = cover_candidates(post)
        for address in addresses:
            try:
                item['cover'] = save_cover(post, fetch(address)[0])
                break
            except Exception as error:
                last_error = error
        else:
            if addresses:
                raise last_error
    except Exception as error:
        print(f"::warning::Influencer cover missing for {post['url']}: {error}")
    if post['platform'] == 'short':
        return None
    if post['url'] != item['url']:  # Remember the short link so the next run can reuse this entry.
        item['shortUrl'], item['url'] = item['url'], post['url']
    return item


def read_live():
    try:
        return json.loads(fetch(SITE + 'data/influencer.json')[0]).get('items', [])
    except Exception:
        return []


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--allow-cache', action='store_true', help='Keep the videos of the live site if the sheet cannot be read.')
    args = parser.parse_args()
    live = read_live()
    try:
        posts = parse_rows(read_sheet())
    except Exception as error:
        if not args.allow_cache:
            print(f'Influencer sync failed: {error}', file=sys.stderr)
            raise SystemExit(1)
        print(f'::warning::Influencer sync failed; keeping the videos of the live site. {error}')
        if not live:
            return
        items = []
        for item in live:
            try:
                restore_cover(item)
            except Exception:
                item = {**item, 'cover': ''}
            items.append(item)
    else:
        previous = {item.get('shortUrl') or item.get('url'): item for item in live}
        with ThreadPoolExecutor(max_workers=6) as pool:
            items = [item for item in pool.map(lambda post: prepare(post, previous), posts) if item]
    DESTINATION.write_text(json.dumps({'version': 1, 'items': items}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f"Prepared {len(items)} influencer videos, {sum(bool(item['cover']) for item in items)} with a cover.")


if __name__ == '__main__':
    main()
