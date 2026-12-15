"""v1.8: Studiestatistikk (rekke, repetisjoner) og Studieplan (fordeler emner over dagene frem til prøven, med repetisjon)."""
import re
from datetime import date as _date, datetime, timedelta

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from . import db, extras

router = APIRouter()
db.init()
with db.conn() as _c:
    _c.executescript("""CREATE TABLE IF NOT EXISTS reviewlog (id INTEGER PRIMARY KEY AUTOINCREMENT, ts REAL NOT NULL, day TEXT NOT NULL, grade INTEGER NOT NULL);
                        CREATE INDEX IF NOT EXISTS reviewlog_day ON reviewlog(day);""")

DATE_RE = re.compile(r"\d{4}-\d{2}-\d{2}")


def local_day(ts: float | None = None) -> str:
    return datetime.fromtimestamp(ts).strftime("%Y-%m-%d") if ts else datetime.now().strftime("%Y-%m-%d")


def log_review(grade: int) -> None:
    import time
    with db.conn() as c:
        c.execute("INSERT INTO reviewlog(ts,day,grade) VALUES(?,?,?)", (time.time(), local_day(), grade))


def _d(s: str) -> _date:
    return datetime.strptime(s, "%Y-%m-%d").date()


@router.get("/api/study/stats")
def stats(date: str | None = None):
    today = date if date and DATE_RE.fullmatch(date) else local_day()
    with db.conn() as c:
        rows = c.execute("SELECT day, COUNT(*) AS n, SUM(CASE WHEN grade>=2 THEN 1 ELSE 0 END) AS good FROM reviewlog GROUP BY day").fetchall()
    per = {r["day"]: (r["n"], r["good"] or 0) for r in rows}
    t = _d(today)
    streak, d = 0, t if today in per else t - timedelta(days=1)    # i dag uten øving bryter ikke rekken før dagen er over
    while d.strftime("%Y-%m-%d") in per:
        streak += 1; d -= timedelta(days=1)
    last7 = [{"day": (t - timedelta(days=i)).strftime("%Y-%m-%d"), "n": per.get((t - timedelta(days=i)).strftime("%Y-%m-%d"), (0, 0))[0]} for i in range(6, -1, -1)]
    n7 = sum(x["n"] for x in last7); g7 = sum(per.get(x["day"], (0, 0))[1] for x in last7)
    return {"today": per.get(today, (0, 0))[0], "streak": streak, "last7": last7, "total": sum(v[0] for v in per.values()),
            "good_pct_7d": round(100 * g7 / n7) if n7 else None}


class PlanIn(BaseModel):
    topics: list[str] = Field(min_length=1, max_length=30)
    exam_date: str
    start_date: str | None = None
    subject: str = Field(default="", max_length=60)
    commit: bool = False


