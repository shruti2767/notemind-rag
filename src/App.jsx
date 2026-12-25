import { useState } from "react";
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { buildIndex, retrieve, generate } from "./rag.js";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

async function readFile(file) {
  if (!file.name.toLowerCase().endsWith(".pdf")) return file.text();
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  let text = "";
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    text += content.items.map((i) => i.str).join(" ") + "\n";
  }
  return text;
}

export default function App() {
  const [key, setKey] = useState("");
  const [model, setModel] = useState("gemini-3.8-flash");
  const [notes, setNotes] = useState("");
  const [index, setIndex] = useState([]);
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");

  async function run(label, task) {
    setBusy(label);
    setError("");
    try { await task(); } catch (e) { setError(e.message); }
    setBusy("");
  }

  const upload = (e) => {
    const file = e.target.files[0];
    if (file) run("Reading file…", async () => { setNotes(await readFile(file)); setFileName(file.name); setIndex([]); });
  };

  const indexNotes = () => run("Indexing notes…", async () => setIndex(await buildIndex(key, notes)));

  const ask = (e) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || busy) return;
    run("Searching your notes…", async () => {
      const sources = await retrieve(key, index, q);
      const answer = await generate(key, model, q, sources);
      setMessages((m) => [...m, { q, answer, sources }]);
      setQuestion("");
    });
  };

  const suggestions = ["Summarise my notes", "List the key terms", "What questions could be asked from this?"];

  return (
    <main>
      <aside>
        <h1>✦ NoteMind <em>AI</em></h1>
        <p className="tag">Answers from your own notes</p>

        <h3>1. Connect Gemini</h3>
        <input type="password" aria-label="Gemini API key" placeholder="Gemini API key" value={key} onChange={(e) => setKey(e.target.value)} />
        <input aria-label="Model" value={model} onChange={(e) => setModel(e.target.value)} />

        <h3>2. Add notes</h3>
        <label className="drop">
          <strong>{fileName || "Choose a file"}</strong>
          <span>PDF, TXT or MD</span>
          <input type="file" accept=".pdf,.txt,.md" onChange={upload} />
        </label>
        <textarea rows="5" aria-label="Notes" placeholder="Or paste your notes here" value={notes} onChange={(e) => { setNotes(e.target.value); setIndex([]); setFileName(""); }} />

        <h3>3. Index them</h3>
        <button onClick={indexNotes} disabled={!key || !notes.trim() || !!busy}>Index notes</button>
        <p className={index.length ? "status ready" : "status"}>{index.length ? `Ready: ${index.length} chunks indexed` : "Not indexed yet"}</p>
      </aside>

      <section>
        <div className="chat" aria-live="polite">
          {!messages.length && (
            <div className="empty">
              <h2>What would you like to revise?</h2>
              <p>{index.length ? "Pick a starter or type your own question." : "Finish the three steps to start asking."}</p>
              {suggestions.map((s) => (
                <button key={s} className="chip" disabled={!index.length} onClick={() => setQuestion(s)}>{s}</button>
              ))}
            </div>
          )}
          {messages.map((m, i) => (
            <article key={i}>
              <p className="question">{m.q}</p>
              <div className="card">
                <p className="answer">{m.answer}</p>
                <details>
                  <summary>Sources ({m.sources.length})</summary>
                  {m.sources.map((s) => (
                    <blockquote key={s.id}><b>[{s.id}]</b> similarity {s.score.toFixed(3)}<br />{s.text}</blockquote>
                  ))}
                </details>
              </div>
            </article>
          ))}
        </div>
        {busy && <p className="status" role="status">{busy}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <form onSubmit={ask}>
          <input aria-label="Question" placeholder="Ask about your notes" value={question} onChange={(e) => setQuestion(e.target.value)} />
          <button disabled={!index.length || !!busy || !question.trim()}>Ask</button>
        </form>
      </section>
    </main>
  );
}
