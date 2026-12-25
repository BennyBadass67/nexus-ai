import { useEffect, useRef, useState } from "react";
import { GraduationCap, PenLine, Sparkles, Trash2, Loader2, Copy, Check, RotateCcw, Layers, Swords, CalendarDays, Flame, Download, Pencil, Search } from "lucide-react";
import { Card, CardHit, Deck, Exam, studyApi, schoolApi, SCHOOL_EVENT, StudyStats } from "../api";
import { useApp } from "../store";

const ACTIONS: [string, string][] = [["summarize", "Oppsummer"], ["bullets", "Punkter"], ["fix", "Rett feil"], ["simplify", "Forenkle"], ["formal", "Formell tone"], ["to_en", "Til engelsk"], ["to_no", "Til norsk"], ["explain", "Forklar"], ["questions", "Lag spørsmål"]];
const GRADES: [number, string, string][] = [[0, "Igjen", "10 min"], [1, "Vanskelig", ""], [2, "Bra", ""], [3, "Lett", ""]];
const clean = (e: unknown) => String(e).replace(/^Error: /, "").replace(/^\d+ /, "").replace(/^\{"detail":"(.*)"\}$/, "$1");

function RenameRow({ title, onRename }: { title: string; onRename: (t: string) => Promise<void> }) {
  const [t, setT] = useState(title);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef(false);
  useEffect(() => setT(title), [title]);
  const name = t.trim();
  const canSave = name !== "" && name !== title && !saving;
  const save = async () => {
    if (pending.current || !canSave) return;
    pending.current = true;
    setSaving(true); setError(false);
    try { await onRename(name); }
    catch { setError(true); }
    finally { pending.current = false; setSaving(false); }
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div className="flex items-center gap-2">
        <input aria-label="Navn på kortstokken" className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-sm outline-none focus:border-nx-blue/60" value={t} maxLength={120} disabled={saving} onChange={(e) => { setT(e.target.value); setError(false); }} />
        <button type="submit" className="btn !px-2.5 !py-1.5 text-xs disabled:opacity-40" disabled={!canSave}>{saving ? "Lagrer…" : "Endre navn"}</button>
      </div>
      {error && <p role="alert" className="mt-1 px-1 text-xs text-rose-600">Kunne ikke lagre navnet. Prøv igjen.</p>}
    </form>);
}

function CardRow({ card, onSave, onDel }: { card: Card; onSave: (c: Card, f: string, b: string) => Promise<void>; onDel: (c: Card) => Promise<void> }) {
  const [f, setF] = useState(card.front);
  const [bk, setBk] = useState(card.back);
  const [pending, setPending] = useState<"save" | "delete" | null>(null);
  const busy = useRef(false);
  const [error, setError] = useState("");
  const dirty = f.trim() !== card.front || bk.trim() !== card.back;
  const field = "rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-sm outline-none focus:border-nx-blue/60";
  const run = async (action: "save" | "delete") => {
    if (busy.current) return;
    if (action === "delete" && !window.confirm(`Slette kortet «${card.front}»? Dette kan ikke angres.`)) return;
    busy.current = true;
    setPending(action);
    setError("");
    try {
      if (action === "delete") await onDel(card);
      else { await onSave(card, f.trim(), bk.trim()); setF(f.trim()); setBk(bk.trim()); }
    } catch {
      setError(action === "save" ? "Kunne ikke lagre kortet. Prøv igjen." : "Kunne ikke slette kortet. Prøv igjen.");
    } finally { busy.current = false; setPending(null); }
  };
  return (
    <div>
      <div className="flex items-center gap-2">
        <input aria-label="Spørsmål" className={`${field} min-w-0 flex-1`} value={f} maxLength={400} disabled={!!pending} onChange={(e) => setF(e.target.value)} />
        <input aria-label="Svar" className={`${field} min-w-0 flex-1`} value={bk} maxLength={800} disabled={!!pending} onChange={(e) => setBk(e.target.value)} />
        <button className="btn-primary !px-2.5 !py-1.5 text-xs disabled:opacity-40" disabled={!dirty || !f.trim() || !bk.trim() || !!pending}
          onClick={() => run("save")}>{pending === "save" ? "Lagrer…" : "Lagre"}</button>
        <button title="Slett kortet" aria-label="Slett kortet" disabled={!!pending} onClick={() => run("delete")} className="rounded-lg p-1.5 text-white/50 transition hover:bg-white/10 hover:text-rose-500 disabled:opacity-40"><Trash2 size={13} /></button>
      </div>
      {error && <p role="alert" className="mt-1 px-1 text-xs text-rose-600">{error}</p>}
    </div>);
}