def build_plan(topics: list[str], start: _date, exam: _date, subject: str = "") -> list[dict]:
    """Keep every topic, grouping reading tasks when there are few days left."""
    days = (exam - start).days
    if days < 1:
        raise ValueError("Prøvedatoen må være etter startdatoen.")
    topics = list(dict.fromkeys(t.strip() for t in topics if t.strip()))
    if not topics:
        raise ValueError("Skriv inn minst ett emne.")
    pre = f"{subject}: " if subject else ""
    last = exam - timedelta(days=1)
    read_days = max(1, days - 1)
    reading: dict[_date, list[str]] = {}
    for i, topic in enumerate(topics):
        d = start + timedelta(days=i * read_days // len(topics))
        reading.setdefault(d, []).append(topic)
    plan: dict[_date, list[str]] = {}
    for d, group in reading.items():
        if len(group) <= 2:
            plan[d] = [f"{pre}Les og lag kort: {topic}" for topic in group]
        else:
            plan[d] = [f"{pre}Les og lag kort: {'; '.join(group)}"]
    for d, group in reading.items():
        review_day = d + timedelta(days=2)
        if review_day < last:
            tasks = plan.setdefault(review_day, [])
            if len(tasks) + len(group) <= 3:
                tasks.extend(f"{pre}Repeter: {topic}" for topic in group)
            else:
                tasks.append(f"{pre}Repeter: {'; '.join(group)}")
    plan.setdefault(last, []).append(f"{pre}Repeter alt fra start til slutt, øv på alle kortene")
    return [{"due": d.isoformat(), "text": task} for d in sorted(plan) for task in plan[d]]


@router.post("/api/study/plan")
def plan(b: PlanIn):
    if not DATE_RE.fullmatch(b.exam_date) or (b.start_date and not DATE_RE.fullmatch(b.start_date)):
        raise HTTPException(422, "Dato må være på formen ÅÅÅÅ-MM-DD.")
    try:
        start = _d(b.start_date) if b.start_date else _d(local_day())
        items = build_plan(b.topics, start, _d(b.exam_date), b.subject.strip())
    except ValueError as e:
        raise HTTPException(422, str(e))
    added = 0
    if b.commit:
        for it in items:
            if not extras.add_note(it["text"], it["due"], source="plan")["duplicate"]:
                added += 1
    return {"items": items, "added": added}


@router.get("/api/study/weak")
def weak_quiz(n: int = 10):
    """Flervalgsquiz på tvers av alle stokker, med kortene du sliter mest med først (flest feil, lavest «ease»).
    Feil svaralternativer hentes fra andre kort. Trenger minst 4 kort totalt."""
    import random
    from .study import answer_pool, quiz_options

    n = max(1, min(n, 30))
    with db.conn() as c:
        rows = [dict(r) for r in c.execute(
            "SELECT c.id, c.front, c.back, c.lapses, c.ease, c.reps, d.title AS deck FROM cards c JOIN decks d ON d.id=c.deck_id").fetchall()]
    if len(rows) < 4:
        raise HTTPException(422, "Trenger minst 4 kort totalt for å lage en quiz.")
    pool = answer_pool(rows)
    rows = [r for r in rows if r["back"].strip()]
    random.shuffle(rows)                                   # jevn fordeling blant like svake kort
    rows.sort(key=lambda r: (-(r["lapses"] or 0), r["ease"] if r["ease"] else 2.5))
    qs = []
    for r in rows[:n]:
        opts = quiz_options(pool, r["back"])
        qs.append({"card_id": r["id"], "question": r["front"], "options": opts, "answer": opts.index(r["back"]),
                   "deck": r["deck"], "lapses": r["lapses"] or 0})
    return qs


# v2.5.0: Eksamensnedtelling - lagre prover og se hvor mange dager det er igjen.
with db.conn() as _c:
    _c.executescript("""CREATE TABLE IF NOT EXISTS exams (id INTEGER PRIMARY KEY AUTOINCREMENT, subject TEXT NOT NULL, exam_date TEXT NOT NULL, created_at REAL NOT NULL);""")


class ExamIn(BaseModel):
    subject: str = Field(min_length=1, max_length=60)
    date: str


def _exam_row(r, today: _date) -> dict:
    d = _d(r["exam_date"])
    return {"id": r["id"], "subject": r["subject"], "date": r["exam_date"], "days_left": (d - today).days}


@router.get("/api/school/exams")
def list_exams(date: str | None = None):
    """Alle prover, naermest forst. days_left er negativ for prover som har vaert."""
    today = _d(date) if date and DATE_RE.fullmatch(date) else _d(local_day())
    with db.conn() as c:
        rows = c.execute("SELECT id, subject, exam_date FROM exams ORDER BY exam_date").fetchall()
    return {"exams": [_exam_row(r, today) for r in rows]}


@router.post("/api/school/exams", status_code=201)
def add_exam(b: ExamIn):
    if not DATE_RE.fullmatch(b.date):
        raise HTTPException(422, "Dato maa vaere paa formen AAAA-MM-DD.")
    try:
        _d(b.date)
    except ValueError:
        raise HTTPException(422, "Datoen finnes ikke.")
    import time
    with db.conn() as c:
        dup = c.execute("SELECT id FROM exams WHERE lower(subject)=lower(?) AND exam_date=?", (b.subject.strip(), b.date)).fetchone()
        if dup:
            raise HTTPException(409, "Denne proven er allerede lagt inn.")
        eid = c.execute("INSERT INTO exams(subject,exam_date,created_at) VALUES(?,?,?)", (b.subject.strip(), b.date, time.time())).lastrowid
    return {"id": eid, "subject": b.subject.strip(), "date": b.date}


# v2.17.0: prover kan endres (fag og/eller dato) uten aa slettes og legges inn paa nytt.
class ExamPatch(BaseModel):
    subject: str | None = Field(default=None, min_length=1, max_length=60)
    date: str | None = None


@router.patch("/api/school/exams/{eid}")
def patch_exam(eid: int, b: ExamPatch):
    if b.subject is None and b.date is None:
        raise HTTPException(422, "Ingenting å endre.")
    if b.subject is not None and not b.subject.strip():
        raise HTTPException(422, "Faget kan ikke være tomt.")
    if b.date is not None:
        if not DATE_RE.fullmatch(b.date):
            raise HTTPException(422, "Dato må være på formen ÅÅÅÅ-MM-DD.")
        try:
            _d(b.date)
        except ValueError:
            raise HTTPException(422, "Datoen finnes ikke.")
    with db.conn() as c:
        row = c.execute("SELECT subject, exam_date FROM exams WHERE id=?", (eid,)).fetchone()
        if not row:
            raise HTTPException(404, "Prøven finnes ikke")
        ns = b.subject.strip() if b.subject is not None else row["subject"]
        nd = b.date if b.date is not None else row["exam_date"]
        dup = c.execute("SELECT id FROM exams WHERE lower(subject)=lower(?) AND exam_date=? AND id<>?", (ns, nd, eid)).fetchone()
        if dup:
            raise HTTPException(409, "Denne prøven er allerede lagt inn.")
        c.execute("UPDATE exams SET subject=?, exam_date=? WHERE id=?", (ns, nd, eid))
    return {"ok": True, "id": eid, "subject": ns, "date": nd}


@router.delete("/api/school/exams/{eid}")
def del_exam(eid: int):
    with db.conn() as c:
        cur = c.execute("DELETE FROM exams WHERE id=?", (eid,))
    if cur.rowcount == 0:
        raise HTTPException(404, "Proven finnes ikke")
    return {"ok": True}


# v2.6.0: Fokus-logg - fullforte fokusokter lagres, med statistikk (dag, uke, rekke).
with db.conn() as _c:
    _c.executescript("""CREATE TABLE IF NOT EXISTS focuslog (id INTEGER PRIMARY KEY AUTOINCREMENT, ts REAL NOT NULL, day TEXT NOT NULL, minutes INTEGER NOT NULL);
                        CREATE INDEX IF NOT EXISTS focuslog_day ON focuslog(day);""")


class FocusIn(BaseModel):
    minutes: int = Field(ge=1, le=180)


def focus_stats(today: str) -> dict:
    with db.conn() as c:
        rows = c.execute("SELECT day, COUNT(*) AS n, SUM(minutes) AS m FROM focuslog GROUP BY day").fetchall()
    per = {r["day"]: (r["n"], r["m"] or 0) for r in rows}
    t = _d(today)
    streak, d = 0, t if today in per else t - timedelta(days=1)
    while d.strftime("%Y-%m-%d") in per:
        streak += 1; d -= timedelta(days=1)
    last7 = [{"day": (t - timedelta(days=i)).strftime("%Y-%m-%d"), "min": per.get((t - timedelta(days=i)).strftime("%Y-%m-%d"), (0, 0))[1]} for i in range(6, -1, -1)]
    tn, tm = per.get(today, (0, 0))
    return {"today_sessions": tn, "today_min": tm, "streak": streak, "last7": last7,
            "week_min": sum(x["min"] for x in last7), "total_sessions": sum(v[0] for v in per.values()), "total_min": sum(v[1] for v in per.values())}


@router.post("/api/school/focus", status_code=201)
def log_focus(b: FocusIn):
    import time
    with db.conn() as c:
        c.execute("INSERT INTO focuslog(ts,day,minutes) VALUES(?,?,?)", (time.time(), local_day(), b.minutes))
    return focus_stats(local_day())


@router.get("/api/school/focus/stats")
def get_focus_stats(date: str | None = None):
    today = date if date and DATE_RE.fullmatch(date) else local_day()
    return focus_stats(today)


# v2.11.0: Lekseliste - lekser med fag og frist. Kan krysses av, og ferdige kan ryddes bort.
# v2.14.0: repeat_weekly - en lekse kan gjenta seg selv hver uke (ny kopi med frist +7 dager naar den hukes av).
with db.conn() as _c:
    _c.executescript("""CREATE TABLE IF NOT EXISTS homework (id INTEGER PRIMARY KEY AUTOINCREMENT, subject TEXT NOT NULL, title TEXT NOT NULL, due TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, created_at REAL NOT NULL, done_at REAL);
                        CREATE INDEX IF NOT EXISTS homework_due ON homework(due);""")
    if "repeat_weekly" not in {r["name"] for r in _c.execute("PRAGMA table_info(homework)").fetchall()}:
        _c.execute("ALTER TABLE homework ADD COLUMN repeat_weekly INTEGER NOT NULL DEFAULT 0")
    if "note" not in {r["name"] for r in _c.execute("PRAGMA table_info(homework)").fetchall()}:
        _c.execute("ALTER TABLE homework ADD COLUMN note TEXT NOT NULL DEFAULT ''")


class HomeworkIn(BaseModel):
    subject: str = Field(min_length=1, max_length=60)
    title: str = Field(min_length=1, max_length=200)
    due: str
    repeat_weekly: bool = False
    note: str = Field(default="", max_length=200)


class HomeworkPatch(BaseModel):
    done: bool | None = None
    title: str | None = Field(default=None, min_length=1, max_length=200)
    due: str | None = None
    note: str | None = Field(default=None, max_length=200)


def _hw_row(r, today: _date) -> dict:
    return {"id": r["id"], "subject": r["subject"], "title": r["title"], "due": r["due"], "note": r["note"] or "",
            "done": bool(r["done"]), "repeat_weekly": bool(r["repeat_weekly"]), "done_at": r["done_at"],
            "days_left": (_d(r["due"]) - today).days}


@router.get("/api/school/homework")
def list_homework(date: str | None = None):
    """Alle lekser: apne forst (naermeste frist forst), deretter ferdige."""
    today = _d(date) if date and DATE_RE.fullmatch(date) else _d(local_day())
    with db.conn() as c:
        rows = c.execute("SELECT id, subject, title, due, done, done_at, repeat_weekly, note FROM homework ORDER BY done, due, id").fetchall()
    return {"homework": [_hw_row(r, today) for r in rows]}


@router.post("/api/school/homework", status_code=201)
def add_homework(b: HomeworkIn):
    if not DATE_RE.fullmatch(b.due):
        raise HTTPException(422, "Fristen maa vaere paa formen AAAA-MM-DD.")
    try:
        _d(b.due)
    except ValueError:
        raise HTTPException(422, "Datoen finnes ikke.")
    import time
    with db.conn() as c:
        dup = c.execute("SELECT id FROM homework WHERE lower(subject)=lower(?) AND lower(title)=lower(?) AND due=? AND done=0",
                        (b.subject.strip(), b.title.strip(), b.due)).fetchone()
        if dup:
            raise HTTPException(409, "Denne leksen er allerede lagt inn.")
        hid = c.execute("INSERT INTO homework(subject,title,due,created_at,repeat_weekly,note) VALUES(?,?,?,?,?,?)",
                        (b.subject.strip(), b.title.strip(), b.due, time.time(), 1 if b.repeat_weekly else 0, b.note.strip())).lastrowid
    return {"id": hid, "subject": b.subject.strip(), "title": b.title.strip(), "due": b.due, "done": False, "repeat_weekly": b.repeat_weekly, "note": b.note.strip()}


@router.patch("/api/school/homework/{hid}")
def patch_homework(hid: int, b: HomeworkPatch):
    import time
    if b.done is None and b.title is None and b.due is None and b.note is None:
        raise HTTPException(422, "Ingenting å endre.")
    nxt = None
    with db.conn() as c:
        if not c.execute("SELECT id FROM homework WHERE id=?", (hid,)).fetchone():
            raise HTTPException(404, "Leksen finnes ikke")
        if b.title is not None:
            if not b.title.strip():
                raise HTTPException(422, "Tittelen kan ikke være tom.")
            c.execute("UPDATE homework SET title=? WHERE id=?", (b.title.strip(), hid))
        if b.due is not None:
            if not DATE_RE.fullmatch(b.due):
                raise HTTPException(422, "Fristen må være på formen ÅÅÅÅ-MM-DD.")
            try:
                _d(b.due)
            except ValueError:
                raise HTTPException(422, "Datoen finnes ikke.")
            c.execute("UPDATE homework SET due=? WHERE id=?", (b.due, hid))
        if b.note is not None:
            c.execute("UPDATE homework SET note=? WHERE id=?", (b.note.strip(), hid))
        if b.done is not None:
            # Only a real state transition can create a recurrence or change its completion time.
            changed = c.execute("UPDATE homework SET done=?, done_at=? WHERE id=? AND done<>?",
                                (int(b.done), time.time() if b.done else None, hid, int(b.done))).rowcount
            if b.done and changed:
                row = c.execute("SELECT subject, title, due, repeat_weekly, note FROM homework WHERE id=?", (hid,)).fetchone()
                if row and row["repeat_weekly"]:
                    nd = (_d(row["due"]) + timedelta(days=7)).strftime("%Y-%m-%d")
                    exists = c.execute("SELECT 1 FROM homework WHERE lower(subject)=lower(?) AND lower(title)=lower(?) AND due=? AND repeat_weekly=1",
                                       (row["subject"], row["title"], nd)).fetchone()
                    if not exists:
                        nid = c.execute("INSERT INTO homework(subject,title,due,created_at,repeat_weekly,note) VALUES(?,?,?,?,1,?)",
                                        (row["subject"], row["title"], nd, time.time(), row["note"])).lastrowid
                        nxt = {"id": nid, "subject": row["subject"], "title": row["title"], "due": nd, "done": False, "repeat_weekly": True, "note": row["note"]}
    return {"ok": True, "next": nxt}


@router.delete("/api/school/homework/{hid}")
def del_homework(hid: int):
    with db.conn() as c:
        cur = c.execute("DELETE FROM homework WHERE id=?", (hid,))
    if cur.rowcount == 0:
        raise HTTPException(404, "Leksen finnes ikke")
    return {"ok": True}


# v2.14.0: Ukeplan som ren tekst - ment til aa kopieres og limes inn i en melding eller skrives ut.
from fastapi.responses import PlainTextResponse

_UKEDAGER = ["mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag", "søndag"]
_MND = ["jan", "feb", "mar", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "des"]


def _fmt_d(d: _date) -> str:
    return f"{d.day}. {_MND[d.month - 1]}"


@router.get("/api/school/export", response_class=PlainTextResponse)
def export_week(date: str | None = None):
    """Uka som inneholder datoen (man-søn) som tekst: forfalte lekser, lekser og prøver dag for dag, og hva som ble gjort.
    date velger bare hvilken uke; «(i dag)» markeres alltid på den ekte dagen i dag."""
    anchor = _d(date) if date and DATE_RE.fullmatch(date) else _d(local_day())
    today = _d(local_day())
    mon = anchor - timedelta(days=anchor.weekday())
    sun = mon + timedelta(days=6)
    mon_s, sun_s = mon.strftime("%Y-%m-%d"), sun.strftime("%Y-%m-%d")
    t0 = datetime.combine(mon, datetime.min.time()).timestamp()
    t1 = datetime.combine(sun + timedelta(days=1), datetime.min.time()).timestamp()
    with db.conn() as c:
        hw_open = c.execute("SELECT subject, title, due FROM homework WHERE done=0 AND due<=?", (sun_s,)).fetchall()
        ex = c.execute("SELECT subject, exam_date FROM exams WHERE exam_date BETWEEN ? AND ? ORDER BY exam_date", (mon_s, sun_s)).fetchall()
        n_done = c.execute("SELECT COUNT(*) FROM homework WHERE done=1 AND done_at>=? AND done_at<?", (t0, t1)).fetchone()[0]
    overdue = [r for r in hw_open if r["due"] < mon_s]
    by_day: dict[str, dict] = {}
    for r in hw_open:
        if mon_s <= r["due"] <= sun_s:
            by_day.setdefault(r["due"], {"hw": [], "ex": []})["hw"].append(r)
    for r in ex:
        by_day.setdefault(r["exam_date"], {"hw": [], "ex": []})["ex"].append(r)
    lines = [f"Ukeplan for uke {mon.isocalendar().week} ({_fmt_d(mon)} - {_fmt_d(sun)})", ""]
    if overdue:
        lines.append("Forfalt:")
        for r in sorted(overdue, key=lambda x: x["due"]):
            lines.append(f"- {r['subject']}: {r['title']} (frist var {_fmt_d(_d(r['due']))})")
        lines.append("")
    for i in range(7):
        d = mon + timedelta(days=i)
        ds = d.strftime("%Y-%m-%d")
        lines.append(f"{_UKEDAGER[i]} {_fmt_d(d)}{' (i dag)' if d == today else ''}")
        ent = by_day.get(ds)
        if not ent:
            lines.append("  (ingenting)")
        else:
            for r in ent["ex"]:
                lines.append(f"  PRØVE: {r['subject']}")
            for r in sorted(ent["hw"], key=lambda x: (x["subject"].lower(), x["title"].lower())):
                lines.append(f"  Lekse: {r['subject']} - {r['title']}")
        lines.append("")
    if n_done:
        lines.append(f"Gjort denne uka: {n_done} {'lekse' if n_done == 1 else 'lekser'} ferdig.")
    else:
        lines.append("Ingen lekser gjort ferdig denne uka ennå.")
    return "\n".join(lines).rstrip() + "\n"


# v2.11.0: "I kveld" - et lite forslag til hva som er smartest aa gjore na, bygget paa prover, lekser, kort og rekke.
@router.get("/api/school/tonight")
def tonight(date: str | None = None):
    today = _d(date) if date and DATE_RE.fullmatch(date) else _d(local_day())
    ds = today.strftime("%Y-%m-%d")
    import time
    with db.conn() as c:
        exams = c.execute("SELECT subject, exam_date FROM exams WHERE exam_date>=? ORDER BY exam_date LIMIT 3", (ds,)).fetchall()
        hw = c.execute("SELECT subject, title, due FROM homework WHERE done=0 ORDER BY due").fetchall()
        due_cards = c.execute("SELECT COUNT(*) FROM cards WHERE due<=?", (time.time(),)).fetchone()[0]
        top_deck = c.execute("SELECT d.title AS title, COUNT(*) AS n FROM cards k JOIN decks d ON d.id=k.deck_id WHERE k.due<=? GROUP BY d.id ORDER BY n DESC LIMIT 1", (time.time(),)).fetchone()
        today_reps = c.execute("SELECT COUNT(*) FROM reviewlog WHERE day=?", (ds,)).fetchone()[0]
    sug: list[str] = []
    soon = [e for e in exams if (_d(e["exam_date"]) - today).days <= 1]
    if soon:
        e = soon[0]
        sug.append(f"Prøve i {e['subject']} {'i dag' if _d(e['exam_date']) == today else 'i morgen'} - repasser det viktigste nå.")
    late = [h for h in hw if h["due"] < ds]
    if late:
        if len(late) == 1:
            sug.append(f"Én forfalt lekse venter - ta {late[0]['subject']}: {late[0]['title']}.")
        else:
            sug.append(f"{len(late)} forfalte lekser venter - ta {late[0]['subject']}: {late[0]['title']} først.")
    elif hw:
        dleft = (_d(hw[0]["due"]) - today).days
        if dleft <= 1:
            sug.append(f"Lekse i {hw[0]['subject']} til {'i dag' if dleft == 0 else 'i morgen'}: {hw[0]['title']}.")
    if due_cards and top_deck:
        sug.append(f"Øv {due_cards} kort - flest venter i «{top_deck['title']}».")
    if not sug:
        st = stats(ds)
        fs = focus_stats(ds)
        if st["streak"] > 0 and today_reps == 0:
            sug.append(f"Hold rekken på {st['streak']} dager i live - én runde med kort er nok.")
        elif fs["streak"] > 0 and fs["today_sessions"] == 0:
            # v2.20.2: I kveld foreslår også å holde en fokusrekke i live, ikke bare øvingsrekken.
            sug.append(f"Hold fokusrekken på {fs['streak']} dager i live - én økt er nok.")
        else:
            sug.append("Ingenting haster. Kanskje en fokusøkt på 25 minutter?")
    return {"suggestions": sug[:2]}


# v2.12.0: Karakterlogg - karakterer (1-6) per fag, kan knyttes til en avholdt prove.
with db.conn() as _c:
    _c.executescript("""CREATE TABLE IF NOT EXISTS grades (id INTEGER PRIMARY KEY AUTOINCREMENT, subject TEXT NOT NULL, grade INTEGER NOT NULL, exam_id INTEGER, note TEXT NOT NULL DEFAULT '', created_at REAL NOT NULL);""")


class GradeIn(BaseModel):
    subject: str = Field(default="", max_length=60)
    grade: int = Field(ge=1, le=6)
    exam_id: int | None = None
    note: str = Field(default="", max_length=200)


@router.get("/api/school/grades")
def list_grades():
    with db.conn() as c:
        rows = c.execute("SELECT id, subject, grade, exam_id, note, created_at FROM grades ORDER BY created_at DESC").fetchall()
        targets = _targets(c)
    by: dict[str, list[int]] = {}
    names: dict[str, str] = {}
    for r in rows:
        k = r["subject"].lower()
        by.setdefault(k, []).append(r["grade"])
        names.setdefault(k, r["subject"])
    summary = sorted(
        ({"subject": names[k], "avg": round(sum(v) / len(v), 1), "count": len(v), "latest": v[0], "target": targets.get(k, (None, None))[1]} for k, v in by.items()),
        key=lambda x: x["subject"].lower())
    return {"grades": [dict(r) for r in rows], "summary": summary}


@router.post("/api/school/grades", status_code=201)
def add_grade(b: GradeIn):
    import time
    with db.conn() as c:
        if b.exam_id is not None:
            ex = c.execute("SELECT id, subject FROM exams WHERE id=?", (b.exam_id,)).fetchone()
            if not ex:
                raise HTTPException(404, "Proven finnes ikke")
            if c.execute("SELECT id FROM grades WHERE exam_id=?", (b.exam_id,)).fetchone():
                raise HTTPException(409, "Denne proven har allerede en karakter.")
            subject = ex["subject"]
        else:
            if not b.subject.strip():
                raise HTTPException(422, "Fag maa oppgis.")
            subject = b.subject.strip()
        gid = c.execute("INSERT INTO grades(subject,grade,exam_id,note,created_at) VALUES(?,?,?,?,?)",
                        (subject, b.grade, b.exam_id, b.note.strip(), time.time())).lastrowid
    return {"id": gid, "subject": subject, "grade": b.grade, "exam_id": b.exam_id, "note": b.note.strip()}


@router.delete("/api/school/grades/{gid}")
def del_grade(gid: int):
    with db.conn() as c:
        cur = c.execute("DELETE FROM grades WHERE id=?", (gid,))
    if cur.rowcount == 0:
        raise HTTPException(404, "Karakteren finnes ikke")
    return {"ok": True}


# v2.17.0: Maalkarakter per fag - sett et maal (1-6) og se om snittet er over eller under.
with db.conn() as _c:
    _c.executescript("""CREATE TABLE IF NOT EXISTS grade_targets (subject TEXT PRIMARY KEY, target INTEGER NOT NULL);""")


class TargetIn(BaseModel):
    target: int = Field(ge=1, le=6)


def _targets(c) -> dict[str, tuple[str, int]]:
    return {r["subject"].lower(): (r["subject"], r["target"]) for r in c.execute("SELECT subject, target FROM grade_targets").fetchall()}


@router.get("/api/school/targets")
def list_targets():
    with db.conn() as c:
        t = _targets(c)
    return {"targets": [{"subject": v[0], "target": v[1]} for v in sorted(t.values(), key=lambda x: x[0].lower())]}


@router.put("/api/school/targets/{subject}")
def set_target(subject: str, b: TargetIn):
    if not subject.strip():
        raise HTTPException(422, "Fag må oppgis.")
    with db.conn() as c:
        c.execute("INSERT INTO grade_targets(subject,target) VALUES(?,?) ON CONFLICT(subject) DO UPDATE SET target=excluded.target",
                  (subject.strip(), b.target))
    return {"ok": True, "subject": subject.strip(), "target": b.target}


@router.delete("/api/school/targets/{subject}")
def del_target(subject: str):
    with db.conn() as c:
        cur = c.execute("DELETE FROM grade_targets WHERE lower(subject)=lower(?)", (subject.strip(),))
    if cur.rowcount == 0:
        raise HTTPException(404, "Målet finnes ikke")
    return {"ok": True}
