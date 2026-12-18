import { useEffect, useState } from "react";
import { Cpu, Hourglass, MemoryStick, StickyNote, Check, Plus, Timer, Trash2, TrendingUp, BookOpen, Flame, Repeat, ClipboardCopy, CalendarDays, CalendarClock, Pencil } from "lucide-react";
import { useApp } from "../store";
import { GraduationCap } from "lucide-react";
import { Deck, Exam, extrasApi, FocusStats, Grade, GradeSummary, Homework, localDay, Note, NOTES_EVENT, SCHOOL_EVENT, schoolApi, studyApi, StudyStats, SysMon, Today, todayApi } from "../api";
import { CalendarCheck, Cloud, MessageSquare, Sparkles } from "lucide-react";
import SubjectDot from "./SubjectDot";

// v2.16.0: alle kort som viser skoledata laster på nytt når et annet kort endrer dem,
// slik at f.eks. en omdøpt eller utsatt lekse vises med en gang overalt.
function useCardSync(event: string, load: () => void) {
  useEffect(() => {
    const f = () => load();
    window.addEventListener(event, f);
    return () => window.removeEventListener(event, f);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

const Bar = ({ pct, label, sub }: { pct: number | null; label: string; sub?: string }) => (
  <div>
    <div className="flex items-baseline justify-between text-xs"><span className="font-medium">{label}</span><span className="tabular-nums text-white/60">{pct == null ? "–" : pct + " %"}{sub ? ` · ${sub}` : ""}</span></div>
    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/15"><div className={`h-full rounded-full transition-all duration-700 ${pct != null && pct > 85 ? "bg-rose-600" : "sysbar"}`} style={{ width: `${pct ?? 0}%` }} /></div>
  </div>);

export function SysMonCard() {
  const [s, setS] = useState<SysMon | null>(null);
  useEffect(() => { let on = true; const f = () => extrasApi.sysmon().then((x) => on && setS(x)).catch(() => {}); f(); const t = setInterval(f, 3000); return () => { on = false; clearInterval(t); }; }, []);
  return (
    <div className="glass animate-rise rounded-[26px] p-5">
      <div className="flex items-center gap-2 text-sm font-semibold"><Cpu size={15} />Systemmonitor <span className="ml-auto h-2 w-2 animate-pulse rounded-full bg-emerald-500" /></div>
      <div className="mt-4 space-y-3.5">
        <Bar pct={s?.cpu_pct ?? null} label="Prosessor" />
        <Bar pct={s?.ram_pct ?? null} label="Minne" sub={s?.ram_total_gb ? `${s.ram_used_gb} av ${s.ram_total_gb} GB` : undefined} />
      </div>
      <div className="mt-4 flex items-center gap-2 text-xs text-white/65"><MemoryStick size={13} />
        {s?.loaded == null ? "Ollama svarer ikke" : s.loaded.length === 0 ? "Ingen modell er lastet i minnet akkurat nå" : `I minnet: ${s.loaded.map((m) => `${m.name} (${m.size_gb} GB${m.vram_gb ? `, ${m.vram_gb} på GPU` : ""})`).join(", ")}`}</div>
    </div>);
}

export function NotesCard({ go }: { go: () => void }) {
  const [n, setN] = useState<Note[]>([]); const [t, setT] = useState("");
  const [err, setErr] = useState("");
  const load = () => extrasApi.notes().then(setN).catch(() => {});
  useEffect(() => { load(); }, []);
  useCardSync(NOTES_EVENT, load);
  const open = n.filter((x) => !x.done);
  const add = () => {
    if (!t.trim()) return;
    setErr("");
    extrasApi.addNote(t.trim()).then(() => setT((current) => current === t ? "" : current)).catch(() => setErr("Kunne ikke lagre notatet. Prøv igjen."));
  };
  return (
    <div className="glass animate-rise rounded-[26px] p-5">
      <div className="flex items-center gap-2 text-sm font-semibold"><StickyNote size={15} />Notater<button className="ml-auto text-xs font-normal text-white/60 hover:underline" onClick={go}>Se alle ({open.length})</button></div>
      <div className="mt-3 space-y-1.5">
        {open.slice(0, 3).map((x) => (
          <div key={x.id} className="flex items-center gap-2.5 text-sm">
            <button title="Ferdig" onClick={() => { setErr(""); extrasApi.patchNote(x.id, { done: true }).catch(() => setErr("Kunne ikke merke notatet som ferdig. Prøv igjen.")); }} className="grid h-5 w-5 flex-none place-items-center rounded-full border border-white/45 transition hover:border-emerald-600 hover:bg-emerald-600 hover:text-white"><Check size={11} strokeWidth={3} className="opacity-0 hover:opacity-100" /></button>
            <span className="truncate">{x.text}</span></div>))}
        {open.length === 0 && <div className="text-xs text-white/60">Ingen åpne notater.</div>}
      </div>
      <div className="mt-3 flex gap-2"><input value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} maxLength={500} placeholder="Nytt notat…" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-nx-blue/60" />
        <button className="btn-primary !px-3" onClick={add} disabled={!t.trim()} title="Legg til"><Plus size={15} /></button></div>
      {err && <p role="alert" className="mt-2 text-xs text-rose-600">{err}</p>}
    </div>);
}

export function StudyCard({ go }: { go: () => void }) {
  const [d, setD] = useState<Deck[] | null>(null);
  const [st, setSt] = useState<StudyStats | null>(null);
  useEffect(() => { studyApi.decks().then(setD).catch(() => setD([])); schoolApi.stats().then(setSt).catch(() => {}); }, []);
  if (!d) return null;
  const due = d.reduce((a, x) => a + x.due, 0);
  return (
    <div className="glass animate-rise rounded-[26px] p-5">
      <div className="flex items-center gap-2 text-sm font-semibold"><GraduationCap size={15} />Studie{st && st.streak > 1 && <span className="flex items-center gap-1 text-xs font-normal text-amber-500"><Flame size={12} />{st.streak} dager på rad</span>}<button className="ml-auto text-xs font-normal text-white/60 hover:underline" onClick={go}>Åpne</button></div>
      {d.length === 0 ? <div className="mt-3 text-xs text-white/60">Lim inn pensum og få øvingskort laget lokalt.</div> :
        <div className="mt-3 flex items-end gap-3"><div className="text-3xl font-semibold tabular-nums">{due}</div><div className="pb-1 text-xs text-white/65">kort å øve på i dag, fordelt på {d.length} {d.length === 1 ? "stokk" : "stokker"}</div></div>}
      <button className="btn mt-3" onClick={go}>{due ? "Øv nå" : "Lag kort"}</button>
    </div>);
}

export function TodayCard({ go }: { go: (p: string) => void }) {
  const [t, setT] = useState<Today | null>(null);
  const [sug, setSug] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const load = () => todayApi.get().then(setT).catch(() => {});
  const loadAll = () => { load(); schoolApi.tonight().then((r) => setSug(r.suggestions)).catch(() => {}); };
  useEffect(() => { loadAll(); }, []);
  useCardSync(SCHOOL_EVENT, loadAll);
  useCardSync(NOTES_EVENT, load);
  if (!t) return null;
  const hour = new Date().getHours();
  const hi = hour < 5 ? "God natt" : hour < 11 ? "God morgen" : hour < 17 ? "God dag" : "God kveld";
  const hw = (t.homework ?? []).map((h) => ({ h, tag: h.late ? "forfalt" : "i dag" }));
  const openCount = t.tasks_open + hw.length;
  const hwLate = hw.filter((x) => x.tag === "forfalt").length;
  const list = [...t.tasks_overdue.map((n) => ({ n, tag: "forfalt" })), ...hw.filter((x) => x.tag === "forfalt"), ...t.tasks_today.map((n) => ({ n, tag: "i dag" })), ...hw.filter((x) => x.tag !== "forfalt"), ...(t.tasks_overdue.length + t.tasks_today.length + hw.length === 0 ? t.tasks_next.map((n) => ({ n, tag: "" })) : [])];
  const tile = "glass-soft flex min-h-[112px] flex-col rounded-2xl p-4 text-left transition hover:-translate-y-0.5 hover:brightness-105 active:scale-[.98]";
  return (
    <div className="glass animate-rise rounded-[26px] p-5">
      <div className="flex items-center gap-2 text-sm font-semibold"><CalendarCheck size={15} />I dag<span className="ml-1 font-normal text-white/60">{hi}. {t.tasks_overdue.length + hwLate ? `${t.tasks_overdue.length + hwLate} forfalt.` : openCount === 1 ? "1 åpen oppgave." : openCount > 1 ? `${openCount} åpne oppgaver.` : "Ingen åpne oppgaver."}</span></div>
      <div className="mt-3 grid gap-3 md:grid-cols-4">
        <div className={tile + " cursor-default"}>
          <div className="text-xs text-white/65">Oppgaver</div>
          <div className="mt-1.5 space-y-1">
            {list.length === 0 && <div className="text-xs text-white/60">Ingenting haster.</div>}
            {list.slice(0, 3).map((it) => (
              <button key={"n" in it ? "n" + it.n.id : "h" + it.h.id} className="flex w-full items-center gap-1.5 text-left text-xs" title="Merk som ferdig"
                onClick={async () => {
                  setErr("");
                  try { if ("n" in it) await extrasApi.patchNote(it.n.id, { done: true }); else await schoolApi.patchHomework(it.h.id, true); }
                  catch { setErr("Kunne ikke merke oppgaven som ferdig. Prøv igjen."); }
                }}>
                <span className="grid h-3.5 w-3.5 flex-none place-items-center rounded border border-white/40" /><span className="flex min-w-0 items-center gap-1.5">{"n" in it ? <span className="truncate">{it.n.text}</span> : <><SubjectDot subject={it.h.subject} /><span className="truncate">{it.h.subject}: {it.h.title}</span></>}</span>{it.tag && <span className="ml-auto flex-none rounded-full bg-white/15 px-1.5 text-[10px]">{it.tag}</span>}</button>))}
          </div>
          {err && <p role="alert" className="mt-2 text-xs text-rose-600">{err}</p>}
        </div>
        <button className={tile} onClick={() => go("study")}><div className="text-xs text-white/65">Øvingskort</div>
          <div className="mt-1 text-3xl font-semibold tabular-nums">{t.cards_due}</div><div className="mt-auto text-xs text-white/65">{t.cards_total === 0 ? "Lag din første stokk" : t.cards_due ? "klare til å øves på" : "ferdig for nå"}</div></button>
        <button className={tile} onClick={() => go("settings")}><div className="flex items-center gap-1 text-xs text-white/65"><Cloud size={12} />Sky-kvote</div>
          {t.quota.length === 0 ? <div className="mt-2 text-xs text-white/60">Sky-KI er av. Alt kjører lokalt.</div> : t.quota.map((q) => (
            <div key={q.id} className="mt-2"><div className="text-xs"><b className="tabular-nums">{q.remaining.toLocaleString("nb-NO")}</b> {q.unit} igjen <span className="text-white/60">(anslag)</span></div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/15"><div className="sysbar h-full transition-all duration-700" style={{ width: q.pct + "%" }} /></div></div>))}</button>
        <button className={tile} onClick={() => go("assistant")}><div className="flex items-center gap-1 text-xs text-white/65"><MessageSquare size={12} />Fortsett</div>
          {t.last_chat ? <><div className="mt-1.5 line-clamp-2 text-sm font-medium">{t.last_chat.title}</div>{t.last_chat.project && <div className="mt-auto text-xs text-white/65">Prosjekt: {t.last_chat.project}</div>}</> : <div className="mt-2 text-xs text-white/60">Start din første samtale.</div>}</button>
      </div>
      {sug.length > 0 && <div className="mt-3 flex items-start gap-2 rounded-2xl glass-soft px-3.5 py-2.5 text-xs text-white/75"><Sparkles size={13} className="mt-0.5 flex-none text-nx-blue" /><span><span className="font-medium text-white/90">I kveld: </span>{sug.join(" ")}</span></div>}
    </div>);
}

const FOCUS_KEY = "nexus.focus";
type FocusState = { mode: "focus" | "break" | "longbreak"; end: number | null; left: number; done: number; day: string };
// v2.20.2: lokal dato (samme som resten av appen) - UTC-dagen ga feil «i dag»-teller rundt midnatt.
const day = localDay;
const BREAK_LEN = 5 * 60, LONGBREAK_LEN = 15 * 60;
const loadFocus = (flen: number): FocusState => {
  try {
    const s = JSON.parse(localStorage.getItem(FOCUS_KEY) || "");
    if (s && s.day === day()) return s;
    // v2.20.2: en aktiv okt som gar over midnatt beholdes (telleren nullstilles til ny dag).
    if (s && s.end != null && s.end > Date.now()) return { ...s, done: 0, day: day() };
  } catch { /* ignore */ }
  return { mode: "focus", end: null, left: flen, done: 0, day: day() };
};

const GOALS: [string, string][] = [["off", "Av"], ["120", "2 t"], ["300", "5 t"], ["600", "10 t"]];

// v2.12.0: kort klokkelyd naar en fokusokt eller pause er ferdig (WebAudio, ingen lydfil).
let actx: AudioContext | null = null;
function chime() {
  try {
    actx = actx || new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (actx.state === "suspended") actx.resume().catch(() => {});
    [523.25, 659.25, 783.99].forEach((f, i) => {
      const o = actx!.createOscillator(), g = actx!.createGain(), t0 = actx!.currentTime + i * 0.16;
      o.frequency.value = f; o.type = "sine";
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.16, t0 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.4);
      o.connect(g).connect(actx!.destination);
      o.start(t0); o.stop(t0 + 0.45);
    });
  } catch { /* lyd ikke tilgjengelig */ }
}

export function FocusCard() {
  const { prefs, setPrefs } = useApp();
  const LEN = { focus: (+prefs.focus_len) * 60, break: BREAK_LEN, longbreak: LONGBREAK_LEN };
  const [s, setS] = useState<FocusState>(() => loadFocus((+prefs.focus_len) * 60));
  const [stats, setStats] = useState<FocusStats | null>(null);
  const [, tick] = useState(0);
  useEffect(() => { schoolApi.focusStats().then(setStats).catch(() => {}); }, []);
  useEffect(() => { localStorage.setItem(FOCUS_KEY, JSON.stringify(s)); }, [s]);
  useEffect(() => { if (s.end == null) return; const t = setInterval(() => tick((x) => x + 1), 500); return () => clearInterval(t); }, [s.end]);
  const left = s.end == null ? s.left : Math.max(0, Math.round((s.end - Date.now()) / 1000));
  useEffect(() => {
    if (s.end != null && left === 0) {
      chime();
      const done = s.done + (s.mode === "focus" ? 1 : 0);
      const next = s.mode !== "focus" ? "focus" : done % 4 === 0 ? "longbreak" : "break";
      if (s.mode === "focus") schoolApi.logFocus(Math.round(LEN.focus / 60)).then(setStats).catch(() => {});
      setS({ mode: next, end: null, left: LEN[next], done, day: day() });
    }
  }, [left, s]);
  const mm = String(Math.floor(left / 60)).padStart(2, "0"), ss = String(left % 60).padStart(2, "0");
  const total = LEN[s.mode], pct = Math.round(((total - left) / total) * 100);
  const running = s.end != null;
  return (
    <div className="glass animate-rise rounded-[26px] p-5">
      <div className="flex items-center gap-2 text-sm font-semibold"><Timer size={15} />Fokus<span className="ml-auto text-xs font-normal text-white/60">{stats ? `${stats.today_sessions > 0 ? `${stats.today_sessions} økt${stats.today_sessions === 1 ? "" : "er"} · ` : ""}${stats.today_min} min i dag · ${stats.week_min} min siste 7 dager${stats.streak > 1 ? ` · rekke ${stats.streak} dager` : ""}` : `${s.done} økt${s.done === 1 ? "" : "er"} i dag`}</span></div>
      <div className="mt-3 flex items-end gap-3"><div className="text-4xl font-semibold tabular-nums">{mm}:{ss}</div><div className="pb-1 text-xs text-white/65">{s.mode === "focus" ? `lekser/arbeid (${prefs.focus_len} min)` : s.mode === "longbreak" ? "lang pause (15 min) - fortjent!" : "pause (5 min)"}</div></div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/15"><div className="sysbar h-full transition-all duration-700" style={{ width: pct + "%" }} /></div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button className="btn-primary" onClick={() => setS(running ? { ...s, end: null, left } : { ...s, end: Date.now() + left * 1000 })}>{running ? "Pause" : left < total ? "Fortsett" : "Start"}</button>
        <button className="btn" onClick={() => setS({ ...s, end: null, left: total })}>Nullstill</button>
        <button className="btn" onClick={() => { const n = s.mode === "focus" ? "break" : "focus"; setS({ ...s, mode: n, end: null, left: LEN[n] }); }}>{s.mode === "focus" ? "Hopp til pause" : "Hopp til fokus"}</button>
        <span className="ml-auto flex items-center gap-1 text-xs text-white/65">Øktlengde
          {(["15", "25", "45"] as const).map((v) => (
            <button key={v} disabled={running} title={running ? "Stopp økta før du endrer lengden" : `${v} minutter`}
              onClick={() => { setPrefs({ focus_len: v }); if (!running && s.mode === "focus") setS({ ...s, left: +v * 60 }); }}
              className={`rounded-full px-2 py-0.5 transition disabled:opacity-40 ${prefs.focus_len === v ? "bg-nx-blue/30 ring-1 ring-nx-blue/70" : "bg-white/10 hover:bg-white/20"}`}>{v}</button>))}
        </span>
      </div>
      {stats && (
        <div className="mt-3 flex h-9 items-end gap-1.5" title="Fokusminutter siste 7 dager">
          {stats.last7.map((x) => {
            const mx = Math.max(1, ...stats.last7.map((y) => y.min));
            return <div key={x.day} title={`${x.day}: ${x.min} min`} className="sysbar flex-1 rounded-sm transition-all duration-700" style={{ height: Math.max(3, (x.min / mx) * 34) + "px", opacity: x.min ? 1 : 0.25 }} />;
          })}
        </div>)}
      <div className="mt-3 border-t border-white/10 pt-3">
        <div className="flex items-center gap-2 text-xs text-white/65">Ukemål
          <span className="ml-auto flex gap-1">{GOALS.map(([v, l]) => (
            <button key={v} onClick={() => setPrefs({ focus_goal: v as typeof prefs.focus_goal })}
              className={`rounded-full px-2 py-0.5 transition ${prefs.focus_goal === v ? "bg-nx-blue/30 ring-1 ring-nx-blue/70" : "bg-white/10 hover:bg-white/20"}`}>{l}</button>))}</span>
        </div>
        {prefs.focus_goal !== "off" && stats && (
          <div className="mt-2">
            <div className="flex items-baseline justify-between text-xs"><span className="tabular-nums text-white/70">{stats.week_min} av {prefs.focus_goal} min siste 7 dager</span><span className="tabular-nums text-white/60">{Math.min(100, Math.round((stats.week_min / +prefs.focus_goal) * 100))} %</span></div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/15"><div className="sysbar h-full transition-all duration-700" style={{ width: `${Math.min(100, (stats.week_min / +prefs.focus_goal) * 100)}%` }} /></div>
          </div>)}
      </div>
    </div>);
}

export function ExamsCard() {
  const [exams, setExams] = useState<Exam[] | null>(null);
  const [gr, setGr] = useState<{ grades: Grade[]; summary: GradeSummary[] } | null>(null);
  const [grading, setGrading] = useState<number | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const [subj, setSubj] = useState(""); const [date, setDate] = useState(""); const [err, setErr] = useState("");
  const load = () => {
    schoolApi.exams().then((r) => setExams(r.exams)).catch(() => setExams([]));
    schoolApi.grades().then(setGr).catch(() => {});
  };
  useEffect(() => { load(); }, []);
  useCardSync(SCHOOL_EVENT, load);
  const gradeFor = (eid: number) => gr?.grades.find((g) => g.exam_id === eid)?.grade;
  const [planMsg, setPlanMsg] = useState("");
  const makePlan = (e: Exam) => {
    const n = window.prompt(`Emner til ${e.subject}-prøven ${fmt(e.date)} (kommaseparert)`);
    if (!n || !n.trim()) return;
    const topics = n.split(",").map((x) => x.trim()).filter(Boolean);
    if (!topics.length) return;
    schoolApi.studyPlan(topics, e.date, e.subject)
      .then((r) => { setPlanMsg(`Studieplan laget: ${r.added} oppgaver i Notater.`); setTimeout(() => setPlanMsg(""), 4000); })
      .catch(() => { setPlanMsg("Kunne ikke lage studieplan."); setTimeout(() => setPlanMsg(""), 4000); });
  };
  const editSubj = (e: Exam) => { const n = window.prompt("Endre fag", e.subject); if (n && n.trim() && n.trim() !== e.subject) schoolApi.patchExam(e.id, { subject: n.trim() }).then(load).catch(() => {}); };
  const editDate = (e: Exam) => { const n = window.prompt("Endre dato (ÅÅÅÅ-MM-DD)", e.date); if (n && /^\d{4}-\d{2}-\d{2}$/.test(n.trim()) && n.trim() !== e.date) schoolApi.patchExam(e.id, { date: n.trim() }).then(load).catch(() => {}); };
  const setGrade = (eid: number, g: number) => schoolApi.addGrade(g, eid).then(() => { setGrading(null); load(); }).catch(() => setGrading(null));
  const add = () => {
    if (!subj.trim() || !date) return;
    schoolApi.addExam(subj.trim(), date).then(() => { setSubj(""); setDate(""); setErr(""); load(); })
      .catch((e) => { try { setErr(JSON.parse(String(e.message).replace(/^\d+ /, ""))?.detail || "Kunne ikke lagre."); } catch { setErr("Kunne ikke lagre."); } });
  };
  const fmt = (iso: string) => { const [y, m, d] = iso.split("-"); return `${Number(d)}. ${["jan", "feb", "mar", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "des"][Number(m) - 1]} ${y}`; };
  const when = (n: number) => n === 0 ? "i dag!" : n === 1 ? "i morgen" : n < 0 ? `for ${-n} d siden` : `om ${n} dager`;
  const clearPast = () => { const n = (exams ?? []).filter((e) => e.days_left < 0).length; if (!window.confirm(`Fjerne ${n} ${n === 1 ? "avholdt prøve" : "avholdte prøver"}? Karakterene blir værende.`)) return; Promise.all((exams ?? []).filter((e) => e.days_left < 0).map((e) => schoolApi.delExam(e.id))).then(load).catch(() => {}); };
  if (!exams) return null;
  const upcoming = exams.filter((e) => e.days_left >= 0);
  const next = upcoming[0];
  const otherExams = [...upcoming.slice(1), ...exams.filter((e) => e.days_left < 0).reverse()].slice(0, next ? 3 : 4);
  return (
    <div className="glass animate-rise rounded-[26px] p-5">
      <div className="flex items-center gap-2 text-sm font-semibold"><Hourglass size={15} />Prøvenedtelling{exams.some((e) => e.days_left < 0) && <button className="text-xs font-normal text-white/60 underline" onClick={clearPast}>Fjern gamle</button>}<span className="ml-auto text-xs font-normal text-white/60">{upcoming.length ? `${upcoming.length} kommende` : "ingen planlagt"}</span></div>
      {next && (
        <div className="mt-3 flex items-end gap-3">
          <div className={`text-4xl font-semibold tabular-nums ${next.days_left === 0 ? "text-rose-600" : next.days_left <= 2 ? "text-rose-600" : next.days_left <= 5 ? "text-amber-600" : ""}`}>{next.days_left === 0 ? "I dag" : next.days_left}</div>
          <div className="flex flex-wrap items-center gap-1.5 pb-1 text-xs text-white/65"><SubjectDot subject={next.subject} />
            {next.days_left === 0
              ? <><span title="Dobbeltklikk for å endre fag" onDoubleClick={() => editSubj(next)}>{next.subject}</span><span> er i dag. Lykke til!</span></>
              : <span>{next.days_left === 1 ? "dag til " : "dager til "}<span title="Dobbeltklikk for å endre fag" onDoubleClick={() => editSubj(next)}>{next.subject}</span> (<span title="Dobbeltklikk for å endre dato" className="whitespace-nowrap" onDoubleClick={() => editDate(next)}>{fmt(next.date)}</span>)</span>}
            {next.days_left > 0 && <button title="Lag studieplan frem til prøven" data-plan={next.id} onClick={() => makePlan(next)} className="flex-none rounded-full bg-white/10 px-2 py-0.5 text-[11px] transition hover:bg-white/20">Studieplan</button>}</div>
        </div>)}
      <div className="mt-3 space-y-1.5">
        {otherExams.map((e) => (
          <div key={e.id} className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-sm ${e.days_left < 0 ? "text-white/40" : ""}`}>
            <SubjectDot subject={e.subject} />
            <span className="max-w-full break-words" title="Dobbeltklikk for å endre fag" onDoubleClick={() => editSubj(e)}>{e.subject}</span>
            <span className="ml-auto flex-none text-xs text-white/55" title="Dobbeltklikk for å endre dato" onDoubleClick={() => editDate(e)}>{fmt(e.date)} · {when(e.days_left)}</span>
            {e.days_left > 0 && <button title="Lag studieplan frem til prøven" data-plan={e.id} onClick={() => makePlan(e)} className="flex-none rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-white/60 transition hover:bg-white/20">Studieplan</button>}
            {e.days_left < 0 && (gradeFor(e.id) ? (
              <span className="flex-none rounded-full bg-emerald-600/25 px-2 py-0.5 text-[11px] font-medium text-emerald-700">Karakter {gradeFor(e.id)}</span>
            ) : grading === e.id ? (
              <span className="flex flex-none gap-0.5">{[1, 2, 3, 4, 5, 6].map((g) => (
                <button key={g} className="rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] transition hover:bg-white/25" onClick={() => setGrade(e.id, g)}>{g}</button>))}</span>
            ) : (
              <button className="flex-none rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-white/60 transition hover:bg-white/20" onClick={() => setGrading(e.id)}>+ karakter</button>
            ))}
            <button title="Fjern" className="flex-none text-white/40 transition hover:text-rose-600" onClick={() => schoolApi.delExam(e.id).then(load)}><Trash2 size={13} /></button>
          </div>))}
        {exams.length === 0 && <div className="text-xs text-white/60">Legg inn neste prøve, så teller NEXUS ned for deg.</div>}
      </div>
      {gr && gr.summary.length > 0 && (
        <div className="mt-3 border-t border-white/10 pt-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-white/65">Snitt:
            {gr.summary.map((s) => (
              <button key={s.subject} data-target={s.subject} title={s.target ? `Mål: ${s.target} - klikk for å endre` : "Klikk for å sette målkarakter"}
                onClick={() => { const n = window.prompt(`Målkarakter for ${s.subject} (1-6, tom for å fjerne)`, s.target ? String(s.target) : ""); if (n === null) return; const v = n.trim(); if (!v) { if (s.target) schoolApi.delTarget(s.subject).then(load).catch(() => {}); } else { const t = Number(v); if (t >= 1 && t <= 6) schoolApi.setTarget(s.subject, t).then(load).catch(() => {}); } }}
                className={`flex items-center gap-1 rounded-full px-2 py-0.5 transition ${s.target ? (s.avg >= s.target ? "bg-emerald-600/20 text-emerald-700 hover:bg-emerald-600/30" : "bg-rose-600/20 text-rose-600 hover:bg-rose-600/30") : "bg-white/10 text-white/70 hover:bg-white/20"}`}>
                {s.subject} {s.avg.toFixed(1).replace(".", ",")}{s.target ? ` · mål ${s.target}` : ""}</button>))}
            {gr.grades.length > 0 && <button data-gradelog onClick={() => setLogOpen(!logOpen)} className="ml-auto text-white/60 underline transition hover:text-white">{logOpen ? "Skjul logg" : `Logg (${gr.grades.length})`}</button>}
          </div>
          {gr.summary.some((s) => s.target != null) && (
            <div className="mt-2 text-xs text-white/70" data-need>
              <p className="text-white/60">Snittmål etter én ny karakter (alle teller likt)</p>
              <ul className="mt-1 space-y-0.5">
                {gr.summary.filter((s) => s.target != null).map((s) => {
                  const sum = gr.grades.filter((g) => g.subject.toLowerCase() === s.subject.toLowerCase()).reduce((a, g) => a + g.grade, 0);
                  const need = s.target! * (s.count + 1) - sum;
                  const txt = need <= 1 ? "snittmålet holder uansett neste karakter" : need > 6 ? "én ny karakter er ikke nok" : `trenger minst ${need} på neste karakter`;
                  return <li key={s.subject} data-need-subj={s.subject}><span className="font-medium">{s.subject}:</span> {txt}</li>;
                })}
              </ul>
            </div>)}
          {logOpen && (
            <div className="mt-2 space-y-1" data-gradeloglist>
              {gr.grades.slice(0, 10).map((g) => (
                <div key={g.id} data-graderow={g.id} className="flex items-center gap-2 text-xs text-white/70">
                  <SubjectDot subject={g.subject} />
                  <span className="font-medium text-white/85">{g.grade}</span>
                  <span className="truncate">{g.subject}{g.note ? ` · ${g.note}` : ""}</span>
                  <span className="ml-auto flex-none tabular-nums text-white/50">{new Date(g.created_at * 1000).toLocaleDateString("no-NO", { day: "numeric", month: "short" })}</span>
                  <button title="Slett karakteren" data-gradedel={g.id} onClick={() => schoolApi.delGrade(g.id).then(load).catch(() => {})} className="flex-none text-white/40 transition hover:text-rose-600"><Trash2 size={12} /></button>
                </div>))}
              {gr.grades.length > 10 && <div className="text-[11px] text-white/50">+ {gr.grades.length - 10} eldre</div>}
            </div>)}
        </div>)}
      <div className="mt-3 flex gap-2">
        <input value={subj} onChange={(e) => setSubj(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} maxLength={60} placeholder="Fag, f.eks. Matte" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-nx-blue/60" />
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none [color-scheme:dark] focus:border-nx-blue/60" />
        <button className="btn-primary !px-3" onClick={add} disabled={!subj.trim() || !date} title="Legg til"><Plus size={15} /></button>
      </div>
      {planMsg && <div className="mt-2 text-xs text-emerald-700">{planMsg}</div>}
      {err && <div className="mt-2 text-xs text-rose-700">{err}</div>}
    </div>);
}

export function HomeworkCard() {
  const [hw, setHw] = useState<Homework[] | null>(null);
  const [subj, setSubj] = useState(""); const [title, setTitle] = useState(""); const [date, setDate] = useState(""); const [err, setErr] = useState("");
  const [rep, setRep] = useState(false); const [copied, setCopied] = useState(false); const [note, setNote] = useState("");
  const [filter, setFilter] = useState<string | null>(null);
  const load = () => schoolApi.homework().then((r) => setHw(r.homework)).catch(() => setHw([]));
  useEffect(() => { load(); }, []);
  useCardSync(SCHOOL_EVENT, load);
  const add = () => {
    if (!subj.trim() || !title.trim() || !date) return;
    schoolApi.addHomework(subj.trim(), title.trim(), date, rep, note.trim()).then(() => { setSubj(""); setTitle(""); setDate(""); setRep(false); setNote(""); setErr(""); load(); })
      .catch((e) => { try { setErr(JSON.parse(String(e.message).replace(/^\d+ /, ""))?.detail || "Kunne ikke lagre."); } catch { setErr("Kunne ikke lagre."); } });
  };
  const copyWeek = async () => {
    try {
      const txt = await schoolApi.exportWeek();
      try { await navigator.clipboard.writeText(txt); } catch { const ta = document.createElement("textarea"); ta.value = txt; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
      setCopied(true); setTimeout(() => setCopied(false), 1800);
    } catch { /* ignorer */ }
  };
  const fmt = (iso: string) => { const [y, m, d] = iso.split("-"); return `${Number(d)}. ${["jan", "feb", "mar", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "des"][Number(m) - 1]} ${y}`; };
  const when = (n: number) => n === 0 ? "i dag!" : n === 1 ? "i morgen" : n < 0 ? `forfalt for ${-n} d siden` : `om ${n} dager`;
  const clearDone = () => { const n = (hw ?? []).filter((h) => h.done).length; if (!window.confirm(`Fjerne ${n} ${n === 1 ? "ferdig lekse" : "ferdige lekser"} fra listen?`)) return; Promise.all((hw ?? []).filter((h) => h.done).map((h) => schoolApi.delHomework(h.id))).then(load).catch(() => {}); };
  const moveOverdueToday = () => {
    const d = new Date(); const todayIso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    Promise.all((hw ?? []).filter((h) => !h.done && h.days_left < 0).map((h) => schoolApi.postponeHomework(h.id, todayIso))).then(load).catch(() => {});
  };
  if (!hw) return null;
  const open = hw.filter((h) => !h.done), done = hw.filter((h) => h.done);
  const subjects = [...new Set(open.map((h) => h.subject))];
  const effFilter = filter && subjects.includes(filter) ? filter : null;
  const shown = effFilter ? open.filter((h) => h.subject === effFilter) : open;
  // v2.16.0: fremdrift for lekser med frist denne uka (man-søn)
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const monday = new Date(t0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const sunday = new Date(monday); sunday.setDate(sunday.getDate() + 6);
  const isoD = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const weekHw = hw.filter((h) => h.due >= isoD(monday) && h.due <= isoD(sunday));
  const weekDone = weekHw.filter((h) => h.done).length;
  const row = (h: Homework) => (
    <div key={h.id} className={`flex items-center gap-2.5 text-sm ${h.done ? "text-white/40 line-through" : ""}`}>
      <button title={h.done ? "Merk som ikke ferdig" : "Merk som ferdig"} onClick={() => schoolApi.patchHomework(h.id, !h.done).then(load)}
        className={`grid h-5 w-5 flex-none place-items-center rounded-full border transition ${h.done ? "border-emerald-600 bg-emerald-600 text-white" : "border-white/45 hover:border-emerald-600 hover:bg-emerald-600 hover:text-white"}`}>
        <Check size={11} strokeWidth={3} className={h.done ? "" : "opacity-0 hover:opacity-100"} /></button>
      <SubjectDot subject={h.subject} />
      <span className="truncate" title="Dobbeltklikk for å endre" onDoubleClick={() => { if (h.done) return; const n = window.prompt("Endre lekse", h.title); if (n && n.trim() && n.trim() !== h.title) schoolApi.renameHomework(h.id, n.trim()).then(load).catch(() => {}); }}><span className="font-medium">{h.subject}</span><span className="text-white/60"> · {h.title}</span>{h.note && <span className="text-white/40"> · {h.note}</span>}</span>
      {h.repeat_weekly && <Repeat size={12} className="flex-none text-white/45" aria-label="Gjentas hver uke" />}
      {!h.done && <span className={`ml-auto flex-none text-xs ${h.days_left < 0 ? "text-rose-600" : h.days_left === 0 ? "font-medium text-amber-600" : "text-white/55"}`}>{fmt(h.due)} · {when(h.days_left)}</span>}
      <button title={h.note ? "Endre notat" : "Legg til notat"} data-note={h.id} className="flex-none text-white/40 transition hover:text-nx-blue"
        onClick={() => { const n = window.prompt("Notat til leksen (tomt for å fjerne)", h.note); if (n === null) return; const v = n.trim(); if (v !== h.note) schoolApi.noteHomework(h.id, v).then(load).catch(() => {}); }}><Pencil size={12} /></button>
      {!h.done && <button title="Utsett 1 dag" data-postpone={h.id} className="flex-none text-white/40 transition hover:text-nx-blue"
        onClick={() => { const base = h.days_left < 0 ? new Date() : new Date(h.due + "T12:00:00"); base.setDate(base.getDate() + 1); const due = `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, "0")}-${String(base.getDate()).padStart(2, "0")}`; schoolApi.postponeHomework(h.id, due).then(load).catch(() => {}); }}><CalendarClock size={13} /></button>}
      <button title="Fjern" className={`flex-none text-white/40 transition hover:text-rose-600 ${h.done ? "" : ""}`} onClick={() => schoolApi.delHomework(h.id).then(load)}><Trash2 size={13} /></button>
    </div>);
  const nOverdue = open.filter((h) => h.days_left < 0).length;
  return (
    <div className="glass animate-rise rounded-[26px] p-5">
      <div className="flex items-center gap-2 text-sm font-semibold"><BookOpen size={15} />Lekser{nOverdue >= 2 && <button data-moveoverdue className="flex-none whitespace-nowrap text-xs font-normal text-rose-600 underline" onClick={moveOverdueToday}>Flytt forfalte til i dag</button>}{done.length > 0 && <button className="text-xs font-normal text-white/60 underline" onClick={clearDone}>Fjern ferdige</button>}
        <button title="Kopier ukeplan (lekser og prøver denne uka)" onClick={copyWeek} className="ml-auto flex items-center gap-1 text-xs font-normal text-white/60 transition hover:text-white">{copied ? <><Check size={12} className="text-emerald-600" />Kopiert!</> : <><ClipboardCopy size={12} />Ukeplan</>}</button>
        <span className="text-xs font-normal text-white/60">{open.length ? `${open.length} åpne` : "alt gjort"}</span></div>
      {weekHw.length > 0 && (
        <div className="mt-2" title="Lekser med frist denne uka" data-weekprogress>
          <div className="flex justify-between text-[11px] text-white/60"><span>Denne uka</span><span>{weekDone} av {weekHw.length} gjort</span></div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-emerald-600 transition-all duration-700" style={{ width: `${(weekDone / weekHw.length) * 100}%` }} /></div>
          {weekDone === weekHw.length && <div data-weekdone className="animate-rise mt-1.5 text-xs font-medium text-emerald-700">Alt gjort denne uka - godt jobbet!</div>}
        </div>)}
      {subjects.length >= 2 && (
        <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
          {subjects.map((sj) => (
            <button key={sj} data-filter={sj} onClick={() => setFilter(effFilter === sj ? null : sj)}
              className={`flex items-center gap-1 rounded-full border px-2 py-0.5 transition ${effFilter === sj ? "border-nx-blue bg-nx-blue/20 text-nx-blue" : "border-white/15 bg-white/5 text-white/70 hover:bg-white/15"}`}>
              <SubjectDot subject={sj} />{sj}</button>))}
        </div>)}
      <div className="mt-3 space-y-1.5">
        {shown.slice(0, 5).map(row)}
        {shown.length > 5 && <div className="text-xs text-white/55">+ {shown.length - 5} til</div>}
        {shown.length === 0 && <div className="text-xs text-white/60">{effFilter ? `Ingen åpne lekser i ${effFilter}.` : "Ingen lekser lagt inn. Legg inn neste lekse med frist under."}</div>}
        {done.slice(0, 2).map(row)}
      </div>
      <div className="mt-3 space-y-2">
        <div className="flex gap-1.5 text-[11px]">{([["I dag", 0], ["I morgen", 1], ["Om en uke", 7]] as [string, number][]).map(([l, n]) => (
          <button key={l} data-quick={n} onClick={() => { const d = new Date(); d.setDate(d.getDate() + n); setDate(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`); }} className="rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-white/70 transition hover:bg-white/15">{l}</button>))}</div>
        <input value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} maxLength={200} placeholder="Ny lekse, f.eks. Side 40-42" className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-nx-blue/60" />
        <input value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} maxLength={200} placeholder="Detaljer (valgfritt), f.eks. Gjøres sammen med Ole" className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs outline-none focus:border-nx-blue/60" />
        <div className="flex gap-2">
          <input value={subj} onChange={(e) => setSubj(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} maxLength={60} placeholder="Fag" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-nx-blue/60" />
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none [color-scheme:dark] focus:border-nx-blue/60" />
          <button title="Gjentas hver uke" onClick={() => setRep(!rep)} className={`flex-none rounded-xl border px-2.5 transition ${rep ? "border-nx-blue bg-nx-blue/20 text-nx-blue" : "border-white/10 bg-white/5 text-white/45 hover:text-white"}`}><Repeat size={15} /></button>
          <button className="btn-primary !px-3" onClick={add} disabled={!subj.trim() || !title.trim() || !date} title="Legg til"><Plus size={15} /></button>
        </div>
      </div>
      {err && <div className="mt-2 text-xs text-rose-700">{err}</div>}
    </div>);
}

