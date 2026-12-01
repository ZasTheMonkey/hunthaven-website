from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit, unquote
import json

root = Path(__file__).resolve().parents[1]
allowed = set(json.loads((root / 'qa/public-files.json').read_text())) | {'_headers'}

class References(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = []
    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key in ('src', 'href') and value:
                self.paths.append(value)

for name in ('dist', 'dist-sandbox'):
    artifact = root / name
    assert {p.name for p in artifact.iterdir()} <= allowed
    for page in artifact.glob('*.html'):
        parser = References()
        parser.feed(page.read_text(encoding='utf-8'))
        for value in parser.paths:
            url = urlsplit(value)
            if url.scheme or url.netloc or not url.path:
                continue
            path = unquote(url.path).lstrip('/')
            if not Path(path).suffix:
                path = path.rstrip('/') + '.html'
            assert path in allowed, f'{name}/{page.name}: missing public reference {path}'
    assert not any(p.suffix == '.sql' or p.name.endswith('.env') for p in artifact.iterdir())
print('Both public artifacts contain only approved files and complete local references.')
