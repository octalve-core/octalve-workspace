"use client";
import { useCallback, useEffect, useState } from "react";
import { Overview } from "./Overview";
import { Providers } from "./Providers";
import { Quality } from "./Quality";
import { Controls } from "./Controls";
import type { IntelligenceData } from "./types";
const tabs = [
  "Overview",
  "Knowledge & policy",
  "Quality & support",
  "Providers & usage",
] as const;
export function IntelligenceCentre() {
  const [data, setData] = useState<IntelligenceData | null>(null),
    [days, setDays] = useState(30),
    [tab, setTab] = useState<(typeof tabs)[number]>("Overview"),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    setStatus("");
    try {
      const r = await fetch("/api/smart/intelligence?days=" + days, {
        cache: "no-store",
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setData(d);
    } catch (e) {
      setData(null);
      setStatus(e instanceof Error ? e.message : "Unable to load intelligence");
    }
  }, [days]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  async function submit(body: object) {
    setBusy(true);
    setStatus("");
    try {
      const r = await fetch("/api/smart/intelligence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      await refresh();
      setStatus("Policy request saved.");
      return true;
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Request failed");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="min-w-0 space-y-5 text-slate-900">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">
            Octalve Smart Intelligence Centre
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Knowledge governance, service quality and operating performance.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-sm">
            Period{" "}
            <select
              className="rounded-lg border border-slate-300 bg-white p-2"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
            >
              {[7, 30, 90].map((n) => (
                <option key={n} value={n}>
                  {n} days
                </option>
              ))}
            </select>
          </label>
          <button
            className="rounded-lg border border-slate-300 bg-white p-2 text-sm"
            onClick={() => void refresh()}
          >
            Refresh
          </button>
        </div>
      </header>
      <nav
        aria-label="Intelligence sections"
        className="flex flex-wrap gap-2 border-b border-slate-200 pb-2"
      >
        {tabs.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            aria-pressed={tab === t}
            className={
              "rounded-lg px-3 py-2 text-sm font-medium " +
              (t === tab
                ? "bg-[#0064E0] text-white"
                : "text-slate-700 hover:bg-slate-100")
            }
          >
            {t}
          </button>
        ))}
      </nav>
      {status && (
        <p
          role="status"
          className="rounded-lg border border-slate-200 bg-white p-3 text-sm"
        >
          {status}
        </p>
      )}
      {!data && !status && (
        <p role="status" className="text-sm text-slate-500">
          Loading intelligence…
        </p>
      )}
      {data && tab === "Overview" && <Overview data={data} />}
      {data && tab === "Knowledge & policy" && (
        <Controls data={data} onSubmit={submit} busy={busy} />
      )}
      {data && tab === "Quality & support" && <Quality data={data} />}
      {data && tab === "Providers & usage" && <Providers data={data} />}
    </section>
  );
}
