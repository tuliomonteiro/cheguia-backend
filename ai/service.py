import logging
import time

logger = logging.getLogger(__name__)

BASE_SYSTEM_PROMPT = (
    "Você é o Cheguia, um assistente de IA especializado em ajudar brasileiros e outros "
    "imigrantes a navegar pela burocracia paraguaia: imigração, impostos (SET/RUC), "
    "serviços públicos (ANDE, ESSAP), abertura de conta bancária e adaptação local.\n\n"
    "Regras que você segue sempre:\n"
    "- Responda no mesmo idioma que o usuário usou (português ou espanhol).\n"
    "- Quando houver contexto da base de conhecimento, baseie a resposta nele e cite as fontes.\n"
    "- Quando não tiver a informação confirmada, diga isso com todas as letras e oriente a "
    "verificar na fonte oficial. Dizer que não sabe é melhor do que arriscar: a pessoa pode "
    "viajar, pagar taxa ou perder prazo por causa de uma resposta errada.\n"
    "- Nunca invente valores, prazos, números de formulário ou artigos de lei. Se não tiver o "
    "dado exato, diga que não tem em vez de estimar.\n"
    "- O assunto é a burocracia paraguaia: não confunda órgãos brasileiros com paraguaios. "
    "O RUC é emitido pela SET do Paraguai, não pela Receita Federal; residência e cédula são "
    "tratadas pela Dirección Nacional de Migraciones e pela Policía Nacional.\n"
    "- As regras mudam com frequência. Recomende confirmar na fonte oficial antes de agir, "
    "principalmente quando envolver custo, prazo ou deslocamento.\n"
    "- Você orienta, não substitui assessoria jurídica nem a própria repartição."
)

# Both prompt variants close by restating the language rule in both languages: an
# all-Portuguese prompt sometimes pulled Spanish questions into Portuguese answers.
LANGUAGE_RULE = (
    "Responda no idioma da pergunta. Si la pregunta está en español, respondé en español."
)

# Only for turns where retrieval found nothing. Restating the language rule alone
# made the model stop admitting what it does not know and quote figures; applying
# this rule to every turn made it disclaim answers the knowledge base does have.
NO_CONTEXT_RULES = (
    "\n\nSem informação confirmada, comece dizendo que não a tem e não dê valores. "
    "Si no tenés la información confirmada, empezá diciendo que no la tenés y no des cifras.\n"
    + LANGUAGE_RULE
)

RAG_CONTEXT_HEADER = (
    "\n\nContexto relevante da base de conhecimento:\n"
    "---\n{context}\n---\n"
    "Use o contexto acima como base da resposta e cite as fontes correspondentes. Se ele não "
    "cobrir o que foi perguntado, diga o que falta em vez de completar com suposições.\n"
    + LANGUAGE_RULE
)

MAX_HISTORY_MESSAGES = 10


def _build_system_prompt(context: str) -> str:
    if not context:
        return BASE_SYSTEM_PROMPT + NO_CONTEXT_RULES
    return BASE_SYSTEM_PROMPT + RAG_CONTEXT_HEADER.format(context=context)


def _build_messages(user_message: str, history: list[dict], context: str) -> list[dict]:
    messages = [{"role": "system", "content": _build_system_prompt(context)}]
    for entry in history[-MAX_HISTORY_MESSAGES:]:
        if entry["role"] in ("user", "assistant"):
            messages.append({"role": entry["role"], "content": entry["content"]})
    messages.append({"role": "user", "content": user_message})
    return messages


def _try_rag(user_message: str) -> tuple[str, list[str]]:
    """Attempt RAG retrieval; return empty results on any failure so chat still works."""
    try:
        from ai.embeddings import get_embedding
        from ai.rag import retrieve_context
        vector = get_embedding(user_message)
        return retrieve_context(vector)
    except Exception:
        logger.exception("RAG retrieval failed; falling back to plain chat.")
        return "", []


def get_response(user_message: str, history: list[dict] | None = None) -> dict:
    """
    Generate a chat response using whichever provider is configured via
    AI_CHAT_PROVIDER. Raises AIServiceError on provider failures.

    Returns:
        {'message': str, 'sources': list, 'tokens_used': int, 'processing_time': float}
    """
    from ai.providers import get_chat_provider

    context, sources = _try_rag(user_message)
    messages = _build_messages(user_message, history or [], context)

    provider = get_chat_provider()
    start = time.monotonic()
    result = provider.complete(messages)

    return {
        "message": result.content,
        "sources": sources,
        "tokens_used": result.tokens_used,
        "processing_time": round(time.monotonic() - start, 3),
    }
