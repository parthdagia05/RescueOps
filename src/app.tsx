import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Boxes,
  Inbox,
  ChartNoAxesCombined,
  Search,
  SlidersHorizontal,
  Plus,
  ArrowUpRight,
  Headphones,
  Send,
  ShieldCheck,
  Clock3,
  ChevronLeft,
  PackageCheck,
  MessagesSquare,
  Route,
  UserRound,
  ArrowDownUp,
  ChevronRight,
  History,
} from "lucide-react";
import "./style.css";
import { ChatTools } from "./ChatTools";
type Row = Record<string, any>;
const reasons: Record<string, string> = {
  ADDRESS_ISSUE: "Address issue",
  COD_NOT_READY: "Cash unavailable",
  CUSTOMER_REFUSED: "Delivery declined",
  CUSTOMER_NOT_REACHABLE: "Unreachable",
  FUTURE_DELIVERY_REQUESTED: "Later delivery",
};
const language: Record<string, string> = {
  en: "English",
  hi: "हिन्दी",
  ta: "தமிழ்",
  hinglish: "Hinglish",
};
const time = (v: string) =>
  new Date(v).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
const minutes = (a: string, b = Date.now()) =>
  Math.max(0, Math.round((b - Date.parse(a)) / 60000));
const duration = (m: number) =>
  m >= 60 ? Math.floor(m / 60) + "h " + (m % 60) + "m" : m + "m";
const urgent = (r: Row) =>
  r.human ||
  r.status === "review" ||
  r.actions?.some((a: Row) =>
    ["uncertain", "failed", "manual"].includes(a.status),
  );
