"use client";
import { useCallback, useEffect, useState } from "react";
type Data = {
  feedback: { version: string; rating: string; count: number }[];
  proposals: {
    id: string;
    title: string;
    source_path: string;
    draft: string;
    status: string;
  }[];
};
const input = "w-full rounded-lg border border-slate-300 p-2";
const btn = "rounded-lg bg-[#0064E0] px-3 py-2 text-white disabled:opacity-50";
export function LearningReview() {
  const [data, setData] = useState<Data | null>(null),
    [title, setTitle] = useState(""),
    [source, setSource] = useState(""),
    [draft, setDraft] = useState(""),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/smart/learning", { cache: "no-store" });
      if (!r.ok) throw new Error();
      setData(await r.json());
    } catch {
      setStatus("Learning review is not available.");
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  async function submit(payload: object, clear = false) {
    setBusy(true);
    setStatus("");
    try {
      const r = await fetch("/api/smart/learning", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      if (clear) {
        setTitle("");
        setSource("");
        setDraft("");
      }
      await refresh();
      setStatus("Saved.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold">Smart learning review</h1>
      <p className="text-sm">
        Feedback is anonymous and contains no chat messages. Approved drafts
        require a separate public-source update, evaluation and re-index before
        they affect Smart.
      </p>
      {status && <p role="status">{status}</p>}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold">Feedback by knowledge version</h2>
        <ul className="mt-2 space-y-1 text-sm">
          {data?.feedback.map((f) => (
            <li key={f.version + f.rating}>
              {f.version.slice(0, 12)} · {f.rating} · {f.count}
            </li>
          ))}
        </ul>
      </div>
      <form
        className="space-y-2 rounded-xl border border-slate-200 bg-white p-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit({ action: "propose", title, source, draft }, true);
        }}
      >
        <h2 className="font-semibold">Propose a public knowledge correction</h2>
        <label className="block text-sm">
          Title
          <input
            required
            maxLength={160}
            className={input}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          Public source path
          <input
            required
            placeholder="/models/lab"
            maxLength={250}
            className={input}
            value={source}
            onChange={(e) => setSource(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          Draft (public information only)
          <textarea
            required
            maxLength={4000}
            rows={5}
            className={input}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
        </label>
        <button className={btn} disabled={busy || !data}>
          Submit for independent review
        </button>
      </form>
      {data?.proposals.map((p) => (
        <article
          key={p.id}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
        >
          <h2 className="font-semibold">{p.title}</h2>
          <p className="text-sm">
            {p.source_path} · {p.status}
          </p>
          <p className="whitespace-pre-wrap break-words">{p.draft}</p>
          {p.status === "PENDING" && (
            <div className="flex gap-2">
              {["APPROVED", "REJECTED"].map((s) => (
                <button
                  type="button"
                  key={s}
                  disabled={busy}
                  className={btn}
                  onClick={() =>
                    void submit({ action: "review", id: p.id, status: s })
                  }
                >
                  {s === "APPROVED" ? "Approve" : "Reject"}
                </button>
              ))}
            </div>
          )}
        </article>
      ))}
    </section>
  );
}