function Cards({ model }: { model: string }) {
  const [decks, setDecks] = useState<Deck[]>([]);
  const [text, setText] = useState(""); const [title, setTitle] = useState(""); const [n, setN] = useState(8);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [ok, setOk] = useState("");
  const [qopen, setQopen] = useState(false); const [qtitle, setQtitle] = useState(""); const [qtext, setQtext] = useState(""); const [qbusy, setQbusy] = useState(false);
  const quick = async () => {
    setQbusy(true); setErr(""); setOk("");
    try { const r = await studyApi.quick({ title: qtitle, text: qtext }); setOk(`${r.added} kort lagt i stokken.`); setQtext(""); setQtitle(""); load(); }
    catch (e) { setErr(clean(e)); } finally { setQbusy(false); }
  };
  const [quiz, setQuiz] = useState<{ deck: Deck; qs: { card_id: number; question: string; options: string[]; answer: number }[]; i: number; pick: number | null; right: number } | null>(null);
  const [expl, setExpl] = useState("");
  const [explError, setExplError] = useState("");
  const [explBusy, setExplBusy] = useState(false);
  const explanation = useRef<AbortController | null>(null);
  useEffect(() => () => explanation.current?.abort(), []);
  const resetExplanation = () => {
    explanation.current?.abort();
    explanation.current = null;
    setExpl(""); setExplError(""); setExplBusy(false);
  };
  const [practiceError, setPracticeError] = useState("");
  const reviewPending = useRef(false);
  const [savingReview, setSavingReview] = useState(false);
  const openQuiz = (deck: Deck, qs: NonNullable<typeof quiz>["qs"]) => {
    if (!qs.length) { setPracticeError("Fant ingen spørsmål med ulike svaralternativer."); return; }
    setPracticeError(""); setOk(""); resetExplanation();
    setQuiz({ deck, qs, i: 0, pick: null, right: 0 });
  };
  const startRequest = useRef<AbortController | null>(null);
  const [starting, setStarting] = useState<string | null>(null);
  useEffect(() => () => startRequest.current?.abort(), []);
  const startSession = async (key: string, prepare: (signal: AbortSignal) => Promise<() => void>) => {
    if (startRequest.current) return;
    const controller = new AbortController();
    startRequest.current = controller;
    setStarting(key); setPracticeError(""); setOk("");
    try {
      const open = await prepare(controller.signal);
      if (!controller.signal.aborted) open();
    } catch (e) {
      if (!controller.signal.aborted) setPracticeError(clean(e));
    } finally {
      if (startRequest.current === controller) {
        startRequest.current = null;
        if (!controller.signal.aborted) setStarting(null);
      }
    }
  };
  const startQuiz = (d: Deck) => startSession(`quiz:${d.id}`, async (signal) => {
    const qs = await studyApi.quiz(d.id, 10, signal);
    return () => openQuiz(d, qs);
  });
  const explain = async () => {
    if (!quiz || quiz.pick === null || explanation.current) return;
    const q = quiz.qs[quiz.i];
    const controller = new AbortController();
    explanation.current = controller;
    setExpl(""); setExplError(""); setExplBusy(true);
    const prompt = `Du er en vennlig lærer. Forklar på norsk, i 2-3 korte setninger, hvorfor riktig svar på spørsmålet er riktig, og hvorfor det valgte svaret ikke stemmer.\nSpørsmål: ${q.question}\nRiktig svar: ${q.options[q.answer]}\nEleven valgte: ${q.options[quiz.pick]}`;
    try {
      await studyApi.complete(model, prompt, (t) => {
        if (!controller.signal.aborted) setExpl((e) => e + t);
      }, controller.signal);
    } catch {
      if (!controller.signal.aborted) {
        setExpl(""); setExplError("Kunne ikke hente forklaringen. Prøv igjen.");
      }
    } finally {
      if (explanation.current === controller) { explanation.current = null; setExplBusy(false); }
    }
  };
  const startWeak = () => startSession("weak", async (signal) => {
    const qs = await studyApi.weak(10, signal);
    return () => openQuiz({ id: 0, title: "Svake kort (alle stokker)" } as Deck, qs);
  });
  const saveReview = async (id: number, grade: number) => {
    if (reviewPending.current) return false;
    reviewPending.current = true; setSavingReview(true); setPracticeError("");
    try {
      await studyApi.review(id, grade);
      window.dispatchEvent(new Event(SCHOOL_EVENT));
      return true;
    } catch {
      setPracticeError("Kunne ikke lagre svaret. Prøv igjen.");
      return false;
    } finally { reviewPending.current = false; setSavingReview(false); }
  };
  const answer = async (k: number) => {
    if (!quiz || quiz.pick !== null) return; const q = quiz.qs[quiz.i]; const good = k === q.answer;
    if (await saveReview(q.card_id, good ? 2 : 0)) setQuiz({ ...quiz, pick: k, right: quiz.right + (good ? 1 : 0) });
  };
  const nextQ = () => {
    if (!quiz) return; resetExplanation();
    if (quiz.i + 1 >= quiz.qs.length) { setOk(`Quiz ferdig: ${quiz.right} av ${quiz.qs.length} riktige.`); setQuiz(null); load(); }
    else setQuiz({ ...quiz, i: quiz.i + 1, pick: null });
  };
  const [study, setStudy] = useState<{ deck: Deck; queue: Card[]; i: number; flip: boolean; done: number } | null>(null);
  const [reverse, setReverse] = useState(false);
  const [q, setQ] = useState("");
  const [searchRun, setSearchRun] = useState(0);
  const [result, setResult] = useState<{ term: string; run: number; hits: CardHit[] | null } | null>(null);
  const term = q.trim();
  const currentResult = result?.term === term && result.run === searchRun ? result : null;
  useEffect(() => {
    if (!term) return;
    const controller = new AbortController();
    const t = setTimeout(() => {
      studyApi.searchCards(term, controller.signal)
        .then((hits) => { if (!controller.signal.aborted) setResult({ term, run: searchRun, hits }); })
        .catch(() => { if (!controller.signal.aborted) setResult({ term, run: searchRun, hits: null }); });
    }, 250);
    return () => { clearTimeout(t); controller.abort(); };
  }, [term, searchRun]);
  const [editDeck, setEditDeck] = useState<{ deck: Deck; cards: Card[] | null; failed: boolean } | null>(null);
  const editRequest = useRef<AbortController | null>(null);
  useEffect(() => () => editRequest.current?.abort(), []);
  const closeEdit = () => {
    editRequest.current?.abort();
    setEditDeck(null);
  };
  const loadEditor = (deck: Deck) => {
    editRequest.current?.abort();
    const controller = new AbortController();
    editRequest.current = controller;
    setEditDeck({ deck, cards: null, failed: false });
    studyApi.cards(deck.id, false, controller.signal)
      .then((cards) => { if (!controller.signal.aborted) setEditDeck((e) => e?.deck.id === deck.id ? { ...e, cards, failed: false } : e); })
      .catch(() => { if (!controller.signal.aborted) setEditDeck({ deck, cards: null, failed: true }); });
  };
  const toggleEdit = (d: Deck) => {
    if (editDeck?.deck.id === d.id) closeEdit();
    else loadEditor(d);
  };
  const rename = async (id: number, title: string) => {
    await studyApi.renameDeck(id, title);
    setDecks((ds) => ds.map((d) => d.id === id ? { ...d, title } : d));
    setEditDeck((e) => e?.deck.id === id ? { ...e, deck: { ...e.deck, title } } : e);
  };
  const delCard = (c: Card) =>
    studyApi.delCard(c.id).then(() => {
      setEditDeck((e) => e?.cards ? { ...e, cards: e.cards.filter((x) => x.id !== c.id) } : e);
      load();
    });
  const saveCard = (c: Card, front: string, back: string) =>
    studyApi.editCard(c.id, front, back).then(() => {
      setEditDeck((e) => e?.cards ? { ...e, cards: e.cards.map((x) => x.id === c.id ? { ...x, front, back } : x) } : e);
      load();
    });
  const load = () => studyApi.decks().then(setDecks).catch((e) => setErr(clean(e)));
  useEffect(() => { load(); }, []);
  const gen = async () => {
    setBusy(true); setErr(""); setOk("");
    try { const r = await studyApi.generate({ model, text, title, n }); setOk(`${r.added} kort lagt i stokken.`); setText(""); setTitle(""); load(); }
    catch (e) { setErr(clean(e)); } finally { setBusy(false); }
  };
  const start = (d: Deck) => startSession(`study:${d.id}`, async (signal) => {
    const queue = await studyApi.cards(d.id, true, signal);
    return () => {
      if (!queue.length) { setOk(`Ingen kort å øve på i «${d.title}» nå. Kom tilbake senere.`); return; }
      setStudy({ deck: d, queue, i: 0, flip: false, done: 0 });
    };
  });
  const grade = async (g: number) => {
    if (!study) return; const c = study.queue[study.i];
    if (!await saveReview(c.id, g)) return;
    const q = g === 0 ? [...study.queue, c] : study.queue;
    const i = study.i + 1;
    if (i >= q.length) { setStudy(null); load(); setOk("Ferdig for nå. Bra jobba!"); }
    else setStudy({ ...study, queue: q, i, flip: false, done: study.done + (g === 0 ? 0 : 1) });
  };
  const field = "rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm outline-none focus:border-nx-blue/60";
  if (quiz) {
    const q = quiz.qs[quiz.i];
    return (
      <div className="mx-auto mt-6 flex w-full max-w-xl flex-col">
        <div className="mb-3 flex items-center text-sm text-white/65"><span>Quiz: {quiz.deck.title}</span><span className="ml-auto">{quiz.i + 1} / {quiz.qs.length} · {quiz.right} riktige</span></div>
        <div className="mb-4 h-1.5 w-full overflow-hidden rounded-full bg-white/10"><div className="sysbar h-full transition-all" style={{ width: `${(quiz.i / quiz.qs.length) * 100}%` }} /></div>
        <div key={quiz.i} className="glass-soft animate-pop rounded-3xl p-6 text-lg font-medium">{q.question}</div>
        <div className="mt-3 grid gap-2">
          {q.options.map((o, k) => {
            const st = quiz.pick === null ? "" : k === q.answer ? "ring-2 ring-emerald-500" : k === quiz.pick ? "ring-2 ring-rose-500" : "opacity-60";
            return <button key={k} disabled={savingReview || quiz.pick !== null} onClick={() => answer(k)} className={`glass-soft animate-rise rounded-2xl px-4 py-3 text-left text-sm transition hover:bg-white/15 ${st}`} style={{ animationDelay: k * 50 + "ms" }}>{o}{quiz.pick !== null && k === q.answer && <span className="ml-2 text-xs">✓ riktig</span>}{quiz.pick === k && k !== q.answer && <span className="ml-2 text-xs">✗ feil</span>}</button>;
          })}
        </div>
        {quiz.pick !== null && quiz.pick !== q.answer && (
          <div className="mt-4">
            {explError && <p role="alert" className="mb-2 rounded-lg bg-rose-100 px-3 py-2 text-sm text-rose-900">{explError}</p>}
            {!expl && !explBusy && <button className="btn-ghost" onClick={explain}><Sparkles size={14} /> {explError ? "Prøv igjen" : "Forklar hvorfor"}</button>}
            {(expl || explBusy) && <div className="glass-soft animate-rise rounded-2xl p-4 text-sm leading-relaxed">{expl || "Tenker…"}</div>}
          </div>)}
        {quiz.pick !== null && <button className="btn-primary mt-4 self-end" onClick={nextQ}>{quiz.i + 1 >= quiz.qs.length ? "Se resultat" : "Neste"}</button>}
        {practiceError && <p role="alert" className="mt-2 text-sm rounded-lg bg-rose-100 px-3 py-2 text-rose-900">{practiceError}</p>}
        <button disabled={savingReview} onClick={() => { resetExplanation(); setPracticeError(""); setQuiz(null); load(); }} className="mt-4 self-center text-xs text-white/60 underline">Avslutt quiz</button>
      </div>
    );
  }
  if (study) {
    const c = study.queue[study.i];
    return (
      <div className="mx-auto mt-6 flex w-full max-w-xl flex-col items-center">
        <div className="mb-3 flex w-full items-center text-sm text-white/65"><span>{study.deck.title}</span><span className="ml-auto">{study.i + 1} / {study.queue.length}</span></div>
        <div className="mb-4 h-1.5 w-full overflow-hidden rounded-full bg-white/10"><div className="sysbar h-full transition-all" style={{ width: `${(study.i / study.queue.length) * 100}%` }} /></div>
        <button onClick={() => setStudy({ ...study, flip: true })} className="glass-soft flex min-h-[220px] w-full animate-pop flex-col items-center justify-center rounded-3xl p-8 text-center" key={c.id + "-" + study.i}>
          <div className="text-[11px] uppercase tracking-wider text-white/55">{study.flip ? "Svar" : "Spørsmål"}{reverse ? " · omvendt" : ""}</div>
          <div className="mt-3 text-lg font-medium">{study.flip !== reverse ? c.back : c.front}</div>
          {!study.flip && <div className="mt-5 text-xs text-white/55">Trykk for å se svaret</div>}
        </button>
        {study.flip && <div className="mt-4 grid w-full animate-rise grid-cols-4 gap-2">{GRADES.map(([g, l, s]) => <button key={g} disabled={savingReview} onClick={() => grade(g)} className="glass-soft rounded-2xl px-2 py-3 text-sm font-medium transition hover:bg-white/15">{l}{s && <div className="text-[10px] font-normal text-white/55">{s}</div>}</button>)}</div>}
        {practiceError && <p role="alert" className="mt-2 text-sm rounded-lg bg-rose-100 px-3 py-2 text-rose-900">{practiceError}</p>}
        <button disabled={savingReview} onClick={() => { setPracticeError(""); setStudy(null); load(); }} className="mt-5 text-xs text-white/60 underline">Avslutt økten</button>
      </div>
    );
  }
  return (
    <div className="mt-4 grid min-h-0 flex-1 gap-4 overflow-auto md:grid-cols-[1fr_1fr]">
      <div className="glass-soft rounded-3xl p-4">
        <div className="flex items-center gap-2 text-sm font-medium"><Sparkles size={15} />Lag kort fra tekst</div>
        <p className="mt-1 text-xs text-white/60">Lim inn pensum eller notater. Modellen lager spørsmål og svar som bare bygger på teksten.</p>
        <input className={`${field} mt-3 w-full`} placeholder="Navn på stokken (valgfritt)" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} />
        <textarea className={`${field} mt-2 h-40 w-full resize-none`} placeholder="Lim inn tekst her…" value={text} onChange={(e) => setText(e.target.value)} />
        <div className="mt-2 flex items-center gap-3 text-sm">
          <label className="text-white/70">Antall kort</label>
          <input type="range" min={3} max={20} value={n} onChange={(e) => setN(+e.target.value)} /><span className="w-6 tabular-nums">{n}</span>
          <button className="btn-primary ml-auto flex items-center gap-1.5" disabled={busy || text.trim().length < 40 || !model} onClick={gen}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}{busy ? "Lager…" : "Lag kort"}</button>
        </div>
        {!model && <div className="mt-2 text-xs text-white/65">Velg eller last ned en modell først.</div>}
        {err && <div className="mt-2 text-sm text-rose-300">{err}</div>}
        {ok && <div className="mt-2 text-sm text-emerald-300">{ok}</div>}
        <button className="mt-3 text-xs text-white/60 underline" onClick={() => setQopen(!qopen)}>{qopen ? "Skjul hurtigkort" : "Har du fasit? Lim inn ferdige par uten modell"}</button>
        {qopen && (
          <div className="animate-rise mt-2 border-t border-white/10 pt-3">
            <div className="text-xs text-white/60">Én linje per kort, f.eks. «hovedstaden i Norge = Oslo». Virker også med - | eller ;</div>
            <input className={`${field} mt-2 w-full`} placeholder="Navn på stokken (valgfritt)" value={qtitle} maxLength={100} onChange={(e) => setQtitle(e.target.value)} />
            <textarea className={`${field} mt-2 h-28 w-full resize-none`} placeholder={"hovedstaden i Norge = Oslo\n4 x 4 = 16"} value={qtext} onChange={(e) => setQtext(e.target.value)} />
            <button className="btn-primary mt-2 flex items-center gap-1.5" disabled={qbusy || !qtext.trim()} onClick={quick}>{qbusy ? <Loader2 size={15} className="animate-spin" /> : <Layers size={15} />}{qbusy ? "Lager…" : "Lag hurtigkort"}</button>
          </div>)}
      </div>
      <div className="space-y-2">
        {decks.length === 0 && <div className="glass-soft rounded-3xl p-8 text-center text-sm text-white/60">Ingen stokker ennå. Lag den første til venstre.</div>}
        {practiceError && <p role="alert" className="text-sm rounded-lg bg-rose-100 px-3 py-2 text-rose-900">{practiceError}</p>}
        {starting && <p role="status" className="text-xs text-white/70">Henter øvingskort…</p>}
        {decks.reduce((a, d) => a + d.total, 0) >= 4 && (
          <div className="glass-soft flex animate-rise items-center gap-3 rounded-2xl px-4 py-3">
            <Flame size={18} className="flex-none" />
            <div className="min-w-0 flex-1"><div className="font-medium">Tren svake kort</div><div className="text-xs text-white/70">10 spørsmål på tvers av alle stokker, med de du sliter mest med først.</div></div>
            <button className="btn-primary" disabled={starting !== null} onClick={startWeak}>{starting === "weak" ? "Henter…" : "Start"}</button>
          </div>)}
        {decks.length > 0 && (
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/50" />
            <input className={`${field} w-full pl-9`} placeholder="Søk i alle kort…" value={q} maxLength={100} onChange={(e) => { if (e.target.value.trim() !== term) setSearchRun((r) => r + 1); setQ(e.target.value); }} />
          </div>)}
        {term && (
          <div className="glass-soft animate-rise space-y-1.5 rounded-2xl p-3" aria-busy={!currentResult}>
            {!currentResult ? <p role="status" className="text-xs text-white/60">Søker…</p> : currentResult.hits === null ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <p role="alert" className="text-rose-600">Kunne ikke søke i kortene.</p>
                <button className="btn !px-2.5 !py-1" onClick={() => setSearchRun((r) => r + 1)}>Prøv igjen</button>
              </div>
            ) : <>
              <div role="status" className="text-xs text-white/60">{currentResult.hits.length === 0 ? "Ingen treff." : `${currentResult.hits.length} treff:`}</div>
              {currentResult.hits.map((h) => (
                <div key={h.id} className="rounded-xl bg-white/5 px-3 py-2 text-sm">
                  <div className="truncate font-medium">{h.front}</div>
                  <div className="truncate text-xs text-white/65">{h.back} · <span className="text-white/50">{h.deck}</span></div>
                </div>))}
            </>}
          </div>)}
        {!term && decks.length > 0 && (
          <label className="flex items-center gap-2 px-1 text-xs text-white/70">
            <input type="checkbox" checked={reverse} onChange={(e) => setReverse(e.target.checked)} className="h-3.5 w-3.5 accent-[rgb(var(--accent))]" />
            Omvendt øving: se svaret og gjett spørsmålet
          </label>)}
        {!term && decks.map((d) => (
          <div key={d.id} className="glass-soft group flex animate-rise items-center gap-3 rounded-2xl px-4 py-3">
            <Layers size={18} className="flex-none text-white/60" />
            <div className="min-w-0 flex-1"><div className="truncate font-medium">{d.title}</div>
              <div className="text-xs text-white/60">{d.total} kort · {d.due} å øve på · {d.learned} lært</div></div>
            <button className="glass-soft rounded-xl px-3 py-1.5 text-sm disabled:opacity-40" disabled={d.total < 3 || starting !== null} title={d.total < 3 ? "Trenger minst 3 kort" : "Flervalgsquiz"} onClick={() => startQuiz(d)}>{starting === `quiz:${d.id}` ? "Henter…" : "Quiz"}</button>
            <button className="btn-primary" disabled={!d.due || starting !== null} onClick={() => start(d)}>{starting === `study:${d.id}` ? "Henter…" : `Øv (${d.due})`}</button>
            <button title="Se og rediger kortene" onClick={() => toggleEdit(d)} className={`rounded-lg p-1.5 transition hover:bg-white/10 ${editDeck?.deck.id === d.id ? "bg-white/15 text-white/80" : "text-white/50 opacity-0 group-hover:opacity-100"}`}><Pencil size={14} /></button>
            <a href={`/api/study/decks/${d.id}/export`} download title="Last ned stokken som tekst" className="rounded-lg p-1.5 text-white/50 opacity-0 hover:bg-white/10 group-hover:opacity-100"><Download size={14} /></a>
            <button title="Slett stokken" onClick={() => confirm(`Slette «${d.title}» og alle kortene?`) && studyApi.delDeck(d.id).then(load)} className="rounded-lg p-1.5 text-white/50 opacity-0 hover:bg-white/10 group-hover:opacity-100"><Trash2 size={14} /></button>
          </div>))}
        {editDeck && !term && (
          <div key={editDeck.deck.id} className="glass-soft animate-rise space-y-2 rounded-2xl p-3" aria-label="Kortredigering">
            <div className="flex items-center gap-2 text-xs text-white/75"><Pencil size={12} />Rediger kort: {editDeck.deck.title}<button className="ml-auto underline" onClick={closeEdit}>Lukk</button></div>
            {editDeck.failed ? (
              <div className="flex flex-wrap items-center gap-2">
                <p role="alert" className="text-sm text-rose-600">Kunne ikke hente kortene.</p>
                <button className="btn !px-2.5 !py-1 text-xs" onClick={() => loadEditor(editDeck.deck)}>Prøv igjen</button>
              </div>
            ) : editDeck.cards === null ? <p role="status" className="text-xs text-white/65">Henter kortene…</p> : <>
              <RenameRow title={editDeck.deck.title} onRename={(title) => rename(editDeck.deck.id, title)} />
              {editDeck.cards.map((c) => <CardRow key={c.id} card={c} onSave={saveCard} onDel={delCard} />)}
              {editDeck.cards.length === 0 && <div className="text-xs text-white/50">Ingen kort i stokken.</div>}
            </>}
          </div>)}
      </div>
    </div>
  );
}

