"""`python -m app.rag.ingest` (from apps/api): chunk knowledge/*.md and, if an
OpenAI key + model are configured, embed every chunk into knowledge/embeddings.json.
Without a key it reports the chunk count and exits cleanly (Demo Mode = BM25)."""

from __future__ import annotations

import json
import sys

from app.rag.chunker import load_chunks
from app.rag.embeddings import EMBEDDINGS_FILE, EmbeddingEntry, EmbeddingFile, content_hash
from app.rag.retriever import to_document
from app.settings import get_settings


def main() -> int:
    settings = get_settings()
    chunks = load_chunks(settings.knowledge_dir)
    print(f"Chunked {len(chunks)} sections from {settings.knowledge_dir}")
    if not settings.openai_api_key.get_secret_value().strip():
        print("OPENAI_API_KEY not set: skipping embeddings (BM25-only retrieval).")
        return 0
    from langchain_openai import OpenAIEmbeddings

    embedder = OpenAIEmbeddings(
        model=settings.openai_embedding_model, openai_api_key=settings.openai_api_key
    )
    texts = [to_document(c).page_content for c in chunks]
    vectors = embedder.embed_documents(texts)
    file = EmbeddingFile(
        model=settings.openai_embedding_model,
        chunks={
            c.chunk_id: EmbeddingEntry(hash=content_hash(t), vector=v)
            for c, t, v in zip(chunks, texts, vectors, strict=True)
        },
    )
    out = settings.knowledge_dir / EMBEDDINGS_FILE
    out.write_text(json.dumps(file.model_dump(), separators=(",", ":")), "utf-8")
    print(f"Wrote {len(vectors)} vectors to {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
