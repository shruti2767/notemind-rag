# NoteMind: a RAG mini project
Run (Node 18+): `npm install`, then `npm run dev`, and open http://localhost:5173

## How it works
1. Chunk: notes are split into 180-word pieces with 40 words of overlap.
2. Embed: each piece becomes a vector (gemini-embedding-001).
3. Retrieve: the question is embedded and the 4 closest pieces are picked by cosine similarity.
4. Generate: Gemini answers from those pieces only and cites them.

## Limits
- The index lives in memory, so re-index after a refresh.
- Scanned (image-only) PDFs have no extractable text.
- The key is used in the browser: fine for a local demo, but use a backend before deploying.
