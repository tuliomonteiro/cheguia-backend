"""
Report what production would actually hand the model for each eval question.

    python manage.py shell < .claude/skills/improve-answers/probe.py
    CASES=bundled python manage.py shell < .claude/skills/improve-answers/probe.py
    CASES=/path/to/other.json python manage.py shell < ...

Unlike eval_retrieval's hit@k, a case passes only if an expected document
survives the relevance threshold, TOP_K and the context budget in ai/rag.py.
Reads the database; writes only to EmbeddingCache, as any chat question does.
"""
import json
import os
from collections import Counter

from pgvector.django import CosineDistance

from ai.embeddings import get_embedding
from ai.rag import MAX_CONTEXT_CHARS, RELEVANCE_THRESHOLD, TOP_K
from documents.models import Document


def load_cases():
    path = os.getenv('CASES', '.claude/skills/improve-answers/cases.json')
    if path == 'bundled':
        from documents.management.commands.eval_retrieval import FIXTURE
        return FIXTURE
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def judge(case, titles):
    expected = set(case['expected_titles'])
    ranked = list(
        Document.objects.exclude(embedding_vector=None)
        .annotate(distance=CosineDistance('embedding_vector', get_embedding(case['query'])))
        .order_by('distance')[:TOP_K]
    )
    relevant = [d for d in ranked if d.distance <= RELEVANCE_THRESHOLD]
    delivered, used = [], 0
    for doc in relevant:  # same budget walk as ai.rag.retrieve_context
        if used >= MAX_CONTEXT_CHARS:
            break
        delivered.append(doc)
        used += len(doc.content[:MAX_CONTEXT_CHARS - used])

    top = ranked[0]
    if not expected:
        return ('FALSE SOURCE' if relevant else 'CORRECTLY EMPTY'), top
    if not expected & titles:
        return 'MISSING', top
    for verdict, docs in (('DELIVERED', delivered), ('CUT', relevant), ('TOO FAR', ranked)):
        match = next((d for d in docs if d.title in expected), None)
        if match:
            return verdict, match
    return 'WRONG DOC', top


def main():
    titles = set(Document.objects.exclude(embedding_vector=None).values_list('title', flat=True))
    if not titles:
        print('No embedded documents: run ingest_documents first.')
        return
    cases = load_cases()
    counts = Counter()
    for case in cases:
        verdict, doc = judge(case, titles)
        counts[verdict] += 1
        print(f"{verdict:<16}{doc.distance:.3f}  {case['query']}\n{'':<23}-> {doc.title}")
    answerable = sum(1 for c in cases if c['expected_titles'])
    print(f"\ndelivered: {counts['DELIVERED']}/{answerable}   "
          f"false sources: {counts['FALSE SOURCE']}/{len(cases) - answerable}   "
          f"(threshold {RELEVANCE_THRESHOLD}, {len(titles)} documents)")
    print('  '.join(f'{k}={v}' for k, v in sorted(counts.items())))


main()
