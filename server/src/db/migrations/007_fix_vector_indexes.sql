-- ivfflat is an *approximate* nearest-neighbor index. With `lists = 100` on
-- tables holding only a handful of rows, most lists are empty and a probe
-- count of 1 (the default) can miss the true nearest neighbors entirely —
-- semantic search silently returns wrong/partial results with no error.
--
-- Drop the indexes for now; pgvector falls back to an exact brute-force
-- scan, which is correct and plenty fast until these tables reach roughly
-- 10k+ rows. Re-add an ivfflat (or HNSW) index once there's real data
-- volume, with `lists` set to roughly rows/1000 (minimum ~10).
DROP INDEX IF EXISTS idx_ai_memory_embedding;
DROP INDEX IF EXISTS idx_knowledge_chunks_embedding;
