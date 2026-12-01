import { useEffect, useRef, useState } from "react";
import { api } from "./api.js";
import { getSupabase, isConfigured, previewEnabled } from "./auth.js";
import { readLocalMind } from "./localMind.js";
import { MindContext } from "./mind-context.js";
import { DEFAULT_PERSONA } from "./persona.js";
import { PREVIEW_MIND } from "./preview.js";
import { Dreams, Inner, Trace, Tune, Voice } from "./screens.jsx";
import { Shell } from "./Shell.jsx";
import { SignIn } from "./SignIn.jsx";
import { Orb } from "./ui.jsx";

const EMPTY = {
  messages: [],
  reflections: [],
  dreams: [],
  logs: [],
  persona: DEFAULT_PERSONA,
  showThought: true,
  subscriptionStatus: null,
};

function mapState(state) {
  return {
    messages: state.messages || [],
    reflections: state.reflections || [],
    dreams: state.dreams || [],
    logs: state.logs || [],
    persona: state.persona || DEFAULT_PERSONA,
    showThought: state.showThought !== false,
    subscriptionStatus: state.subscriptionStatus ?? null,
  };
}

function mergeLogs(current, incoming) {
  const next = [...(incoming || [])].reverse();
  const seen = new Set(next.map((log) => log.id));
  return [...next, ...current.filter((log) => !seen.has(log.id))].slice(0, 200);
}

