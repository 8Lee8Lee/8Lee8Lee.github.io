"""Read the public 'Influencer' tab and cache the videos, covers and profile details for the home page video row.

Files that the live site already serves are reused. Like, comment and share counts are read again once a day.
"""
import argparse
import csv
from datetime import datetime, timezone
import hashlib
import html
import io
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
DESTINATION = ROOT / 'data' / 'influencer.json'
SITE = 'https://8lee8lee.github.io/'
SHEET_ID = '17N9Gwr_GdWPi_4X0ZGtGJazht98LAMS3ByglgRCs6gE'
SHEET_NAME = 'Influencer'
MAX_POSTS = 40
MAX_COVER_BYTES = 5 * 1024 * 1024
MAX_SOURCE_BYTES = 200 * 1024 * 1024
MAX_PLAIN_VIDEO_BYTES = 20 * 1024 * 1024  # Used as is when ffmpeg is missing.
CLIP_SECONDS = 15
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
VIDEO_HEADERS = ('영상', '동영상', 'video', 'mp4')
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
    video_column = next((i for i, name in enumerate(header) if name in VIDEO_HEADERS), None)
    author_column = next((i for i, name in enumerate(header) if name in AUTHOR_HEADERS), None)
    active_column = header.index('활성화') if '활성화' in header else None
    posts, seen = [], set()
    for row in rows:
        cells = [cell.strip() for cell in row]
        if active_column is not None and active_column < len(cells) and cells[active_column].lower() in OFF_VALUES:
            continue
        for index, cell in enumerate(cells):
            if index in (cover_column, video_column):
                continue
            post = {'platform': 'short', 'id': cell, 'url': cell} if SHORT_LINK.match(cell) else parse_post(cell)
            if post:
                break
        else:
            post = None
        video = cells[video_column] if video_column is not None and video_column < len(cells) else ''
        video = video if video.startswith('https://') else ''
        if not post:
            if not video:
                continue
            post = {'platform': 'file', 'id': video, 'url': video}
        cover = cells[cover_column] if cover_column is not None and cover_column < len(cells) else ''
        author = cells[author_column] if author_column is not None and author_column < len(cells) else ''
        if post['url'] not in seen:
            seen.add(post['url'])
            posts.append({**post, 'author': '' if author.startswith('https://') else author, 'cover_source': cover if cover.startswith('https://') else '', 'video_source': video})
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
    match = re.match(r'https://drive\.google\.com/(?:file/d/|open\?id=|uc\?(?:[^#]*&)?id=)([\w-]{10,})', url)
    return f'https://drive.usercontent.google.com/download?id={match[1]}&export=download&confirm=t' if match else url


def managed_path(post, content, extension):
    key = hashlib.sha256(f"{post['platform']}:{post['id']}".encode()).hexdigest()[:10]
    return f"assets/managed/influencer-{key}-{hashlib.sha256(content).hexdigest()[:8]}.{extension}"


def write_managed(relative, content):
    path = ROOT / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    return relative


def is_video(content):
    return content[4:8] == b'ftyp' or content.startswith(b'\x1a\x45\xdf\xa3')


def save_video(post):
    """Store a short silent clip and its first frame. Returns (video path, cover path or '')."""
    content, _, _ = fetch(drive_download(post['video_source']), MAX_SOURCE_BYTES, 120)
    if not is_video(content):
        raise ValueError('the 영상 link did not return a video; share the file with anyone who has the link')
    if not shutil.which('ffmpeg'):
        if content[4:8] != b'ftyp' or len(content) > MAX_PLAIN_VIDEO_BYTES:
            raise ValueError('ffmpeg is needed to prepare this video')
        return write_managed(managed_path(post, content, 'mp4'), content), ''
    with tempfile.TemporaryDirectory() as folder:
        source, clip, frame = (Path(folder) / name for name in ('source', 'clip.mp4', 'frame.jpg'))
        source.write_bytes(content)
        run = lambda *options: subprocess.run(['ffmpeg', '-v', 'error', '-y', *map(str, options)], check=True, capture_output=True, timeout=180)
        run('-i', source, '-t', CLIP_SECONDS, '-an', '-vf', "scale='min(720,iw)':-2", '-r', 30, '-c:v', 'libx264', '-preset', 'medium',
            '-crf', 26, '-pix_fmt', 'yuv420p', '-movflags', '+faststart', clip)
        run('-i', clip, '-frames:v', 1, '-q:v', 4, frame)
        clip_bytes, frame_bytes = clip.read_bytes(), frame.read_bytes()
    return write_managed(managed_path(post, clip_bytes, 'mp4'), clip_bytes), write_managed(managed_path(post, frame_bytes, 'jpg'), frame_bytes)


