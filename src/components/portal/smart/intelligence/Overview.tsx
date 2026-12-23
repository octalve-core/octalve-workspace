import { card, num, percent, type IntelligenceData } from "./types";
export function Overview({ data }: { data: IntelligenceData }) {
  const t = data.turns,
    totalFeedback = data.feedback.reduce((n, f) => n + f.count, 0),
    helpful = data.feedback.find((f) => f.rating === "helpful")?.count ?? 0;
  const metrics = [
    ["Recorded answers", num(t.total)],
    ["Completion rate", percent(t.complete, t.total)],
    ["Helpful feedback", percent(helpful, totalFeedback)],
    ["Response time (p95)", t.total ? num(t.p95_ms) + " ms" : "—"],
    ["Strong retrieval match", percent(t.strong, t.total)],
    ["Retrieval time (p95)", t.total ? num(t.retrieval_p95_ms) + " ms" : "—"],
    ["Hybrid retrieval", percent(t.hybrid, t.total)],
    ["Direct factual answers", num(t.direct)],
  ];
  const max = Math.max(1, ...data.trend.map((d) => d.total));
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map(([label, value]) => (
          <article key={label} className={card}>
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-2 text-2xl font-bold tabular-nums">{value}</p>
          </article>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <article className={card}>
          <h2 className="font-semibold">Daily completed responses</h2>
          <p className="mt-1 text-sm text-slate-500">
            Blue: completed · grey: other outcomes (UTC)
          </p>
          {data.trend.length ? (
            <div className="mt-4 max-h-72 space-y-2 overflow-y-auto">
              {data.trend.map((d) => (
                <div
                  key={d.day}
                  className="grid grid-cols-[86px_1fr_64px] items-center gap-2 text-xs"
                >
                  <span>{d.day}</span>
                  <div
                    className="h-3 rounded bg-slate-100"
                    title={d.complete + " of " + d.total + " completed"}
                  >
                    <div
                      className="h-full rounded bg-slate-300"
                      style={{ width: (100 * d.total) / max + "%" }}
                    >
                      <div
                        className="h-full rounded bg-[#0064E0]"
                        style={{
                          width:
                            (100 * d.complete) / Math.max(d.total, 1) + "%",
                        }}
                      />
                    </div>
                  </div>
                  <span className="text-right tabular-nums">
                    {d.complete}/{d.total}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="py-8 text-sm text-slate-500">
              No recorded traffic in this time range.
            </p>
          )}
        </article>
        <article className={card}>
          <h2 className="font-semibold">Response outcomes</h2>
          <dl className="mt-3 space-y-2 text-sm">
            {[
              ["Complete", t.complete],
              ["Partial", t.partial],
              ["Failed", t.failed],
              ["Cancelled", t.cancelled],
            ].map(([k, v]) => (
              <div
                key={k}
                className="flex justify-between border-b border-slate-100 py-2"
              >
                <dt>{k}</dt>
                <dd className="font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-slate-500">
            Metrics are best-effort and do not contain conversation text.
            Completion is not an accuracy guarantee.
          </p>
        </article>
      </div>
    </div>
  );
}