async function api(path: string, body?: Row) {
  const r = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  if (!r.ok) throw Error("Request failed");
  return r.json() as Promise<Row>;
}
function useFeed(path: string) {
  const [data, set] = useState<Row>({}),
    [counter, refresh] = useState(0);
  useEffect(() => {
    if (!path) return;
    let active = true;
    const get = () =>
      api(path)
        .then((x) => {
          if (active) set({ ...x, path });
        })
        .catch(() => {
          if (active) set({ error: true, path });
        });
    get();
    const t = setInterval(get, 4500);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, [path, counter]);
  return [
    path && data.path === path ? data : {},
    () => refresh((x) => x + 1),
  ] as const;
}
function Chat({
  id,
  customer = false,
  lang,
  dates,
  manual = false,
  blocked = false,
  items,
  reload,
}: {
  id: string;
  customer?: boolean;
  lang?: string;
  dates?: string[];
  manual?: boolean;
  blocked?: boolean;
  items: Row[];
  reload: () => void;
}) {
  const [listening, listen] = useState(false);
  const [text, set] = useState(""),
    [busy, wait] = useState(false),
    [error, warn] = useState(false),
    end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [items.length]);
  return (
    <>
      <div className="thread" role="log">
        {items.map((m) => (
          <article
            key={m.seq}
            className={(m.actor === "customer") === customer ? "mine" : ""}
          >
            <small>
              {m.actor === "customer"
                ? customer
                  ? "You"
                  : "Customer"
                : m.actor === "AI"
                  ? "Delivery assistant"
                  : "Operations"}{" "}
              · {time(m.at)}
            </small>
            <div>{m.body}</div>
          </article>
        ))}
        <div ref={end} />
      </div>
      {customer && !blocked && (
        <ChatTools
          lang={lang || "en"}
          dates={dates || []}
          reply={items.findLast((m) => m.actor !== "customer")?.body}
          draft={text}
          busy={busy}
          setDraft={set}
          listening={listening}
          listen={listen}
        />
      )}
      {error && <strong>Couldn’t confirm sending. Check the thread.</strong>}
      {!blocked && (manual || customer) ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!text.trim() || busy || listening) return;
            wait(true);
            warn(false);
            try {
              await api(customer ? "chat/" + id : "ops/case/" + id, {
                text,
                op: "send",
              });
              set("");
              reload();
            } catch {
              warn(true);
            } finally {
              wait(false);
            }
          }}
        >
          <input
            aria-label="Message"
            disabled={busy || listening}
            maxLength={1500}
            value={text}
            placeholder="Write a message…"
            onChange={(e) => set(e.target.value)}
          />
          <button
            disabled={busy || listening || !text.trim()}
            aria-label="Send message"
          >
            <Send />
          </button>
        </form>
      ) : (
        <footer>
          {blocked
            ? "Messaging paused"
            : "Assistant active · Take over to reply"}
        </footer>
      )}
    </>
  );
}
function Customer({ id }: { id: string }) {
  const [d, refresh] = useFeed("chat/" + id);
  return (
    <main className="phone">
      <header>
        <Boxes />
        <div>
          <b>{d.brand || "Delivery"}</b>
          <small>
            {d.error ? "Connection unavailable" : "Delivery support · IST"}
          </small>
        </div>
      </header>
      <Chat
        id={id}
        customer
        lang={d.lang}
        dates={d.dates}
        items={d.messages || []}
        reload={refresh}
        blocked={!d.messages || d.status === "opted out"}
      />
    </main>
  );
}
function Overview({ data }: { data: Row }) {
  const all: Row[] = data.rows || [],
    count = (k: string) =>
      all.filter((r) =>
        r.actions?.some((a: Row) => a.kind === k && a.status === "verified"),
      ).length;
  const lag = all
    .filter((r) => r.finished)
    .map((r) => minutes(r.attempted, Date.parse(r.finished)))
    .sort((a, b) => a - b);
  const q = (n: number) =>
    lag.length ? duration(lag[Math.ceil(lag.length * n) - 1]) : "—";
  const spend = all.reduce((v, r) => v + r.cost + r.outbound * data.rate, 0),
    n = count("reattempt"),
    expected = n * data.conversion;
  return (
    <div className="overview">
      <h1>Operations overview</h1>
      <p>All ingested NDRs · One conversation per event · IST</p>
      <div className="cards">
        {Object.entries({
          "NDRs received": all.length,
          "Contact posted": all.filter((r) => r.outbound).length,
          "Awaiting reply": all.filter((r) => r.status === "waiting").length,
          Resolved: all.filter((r) => r.status === "resolved").length,
          "Reattempts scheduled": n,
          "Addresses updated": count("address"),
          "Returns confirmed": count("rto"),
          "Opt-outs recorded": count("opt-out"),
          "Prepaid requested": count("payment-mode"),
          "Needs attention": all.filter(urgent).length,
          "Median resolution": q(0.5),
          "P95 resolution": q(0.95),
        }).map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <h1>{v}</h1>
          </div>
        ))}
      </div>
      <section>
        <h3>Rescue economics</h3>
        <p>
          Estimated spend ₹{spend.toFixed(2)} · Per completed case ₹
          {lag.length ? (spend / lag.length).toFixed(2) : "—"} · Per booking ₹
          {n ? (spend / n).toFixed(2) : "—"}
        </p>
        <b>
          {expected
            ? "Projected freight avoided ₹" +
              Math.round(expected * 150) +
              " – ₹" +
              Math.round(expected * 200)
            : "No conversion assumption configured"}
        </b>
        <p>
          At {data.conversion * 100}% assumed incremental delivery and ₹
          {data.rate} per outbound message. Delivery and realized savings
          unavailable.
        </p>
      </section>
      <p>
        Contact means posted in chat. Resolution measures attempt to final
        action or closure for finished cases. Action counts require verified TMS
        results. A booking does not establish delivery.
      </p>
    </div>
  );
}
function Desk() {
  const [data, reload] = useFeed("ops/inbox"),
    [chosen, select] = useState(""),
    [overview, show] = useState(false),
    [search, find] = useState(""),
    [filters, filter] = useState<Row>({}),
    [adding, setAdding] = useState(false),
    [expanded, toggle] = useState(false),
    [offset, page] = useState(0),
    [age, sort] = useState(false),
    [error, warn] = useState(""),
    [tab, view] = useState("chat");
  const all: Row[] = data.rows || [];
  const rows = all
    .filter(
      (r) =>
        r.awb.toLowerCase().includes(search.toLowerCase()) &&
        Object.entries(filters).every(
          ([k, v]) =>
            !v ||
            (v === "Attention"
              ? urgent(r)
              : v === "Open"
                ? !r.finished
                : v === "Action failed"
                  ? r.actions?.some((a: Row) =>
                      ["failed", "uncertain"].includes(a.status),
                    )
                  : r[k] === v),
        ),
    )
    .sort(
      (a, b) =>
        (age ? 0 : Number(!!urgent(b)) - Number(!!urgent(a))) ||
        Date.parse(a.attempted) - Date.parse(b.attempted),
    );
  const row = rows.find((r) => r.id === chosen) || rows[offset],
    id = row?.id;
  const [detail, refresh] = useFeed(id && !overview ? "ops/case/" + id : "");
  const history: Row[] = detail.history || [],
    memory = detail.memory || {};
  const act = async (op: string, actionId?: string) => {
    warn("");
    try {
      await api("ops/case/" + id, { op, actionId });
      refresh();
      reload();
    } catch {
      warn("Action blocked. Check authorization and pending requests.");
    }
  };
  return (
    <>
      <nav>
        <div className="brand">
          <Route />
          RescueOps
        </div>
        <button
          className={!overview ? "active" : ""}
          onClick={() => show(false)}
        >
          <Inbox />
          Inbox
        </button>
        <button className={overview ? "active" : ""} onClick={() => show(true)}>
          <ChartNoAxesCombined />
          Overview
        </button>
        <span className="push" />
        <small>
          {data.error ? "Offline" : data.rows ? "●  Live · IST" : "Connecting…"}
        </small>
        <i>{data.reviewer ? "JR" : "OP"}</i>
      </nav>
      {(error || data.error || detail.error) && (
        <strong onClick={() => warn("")}>
          {error || "Connection failed. Retrying…"}
        </strong>
      )}
      {overview ? (
        <Overview data={data} />
      ) : (
        <main className={"workspace " + (chosen ? "selected " : "") + tab}>
          <aside className="inbox">
            <header>
              <h2>
                Shipments <em>{rows.length}</em>
              </h2>
              <button
                className="soft"
                disabled={adding}
                title={
                  data.reviewer
                    ? "Open a new synthetic shipment"
                    : "Import from TMS"
                }
                onClick={async () => {
                  const awb = data.reviewer
                    ? ""
                    : prompt("Import shipment by AWB")?.trim();
                  if (!data.reviewer && !awb) return;
                  setAdding(true);
                  warn("");
                  try {
                    const x = data.reviewer
                      ? await api("ops/example", {})
                      : await api("ops/import", { awb });
                    page(0);
                    view("chat");
                    select(x.conversation_id);
                    filter({});
                    find("");
                    reload();
                  } catch {
                    warn(
                      data.reviewer
                        ? "Could not open a fresh case. Try again shortly."
                        : "Could not import shipment. Check the AWB.",
                    );
                  } finally {
                    setAdding(false);
                  }
                }}
              >
                <Plus />
                {adding ? "Opening…" : data.reviewer ? "New case" : "Import"}
              </button>
            </header>
            {data.reviewer && (
              <div className="reviewHelp">
                Synthetic cases only. Choose <b>New case</b>, then open customer
                chat with the ↗ arrow beside Take over.
              </div>
            )}
            <div className="tools">
              <label>
                <Search />
                <input
                  placeholder="Search AWB"
                  aria-label="Search AWB"
                  value={search}
                  onChange={(e) => {
                    find(e.target.value);
                    page(0);
                  }}
                />
              </label>
              <button
                title="Filters"
                className={expanded ? "soft" : ""}
                onClick={() => toggle(!expanded)}
              >
                <SlidersHorizontal />
              </button>
              <button
                title={age ? "Oldest first" : "Urgent first"}
                onClick={() => sort(!age)}
              >
                <ArrowDownUp />
              </button>
            </div>
            {expanded && (
              <div className="filters">
                {["brand", "lang", "reason", "status"].map((k) => (
                  <select
                    aria-label={k}
                    key={k}
                    value={filters[k] || ""}
                    onChange={(e) => {
                      filter({ ...filters, [k]: e.target.value });
                      page(0);
                    }}
                  >
                    <option value="">All {k}</option>
                    {[
                      ...new Set([
                        ...all.map((r) => r[k]),
                        ...(k === "status"
                          ? ["Attention", "Action failed", "Open"]
                          : []),
                      ]),
                    ].map((v) => (
                      <option key={v} value={v}>
                        {reasons[v] || language[v] || v}
                      </option>
                    ))}
                  </select>
                ))}
              </div>
            )}
            <div className="list">
              {rows.slice(offset, offset + 35).map((r) => (
                <button
                  key={r.id}
                  className={id === r.id ? "current" : ""}
                  onClick={() => {
                    select(r.id);
                    view("chat");
                    warn("");
                  }}
                >
                  <div>
                    <b>{r.brand}</b>
                    <small
                      className={
                        minutes(r.attempted, Date.parse(r.started)) >= 25
                          ? "late"
                          : ""
                      }
                    >
                      <Clock3 />
                      {duration(minutes(r.attempted))}
                    </small>
                  </div>
                  <small>
                    {r.awb} · {language[r.lang]}
                  </small>
                  <div>
                    {reasons[r.reason]}
                    <em className={urgent(r) ? "risk" : r.status}>
                      {r.human ? "Desk" : r.status}
                    </em>
                  </div>
                </button>
              ))}
            </div>
            <footer>
              <button disabled={!offset} onClick={() => page(offset - 35)}>
                <ChevronLeft />
              </button>
              {rows.length ? offset + 1 : 0}–
              {Math.min(rows.length, offset + 35)} of {rows.length}
              <button
                disabled={offset + 35 >= rows.length}
                onClick={() => page(offset + 35)}
              >
                <ChevronRight />
              </button>
            </footer>
          </aside>
          {!row ? (
            <div className="empty">
              <Boxes />
              <h2>
                {data.rows ? "No matching shipments" : "Loading shipments…"}
              </h2>
              <p>Import an AWB or adjust your filters.</p>
            </div>
          ) : (
            <>
              <section className="conversation">
                <header>
                  <button className="mobile" onClick={() => select("")}>
                    <ChevronLeft />
                  </button>
                  <div>
                    <b>{row.brand}</b>
                    <small>
                      {row.awb} · {language[row.lang]}
                    </small>
                  </div>
                  <span className="push" />
                  <a
                    title="Customer chat"
                    href={"/chat/" + id}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ArrowUpRight />
                  </a>
                  <button className="mobile" onClick={() => view("evidence")}>
                    <History />
                  </button>
                  {row.status !== "opted out" && (
                    <button
                      className="primary"
                      onClick={() => act(row.human ? "release" : "take")}
                    >
                      <Headphones />
                      {row.human ? "Resume AI" : "Take over"}
                    </button>
                  )}
                </header>
                <div className="strip">
                  <MessagesSquare />
                  {reasons[row.reason]} ·{" "}
                  {row.human ? "Desk in control" : row.status}
                </div>
                <Chat
                  key={id}
                  id={id}
                  items={history.filter((m) => m.body)}
                  manual={row.human}
                  blocked={
                    ["opted out", "closed", "resolved"].includes(row.status) &&
                    !row.human
                  }
                  reload={() => {
                    refresh();
                    reload();
                  }}
                />
              </section>
              <aside className="evidence">
                <button className="mobile" onClick={() => view("chat")}>
                  <ChevronLeft />
                  Conversation
                </button>
                <h3>
                  <PackageCheck />
                  Shipment
                </h3>
                <dl>
                  <dt>Destination</dt>
                  <dd>{memory.city}</dd>
                  <dt>{memory.mode}</dt>
                  <dd>₹{memory.amount}</dd>
                  <dt>Attempt</dt>
                  <dd>
                    {new Date(row.attempted).toLocaleString("en-IN", {
                      timeZone: "Asia/Kolkata",
                    })}
                  </dd>
                  <dt>Contact delay</dt>
                  <dd>{minutes(row.attempted, Date.parse(row.started))} min</dd>
                </dl>
                <h3>
                  <ShieldCheck />
                  Resolution evidence
                </h3>
                {memory.proposal && (
                  <div className="record">
                    Awaiting approval · {memory.proposal.kind}
                    <p>{Object.values(memory.proposal.p).join(" · ")}</p>
                  </div>
                )}
                {!detail.actions?.length && !memory.proposal && (
                  <p>No shipment action submitted</p>
                )}
                {detail.actions?.map((a: Row) => (
                  <div className="record" key={a.id}>
                    <b>
                      {a.kind} · v{a.revision}
                    </b>{" "}
                    <em className={a.status}>{a.status}</em>
                    <p>
                      {Object.entries(a.payload)
                        .map(([k, v]) => k + " · " + v)
                        .join("\n")}
                    </p>
                    <small>
                      {a.attempts} dispatches · {a.error || "No recorded error"}
                    </small>
                    <p>{a.evidence}</p>
                    {a.status === "uncertain" && (
                      <button
                        className="soft"
                        onClick={() => act("reconcile", a.id)}
                      >
                        Check TMS again
                      </button>
                    )}
                    {a.status === "manual" && (
                      <button
                        className="primary"
                        onClick={() => act("approve", a.id)}
                      >
                        Execute instruction
                      </button>
                    )}
                  </div>
                ))}
                <h3>
                  <History />
                  Timeline
                </h3>
                {history.map((m) => (
                  <div className="event" key={m.seq}>
                    <small>
                      {time(m.at)} · {m.actor}
                    </small>
                    {m.body || m.event}
                  </div>
                ))}
              </aside>
            </>
          )}
        </main>
      )}
    </>
  );
}
const id = location.pathname.split("/")[2];
createRoot(document.getElementById("root")!).render(
  id ? <Customer id={id} /> : <Desk />,
);
