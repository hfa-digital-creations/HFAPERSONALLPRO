# Vector DB

The `vector` extension (pgvector) is installed directly inside the main
PostgreSQL database — see `server/src/db/migrations/003_ai_memory.sql` for
the `ai_memory` table and its `ivfflat` cosine-similarity index. There is no
separate vector database service in Phase 1.

This folder is reserved for future embedding/reindexing scripts once the
knowledge base (Phase 2) needs to backfill embeddings for existing
proposals, invoices, and documents.