const RGOALS: [string, string][] = [["off", "Av"], ["10", "10"], ["20", "20"], ["30", "30"]];

function StatsStrip() {
  const { prefs, setPrefs } = useApp();
  const [s, setS] = useState<StudyStats | null>(null);
  useEffect(() => {
    const load = () => schoolApi.stats().then(setS).catch(() => {});
    load();
    window.addEventListener(SCHOOL_EVENT, load);
    return () => window.removeEventListener(SCHOOL_EVENT, load);
  }, []);
  if (!s) return null;
  const mx = Math.max(1, ...s.last7.map((x) => x.n));
  const goal = prefs.review_goal === "off" ? 0 : +prefs.review_goal;
  return (
    <div className="glass-soft mb-3 flex animate-rise flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl px-4 py-3 text-sm">
      <div className="flex items-center gap-2"><Flame size={16} /><b className="text-lg tabular-nums">{s.streak}</b><span className="text-white/70">{s.streak === 1 ? "dag på rad" : "dager på rad"}</span></div>
      <div><b className="tabular-nums">{s.today}</b> <span className="text-white/70">{s.today === 1 ? "repetisjon" : "repetisjoner"} i dag</span></div>
      {s.good_pct_7d != null && <div><b className="tabular-nums">{s.good_pct_7d} %</b> <span className="text-white/70">riktig siste 7 dager</span></div>}
      <div className="ml-auto flex items-center gap-4">
        <div className="flex items-center gap-2 text-xs text-white/65">Dagsmål
          <span className="flex gap-1">{RGOALS.map(([v, l]) => (
            <button key={v} onClick={() => setPrefs({ review_goal: v as typeof prefs.review_goal })}
              className={`rounded-full px-2 py-0.5 transition ${prefs.review_goal === v ? "bg-nx-blue/30 ring-1 ring-nx-blue/70" : "bg-white/10 hover:bg-white/20"}`}>{l}</button>))}</span>
        </div>
        {goal > 0 && (
          <div className="flex items-center gap-2">
            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-white/15"><div className={`h-full rounded-full transition-all duration-700 ${s.today >= goal ? "bg-emerald-500" : "sysbar"}`} style={{ width: `${Math.min(100, (s.today / goal) * 100)}%` }} /></div>
            <span className="text-xs tabular-nums text-white/65">{s.today}/{goal}{s.today >= goal ? " ✓" : ""}</span>
          </div>)}
        <div className="flex h-8 items-end gap-1" title="Repetisjoner siste 7 dager">{s.last7.map((x) => <div key={x.day} title={`${x.day}: ${x.n}`} className="sysbar w-2.5 rounded-sm transition-all duration-700" style={{ height: Math.max(3, (x.n / mx) * 30) + "px", opacity: x.n ? 1 : 0.25 }} />)}</div>
      </div>
    </div>);
}