// v2.14.0: Ukeplan - visuell ukeoversikt (man-son) med lekser og prover per dag.
export function WeekPlanCard() {
  const [hw, setHw] = useState<Homework[] | null>(null);
  const [ex, setEx] = useState<Exam[] | null>(null);
  const [off, setOff] = useState(0);
  const [copiedW, setCopiedW] = useState(false);
  const load = () => {
    schoolApi.homework().then((r) => setHw(r.homework)).catch(() => setHw([]));
    schoolApi.exams().then((r) => setEx(r.exams)).catch(() => setEx([]));
  };
  useEffect(() => { load(); }, []);
  useCardSync(SCHOOL_EVENT, load);
  if (!hw || !ex) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const mon = new Date(today); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7) + off * 7);
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const todayIso = iso(today);
  const open = hw.filter((h) => !h.done);
  const overdue = off === 0 ? open.filter((h) => h.due < todayIso) : [];
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(mon); d.setDate(d.getDate() + i); return d; });
  const sun = iso(days[6]);
  const inWeek = open.filter((h) => h.due >= iso(mon) && h.due <= sun);
  const exWeek = ex.filter((e) => e.date >= iso(mon) && e.date <= sun);
  // skjul kortet kun naar det ikke finnes noe aa vise i noen uke; ellers vises rutenettet slik at man kan bla
  const anyExFuture = ex.some((e) => e.days_left >= 0);
  if (inWeek.length === 0 && exWeek.length === 0 && overdue.length === 0 && off === 0 && open.length === 0 && !anyExFuture) return null;
  const names = ["man", "tir", "ons", "tor", "fre", "lør", "søn"];
  const thu = new Date(mon); thu.setDate(thu.getDate() + 3);
  const jan4 = new Date(thu.getFullYear(), 0, 4);
  const mon1 = new Date(jan4); mon1.setDate(jan4.getDate() - ((jan4.getDay() + 6) % 7));
  const wk = Math.round((mon.getTime() - mon1.getTime()) / (7 * 864e5)) + 1;
  const copyViewedWeek = async () => {
    try {
      const txt = await schoolApi.exportWeek(iso(mon));
      try { await navigator.clipboard.writeText(txt); } catch { const ta = document.createElement("textarea"); ta.value = txt; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
      setCopiedW(true); setTimeout(() => setCopiedW(false), 1800);
    } catch { /* ignorer */ }
  };
  return (
    <div className="glass animate-rise rounded-[26px] p-5">
      <div className="flex items-center gap-2 text-sm font-semibold"><CalendarDays size={15} />Ukeplan
        {overdue.length > 0 && <span className="rounded-full bg-rose-600/20 px-2 py-0.5 text-xs font-normal text-rose-600">{overdue.length} forfalt</span>}
        <button title="Kopier vist uke som tekst" data-copyweek onClick={copyViewedWeek} className="flex items-center gap-1 text-xs font-normal text-white/60 transition hover:text-white">{copiedW ? <><Check size={12} className="text-emerald-600" />Kopiert!</> : <><ClipboardCopy size={12} />Kopier</>}</button>
        <span className="ml-auto flex items-center gap-1 text-xs font-normal text-white/60">
          <button title="Forrige uke" data-weekprev onClick={() => setOff(off - 1)} className="rounded-full bg-white/10 px-1.5 py-0.5 transition hover:bg-white/20">&lsaquo;</button>
          <button data-weektoday onClick={() => setOff(0)} className={`rounded-full px-1.5 py-0.5 tabular-nums transition ${off === 0 ? "" : "bg-nx-blue/20 text-nx-blue hover:bg-nx-blue/30"}`}>uke {wk}</button>
          <button title="Neste uke" data-weeknext onClick={() => setOff(off + 1)} className="rounded-full bg-white/10 px-1.5 py-0.5 transition hover:bg-white/20">&rsaquo;</button>
        </span></div>
      {overdue.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-medium uppercase tracking-wide text-rose-600">Forfalt</span>
          {overdue.map((h) => <button key={"o" + h.id} title={`${h.subject}: ${h.title} - klikk for å merke som ferdig`} data-overduechip={h.id} onClick={() => schoolApi.patchHomework(h.id, true).then(load).catch(() => {})} className="flex items-center gap-1 rounded-md bg-rose-600/15 px-1.5 py-0.5 text-[10px] text-rose-600 transition hover:bg-emerald-600/30 hover:text-white"><SubjectDot subject={h.subject} /><span className="max-w-[140px] truncate">{h.title}</span></button>)}
        </div>)}
      <div className="mt-3 grid grid-cols-7 gap-1.5">
        {days.map((d, i) => {
          const ds = iso(d); const isToday = ds === todayIso;
          const dhw = inWeek.filter((h) => h.due === ds); const dex = exWeek.filter((e) => e.date === ds);
          return (
            <div key={ds} className={`min-h-[86px] rounded-2xl p-2 ${isToday ? "bg-nx-blue/15 ring-1 ring-nx-blue/50" : "glass-soft"}`}>
              <div className={`text-[10px] font-medium ${isToday ? "text-nx-blue" : "text-white/55"}`}>{names[i]} <span className="tabular-nums">{d.getDate()}.</span></div>
              <div className="mt-1.5 space-y-1">
                {dex.map((e) => <div key={"e" + e.id} title={`Prøve: ${e.subject}`} className="flex items-center gap-1 rounded-md bg-rose-600/20 px-1.5 py-0.5 text-[10px] font-medium text-rose-600"><span className="truncate">{e.subject}</span></div>)}
                {dhw.slice(0, dex.length ? 2 : 3).map((h) => <button key={"h" + h.id} title={`${h.subject}: ${h.title} - klikk for å merke som ferdig`} data-hwchip={h.id} onClick={() => schoolApi.patchHomework(h.id, true).then(load).catch(() => {})} className="flex w-full items-center gap-1 rounded-md bg-white/10 px-1.5 py-0.5 text-left text-[10px] text-white/80 transition hover:bg-emerald-600/30 hover:text-white"><SubjectDot subject={h.subject} /><span className="truncate">{h.title}</span></button>)}
                {dhw.length > (dex.length ? 2 : 3) && <div className="px-1 text-[10px] text-white/50">+ {dhw.length - (dex.length ? 2 : 3)}</div>}
              </div>
            </div>);
        })}
      </div>
    </div>);
}

