const API = "https://generativelanguage.googleapis.com/v1beta/models";
const EMBED = "gemini-embedding-001";
const FALLBACKS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];

async function call(key, path, body) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API}/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data;
    if (![429, 500, 503].includes(res.status) || attempt === 2) {
      const err = new Error(data.error?.message || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
  }
}

// 1. Chunk: overlapping windows of words
export function chunk(text, size = 180, overlap = 40) {
  const words = text.split(/\s+/).filter(Boolean);
  const out = [];
  for (let i = 0; i < words.length; i += size - overlap) {
    out.push(words.slice(i, i + size).join(" "));
    if (i + size >= words.length) break;
  }
  return out;
}

// 2. Embed: turn text into vectors (max 100 per request)
async function embed(key, texts, taskType) {
  const vectors = [];
  for (let i = 0; i < texts.length; i += 100) {
    const data = await call(key, `${EMBED}:batchEmbedContents`, {
      requests: texts.slice(i, i + 100).map((text) => ({
        model: `models/${EMBED}`,
        taskType,
        content: { parts: [{ text }] },
      })),
    });
    vectors.push(...data.embeddings.map((e) => e.values));
  }
  return vectors;
}

export async function buildIndex(key, text) {
  const chunks = chunk(text);
  const vectors = await embed(key, chunks, "RETRIEVAL_DOCUMENT");
  return chunks.map((text, i) => ({ id: i + 1, text, vector: vectors[i] }));
}

// 3. Retrieve: rank chunks by cosine similarity
function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export async function retrieve(key, index, question, k = 4) {
  const [q] = await embed(key, [question], "RETRIEVAL_QUERY");
  return index
    .map((c) => ({ ...c, score: cosine(q, c.vector) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

// 4. Generate: answer using only the retrieved chunks
export async function generate(key, model, question, sources) {
  const context = sources.map((s) => `[${s.id}] ${s.text}`).join("\n\n");
  const body = {
    systemInstruction: { parts: [{ text:
      "Answer only from the context. Cite chunk numbers like [2]. If the answer is not there, say the notes do not cover it." }] },
    contents: [{ role: "user", parts: [{ text: `Context:\n${context}\n\nQuestion: ${question}` }] }],
  };
  let data, lastError;
  for (const m of new Set([model.trim(), ...FALLBACKS])) {
    try {
      data = await call(key, `${m}:generateContent`, body);
      break;
    } catch (err) {
      // only move on if this model is busy, rate limited or unavailable
      if (![404, 429, 500, 503].includes(err.status)) throw err;
      lastError = err;
    }
  }
  if (!data) throw lastError;
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "The model returned no answer. Try rephrasing.";
}
