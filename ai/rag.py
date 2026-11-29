from pgvector.django import CosineDistance
from documents.models import Document

TOP_K = 5
MAX_CONTEXT_CHARS = 4000
# Cosine distance; lower = more similar. Raised from 0.3 after measuring real
# questions against the immigration corpus: the correct document ranked first
# for 11 of 12 queries, yet 0.3 discarded a third of them at 0.33-0.34 — cost
# and deadline questions especially — leaving the answer with no sources at all
# despite a perfect match. Move this only on evidence from eval_retrieval,
# whose no-match cases are what catch the false positives a looser bound admits.
RELEVANCE_THRESHOLD = 0.35


def retrieve_context(query_vector: list[float]) -> tuple[str, list[str]]:
    """
    Find the top-K most similar documents and return (context_text, sources).
    Returns ('', []) when no embedded documents exist or none are relevant enough.
    """
    docs = (
        Document.objects
        .exclude(embedding_vector=None)
        .annotate(distance=CosineDistance('embedding_vector', query_vector))
        .filter(distance__lte=RELEVANCE_THRESHOLD)
        .order_by('distance')[:TOP_K]
    )

    if not docs:
        return "", []

    parts: list[str] = []
    sources: list[str] = []
    total_chars = 0

    for doc in docs:
        remaining = MAX_CONTEXT_CHARS - total_chars
        if remaining <= 0:
            break
        excerpt = doc.content[:remaining]
        parts.append(f"### {doc.title}\n{excerpt}")
        total_chars += len(excerpt)
        if doc.source_url:
            sources.append(doc.source_url)

    return "\n\n".join(parts), sources