function Plan() {
  const [topics, setTopics] = useState(""); const [exam, setExam] = useState(""); const [subj, setSubj] = useState("");
  const [exams, setExams] = useState<Exam[]>([]);
  useEffect(() => { schoolApi.exams().then((r) => setExams(r.exams.filter((e) => e.days_left > 0))).catch(() => {}); }, []);
  const [items, setItems] = useState<{ due: string; text: string }[] | null>(null); const [err, setErr] = useState(""); const [ok, setOk] = useState("");
  const list = () => topics.split("\n").map((t) => t.trim()).filter(Boolean);
  const go = async (commit: boolean) => {
    setErr(""); setOk("");
    try { const r = await schoolApi.plan({ topics: list(), exam_date: exam, subject: subj, commit }); setItems(r.items); if (commit) setOk(`${r.added} oppgaver lagt til under Notater og på I dag-kortet.`); }
    catch (e) { setErr(clean(e)); setItems(null); }
  };
  const field = "rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm outline-none focus:border-nx-blue/60";
  return (
    <div className="mt-4 grid min-h-0 flex-1 gap-4 overflow-auto md:grid-cols-2">
      <div className="glass-soft rounded-3xl p-4">
        <div className="flex items-center gap-2 text-sm font-medium"><CalendarDays size={15} />Lag studieplan</div>
        <p className="mt-1 text-xs text-white/60">Skriv ett emne per linje og når prøven er. Planen fordeler emnene over dagene, legger inn repetisjon etter to dager og en samlet repetisjon dagen før.</p>
        {exams.length > 0 && (
          <select className={`${field} mt-3 w-full`} defaultValue="" onChange={(e) => { const x = exams[+e.target.value]; if (x) { setSubj(x.subject); setExam(x.date); } }}>
            <option value="" disabled>Bruk registrert prøve…</option>
            {exams.map((x, i) => <option key={x.id} value={i}>{x.subject} · {x.date}{x.days_left === 0 ? " (i dag)" : ` (om ${x.days_left} dager)`}</option>)}
          </select>)}
        <input className={`${field} mt-3 w-full`} placeholder="Fag (valgfritt), f.eks. Matte" maxLength={60} value={subj} onChange={(e) => setSubj(e.target.value)} />
        <textarea className={`${field} mt-2 h-32 w-full resize-none`} placeholder={"Brøk\nLikninger\nGeometri"} value={topics} onChange={(e) => setTopics(e.target.value)} />
        <label className="mt-2 flex items-center gap-3 text-sm text-white/70">Prøvedato<input type="date" className={field} value={exam} onChange={(e) => setExam(e.target.value)} /></label>
        <div className="mt-3 flex gap-2"><button className="btn" disabled={!list().length || !exam} onClick={() => go(false)}>Forhåndsvis</button>
          <button className="btn-primary" disabled={!list().length || !exam} onClick={() => go(true)}>Legg i oppgaver</button></div>
        {err && <div className="mt-2 text-sm text-rose-300">{err}</div>}
        {ok && <div className="mt-2 text-sm text-emerald-300">{ok}</div>}
      </div>
      <div className="space-y-1.5">
        {!items && <div className="glass-soft rounded-3xl p-8 text-center text-sm text-white/60">Planen vises her.</div>}
        {items?.map((it, i) => <div key={i} className="glass-soft flex animate-rise items-center gap-3 rounded-xl px-3 py-2 text-sm" style={{ animationDelay: Math.min(i, 12) * 30 + "ms" }}><span className="w-20 flex-none text-xs tabular-nums text-white/65">{it.due}</span><span>{it.text}</span></div>)}
      </div>
    </div>);
}

