"use client";
import { useCallback, useEffect, useState } from "react";
import type { Role } from "@/lib/types";

type Ticket = {
  id: string;
  subject: string;
  category: string;
  status: string;
  assignee_id?: string;
  updated_at: string;
};
type Message = {
  id: string;
  author_role: string;
  body: string;
  internal: boolean;
  created_at: string;
};
type List = {
  tickets: Ticket[];
  next: string | null;
  projects: {
    id: string;
    title: string;
    projectCode: string;
    status: string;
    phases: { status: string }[];
  }[];
  staff: { id: string; name: string }[];
};
type Thread = { messages: Message[]; next: string | null; status: string };
const box = "rounded-xl border border-slate-200 bg-white p-4 text-slate-900";
const input =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900";
const primary =
  "rounded-lg bg-[#0064E0] px-4 py-2 font-medium text-white disabled:opacity-50";
const label = (s: string) =>
  s
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
async function get<T>(path: string): Promise<T> {
  const r = await fetch(path, { cache: "no-store" });
  if (!r.ok) throw new Error("Unable to load support");
  return r.json();
}
export function SupportDesk({ role }: { role: Role }) {
  const [data, setData] = useState<List | null>(null),
    [selected, setSelected] = useState(""),
    [thread, setThread] = useState<Thread | null>(null);
  const [subject, setSubject] = useState(""),
    [message, setMessage] = useState(""),
    [category, setCategory] = useState("general"),
    [code, setCode] = useState(""),
    [consent, setConsent] = useState(false);
  const [reply, setReply] = useState(""),
    [internal, setInternal] = useState(false),
    [assignee, setAssignee] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [messageId, setMessageId] = useState(""),
    [requestId, setRequestId] = useState("");
  const refresh = useCallback(async () => {
    try {
      const fresh = await get<List>("/api/smart/support");
      setData((previous) =>
        previous && previous.tickets.length > 50
          ? {
              ...fresh,
              tickets: [
                ...fresh.tickets,
                ...previous.tickets.filter(
                  (t) => !fresh.tickets.some((x) => x.id === t.id),
                ),
              ],
              next: previous.next,
            }
          : fresh,
      );
    } catch {
      setError("Support desk is temporarily unavailable.");
    }
  }, []);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 20000);
    return () => clearInterval(timer);
  }, [refresh]);
  useEffect(() => {
    if (!selected) return;
    let active = true;
    const load = async () => {
      try {
        const d = await get<Thread>(
          "/api/smart/support?id=" + encodeURIComponent(selected),
        );
        if (active)
          setThread((previous) =>
            previous && previous.messages.length > 50
              ? {
                  ...d,
                  messages: [
                    ...previous.messages.filter(
                      (m) => !d.messages.some((x) => x.id === m.id),
                    ),
                    ...d.messages,
                  ],
                  next: previous.next,
                }
              : d,
          );
      } catch {
        if (active) {
          setThread(null);
          setError("Ticket unavailable.");
        }
      }
    };
    void load();
    const timer = setInterval(() => void load(), 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [selected]);
  async function submit(payload: object, onSuccess?: () => void) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/smart/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Request failed");
      onSuccess?.();
      await refresh();
      if (d.id === selected)
        setThread(
          await get<Thread>(
            "/api/smart/support?id=" + encodeURIComponent(selected),
          ),
        );
      else if (d.id) {
        setThread(null);
        setSelected(d.id);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-4">
      <header>
        <h1 className="text-2xl font-bold">Support desk</h1>
        <p className="text-sm text-slate-500">
          Contact the Octalve team and follow your support requests.
        </p>
      </header>
      {error && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </p>
      )}
      {role === "CLIENT" && (
        <>
          <form
            className={box + " space-y-3"}
            onSubmit={(e) => {
              e.preventDefault();
              const nonce = requestId || crypto.randomUUID();
              setRequestId(nonce);
              void submit(
                {
                  action: code.trim() ? "redeem" : "create",
                  subject,
                  message,
                  category,
                  code: code.trim(),
                  consent,
                  requestId: nonce,
                },
                () => {
                  setSubject("");
                  setMessage("");
                  setCode("");
                  setConsent(false);
                  setRequestId("");
                },
              );
            }}
          >
            <h2 className="font-semibold">New support request</h2>
            <label className="block text-sm">
              Smart reference (optional)
              <input
                className={input}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  setRequestId("");
                }}
                maxLength={32}
              />
            </label>
            {code.trim() ? (
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                />
                Redeem this reference in my account. No AI transcript is
                imported.
              </label>
            ) : (
              <label className="block text-sm">
                Category
                <select
                  className={input}
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {["general", "service", "project", "billing"].map((c) => (
                    <option key={c} value={c}>
                      {label(c)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="block text-sm">
              Subject
              <input
                className={input}
                required
                maxLength={160}
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value);
                  setRequestId("");
                }}
              />
            </label>
            <label className="block text-sm">
              How can we help?
              <textarea
                className={input}
                required
                maxLength={4000}
                rows={3}
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                  setRequestId("");
                }}
              />
            </label>
            <button
              disabled={busy || !data || (!!code.trim() && !consent)}
              className={primary}
            >
              Submit request
            </button>
          </form>
          {!!data?.projects.length && (
            <div className={box}>
              <h2 className="mb-2 font-semibold">Your project status</h2>
              <ul className="space-y-2 text-sm">
                {data.projects.map((p) => (
                  <li
                    key={p.id}
                    className="flex flex-wrap justify-between gap-2 border-b border-slate-100 pb-2"
                  >
                    <a
                      className="text-[#0064E0] underline"
                      href={"/client/projects/" + encodeURIComponent(p.id)}
                    >
                      {p.title} · {p.projectCode}
                    </a>
                    <span>
                      {label(p.status)} · {p.phases.length} phases
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(220px,1fr)_minmax(0,2fr)]">
        <div className={box + " space-y-2"}>
          <h2 className="font-semibold">Tickets</h2>
          {data?.tickets.map((t) => (
            <button
              type="button"
              key={t.id}
              onClick={() => {
                setSelected(t.id);
                setThread(null);
                setInternal(false);
                setReply("");
                setMessageId("");
                setAssignee(t.assignee_id || "");
              }}
              className={
                "block w-full rounded-lg border p-3 text-left text-sm " +
                (selected === t.id
                  ? "border-[#0064E0] bg-blue-50"
                  : "border-slate-200")
              }
            >
              <strong className="break-words">{t.subject}</strong>
              <span className="mt-1 block text-xs text-slate-600">
                {label(t.status)} · {label(t.category)}
              </span>
            </button>
          ))}
          {data?.tickets.length === 0 && (
            <p className="text-sm text-slate-500">No support requests.</p>
          )}
          {data?.next && (
            <button
              className="text-[#0064E0] underline"
              onClick={async () => {
                try {
                  const page = await get<List>(
                    "/api/smart/support?cursor=" +
                      encodeURIComponent(data.next ?? ""),
                  );
                  setData({
                    ...data,
                    tickets: [
                      ...data.tickets,
                      ...page.tickets.filter(
                        (t) => !data.tickets.some((x) => x.id === t.id),
                      ),
                    ],
                    next: page.next,
                  });
                } catch {
                  setError("Unable to load more tickets.");
                }
              }}
            >
              More tickets
            </button>
          )}
        </div>
        <div className={box + " min-w-0 space-y-3"}>
          {!selected ? (
            <p className="text-sm text-slate-500">
              Select a ticket to see its messages.
            </p>
          ) : !thread ? (
            <p>Loading ticket…</p>
          ) : (
            <>
              <h2 className="font-semibold break-words">
                {data?.tickets.find((t) => t.id === selected)?.subject ||
                  "Support conversation"}
              </h2>
              <p className="text-sm text-slate-500">{label(thread.status)}</p>
              {thread.next && (
                <button
                  type="button"
                  className="text-sm text-[#0064E0] underline"
                  onClick={async () => {
                    try {
                      const page = await get<Thread>(
                        "/api/smart/support?id=" +
                          selected +
                          "&before=" +
                          thread.next,
                      );
                      setThread({
                        ...thread,
                        messages: [...page.messages, ...thread.messages],
                        next: page.next,
                      });
                    } catch {
                      setError("Unable to load older messages.");
                    }
                  }}
                >
                  Older messages
                </button>
              )}
              <div className="max-h-[400px] space-y-2 overflow-y-auto">
                {thread.messages.map((m) => (
                  <article
                    key={m.id}
                    className={
                      "rounded-lg p-3 text-sm " +
                      (m.internal ? "bg-amber-50" : "bg-slate-50")
                    }
                  >
                    <p className="font-medium">
                      {m.internal ? "Internal note" : label(m.author_role)}
                    </p>
                    <p className="whitespace-pre-wrap break-words">{m.body}</p>
                    <time className="text-xs text-slate-500">
                      {new Date(m.created_at).toLocaleString()}
                    </time>
                  </article>
                ))}
              </div>
              {role === "SUPER_ADMIN" && thread.status !== "RESOLVED" && (
                <div className="flex flex-wrap gap-2">
                  <select
                    aria-label="Assign staff member"
                    className={input}
                    value={assignee}
                    onChange={(e) => setAssignee(e.target.value)}
                  >
                    <option value="">Choose team member</option>
                    {data?.staff.map((s) => (
                      <option value={s.id} key={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <button
                    disabled={!assignee || busy}
                    className={primary}
                    onClick={() =>
                      void submit({ action: "assign", id: selected, assignee })
                    }
                  >
                    Assign
                  </button>
                </div>
              )}
              {thread.status === "RESOLVED" ? (
                <button
                  disabled={busy}
                  className={primary}
                  onClick={() =>
                    void submit({
                      action: "status",
                      id: selected,
                      status: "REOPENED",
                    })
                  }
                >
                  Reopen request
                </button>
              ) : (
                <>
                  <form
                    className="space-y-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const nonce = messageId || crypto.randomUUID();
                      setMessageId(nonce);
                      void submit(
                        {
                          action: "reply",
                          id: selected,
                          message: reply,
                          internal,
                          messageId: nonce,
                        },
                        () => {
                          setReply("");
                          setMessageId("");
                          setInternal(false);
                        },
                      );
                    }}
                  >
                    <textarea
                      aria-label="Reply"
                      className={input}
                      rows={3}
                      required
                      maxLength={4000}
                      value={reply}
                      onChange={(e) => {
                        setReply(e.target.value);
                        setMessageId("");
                      }}
                    />
                    {role !== "CLIENT" && (
                      <label className="flex gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={internal}
                          onChange={(e) => {
                            setInternal(e.target.checked);
                            setMessageId("");
                          }}
                        />
                        Internal note (not visible to client)
                      </label>
                    )}
                    <button className={primary} disabled={busy}>
                      Send reply
                    </button>
                  </form>
                  {role !== "CLIENT" && (
                    <div className="flex flex-wrap gap-2">
                      {["AWAITING_CUSTOMER", "RESOLVED"].map((status) => (
                        <button
                          type="button"
                          key={status}
                          disabled={busy}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                          onClick={() =>
                            void submit({
                              action: "status",
                              id: selected,
                              status,
                            })
                          }
                        >
                          {label(status)}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
