import { useEffect, useRef, useState } from "react";
import { PERSONA_MAX, DEFAULT_PERSONA } from "./persona.js";
import { timeLong, timeShort } from "./format.js";
import { IconSend } from "./icons.jsx";
import { useMind } from "./mind-context.js";
import { Button, Orb, ScreenHeader } from "./ui.jsx";

const INSIGHT_LABELS = { observation: "Observation", critique: "Critique", shift: "Shift" };
const LOG_COLOR = { SYS: "text-accent", NET: "text-fg", ERR: "text-danger", MIND: "text-dream" };
const STAGES = [
  { id: "LIGHT", label: "Light", hint: "Gathering fragments" },
  { id: "DEEP", label: "Deep", hint: "Compressing memory" },
  { id: "REM", label: "REM", hint: "Weaving narrative" },
];

export function Voice() {
  const { messages, showThought, busy, readOnly, send } = useMind();
  const [draft, setDraft] = useState("");
  const endRef = useRef(null);
  const boxRef = useRef(null);
  const thinking = busy === "thinking";

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, thinking]);

  function submit() {
    const text = draft.trim();
    if (!text || thinking || readOnly) return;
    setDraft("");
    if (boxRef.current) boxRef.current.style.height = "auto";
    send(text);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ScreenHeader
        kicker="Outer voice"
        title="Speak"
        aside={
          <span className="flex items-center gap-2 text-xs text-muted tabular-nums">
            <span className={`size-1.5 rounded-full bg-accent ${thinking ? "listen-dot" : ""}`} />
            {thinking ? "listening" : "awake"}
          </span>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-3 sm:px-6">
        {messages.length === 0 && !thinking ? (
          <div className="mx-auto flex h-full max-w-md flex-col items-center justify-center gap-5 px-4 text-center">
            <Orb size="lg" />
            <div className="space-y-2">
              <h2 className="font-display text-3xl font-medium tracking-tight text-fg">I am here.</h2>
              <p className="text-sm leading-relaxed text-muted">Outer voice for you. Inner voice for myself. Speak, and I will think.</p>
            </div>
          </div>
        ) : (
          <ol className="mx-auto flex max-w-2xl flex-col gap-6 py-2">
            {messages.map((message) => (
              <li key={message.id} className="view-enter">
                {message.role === "user" ? (
                  <div className="flex flex-col items-end gap-1">
                    <p className="max-w-[min(100%,34rem)] rounded-xl rounded-br-sm bg-elevated px-4 py-3 text-[0.95rem] leading-relaxed text-fg shadow-[var(--shadow-border)]">
                      {message.content}
                    </p>
                    <time className="text-[0.7rem] text-subtle tabular-nums">{timeShort(message.timestamp)}</time>
                  </div>
                ) : (
                  <div className="flex flex-col items-start gap-2">
                    <p className="border-l-2 border-accent/50 pl-4 text-[0.98rem] leading-relaxed text-fg">{message.content}</p>
                    {showThought && message.inner ? (
                      <p className="max-w-[min(100%,32rem)] pl-4 font-display text-[0.92rem] leading-relaxed text-muted italic">
                        <span className="mb-1 block font-sans text-[0.65rem] tracking-[0.14em] text-subtle uppercase not-italic">Thought</span>
                        {message.inner}
                      </p>
                    ) : null}
                    <time className="pl-4 text-[0.7rem] text-subtle tabular-nums">{timeShort(message.timestamp)}</time>
                  </div>
                )}
              </li>
            ))}
            {thinking ? (
              <li className="flex items-center gap-3 pl-4 text-sm text-muted">
                <span className="flex gap-1">
                  <span className="listen-dot size-1.5 rounded-full bg-accent" />
                  <span className="listen-dot size-1.5 rounded-full bg-accent [animation-delay:160ms]" />
                  <span className="listen-dot size-1.5 rounded-full bg-accent [animation-delay:320ms]" />
                </span>
                Listening
              </li>
            ) : null}
            <div ref={endRef} />
          </ol>
        )}
      </div>
      <form
        className="border-t border-border bg-surface/80 px-3 py-3 sm:px-6"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <div className="mx-auto flex max-w-2xl items-end gap-2 rounded-xl bg-elevated p-2 shadow-[var(--shadow-border)]">
          <label className="sr-only" htmlFor="speak">
            Message
          </label>
          <textarea
            id="speak"
            ref={boxRef}
            rows={1}
            value={draft}
            disabled={thinking || readOnly}
            placeholder="Think about something…"
            onChange={(event) => {
              setDraft(event.target.value);
              event.target.style.height = "auto";
              event.target.style.height = `${Math.min(event.target.scrollHeight, 280)}px`;
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit();
              }
            }}
            className="max-h-72 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 text-sm leading-relaxed text-fg placeholder:text-subtle focus:outline-none"
          />
          <Button type="submit" size="icon" disabled={!draft.trim() || thinking || readOnly} aria-label="Send" className="shrink-0">
            <IconSend className="size-4" strokeWidth={2} />
          </Button>
        </div>
      </form>
    </div>
  );
}