export function WeekCard({ go }: { go: (p: string) => void }) {
  const [st, setSt] = useState<StudyStats | null>(null);
  const [fo, setFo] = useState<FocusStats | null>(null);
  const [ex, setEx] = useState<Exam[] | null>(null);
  const [hw, setHw] = useState<number | null>(null);
  const [hwDone, setHwDone] = useState(0);
  const load = () => {
    schoolApi.stats().then(setSt).catch(() => {});
    schoolApi.focusStats().then(setFo).catch(() => {});
    schoolApi.exams().then((r) => setEx(r.exams.filter((e) => e.days_left >= 0 && e.days_left <= 7))).catch(() => {});
    schoolApi.homework().then((r) => {
      setHw(r.homework.filter((h) => !h.done && h.days_left >= 0 && h.days_left <= 7).length);
      const t0 = new Date(); t0.setHours(0, 0, 0, 0); t0.setDate(t0.getDate() - ((t0.getDay() + 6) % 7));
      setHwDone(r.homework.filter((h) => h.done && h.done_at && h.done_at * 1000 >= t0.getTime()).length);
    }).catch(() => {});
  };
  useEffect(() => { load(); }, []);
  useCardSync(SCHOOL_EVENT, load);
  if (!st && !fo && !ex && hw === null) return null;
  const reps = st ? st.last7.reduce((a, x) => a + x.n, 0) : 0;
  const fmin = fo?.week_min ?? 0;
  const soon = ex ?? [];
  const hwc = hw ?? 0;
  if (reps === 0 && fmin === 0 && soon.length === 0 && hwc === 0 && hwDone === 0) return null;
  const tile = (v: string, l: string, to: string) => (
    <button key={l} onClick={() => go(to)} className="glass-soft flex min-h-[72px] flex-col rounded-2xl p-3.5 text-left transition hover:-translate-y-0.5 hover:brightness-105">
      <div className="text-2xl font-semibold tabular-nums">{v}</div><div className="mt-auto text-xs text-white/65">{l}</div></button>);
  return (
    <div className="glass animate-rise rounded-[26px] p-5">
      <div className="flex items-center gap-2 text-sm font-semibold"><TrendingUp size={15} />Uken din<span className="ml-auto text-xs font-normal text-white/60">siste 7 dager</span></div>
      <div className="mt-3 grid grid-cols-3 gap-3">
        {tile(String(reps), reps === 1 ? "repetisjon" : "repetisjoner", "study")}
        {tile(fmin >= 60 ? `${Math.floor(fmin / 60)} t ${fmin % 60} m` : `${fmin} m`, "fokusert", "home")}
        {tile(String(soon.length), soon.length === 1 ? "prøve innen 7 dager" : "prøver innen 7 dager", "study")}
      </div>
      {(soon.length > 0 || hwc > 0 || hwDone > 0) && <div data-hwdone className="mt-3 truncate text-xs text-white/60">{soon.length > 0 && <>Neste: {soon.map((e) => `${e.subject} ${e.days_left === 0 ? "i dag" : e.days_left === 1 ? "i morgen" : `om ${e.days_left} d`}`).join(" · ")}</>}{soon.length > 0 && (hwc > 0 || hwDone > 0) && " · "}{hwc > 0 && `${hwc} ${hwc === 1 ? "lekse" : "lekser"} innen 7 dager`}{hwc > 0 && hwDone > 0 && " · "}{hwDone > 0 && `${hwDone} gjort denne uka`}</div>}
    </div>);
}
