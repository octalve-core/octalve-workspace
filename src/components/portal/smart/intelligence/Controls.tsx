"use client";
import { useState } from "react";
import {
  card,
  input,
  button,
  date,
  type Config,
  type IntelligenceData,
} from "./types";
export function Controls({
  data,
  onSubmit,
  busy,
}: {
  data: IntelligenceData;
  onSubmit: (body: object) => Promise<boolean>;
  busy: boolean;
}) {
  const [config, setConfig] = useState<Config>(data.policy),
    [reason, setReason] = useState(""),
    [password, setPassword] = useState("");
  async function review(id: string, status: "APPLIED" | "REJECTED") {
    const credential = password;
    setPassword("");
    await onSubmit({ action: "review", id, status, password: credential });
  }
  return (
    <div className="space-y-4">
      <article className={card}>
        <h2 className="font-semibold">Knowledge versions</h2>
        <p className="mt-1 text-sm text-slate-500">
          Index releases are immutable. The website always uses its deployed
          public-source version; an approved index never overrides website
          facts.
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th>Corpus version</th>
                <th>Documents</th>
                <th>Indexed</th>
                <th>Policy</th>
              </tr>
            </thead>
            <tbody>
              {data.versions.map((v) => (
                <tr key={v.version} className="border-t border-slate-100">
                  <td className="py-3">
                    <code title={v.version}>{v.version.slice(0, 16)}</code>
                    <div className="text-xs text-slate-500">{v.model}</div>
                  </td>
                  <td>{v.documents}</td>
                  <td>{date(v.indexed_at)}</td>
                  <td>
                    {data.policy.approvedVersion === v.version
                      ? "Approved"
                      : "Retained"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!data.versions.length && (
          <p className="text-sm">No indexes imported.</p>
        )}
      </article>
      <form
        className={card + " space-y-3"}
        onSubmit={async (e) => {
          e.preventDefault();
          if (await onSubmit({ action: "propose", config, reason }))
            setReason("");
        }}
      >
        <h2 className="font-semibold">
          Propose runtime policy · revision {data.policy.revision}
        </h2>
        <p className="text-sm text-slate-500">
          {data.approvalMode === "single" ? "Single Super Admin approval is enabled; you may review your own proposal with fresh password verification." : "A different Super Admin must approve with fresh password verification."} Control is opt-in on Holding;
          environment feature flags remain upper bounds. Rollback restores a
          prior policy, not a website deployment.
        </p>
        <label className="block text-sm">
          Approved index
          <select
            className={input}
            value={config.approvedVersion ?? ""}
            onChange={(e) =>
              setConfig({
                ...config,
                approvedVersion: e.target.value || null,
                hybrid: e.target.value ? config.hybrid : false,
              })
            }
          >
            <option value="">None — lexical only</option>
            {data.versions.map((v) => (
              <option key={v.version} value={v.version}>
                {v.version.slice(0, 16)} · {v.documents} docs
              </option>
            ))}
          </select>
        </label>
        <label className="flex gap-2 text-sm">
          <input
            type="checkbox"
            checked={config.hybrid}
            disabled={!config.approvedVersion}
            onChange={(e) => setConfig({ ...config, hybrid: e.target.checked })}
          />
          Enable controlled hybrid retrieval (requires qualifying evaluation)
        </label>
        <label className="block text-sm">
          Preferred configured provider
          <select
            className={input}
            value={config.preferredProvider}
            onChange={(e) =>
              setConfig({
                ...config,
                preferredProvider: e.target
                  .value as Config["preferredProvider"],
              })
            }
          >
            <option value="environment">Server default</option>
            <option value="openai">OpenAI</option>
            <option value="gemini">Gemini</option>
          </select>
        </label>
        <label className="flex gap-2 text-sm">
          <input
            type="checkbox"
            checked={config.allowFallback}
            onChange={(e) =>
              setConfig({ ...config, allowFallback: e.target.checked })
            }
          />
          Permit fallback if enabled on server
        </label>
        <label className="block text-sm">
          Reason for change
          <textarea
            className={input}
            required
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <button className={button} disabled={busy}>
          Submit for review
        </button>
      </form>
      <article className={card}>
        <h2 className="font-semibold">Publishing and rollback history</h2>
        <label className="mt-3 block text-sm">
          Re-enter your Workspace password to approve or reject a pending proposal
          <input className={input} type="password" autoComplete="current-password"
            value={password} onChange={(e) => setPassword(e.target.value)} maxLength={128} />
        </label>
        <div className="mt-4 space-y-3">
          {data.requests.map((r) => (
            <div
              key={r.id}
              className="rounded-lg border border-slate-200 p-3 text-sm"
            >
              <div className="flex flex-wrap justify-between gap-2">
                <strong>{r.status}</strong>
                <span>{date(r.created_at)}</span>
              </div>
              <p className="my-2 break-words">{r.reason}</p>
              <p className="text-xs">
                Base revision {r.base_revision} · {r.config.preferredProvider} ·
                hybrid {r.config.hybrid ? "on" : "off"} ·{" "}
                {r.config.approvedVersion?.slice(0, 12) ?? "no index"}
              </p>
              <p className="mt-1 break-all text-xs text-slate-500">
                Author: {r.author_id ?? "Removed administrator"} · Reviewer: {r.reviewer_id ?? "Not recorded"}
                {r.reviewed_at ? " · " + date(r.reviewed_at) : ""}
              </p>
              {r.status === "PENDING" && r.author_id && (data.approvalMode === "single" || r.author_id !== data.actorId) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy || !password}
                    className={button}
                    onClick={() => void review(r.id, "APPLIED")}
                  >
                    Approve and apply
                  </button>
                  <button
                    type="button"
                    disabled={busy || !password}
                    className="rounded-lg border border-slate-300 px-3 py-2"
                    onClick={() => void review(r.id, "REJECTED")}
                  >
                    Reject
                  </button>
                </div>
              )}
              {r.prior_config && (
                <button
                  type="button"
                  className="mt-3 text-[#0064E0] underline"
                  onClick={() => {
                    setConfig(r.prior_config!);
                    setReason("Rollback to policy preceding " + r.id);
                  }}
                >
                  Prepare rollback proposal
                </button>
              )}
            </div>
          ))}
        </div>
        {!data.requests.length && (
          <p className="text-sm">No policy requests.</p>
        )}
      </article>
    </div>
  );
}