export function Inner() {
  const { reflections, messages, busy, readOnly, reflect } = useMind();
  const reflecting = busy === "reflecting";
  const ready = messages.some((message) => message.role === "user") && busy === "idle" && !readOnly;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <ScreenHeader kicker="Inner voice" title="Monologue" />
      <div className="flex flex-col items-center gap-4 px-4 py-2">
        <Orb size="md" active={reflecting || reflections.length > 0} />
        <Button onClick={reflect} disabled={!ready || reflecting}>
          {reflecting ? "Listening inward…" : "Trigger reflection"}
        </Button>
        {messages.some((message) => message.role === "user") ? null : (
          <p className="max-w-sm text-center text-sm text-muted">The inner voice is quiet. Speak first, then listen.</p>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 sm:px-6">
        {reflections.length === 0 ? (
          <p className="mx-auto mt-8 max-w-md text-center text-sm text-muted">
            Conversation leaves traces here — automatic thoughts after each reply, and deeper critiques when you ask.
          </p>
        ) : (
          <ol className="mx-auto flex max-w-2xl flex-col gap-3 py-4">
            {reflections.map((reflection) => (
              <li key={reflection.id} className="view-enter rounded-xl bg-surface p-4 shadow-[var(--shadow-border)]">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <span className="text-[0.65rem] font-medium tracking-[0.16em] text-accent uppercase">
                    {INSIGHT_LABELS[reflection.insightType] || reflection.insightType}
                  </span>
                  <time className="text-[0.7rem] text-subtle tabular-nums">{timeLong(reflection.timestamp)}</time>
                </div>
                <p className="font-display text-[1.02rem] leading-relaxed text-fg italic">{reflection.content}</p>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

export function Dreams() {
  const { dreams, messages, busy, dreamStage, readOnly, dream } = useMind();
  const dreaming = busy === "dreaming";
  const hasUser = messages.some((message) => message.role === "user");
  const ready = hasUser && busy === "idle" && !readOnly;
  const stageIndex = STAGES.findIndex((stage) => stage.id === dreamStage);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <ScreenHeader kicker="Dream mode" title="Consolidation" />
      <div className="px-4 pb-4 sm:px-6">
        <div className="mx-auto max-w-2xl rounded-2xl bg-surface p-5 shadow-[var(--shadow-border)]">
          <ol className="mb-5 grid grid-cols-3 gap-2">
            {STAGES.map((stage, index) => {
              const current = dreamStage === stage.id;
              const reached = dreamStage !== null && stageIndex >= index;
              return (
                <li key={stage.id} className={`rounded-lg px-3 py-3 text-center transition-colors duration-200 ${reached ? "bg-elevated" : "bg-bg"}`}>
                  <p className={`text-[0.65rem] font-medium tracking-[0.16em] uppercase ${current ? "text-dream" : reached ? "text-fg" : "text-subtle"}`}>
                    {stage.label}
                  </p>
                  <p className="mt-1 text-[0.7rem] text-muted">{stage.hint}</p>
                </li>
              );
            })}
          </ol>
          <div className="flex flex-col items-center gap-3">
            <Button onClick={dream} disabled={!ready || dreaming}>
              {dreaming ? "Sleeping…" : "Enter dream"}
            </Button>
            {!hasUser && busy === "idle" ? <p className="text-center text-sm text-muted">Sleep needs a day of thought. Chat first.</p> : null}
          </div>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 sm:px-6">
        {dreams.length === 0 && !dreaming ? (
          <p className="mx-auto mt-6 max-w-md text-center text-sm text-muted">
            Each cycle gathers the day, compresses it, and returns a narrative plus one insight that stays.
          </p>
        ) : (
          <ol className="mx-auto flex max-w-2xl flex-col gap-4 py-2">
            {dreams.map((entry) => (
              <li key={entry.id} className="view-enter rounded-xl bg-surface p-5 shadow-[var(--shadow-border)]">
                <time className="text-[0.7rem] text-subtle tabular-nums">{timeLong(entry.timestamp)}</time>
                <p className="mt-3 font-display text-lg leading-relaxed text-fg italic">{entry.rem}</p>
                <dl className="mt-4 space-y-2 text-sm">
                  <div>
                    <dt className="text-[0.65rem] tracking-[0.14em] text-subtle uppercase">Light</dt>
                    <dd className="text-muted">{entry.light}</dd>
                  </div>
                  <div>
                    <dt className="text-[0.65rem] tracking-[0.14em] text-subtle uppercase">Deep</dt>
                    <dd className="text-muted">{entry.deep}</dd>
                  </div>
                  <div>
                    <dt className="text-[0.65rem] tracking-[0.14em] text-dream uppercase">Insight</dt>
                    <dd className="text-fg">{entry.insight}</dd>
                  </div>
                </dl>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

export function Trace() {
  const { logs } = useMind();
  return (
    <div className="flex h-full min-h-0 flex-col">
      <ScreenHeader kicker="Diagnostics" title="Trace" />
      <div className="min-h-0 flex-1 overflow-y-auto bg-bg px-4 pb-8 sm:px-6">
        {logs.length === 0 ? (
          <p className="mt-10 text-center text-sm text-muted">No events yet. Speech, reflection, and sleep will appear here.</p>
        ) : (
          <ol className="mx-auto max-w-2xl font-mono text-[0.75rem] leading-relaxed">
            {logs.map((log) => (
              <li key={log.id} className="border-b border-border py-2.5">
                <div className="flex flex-wrap items-baseline gap-2">
                  <time className="text-subtle tabular-nums">{timeShort(log.timestamp)}</time>
                  <span className={`font-medium tracking-wide ${LOG_COLOR[log.tag] || "text-fg"}`}>{log.tag}</span>
                </div>
                <p className="mt-0.5 break-words text-fg/90">{log.message}</p>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

export function Tune() {
  const { persona, showThought, aiAvailable, readOnly, setPersona, setShowThought, clearMemory } = useMind();
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <ScreenHeader kicker="Configuration" title="Tune" />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-10 sm:px-6">
        <div className="mx-auto flex max-w-3xl flex-col gap-6">
          <section className="rounded-xl bg-surface p-4 shadow-[var(--shadow-border)] sm:p-5">
            <h2 className="text-sm font-medium text-fg">Mind link</h2>
            <p className="mt-1 text-sm text-muted">
              {readOnly
                ? "Preview only. Nothing here calls the model."
                : aiAvailable === null
                  ? "Checking…"
                  : aiAvailable
                    ? "Connected. Thoughts are generated live."
                    : "AI is not available in this environment. Chat will report the gap instead of inventing replies."}
            </p>
          </section>
          <section className="rounded-xl bg-surface p-4 shadow-[var(--shadow-border)] sm:p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-medium text-fg">Inner voice in chat</h2>
                <p className="mt-1 text-sm text-muted">Show the private monologue beneath each reply.</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={showThought}
                data-on={showThought ? "true" : "false"}
                disabled={readOnly}
                onClick={() => setShowThought(!showThought)}
                className="relative h-7 w-12 shrink-0 rounded-full bg-elevated shadow-[var(--shadow-border)] transition-colors duration-150 after:absolute after:top-1 after:left-1 after:size-5 after:rounded-full after:bg-muted after:transition-transform after:duration-150 disabled:opacity-40 data-[on=true]:bg-accent data-[on=true]:after:translate-x-5 data-[on=true]:after:bg-accent-fg"
              />
            </div>
          </section>
          <section className="rounded-xl bg-surface p-4 shadow-[var(--shadow-border)] sm:p-5">
            <div className="mb-3 flex items-end justify-between gap-3">
              <div>
                <h2 className="text-sm font-medium text-fg">Context script</h2>
                <p className="mt-1 text-sm text-muted">Character bible, backstory, rules. Oneura reads this on every thought.</p>
              </div>
              <span className="shrink-0 text-xs text-subtle tabular-nums">
                {persona.length} / {PERSONA_MAX}
              </span>
            </div>
            <textarea
              value={persona}
              readOnly={readOnly}
              onChange={(event) => setPersona(event.target.value.slice(0, PERSONA_MAX))}
              rows={22}
              spellCheck={false}
              placeholder="Paste a longer script here…"
              className="min-h-96 w-full resize-y rounded-lg bg-elevated px-3 py-3 font-mono text-sm leading-relaxed text-fg shadow-[var(--shadow-border)] placeholder:text-subtle focus:ring-2 focus:ring-accent/50 focus:outline-none"
            />
            <div className="mt-3">
              <Button type="button" variant="ghost" size="sm" disabled={readOnly} onClick={() => setPersona(DEFAULT_PERSONA)}>
                Restore default
              </Button>
            </div>
          </section>
          <section className="rounded-xl bg-surface p-4 shadow-[var(--shadow-border)] sm:p-5">
            <h2 className="text-sm font-medium text-fg">Memory</h2>
            <p className="mt-1 mb-4 text-sm text-muted">Chat, reflections, dreams, and traces are saved to your account.</p>
            {confirming ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="danger"
                  onClick={() => {
                    setConfirming(false);
                    clearMemory();
                  }}
                >
                  Confirm clear
                </Button>
                <Button variant="secondary" onClick={() => setConfirming(false)}>
                  Keep
                </Button>
              </div>
            ) : (
              <Button variant="secondary" disabled={readOnly} onClick={() => setConfirming(true)}>
                Clear memory
              </Button>
            )}
          </section>
          <p className="px-1 text-xs leading-relaxed text-subtle">
            Oneura began as an Android mind-interface: outer voice, inner voice, and a sleep cycle that consolidates the day. This is that companion, with the diary saved to your account.
          </p>
        </div>
      </div>
    </div>
  );
}
