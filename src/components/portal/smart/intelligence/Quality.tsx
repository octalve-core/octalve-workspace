import { card, num, percent, date, type IntelligenceData } from "./types";
export function Quality({ data }: { data: IntelligenceData }) {
  const feedback = data.feedback.reduce((n, f) => n + f.count, 0);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <article className={card}>
        <h2 className="font-semibold">Answer feedback</h2>
        <p className="text-sm text-slate-500">
          {num(feedback)} submitted ratings · not all visitors respond
        </p>
        <dl className="mt-3 space-y-3">
          {data.feedback.map((f) => (
            <div key={f.rating}>
              <div className="flex justify-between text-sm">
                <dt className="capitalize">{f.rating}</dt>
                <dd>
                  {num(f.count)} ({percent(f.count, feedback)})
                </dd>
              </div>
              <div className="mt-1 h-2 rounded bg-slate-100">
                <div
                  className="h-2 rounded bg-[#0064E0]"
                  style={{
                    width:
                      percent(f.count, feedback) === "—"
                        ? "0%"
                        : percent(f.count, feedback),
                  }}
                />
              </div>
            </div>
          ))}
        </dl>
        {!feedback && (
          <p className="mt-4 text-sm text-slate-500">Awaiting feedback.</p>
        )}
      </article>
      <article className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Support ticket status</h2>
          <a
            href="/admin/support"
            className="text-sm font-medium text-[#0064E0]"
          >
            Open support desk
          </a>
        </div>
        <p className="text-xs text-slate-500">Current tickets, all dates</p>
        <div className="mt-3 space-y-2 text-sm">
          {data.tickets.map((t) => (
            <div
              key={t.category + t.status}
              className="flex justify-between border-b border-slate-100 pb-2"
            >
              <span className="capitalize">
                {t.category} · {t.status.toLowerCase().replaceAll("_", " ")}
              </span>
              <strong>{t.count}</strong>
            </div>
          ))}
          {!data.tickets.length && <p>No tickets.</p>}
        </div>
      </article>
      <article className={card + " lg:col-span-2"}>
        <div className="flex flex-wrap justify-between gap-2">
          <h2 className="font-semibold">Knowledge gaps</h2>
          <a
            href="/admin/learning"
            className="text-sm font-medium text-[#0064E0]"
          >
            Open learning review
          </a>
        </div>
        <p className="text-xs text-slate-500">
          Aggregate negative ratings by corpus version. No private question text
          is retained.
        </p>
        <div className="mt-3 space-y-2 text-sm">
          {data.gaps.map((g) => (
            <div
              key={g.version + g.rating}
              className="flex flex-wrap justify-between gap-2 border-b border-slate-100 pb-2"
            >
              <span>
                {g.version.slice(0, 12)} ·{" "}
                <span className="capitalize">{g.rating}</span>
              </span>
              <strong>{g.count}</strong>
            </div>
          ))}
          {!data.gaps.length && <p>No negative feedback recorded.</p>}
        </div>
      </article>
      <article className={card + " lg:col-span-2"}>
        <h2 className="font-semibold">Retrieval evaluation history</h2>
        <p className="text-xs text-slate-500">
          Benchmarks are separate from live completion and feedback.
        </p>
        <div className="mt-4 space-y-3">
          {data.evaluations.map((e) => (
            <details
              key={e.id}
              className="rounded-lg border border-slate-200 p-3"
            >
              <summary className="cursor-pointer text-sm font-medium">
                {e.mode} · {e.version.slice(0, 12)} · {e.cases} cases · Recall{" "}
                {percent(e.recall, 1)} · {date(e.created_at)}
              </summary>
              <p className="mt-2 text-sm">
                MRR {percent(e.mrr, 1)} · Abstention {percent(e.abstention, 1)}{" "}
                · challenge recall {percent(e.challenge_recall, 1)} (
                {e.challenge_cases} cases) · hybrid results in {e.hybrid_cases}{" "}
                cases
              </p>
              <p className="mt-1 break-all text-xs text-slate-500">
                Dataset SHA256: {e.dataset_hash}
              </p>
              <div className="mt-3 overflow-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr>
                      <th>Locale</th>
                      <th>Cases</th>
                      <th>Recall@5</th>
                      <th>MRR@5</th>
                      <th>Abstention</th>
                    </tr>
                  </thead>
                  <tbody>
                    {e.locales.map((l) => (
                      <tr key={l.locale} className="border-t border-slate-100">
                        <td className="py-2">{l.locale}</td>
                        <td>{l.count}</td>
                        <td>{percent(l.recall, 1)}</td>
                        <td>{percent(l.mrr, 1)}</td>
                        <td>
                          {l.abstention === null
                            ? "—"
                            : percent(l.abstention, 1)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          ))}
        </div>
        {!data.evaluations.length && (
          <p className="mt-3 text-sm">No imported evaluation results.</p>
        )}
      </article>
    </div>
  );
}