function Write({ model }: { model: string }) {
  const [src, setSrc] = useState(""); const [out, setOut] = useState(""); const [act, setAct] = useState("");
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [copied, setCopied] = useState(false);
  const ctl = useRef<AbortController | null>(null);
  const run = async (a: string) => {
    ctl.current?.abort(); const c = new AbortController(); ctl.current = c;
    setAct(a); setOut(""); setErr(""); setBusy(true);
    try { await studyApi.transform(model, a, src, (t) => setOut((o) => o + t), c.signal); }
    catch (e) { if (!c.signal.aborted) setErr(clean(e)); } finally { if (ctl.current === c) setBusy(false); }
  };
  return (
    <div className="mt-4 grid min-h-0 flex-1 gap-4 md:grid-cols-2">
      <div className="flex min-h-0 flex-col">
        <textarea className="min-h-0 flex-1 resize-none rounded-2xl border border-white/10 bg-white/5 p-3 text-sm outline-none focus:border-nx-blue/60" placeholder="Lim inn teksten du vil jobbe med…" value={src} maxLength={12000} onChange={(e) => setSrc(e.target.value)} />
        <div className="mt-3 flex flex-wrap gap-1.5">{ACTIONS.map(([id, l]) => <button key={id} disabled={!src.trim() || !model || busy} onClick={() => run(id)} className={`rounded-full px-3 py-1.5 text-sm transition disabled:opacity-40 ${act === id ? "bg-white/20 font-medium" : "glass-soft hover:bg-white/15"}`}>{l}</button>)}</div>
      </div>
      <div className="glass-soft relative min-h-[200px] overflow-auto rounded-2xl p-4 text-sm">
        {!out && !busy && !err && <div className="grid h-full place-items-center text-center text-white/55">Resultatet vises her.</div>}
        {busy && !out && <div className="flex items-center gap-2 text-white/65"><Loader2 size={14} className="animate-spin" />Tenker…</div>}
        <div className="whitespace-pre-wrap">{out}</div>
        {err && <div className="text-rose-300">{err}</div>}
        {out && !busy && <div className="mt-3 flex gap-2">
          <button className="btn flex items-center gap-1.5" onClick={() => { navigator.clipboard?.writeText(out); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Kopiert" : "Kopier"}</button>
          <button className="btn flex items-center gap-1.5" onClick={() => { setSrc(out); setOut(""); }}><RotateCcw size={14} />Bruk som ny tekst</button></div>}
      </div>
    </div>
  );
}

type Side = { text: string; ms: number; state: "idle" | "wait" | "run" | "done" | "err" };
const idle: Side = { text: "", ms: 0, state: "idle" };
function Duel() {
  const { models, model } = useApp();
  const names = models?.models.map((m) => m.name) ?? [];
  const [a, setA] = useState(model); const [b, setB] = useState(names.find((n) => n !== model) ?? model);
  const [q, setQ] = useState(""); const [L, setL] = useState<Side>(idle); const [R, setR] = useState<Side>(idle);
  const [busy, setBusy] = useState(false); const ctl = useRef<AbortController | null>(null);
  const go = async () => {
    const c = new AbortController(); ctl.current = c; setBusy(true); setL({ ...idle, state: "wait" }); setR({ ...idle, state: "wait" });
    for (const [m, set] of [[a, setL], [b, setR]] as const) {
      const t0 = performance.now(); set({ text: "", ms: 0, state: "run" });
      try {
        await studyApi.complete(m, q, (t) => set((s) => ({ ...s, text: s.text + t, ms: performance.now() - t0 })), c.signal);
        set((s) => ({ ...s, ms: performance.now() - t0, state: s.text.includes("[Feil:") ? "err" : "done" }));
      } catch { set((s) => ({ ...s, state: "err" })); if (c.signal.aborted) break; }
    }
    setBusy(false);
  };
  const rate = (s: Side) => (s.state === "done" && s.ms > 0 ? s.text.length / 4 / (s.ms / 1000) : 0);
  const fast = rate(L) && rate(R) ? (rate(L) >= rate(R) ? "L" : "R") : "";
  const sel = "rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none";
  const col = (name: string, s: Side, w: boolean) => (
    <div className={`glass-soft flex min-h-[220px] flex-col rounded-2xl p-4 transition ${w ? "ring-2 ring-emerald-500/60" : ""}`}>
      <div className="flex items-center gap-2 text-sm font-medium"><span className="truncate">{name}</span>
        {w && <span style={{ background: "#065f46", color: "#fff" }} className="animate-pop rounded-full px-2 py-0.5 text-[11px] font-normal">raskest</span>}
        {s.state === "run" && <Loader2 size={13} className="ml-auto animate-spin" />}</div>
      <div className="mt-2 min-h-0 flex-1 overflow-auto whitespace-pre-wrap text-sm">{s.state === "wait" ? <span className="text-white/60">Venter på tur…</span> : s.text}</div>
      {s.state === "done" && <div className="mt-2 text-xs text-white/65">{(s.ms / 1000).toFixed(1)} s · ca. {rate(s).toFixed(1)} tegn-tokens/s</div>}
    </div>);
  return (
    <div className="mt-4 flex min-h-0 flex-1 flex-col gap-3 overflow-auto">
      <p className="text-xs text-white/60">Samme spørsmål til to modeller, én om gangen (8 GB RAM tåler ikke to samtidig). Tiden inkluderer lasting av modellen første gang.</p>
      <div className="flex flex-wrap items-center gap-2">
        <select className={sel} value={a} onChange={(e) => setA(e.target.value)}>{names.map((n) => <option key={n}>{n}</option>)}</select>
        <span className="text-sm text-white/60">mot</span>
        <select className={sel} value={b} onChange={(e) => setB(e.target.value)}>{names.map((n) => <option key={n}>{n}</option>)}</select>
      </div>
      <div className="flex gap-2"><input className="flex-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm outline-none focus:border-nx-blue/60" placeholder="Spørsmål til begge modellene…" value={q} maxLength={1000} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && q.trim() && !busy && go()} />
        {busy ? <button className="btn" onClick={() => ctl.current?.abort()}>Stopp</button> : <button className="btn-primary" disabled={!q.trim() || !a || !b} onClick={go}>Start duell</button>}</div>
      <div className="grid gap-3 md:grid-cols-2">{col(a, L, fast === "L")}{col(b, R, fast === "R")}</div>
    </div>);
}

export default function StudyPage() {
  const { model } = useApp();
  const [tab, setTab] = useState<"cards" | "plan" | "write" | "duel">("cards");
  return (
    <div className="glass flex h-full flex-col overflow-hidden rounded-[28px] p-6">
      <div className="flex items-center gap-3">
        <div><h1 className="text-xl font-semibold">Studie</h1><p className="text-sm text-white/55">Lag øvingskort av pensum og jobb med tekster. Alt kjører lokalt{model ? ` med ${model}` : ""}.</p></div>
        <div className="ml-auto flex gap-1 rounded-2xl glass-soft p-1 text-sm">
          {([["cards", "Kort", GraduationCap], ["plan", "Studieplan", CalendarDays], ["write", "Skriveverktøy", PenLine], ["duel", "Modellduell", Swords]] as const).map(([id, l, I]) => (
            <button key={id} onClick={() => setTab(id)} className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 transition ${tab === id ? "bg-white/15 font-medium" : "text-white/60"}`}><I size={14} />{l}</button>))}
        </div>
      </div>
      {tab === "cards" ? <><StatsStrip /><Cards model={model} /></> : tab === "plan" ? <Plan /> : tab === "write" ? <Write model={model} /> : <Duel />}
    </div>
  );
}
