#!/usr/bin/env python3
"""
Find documentation that contradicts the code. Standard library only; no database.

    python3 .claude/skills/learn/check_drift.py

Exit code 1 if anything drifted. Add a check here whenever a stale doc misleads you.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
problems: list[str] = []


def read(path) -> str:
    return (ROOT / path).read_text(encoding='utf-8')


def constant(path: str, name: str) -> str:
    match = re.search(rf'^{name}\s*=\s*([\d.]+)', read(path), re.M)
    if not match:
        sys.exit(f'{name} not found in {path}: update check_drift.py')
    return match.group(1)


# ROADMAP.md is excluded from value checks: it records past values on purpose.
DOCS = ['CLAUDE.md', 'ARCHITECTURE.md', 'README.md', 'frontend/README.md'] + sorted(
    str(p.relative_to(ROOT)) for p in ROOT.glob('.claude/skills/*/SKILL.md')
)


def check_constants():
    """A number written next to a constant's name or description must match the code."""
    threshold = constant('ai/rag.py', 'RELEVANCE_THRESHOLD')
    rules = [
        (r'(?:threshold|distance)\D{0,25}?(0\.\d+)|(0\.\d+)\s+(?:distance\s+)?threshold', threshold, 'RELEVANCE_THRESHOLD'),
        (r'TOP_K\s*=\s*(\d+)', constant('ai/rag.py', 'TOP_K'), 'TOP_K'),
        (r'(\d{4})[- ]char(?:acter)?s? (?:context )?budget|context budget (\d{4})', constant('ai/rag.py', 'MAX_CONTEXT_CHARS'), 'MAX_CONTEXT_CHARS'),
        (r'MAX_HISTORY_MESSAGES\s*=\s*(\d+)', constant('ai/service.py', 'MAX_HISTORY_MESSAGES'), 'MAX_HISTORY_MESSAGES'),
    ]
    for doc in DOCS:
        text = read(doc)
        for pattern, actual, name in rules:
            for m in re.finditer(pattern, text, re.I):
                written = next(g for g in m.groups() if g)
                if float(written) != float(actual):
                    line = text.count('\n', 0, m.start()) + 1
                    problems.append(f'{doc}:{line}: says {written}, but {name} is {actual}')


def check_env_vars():
    """Every env var the settings read is documented in .env.example and README."""
    used = set()
    for path in [*sorted((ROOT / 'cheguia/settings').glob('*.py')), ROOT / 'gunicorn.conf.py']:
        used |= set(re.findall(
            r"(?:getenv\(|environ\.get\(|environ\[)\s*['\"]([A-Z_]+)['\"]", path.read_text(encoding='utf-8')))
    for doc in ('.env.example', 'README.md'):
        text = read(doc)
        for var in sorted(used):
            if not re.search(rf'\b{var}\b', text):
                problems.append(f'{doc}: {var} is read by the settings but not documented')


def check_paths():
    """Repo paths named in backticks must exist."""
    tops = {p.name for p in ROOT.iterdir() if p.is_dir()}
    for doc in DOCS:
        for path in sorted(set(re.findall(r'`([\w.\-]+/[\w.\-/]+\.(?:py|ts|tsx|sh|json|yml|yaml|md))`', read(doc)))):
            if path.split('/')[0] in tops and not (ROOT / path).exists():
                if 'e.g.' in read(doc) and path.startswith('kb/'):
                    continue  # example filename in ingest-kb
                problems.append(f'{doc}: `{path}` does not exist')


def check_kb():
    """Knowledge-base files obey the model's enums and ingest-kb's size limit."""
    model = read('documents/models.py')
    types = set(re.findall(r"\('(\w+)', '", model.split('DOCUMENT_TYPES')[1].split(']')[0]))
    languages = set(re.findall(r"\('(\w+)', '", model.split('LANGUAGE_CHOICES')[1].split(']')[0]))
    seen: dict[str, str] = {}
    for path in sorted((ROOT / 'kb').glob('*.json')):
        for doc in json.loads(path.read_text(encoding='utf-8')):
            title, where = doc.get('title', ''), f'kb/{path.name}'
            label = f'{where}: "{title[:60]}"'
            if title in seen:
                problems.append(f'{label} is also in {seen[title]}')
            seen[title] = where
            if not title or len(title) > 500:
                problems.append(f'{label}: title is empty or over 500 characters')
            if doc.get('document_type') not in types or doc.get('language') not in languages:
                problems.append(f'{label}: invalid document_type or language')
            if not doc.get('source_url'):
                problems.append(f'{label}: no source_url')
            if len(doc.get('content', '')) > 3000:
                problems.append(f'{label}: over 3000 characters, split it')


for check in (check_constants, check_env_vars, check_paths, check_kb):
    check()

print('\n'.join(problems) if problems else 'No drift found.')
sys.exit(1 if problems else 0)