export default function App() {
  const [session, setSession] = useState(undefined);
  const [authError, setAuthError] = useState("");
  const [mind, setMind] = useState(EMPTY);
  const [hydrated, setHydrated] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [reload, setReload] = useState(0);
  const [tab, setTab] = useState("voice");
  const [busy, setBusyState] = useState("idle");
  const [dreamStage, setDreamStage] = useState(null);
  const [aiAvailable, setAiAvailable] = useState(null);
  const [offer, setOffer] = useState(null);
  const [banner, setBanner] = useState("");
  const [leavePreview, setLeavePreview] = useState(false);
  const busyRef = useRef("idle");
  const dreamTimers = useRef([]);
  const savedProfile = useRef({ persona: DEFAULT_PERSONA, showThought: true });
  const preview = previewEnabled() && !leavePreview;

  function setBusy(value) {
    busyRef.current = value;
    setBusyState(value);
  }

  useEffect(() => {
    if (!isConfigured()) {
      setSession(null);
      return undefined;
    }
    const supabase = getSupabase();
    const params = new URLSearchParams(window.location.search);
    if (params.get("error_description")) setAuthError(params.get("error_description").replaceAll("+", " "));
    const tokenHash = params.get("token_hash");
    const type = params.get("type");
    if (tokenHash && type) {
      supabase.auth.verifyOtp({ token_hash: tokenHash, type }).finally(() => {
        window.history.replaceState({}, "", window.location.pathname);
      });
    }
    let ignore = false;
    supabase.auth.getSession().then(({ data }) => {
      if (!ignore) setSession(data.session ?? null);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => {
      ignore = true;
      data.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session) {
      setHydrated(false);
      setMind(EMPTY);
      return undefined;
    }
    let ignore = false;
    setLoadError("");
    api("/api/mind")
      .then((state) => {
        if (ignore) return;
        const mapped = mapState(state);
        setMind(mapped);
        savedProfile.current = { persona: mapped.persona, showThought: mapped.showThought };
        setHydrated(true);
      })
      .catch((err) => {
        if (ignore) return;
        if (err.status === 401) getSupabase().auth.signOut();
        setLoadError(err.message);
      });
    return () => {
      ignore = true;
    };
  }, [session?.user?.id, reload]);

  useEffect(() => {
    if (!hydrated || !session) return;
    const key = `oneura-import:${session.user.id}`;
    if (localStorage.getItem(key)) return;
    const local = readLocalMind();
    if (local) setOffer(local);
  }, [hydrated, session?.user?.id]);

  useEffect(() => {
    if (!hydrated) return undefined;
    if (mind.persona === savedProfile.current.persona && mind.showThought === savedProfile.current.showThought) return undefined;
    const sentPersona = mind.persona;
    const sentShow = mind.showThought;
    const handle = setTimeout(() => {
      api("/api/profile", { method: "PATCH", body: { persona: sentPersona, showThought: sentShow } })
        .then((profile) => {
          savedProfile.current = { persona: profile.persona, showThought: profile.showThought };
          setMind((current) => {
            if (current.persona !== sentPersona || current.showThought !== sentShow) return current;
            if (current.persona === profile.persona && current.showThought === profile.showThought) return current;
            return { ...current, persona: profile.persona, showThought: profile.showThought };
          });
        })
        .catch((err) => setBanner(err.message));
    }, 500);
    return () => clearTimeout(handle);
  }, [mind.persona, mind.showThought, hydrated]);

  useEffect(() => {
    if (!hydrated || mind.logs.length > 0) return undefined;
    let ignore = false;
    api("/api/logs", { method: "POST", body: { tag: "SYS", message: "App started" } })
      .then((log) => {
        if (!ignore) setMind((current) => ({ ...current, logs: mergeLogs(current.logs, [log]) }));
      })
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, [hydrated, mind.logs.length]);

  useEffect(() => {
    if (tab !== "tune" || !hydrated) return undefined;
    let ignore = false;
    api("/api/status")
      .then((status) => {
        if (!ignore) setAiAvailable(Boolean(status.available));
      })
      .catch(() => {
        if (!ignore) setAiAvailable(false);
      });
    return () => {
      ignore = true;
    };
  }, [tab, hydrated]);

  useEffect(() => () => dreamTimers.current.forEach((timer) => window.clearTimeout(timer)), []);

  async function send(prompt) {
    if (busyRef.current !== "idle") return;
    const tempId = `local-${Date.now()}`;
    setBusy("thinking");
    setBanner("");
    setMind((current) => ({
      ...current,
      messages: [...current.messages, { id: tempId, role: "user", content: prompt, timestamp: Date.now() }].slice(-120),
    }));
    try {
      const result = await api("/api/chat", { method: "POST", body: { prompt } });
      absorb(tempId, result);
      if (result.ok === false && String(result.error).includes("not available")) setAiAvailable(false);
    } catch (err) {
      if (err.payload?.userMessage) absorb(tempId, err.payload);
      else {
        setMind((current) => ({ ...current, messages: current.messages.filter((row) => row.id !== tempId) }));
        setBanner(err.message);
      }
    } finally {
      setBusy("idle");
    }
  }

  function absorb(tempId, result) {
    setMind((current) => {
      const messages = current.messages.filter(
        (row) => row.id !== tempId && row.id !== result.userMessage?.id && row.id !== result.message?.id,
      );
      if (result.userMessage) messages.push(result.userMessage);
      if (result.message) messages.push(result.message);
      const reflections = result.reflection
        ? [result.reflection, ...current.reflections.filter((row) => row.id !== result.reflection.id)].slice(0, 60)
        : current.reflections;
      return { ...current, messages: messages.slice(-120), reflections, logs: mergeLogs(current.logs, result.logs) };
    });
  }

  async function reflect() {
    if (busyRef.current !== "idle" || !mind.messages.some((message) => message.role === "user")) return;
    setBusy("reflecting");
    setBanner("");
    try {
      const result = await api("/api/reflect", { method: "POST", body: {} });
      setMind((current) => ({
        ...current,
        reflections: result.reflection
          ? [result.reflection, ...current.reflections.filter((row) => row.id !== result.reflection.id)].slice(0, 60)
          : current.reflections,
        logs: mergeLogs(current.logs, result.logs),
      }));
      if (result.ok === false) setBanner(result.error);
    } catch (err) {
      setBanner(err.message);
    } finally {
      setBusy("idle");
    }
  }

  async function dream() {
    if (busyRef.current !== "idle" || !mind.messages.some((message) => message.role === "user")) return;
    setBusy("dreaming");
    setBanner("");
    setDreamStage("LIGHT");
    dreamTimers.current.forEach((timer) => window.clearTimeout(timer));
    dreamTimers.current = [
      window.setTimeout(() => setDreamStage("DEEP"), 1800),
      window.setTimeout(() => setDreamStage("REM"), 3600),
    ];
    const started = Date.now();
    try {
      const result = await api("/api/dream", { method: "POST", body: {} });
      const wait = 4000 - (Date.now() - started);
      if (wait > 0) await new Promise((resolve) => window.setTimeout(resolve, wait));
      setMind((current) => ({
        ...current,
        dreams: result.dream ? [result.dream, ...current.dreams.filter((row) => row.id !== result.dream.id)].slice(0, 40) : current.dreams,
        logs: mergeLogs(current.logs, result.logs),
      }));
      if (result.ok === false) setBanner(result.error);
    } catch (err) {
      setBanner(err.message);
    } finally {
      dreamTimers.current.forEach((timer) => window.clearTimeout(timer));
      setDreamStage(null);
      setBusy("idle");
    }
  }

  async function clearMemory() {
    setBanner("");
    try {
      const state = mapState(await api("/api/mind", { method: "DELETE" }));
      setMind(state);
      savedProfile.current = { persona: state.persona, showThought: state.showThought };
    } catch (err) {
      setBanner(err.message);
    }
  }

  async function acceptImport() {
    if (!session || !offer) return;
    try {
      const state = mapState(await api("/api/import", { method: "POST", body: { snapshot: offer } }));
      setMind(state);
      savedProfile.current = { persona: state.persona, showThought: state.showThought };
      localStorage.setItem(`oneura-import:${session.user.id}`, "done");
      setOffer(null);
    } catch (err) {
      setBanner(err.message);
    }
  }

  function skipImport() {
    if (session) localStorage.setItem(`oneura-import:${session.user.id}`, "skipped");
    setOffer(null);
  }

  async function signOut() {
    if (isConfigured()) await getSupabase().auth.signOut();
    setOffer(null);
    setTab("voice");
    setBanner("");
  }

  if (session === undefined && isConfigured()) {
    return (
      <div className="grid min-h-dvh place-items-center bg-bg text-fg">
        <div className="flex flex-col items-center gap-4">
          <Orb size="md" />
          <p className="text-sm text-muted">Waking…</p>
        </div>
      </div>
    );
  }

  if (!session && preview) {
    const value = {
      ...PREVIEW_MIND,
      busy: "idle",
      dreamStage: null,
      aiAvailable: false,
      readOnly: true,
      tab,
      setTab,
      send() {},
      reflect() {},
      dream() {},
      clearMemory() {},
      setPersona() {},
      setShowThought() {},
    };
    return (
      <MindContext.Provider value={value}>
        <Shell
          email=""
          tab={tab}
          onTab={setTab}
          banner="Layout preview. The model is not called, and nothing is saved."
          offer={null}
        >
          <div className="flex h-full flex-col">
            <div className="flex justify-end px-4 pt-3 sm:px-6">
              <button type="button" className="text-xs text-muted hover:text-fg" onClick={() => setLeavePreview(true)}>
                Sign in
              </button>
            </div>
            <div className="min-h-0 flex-1">
              {tab === "voice" ? <Voice /> : null}
              {tab === "inner" ? <Inner /> : null}
              {tab === "dreams" ? <Dreams /> : null}
              {tab === "trace" ? <Trace /> : null}
              {tab === "tune" ? <Tune /> : null}
            </div>
          </div>
        </Shell>
      </MindContext.Provider>
    );
  }

  if (!session) return <SignIn initialError={authError} />;

  if (!hydrated) {
    return (
      <div className="grid min-h-dvh place-items-center bg-bg px-6 text-center text-fg">
        <div className="flex flex-col items-center gap-4">
          <Orb size="md" active={false} />
          <p className="text-sm text-muted">{loadError || "Opening the diary…"}</p>
          {loadError ? (
            <button type="button" className="text-sm text-fg underline" onClick={() => setReload((value) => value + 1)}>
              Try again
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  const value = {
    ...mind,
    busy,
    dreamStage,
    aiAvailable,
    readOnly: false,
    tab,
    setTab,
    send,
    reflect,
    dream,
    clearMemory,
    setPersona: (persona) => setMind((current) => ({ ...current, persona })),
    setShowThought: (showThought) => setMind((current) => ({ ...current, showThought })),
  };

  return (
    <MindContext.Provider value={value}>
      <Shell
        email={session.user?.email || ""}
        tab={tab}
        onTab={setTab}
        onSignOut={signOut}
        banner={banner}
        offer={offer}
        onImport={acceptImport}
        onSkip={skipImport}
      >
        {tab === "voice" ? <Voice /> : null}
        {tab === "inner" ? <Inner /> : null}
        {tab === "dreams" ? <Dreams /> : null}
        {tab === "trace" ? <Trace /> : null}
        {tab === "tune" ? <Tune /> : null}
      </Shell>
    </MindContext.Provider>
  );
}