def read_tiktok(post):
    """Read the cover, profile and counts from the public post page (oEmbed no longer carries a thumbnail)."""
    page = fetch(post['url'])[0].decode('utf-8', 'replace')
    text = lambda name: next((json.loads(f'"{value}"') for value in re.findall(rf'"{name}":"((?:[^"\\]|\\.)*)"', page)), '')
    stats = re.search(r'"stats":\{([^}]*)\}', page)
    counts = dict(re.findall(r'"(\w+)":"?(\d+)', stats[1])) if stats else {}
    return {
        'covers': [url for url in (text('originCover'), text('cover')) if url],
        'avatar': text('avatarThumb'),
        'name': text('nickname'),
        'stats': {key: int(counts[source]) for key, source in (('likes', 'diggCount'), ('comments', 'commentCount'), ('shares', 'shareCount')) if source in counts},
    }


def cover_candidates(post, details):
    """Return image addresses in order of preference."""
    if post['cover_source']:
        return [drive_download(post['cover_source'])]
    if post['platform'] == 'tiktok':
        if not details.get('covers'):
            raise ValueError('TikTok did not return a cover; add one in the 커버 column')
        return details['covers']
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


def save_image(post, content):
    return write_managed(managed_path(post, content, image_extension(content)), content)


def restore(relative):
    """Copy a cached file from the live site into this build. Returns its path, or '' when it is gone."""
    if not re.fullmatch(r'assets/managed/influencer-[\w.-]+', relative or '', re.A):
        return ''
    if not (ROOT / relative).exists():
        try:
            content = fetch(SITE + relative, MAX_SOURCE_BYTES, 60)[0]
            if relative.endswith(('.mp4', '.webm')):
                if not is_video(content):
                    return ''
            else:
                image_extension(content)
        except Exception:
            return ''
        write_managed(relative, content)
    return relative


def warn(post, message, error):
    print(f"::warning::Influencer {message} for {post['url']}: {error}")


def prepare(post, previous):
    old = previous.get(post['url'], {})
    today = datetime.now(timezone.utc).date().isoformat()
    original = post['url']
    if post['platform'] == 'short':
        try:
            resolved = parse_post(old['url'] if old.get('shortUrl') == original else fetch(original)[2].split('?')[0])
            if not resolved:
                raise ValueError('it does not lead to a post')
            post = {**post, **resolved}
        except Exception as error:
            warn(post, 'short link was not opened', error)
            return None
    item = {'url': post['url'], 'author': post['author'], 'cover': '', 'video': '', 'avatar': restore(old.get('avatar')),
            'name': old.get('name', ''), 'stats': old.get('stats', {}), 'checked': old.get('checked', ''),
            'coverSource': post['cover_source'], 'videoSource': post['video_source']}
    if original != post['url']:
        item['shortUrl'] = original
    if old and old.get('coverSource', '') == item['coverSource'] and old.get('videoSource', '') == item['videoSource']:
        item['cover'], item['video'] = restore(old.get('cover')), restore(old.get('video'))

    details = {}
    if post['platform'] == 'tiktok' and (item['checked'] != today or not (item['cover'] and item['avatar'])):
        try:
            details = read_tiktok(post)
            item.update(name=details['name'] or item['name'], stats=details['stats'] or item['stats'], checked=today)
            if details['avatar'] and not item['avatar']:
                item['avatar'] = save_image(post, fetch(details['avatar'])[0])
        except Exception as error:
            warn(post, 'profile was not read', error)
    if post['video_source'] and not item['video']:
        try:
            item['video'], frame = save_video(post)
            if frame and not post['cover_source']:
                item['cover'] = frame
        except Exception as error:
            warn(post, 'video was not prepared', error)
    if not item['cover']:
        try:
            problem = None
            for address in cover_candidates(post, details):
                try:
                    item['cover'] = save_image(post, fetch(address)[0])
                    break
                except Exception as error:
                    problem = error
            if problem and not item['cover']:
                raise problem
        except Exception as error:
            warn(post, 'cover is missing', error)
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
            items.append({**item, **{field: restore(item.get(field)) for field in ('cover', 'video', 'avatar')}})
    else:
        previous = {item.get('shortUrl') or item.get('url'): item for item in live}
        with ThreadPoolExecutor(max_workers=6) as pool:
            items = [item for item in pool.map(lambda post: prepare(post, previous), posts) if item]
    DESTINATION.write_text(json.dumps({'version': 1, 'items': items}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f"Prepared {len(items)} influencer videos, {sum(bool(item['cover']) for item in items)} with a cover.")


if __name__ == '__main__':
    main()
