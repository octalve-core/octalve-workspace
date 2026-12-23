import { card, num, type IntelligenceData } from "./types";
export function Providers({ data }: { data: IntelligenceData }) {
  const metered = data.providers.reduce((n, p) => n + p.metered, 0),
    calls = data.providers.reduce((n, p) => n + p.calls, 0);
  const allCost =
    data.providers.length > 0 &&
    data.providers.every((p) => p.estimatedCostUsd !== null);
  return (
    <article className={card}>
      <h2 className="font-semibold">Provider usage and operating costs</h2>
      <p className="mt-1 text-sm text-slate-500">
        Observed provider calls, including continuations and embedding requests.
        Missing usage is not assumed to be zero.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {[
          ["Calls", num(calls)],
          ["Metered calls", num(metered)],
          [
            "Estimated cost (USD)",
            allCost
              ? "$" +
                data.providers
                  .reduce((n, p) => n + (p.estimatedCostUsd ?? 0), 0)
                  .toFixed(4)
              : "Not available",
          ],
        ].map(([l, v]) => (
          <div key={l} className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs text-slate-500">{l}</p>
            <p className="mt-1 text-xl font-semibold">{v}</p>
          </div>
        ))}
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-slate-500">
              <th className="p-2">Provider / model</th>
              <th>Calls</th>
              <th>Failures</th>
              <th>Avg. latency</th>
              <th>Input tokens*</th>
              <th>Output tokens*</th>
              <th>Estimated USD</th>
            </tr>
          </thead>
          <tbody>
            {data.providers.map((p) => (
              <tr
                key={p.provider + p.model + p.operation}
                className="border-t border-slate-100"
              >
                <td className="p-2">
                  <strong className="capitalize">{p.provider}</strong>
                  <p className="text-xs">
                    {p.model} · {p.operation}
                  </p>
                </td>
                <td>{num(p.calls)}</td>
                <td>{p.failed}</td>
                <td>{p.duration_ms} ms</td>
                <td>{p.metered ? num(p.input_tokens) : "—"}</td>
                <td>{p.metered ? num(p.output_tokens) : "—"}</td>
                <td>
                  {p.estimatedCostUsd === null
                    ? "—"
                    : "$" + p.estimatedCostUsd.toFixed(4)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!data.providers.length && (
        <p className="mt-3 text-sm text-slate-500">
          No observed provider calls yet.
        </p>
      )}
      <p className="mt-3 text-xs text-slate-500">
        *Reported usage only. Estimates use configured USD-per-million-token
        rates, not actual invoices, and exclude discounts, tax and unmetered
        charges. Secrets and model credentials are managed in server
        configuration.
      </p>
    </article>
  );
}
