import os, sys, tempfile
os.environ["NEXUS_DB"] = os.path.join(tempfile.mkdtemp(), "s.db")
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import time
from datetime import date, timedelta
from fastapi.testclient import TestClient
from app import db, school
from app.main import app

client = TestClient(app)


def card():
    with db.conn() as c:
        did = c.execute("INSERT INTO decks(title,created_at) VALUES('D',?)", (time.time(),)).lastrowid
        return c.execute("INSERT INTO cards(deck_id,front,back,due) VALUES(?,?,?,0)", (did, "a?", "b")).lastrowid


def test_review_is_logged_and_stats():
    base = client.get("/api/study/stats").json()
    cid = card()
    client.post(f"/api/study/cards/{cid}/review", json={"grade": 2})
    client.post(f"/api/study/cards/{cid}/review", json={"grade": 0})
    s = client.get("/api/study/stats").json()
    assert s["today"] == base["today"] + 2 and s["streak"] >= 1 and s["total"] == base["total"] + 2
    assert s["last7"][-1]["n"] == s["today"] and len(s["last7"]) == 7 and 0 <= s["good_pct_7d"] <= 100


def test_streak_logic():
    with db.conn() as c:
        c.execute("DELETE FROM reviewlog")
        for day in ("2031-03-01", "2031-03-02", "2031-03-03", "2031-02-27"):
            c.execute("INSERT INTO reviewlog(ts,day,grade) VALUES(0,?,2)", (day,))
    assert client.get("/api/study/stats?date=2031-03-03").json()["streak"] == 3
    assert client.get("/api/study/stats?date=2031-03-04").json()["streak"] == 3      # i dag ikke øvd ennå: rekken lever
    assert client.get("/api/study/stats?date=2031-03-05").json()["streak"] == 0      # hull
    assert client.get("/api/study/stats?date=2031-03-01").json()["streak"] == 1     # 28. feb mangler


def test_build_plan_rules():
    start, exam = date(2031, 5, 1), date(2031, 5, 11)
    topics = ["Brøk", "Likninger", "Geometri", "Funksjoner"]
    items = school.build_plan(topics, start, exam, "Matte")
    assert all(start.isoformat() <= i["due"] < exam.isoformat() for i in items)
    for t in topics:
        assert any(f"Les og lag kort: {t}" in i["text"] for i in items)
    assert items[-1]["due"] == "2031-05-10" and "Repeter alt" in items[-1]["text"]
    assert items[0]["text"].startswith("Matte: ")
    per_day = {}
    for i in items:
        per_day[i["due"]] = per_day.get(i["due"], 0) + 1
    assert max(per_day.values()) <= 3
    one = school.build_plan(["A", "B", "C"], date(2031, 5, 1), date(2031, 5, 2))        # bare én dag: alt havner der
    assert {i["due"] for i in one} == {"2031-05-01"}


def test_short_plan_keeps_all_topics_and_final_review():
    topics = [f"[Emne {i:02d}]" for i in range(1, 31)]
    start = date(2031, 5, 1)
    for days in (1, 2, 5):
        items = school.build_plan(topics, start, start + timedelta(days=days))
        reading = [item["text"] for item in items if item["text"].startswith("Les og lag kort:")]
        assert all(sum(t in text for text in reading) == 1 for t in topics)
        assert items[-1]["due"] == (start + timedelta(days=days - 1)).isoformat()
        assert "Repeter alt" in items[-1]["text"]
        for due in {item["due"] for item in items}:
            assert sum(item["due"] == due for item in items) <= 3
    assert client.post("/api/study/plan", json={"topics": [" ", ""], "start_date": "2031-05-01", "exam_date": "2031-05-02"}).status_code == 422


def test_plan_endpoint_preview_commit_and_errors():
    body = {"topics": ["Brøk", "Likninger"], "exam_date": "2031-06-10", "start_date": "2031-06-01", "subject": "Mat"}
    pv = client.post("/api/study/plan", json=body).json()
    assert pv["added"] == 0 and len(pv["items"]) >= 3
    r = client.post("/api/study/plan", json={**body, "commit": True}).json()
    assert r["added"] == len(pv["items"])
    notes = [n for n in client.get("/api/notes").json() if n["source"] == "plan"]
    assert len(notes) == r["added"] and all(n["due"] for n in notes)
    assert client.post("/api/study/plan", json={**body, "commit": True}).json()["added"] == 0      # ingen duplikater
    assert client.post("/api/study/plan", json={**body, "exam_date": "2031-05-01"}).status_code == 422
    assert client.post("/api/study/plan", json={**body, "exam_date": "i morgen"}).status_code == 422
    assert client.post("/api/study/plan", json={"topics": [], "exam_date": "2031-06-10"}).status_code == 422


def test_exams_crud_days_left_and_sorting():
    base = client.get("/api/school/exams?date=2026-12-01").json()["exams"]
    n0 = len(base)
    r = client.post("/api/school/exams", json={"subject": "Matte", "date": "2026-12-10"})
    assert r.status_code == 201 and r.json()["subject"] == "Matte"
    eid = r.json()["id"]
    client.post("/api/school/exams", json={"subject": "Norsk", "date": "2026-12-05"})
    client.post("/api/school/exams", json={"subject": "Engelsk", "date": "2026-11-28"})
    ex = client.get("/api/school/exams?date=2026-12-01").json()["exams"]
    assert len(ex) == n0 + 3
    new = {e["subject"]: e for e in ex if e["subject"] in ("Matte", "Norsk", "Engelsk")}
    assert new["Matte"]["days_left"] == 9 and new["Norsk"]["days_left"] == 4 and new["Engelsk"]["days_left"] == -3
    assert [e["date"] for e in ex] == sorted(e["date"] for e in ex)
    r = client.delete(f"/api/school/exams/{eid}")
    assert r.status_code == 200
    assert client.get("/api/school/exams?date=2026-12-01").json()["exams"].__len__() == n0 + 2
    assert client.delete(f"/api/school/exams/{eid}").status_code == 404


def test_exams_validation():
    assert client.post("/api/school/exams", json={"subject": "", "date": "2026-12-10"}).status_code == 422
    assert client.post("/api/school/exams", json={"subject": "Matte", "date": "10.12.2026"}).status_code == 422
    assert client.post("/api/school/exams", json={"subject": "Matte", "date": "2026-13-40"}).status_code == 422
    r = client.post("/api/school/exams", json={"subject": "Kunst", "date": "2027-01-15"})
    assert r.status_code == 201
    dup = client.post("/api/school/exams", json={"subject": "kunst", "date": "2027-01-15"})
    assert dup.status_code == 409
    ex = client.get("/api/school/exams?date=2027-01-15").json()["exams"]
    assert next(e for e in ex if e["subject"] == "Kunst")["days_left"] == 0


def test_focus_log_and_stats():
    base = client.get("/api/school/focus/stats").json()
    r = client.post("/api/school/focus", json={"minutes": 25})
    assert r.status_code == 201
    client.post("/api/school/focus", json={"minutes": 25})
    s = client.get("/api/school/focus/stats").json()
    assert s["today_sessions"] == base["today_sessions"] + 2
    assert s["today_min"] == base["today_min"] + 50
    assert s["total_min"] == base["total_min"] + 50
    assert s["streak"] >= 1 and len(s["last7"]) == 7
    assert client.post("/api/school/focus", json={"minutes": 0}).status_code == 422
    assert client.post("/api/school/focus", json={"minutes": 300}).status_code == 422


def test_homework_crud_days_left_and_sorting():
    base = client.get("/api/school/homework?date=2026-12-02").json()["homework"]
    n0 = len(base)
    r = client.post("/api/school/homework", json={"subject": "Matte", "title": "Side 40-42", "due": "2026-12-05"})
    assert r.status_code == 201 and r.json()["title"] == "Side 40-42" and r.json()["done"] is False
    hid = r.json()["id"]
    client.post("/api/school/homework", json={"subject": "Norsk", "title": "Les kapittel 3", "due": "2026-12-03"})
    client.post("/api/school/homework", json={"subject": "Engelsk", "title": "Write essay", "due": "2026-11-30"})
    hw = client.get("/api/school/homework?date=2026-12-02").json()["homework"]
    assert len(hw) == n0 + 3
    new = {h["title"]: h for h in hw if h["title"] in ("Side 40-42", "Les kapittel 3", "Write essay")}
    assert new["Side 40-42"]["days_left"] == 3 and new["Les kapittel 3"]["days_left"] == 1 and new["Write essay"]["days_left"] == -2
    open_hw = [h for h in hw if not h["done"]]
    assert [h["due"] for h in open_hw] == sorted(h["due"] for h in open_hw)     # åpne: nærmeste frist først
    r = client.patch(f"/api/school/homework/{hid}", json={"done": True})
    assert r.status_code == 200
    hw2 = client.get("/api/school/homework?date=2026-12-02").json()["homework"]
    row = next(h for h in hw2 if h["id"] == hid)
    assert row["done"] is True
    assert hw2.index(row) > max((i for i, h in enumerate(hw2) if not h["done"]), default=-1)   # ferdige sist
    r = client.patch(f"/api/school/homework/{hid}", json={"done": False})
    assert next(h for h in client.get("/api/school/homework?date=2026-12-02").json()["homework"] if h["id"] == hid)["done"] is False
    assert client.patch(f"/api/school/homework/{hid + 9999}", json={"done": True}).status_code == 404
    r = client.delete(f"/api/school/homework/{hid}")
    assert r.status_code == 200
    assert len(client.get("/api/school/homework?date=2026-12-02").json()["homework"]) == n0 + 2
    assert client.delete(f"/api/school/homework/{hid}").status_code == 404


def test_homework_validation():
    assert client.post("/api/school/homework", json={"subject": "", "title": "x", "due": "2026-12-05"}).status_code == 422
    assert client.post("/api/school/homework", json={"subject": "Matte", "title": "", "due": "2026-12-05"}).status_code == 422
    assert client.post("/api/school/homework", json={"subject": "Matte", "title": "x", "due": "5.12.2026"}).status_code == 422
    assert client.post("/api/school/homework", json={"subject": "Matte", "title": "x", "due": "2026-02-30"}).status_code == 422
    r = client.post("/api/school/homework", json={"subject": "Historie", "title": "Kildeanalyse", "due": "2027-02-10"})
    assert r.status_code == 201
    dup = client.post("/api/school/homework", json={"subject": "historie", "title": "kildeanalyse", "due": "2027-02-10"})
    assert dup.status_code == 409
    # samme lekse på ny dato er lov, og samme dato etter at den er ferdig er lov
    assert client.post("/api/school/homework", json={"subject": "Historie", "title": "Kildeanalyse", "due": "2027-02-11"}).status_code == 201


def test_tonight_suggestions():
    with db.conn() as c:                       # isolert utgangspunkt
        c.execute("DELETE FROM homework"); c.execute("DELETE FROM exams"); c.execute("DELETE FROM cards"); c.execute("DELETE FROM reviewlog")
    # tomt: ingenting haster
    r = client.get("/api/school/tonight?date=2030-06-10").json()["suggestions"]
    assert len(r) == 1 and "Ingenting haster" in r[0]
    # prove i morgen trumfer alt
    client.post("/api/school/exams", json={"subject": "Kjemi", "date": "2030-06-11"})
    r = client.get("/api/school/tonight?date=2030-06-10").json()["suggestions"]
    assert "Prøve i Kjemi i morgen" in r[0]
    # forfalt lekse nevnes
    client.post("/api/school/homework", json={"subject": "Matte", "title": "Side 99", "due": "2030-06-09"})
    r = client.get("/api/school/tonight?date=2030-06-10").json()["suggestions"]
    assert any("forfalt lekse" in s and "Matte" in s for s in r)
    # maks to forslag
    assert len(r) <= 2
    # fremtidig prove (mer enn 1 dag) gir ikke proveforslag
    r = client.get("/api/school/tonight?date=2030-06-05").json()["suggestions"]
    assert not any("Prøve i Kjemi" in s for s in r)


def test_tonight_focus_streak():
    with db.conn() as c:                       # isolert utgangspunkt
        c.execute("DELETE FROM homework"); c.execute("DELETE FROM exams"); c.execute("DELETE FROM cards"); c.execute("DELETE FROM reviewlog"); c.execute("DELETE FROM focuslog")
        c.executemany("INSERT INTO focuslog(ts,day,minutes) VALUES(?,?,?)", [(1.0, "2030-06-08", 25), (2.0, "2030-06-09", 25)])
    # fokusrekke uten okt i dag: I kveld foreslår å holde den i live
    r = client.get("/api/school/tonight?date=2030-06-10").json()["suggestions"]
    assert len(r) == 1 and "fokusrekken på 2 dager" in r[0]
    # okt allerede logget i dag: tilbake til standardforslaget
    with db.conn() as c:
        c.execute("INSERT INTO focuslog(ts,day,minutes) VALUES(?,?,?)", (3.0, "2030-06-10", 25))
    r = client.get("/api/school/tonight?date=2030-06-10").json()["suggestions"]
    assert "Ingenting haster" in r[0]
    with db.conn() as c:
        c.execute("DELETE FROM focuslog")


def test_grades_crud_and_summary():
    with db.conn() as c:
        c.execute("DELETE FROM grades"); c.execute("DELETE FROM exams")
    r = client.post("/api/school/exams", json={"subject": "Matte", "date": "2026-12-01"})
    eid = r.json()["id"]
    r = client.post("/api/school/grades", json={"grade": 5, "exam_id": eid})
    assert r.status_code == 201 and r.json()["subject"] == "Matte" and r.json()["grade"] == 5
    gid = r.json()["id"]
    assert client.post("/api/school/grades", json={"grade": 4, "exam_id": eid}).status_code == 409   # en karakter per prove
    assert client.post("/api/school/grades", json={"grade": 4, "exam_id": 99999}).status_code == 404
    client.post("/api/school/grades", json={"subject": "Matte", "grade": 4, "note": "Muntlig"})
    client.post("/api/school/grades", json={"subject": "norsk", "grade": 6})
    g = client.get("/api/school/grades").json()
    assert len(g["grades"]) == 3
    s = {x["subject"].lower(): x for x in g["summary"]}
    assert s["matte"]["avg"] == 4.5 and s["matte"]["count"] == 2 and s["matte"]["latest"] == 4
    assert s["norsk"]["avg"] == 6.0 and s["norsk"]["count"] == 1
    r = client.delete(f"/api/school/grades/{gid}")
    assert r.status_code == 200
    g2 = client.get("/api/school/grades").json()
    assert len(g2["grades"]) == 2 and {x["subject"].lower() for x in g2["summary"]} == {"matte", "norsk"}
    assert client.delete(f"/api/school/grades/{gid}").status_code == 404


def test_grades_validation():
    assert client.post("/api/school/grades", json={"subject": "Matte", "grade": 0}).status_code == 422
    assert client.post("/api/school/grades", json={"subject": "Matte", "grade": 7}).status_code == 422
    assert client.post("/api/school/grades", json={"grade": 4}).status_code == 422                    # verken fag eller prove


def test_homework_repeat_weekly():
    # ukentlig lekse lager en ny kopi med frist +7 dager naar den hukes av
    r = client.post("/api/school/homework", json={"subject": "Norsk", "title": "Les 20 sider", "due": "2026-12-07", "repeat_weekly": True})
    assert r.status_code == 201 and r.json()["repeat_weekly"] is True
    hid = r.json()["id"]
    assert next(h for h in client.get("/api/school/homework?date=2026-12-05").json()["homework"] if h["id"] == hid)["repeat_weekly"] is True
    p = client.patch(f"/api/school/homework/{hid}", json={"done": True})
    assert p.status_code == 200 and p.json()["next"] is not None
    nxt = p.json()["next"]
    assert nxt["due"] == "2026-12-14" and nxt["repeat_weekly"] is True and nxt["done"] is False
    assert next(h for h in client.get("/api/school/homework?date=2026-12-05").json()["homework"] if h["id"] == nxt["id"])["repeat_weekly"] is True
    # vanlig lekse gir ingen ny kopi
    r2 = client.post("/api/school/homework", json={"subject": "Matte", "title": "Engangslekse", "due": "2026-12-07"})
    p2 = client.patch(f"/api/school/homework/{r2.json()['id']}", json={"done": True})
    assert p2.json()["next"] is None
    # avhuking av ukentlig lekse lager heller ingen ny
    p3 = client.patch(f"/api/school/homework/{nxt['id']}", json={"done": True})
    assert p3.json()["next"] is not None
    client.patch(f"/api/school/homework/{nxt['id']}", json={"done": False})
    client.delete(f"/api/school/homework/{nxt['id']}")
    client.delete(f"/api/school/homework/{p3.json()['next']['id']}")
    client.delete(f"/api/school/homework/{hid}")
    client.delete(f"/api/school/homework/{r2.json()['id']}")


def test_week_export():
    with db.conn() as c:                       # isolert utgangspunkt
        c.execute("DELETE FROM homework"); c.execute("DELETE FROM exams")
    # 2026-12-05 er en loerdag; uka er man 30.11 - son 6.12
    client.post("/api/school/exams", json={"subject": "Matte", "date": "2026-12-02"})
    client.post("/api/school/homework", json={"subject": "Norsk", "title": "Les kapittel 3", "due": "2026-12-01"})
    client.post("/api/school/homework", json={"subject": "Engelsk", "title": "Essay", "due": "2026-12-04"})
    client.post("/api/school/homework", json={"subject": "Historie", "title": "Forfalt oppgave", "due": "2026-11-27"})
    client.post("/api/school/homework", json={"subject": "Kjemi", "title": "Neste uke", "due": "2026-12-09"})
    r = client.get("/api/school/export?date=2026-12-05")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/plain")
    t = r.text
    assert "Ukeplan for uke 49" in t
    assert "mandag 30. nov" in t and "søndag 6. des" in t
    assert "(i dag)" not in t          # date velger uke; «(i dag)» hører til den ekte dagen i dag, ikke 5. des
    assert "Forfalt:" in t and "Historie: Forfalt oppgave" in t
    assert "PRØVE: Matte" in t and "Lekse: Norsk - Les kapittel 3" in t and "Lekse: Engelsk - Essay" in t
    assert "Kjemi" not in t            # neste uke skal ikke med
    assert "Ingen lekser gjort ferdig denne uka ennå." in t
    # ferdig lekse denne uka telles
    r2 = client.post("/api/school/homework", json={"subject": "Matte", "title": "Side 1", "due": "2026-12-03"})
    hid = r2.json()["id"]
    import time as _time
    now = _time.time()
    with db.conn() as c:
        c.execute("UPDATE homework SET done=1, done_at=? WHERE id=?", (now, hid))
    t2 = client.get("/api/school/export").text
    assert "Gjort denne uka: 1 lekse ferdig." in t2
    import datetime as _dtmod
    rt = _dtmod.date.today()
    wd = ["mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag", "søndag"][rt.weekday()]
    mnd = ["jan", "feb", "mar", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "des"][rt.month - 1]
    assert f"{wd} {rt.day}. {mnd} (i dag)" in t2   # eksport av inneværende uke markerer ekte dag
    client.delete(f"/api/school/homework/{hid}")


def test_homework_edit_title():
    r = client.post("/api/school/homework", json={"subject": "Fysikk", "title": "Gammel tittel", "due": "2026-12-20"})
    hid = r.json()["id"]
    assert client.patch(f"/api/school/homework/{hid}", json={"title": "  Ny tittel "}).status_code == 200
    hw = next(h for h in client.get("/api/school/homework?date=2026-12-07").json()["homework"] if h["id"] == hid)
    assert hw["title"] == "Ny tittel" and hw["done"] is False
    assert client.patch(f"/api/school/homework/{hid}", json={"title": ""}).status_code == 422
    assert client.patch(f"/api/school/homework/{hid}", json={"title": "   "}).status_code == 422
    assert client.patch(f"/api/school/homework/{hid}", json={}).status_code == 422
    assert client.patch(f"/api/school/homework/{hid + 9999}", json={"title": "x"}).status_code == 404
    client.delete(f"/api/school/homework/{hid}")


def test_homework_postpone_due():
    # v2.16.0: fristen kan flyttes (PATCH due), f.eks. «utsett 1 dag»
    r = client.post("/api/school/homework", json={"subject": "Matte", "title": "Utsett meg", "due": "2026-12-08"})
    assert r.status_code == 201
    hid = r.json()["id"]
    p = client.patch(f"/api/school/homework/{hid}", json={"due": "2026-12-09"})
    assert p.status_code == 200 and p.json()["ok"] is True
    h = next(x for x in client.get("/api/school/homework?date=2026-12-08").json()["homework"] if x["id"] == hid)
    assert h["due"] == "2026-12-09" and h["days_left"] == 1 and h["done"] is False
    # utdatert/levert sortering: leksen havner etter en med tidligere frist
    r2 = client.post("/api/school/homework", json={"subject": "Norsk", "title": "Før", "due": "2026-12-08"})
    open_hw = [x for x in client.get("/api/school/homework?date=2026-12-08").json()["homework"] if not x["done"]]
    assert open_hw.index(next(x for x in open_hw if x["title"] == "Før")) < open_hw.index(next(x for x in open_hw if x["id"] == hid))
    # validering
    assert client.patch(f"/api/school/homework/{hid}", json={"due": "9.12.2026"}).status_code == 422
    assert client.patch(f"/api/school/homework/{hid}", json={"due": "2026-02-30"}).status_code == 422
    assert client.patch(f"/api/school/homework/{hid + 9999}", json={"due": "2026-12-10"}).status_code == 404
    assert client.patch(f"/api/school/homework/{hid}", json={}).status_code == 422     # fortsatt ingenting å endre
    # due og done kan kombineres, og ukentlig lekse arver den nye fristen i neste kopi
    r3 = client.post("/api/school/homework", json={"subject": "Norsk", "title": "Ukentlig utsatt", "due": "2026-12-08", "repeat_weekly": True})
    hid3 = r3.json()["id"]
    p3 = client.patch(f"/api/school/homework/{hid3}", json={"due": "2026-12-10", "done": True})
    assert p3.status_code == 200 and p3.json()["next"]["due"] == "2026-12-17"
    client.delete(f"/api/school/homework/{p3.json()['next']['id']}")
    client.delete(f"/api/school/homework/{hid}"); client.delete(f"/api/school/homework/{r2.json()['id']}"); client.delete(f"/api/school/homework/{hid3}")


def test_exam_patch():
    # v2.17.0: endre fag og/eller dato på en prøve
    r = client.post("/api/school/exams", json={"subject": "Geografi", "date": "2027-03-10"})
    assert r.status_code == 201
    eid = r.json()["id"]
    p = client.patch(f"/api/school/exams/{eid}", json={"subject": "Samfunnsfag"})
    assert p.status_code == 200 and p.json()["subject"] == "Samfunnsfag" and p.json()["date"] == "2027-03-10"
    p = client.patch(f"/api/school/exams/{eid}", json={"date": "2027-03-12"})
    assert p.status_code == 200 and p.json()["date"] == "2027-03-12"
    e = next(x for x in client.get("/api/school/exams?date=2027-03-01").json()["exams"] if x["id"] == eid)
    assert e["subject"] == "Samfunnsfag" and e["date"] == "2027-03-12" and e["days_left"] == 11
    # validering
    assert client.patch(f"/api/school/exams/{eid}", json={}).status_code == 422
    assert client.patch(f"/api/school/exams/{eid}", json={"subject": "  "}).status_code == 422
    assert client.patch(f"/api/school/exams/{eid}", json={"date": "12.03.2027"}).status_code == 422
    assert client.patch(f"/api/school/exams/{eid}", json={"date": "2027-02-30"}).status_code == 422
    assert client.patch(f"/api/school/exams/{eid + 9999}", json={"subject": "x"}).status_code == 404
    # duplikat: kan ikke endres til samme fag+dato som en annen prøve
    r2 = client.post("/api/school/exams", json={"subject": "Biologi", "date": "2027-04-01"})
    assert r2.status_code == 201
    assert client.patch(f"/api/school/exams/{r2.json()['id']}", json={"subject": "samfunnsfag", "date": "2027-03-12"}).status_code == 409
    assert client.patch(f"/api/school/exams/{r2.json()['id']}", json={"subject": "Biologi"}).status_code == 200   # uendret kombinasjon er lov
    # karakter knyttet til prøven overlever redigering
    client.post("/api/school/grades", json={"grade": 5, "exam_id": eid})
    client.patch(f"/api/school/exams/{eid}", json={"subject": "Kjemi"})
    g = client.get("/api/school/grades").json()
    assert any(x["exam_id"] == eid and x["subject"] == "Kjemi" for x in g["grades"]) or any(x["exam_id"] == eid for x in g["grades"])
    client.delete(f"/api/school/exams/{eid}"); client.delete(f"/api/school/exams/{r2.json()['id']}")


def test_grade_targets():
    # v2.17.0: målkarakter per fag, vist sammen med snittet
    with db.conn() as c:
        c.execute("DELETE FROM grade_targets"); c.execute("DELETE FROM grades WHERE subject='Fransk'")
    assert client.get("/api/school/targets").json()["targets"] == []
    assert client.put("/api/school/targets/Fransk", json={"target": 5}).status_code == 200
    assert client.get("/api/school/targets").json()["targets"] == [{"subject": "Fransk", "target": 5}]
    # oppdatering av samme fag erstatter
    assert client.put("/api/school/targets/Fransk", json={"target": 6}).status_code == 200
    assert client.get("/api/school/targets").json()["targets"] == [{"subject": "Fransk", "target": 6}]
    # validering
    assert client.put("/api/school/targets/Fransk", json={"target": 0}).status_code == 422
    assert client.put("/api/school/targets/Fransk", json={"target": 7}).status_code == 422
    # målet dukker opp i karakter-sammendraget
    client.post("/api/school/grades", json={"subject": "Fransk", "grade": 4})
    s = next(x for x in client.get("/api/school/grades").json()["summary"] if x["subject"] == "Fransk")
    assert s["target"] == 6 and s["avg"] == 4.0
    # sletting
    assert client.delete("/api/school/targets/fransk").status_code == 200      # case-insensitiv
    assert client.delete("/api/school/targets/Fransk").status_code == 404
    s2 = next(x for x in client.get("/api/school/grades").json()["summary"] if x["subject"] == "Fransk")
    assert s2["target"] is None


def test_homework_note():
    # v2.19.0: valgfritt notat per lekse (f.eks. "gjøres sammen med Ole")
    r = client.post("/api/school/homework", json={"subject": "Matte", "title": "Side 60", "due": "2026-12-12", "note": "Gjøres sammen med Ole"})
    assert r.status_code == 201 and r.json()["note"] == "Gjøres sammen med Ole"
    hid = r.json()["id"]
    h = next(x for x in client.get("/api/school/homework").json()["homework"] if x["id"] == hid)
    assert h["note"] == "Gjøres sammen med Ole" and "done_at" in h
    # legg til/endre/fjern notat via PATCH
    r2 = client.post("/api/school/homework", json={"subject": "Norsk", "title": "Les", "due": "2026-12-12"})
    hid2 = r2.json()["id"]
    assert r2.json()["note"] == ""
    assert client.patch(f"/api/school/homework/{hid2}", json={"note": "Kap 4-5"}).status_code == 200
    assert next(x for x in client.get("/api/school/homework").json()["homework"] if x["id"] == hid2)["note"] == "Kap 4-5"
    assert client.patch(f"/api/school/homework/{hid2}", json={"note": ""}).status_code == 200
    assert next(x for x in client.get("/api/school/homework").json()["homework"] if x["id"] == hid2)["note"] == ""
    assert client.patch(f"/api/school/homework/{hid2}", json={"note": "x" * 201}).status_code == 422
    # ukentlig lekse arver notatet
    r3 = client.post("/api/school/homework", json={"subject": "Gym", "title": "Innlevering", "due": "2026-12-12", "repeat_weekly": True, "note": "Husk gympose"})
    p3 = client.patch(f"/api/school/homework/{r3.json()['id']}", json={"done": True})
    assert p3.json()["next"]["note"] == "Husk gympose"
    client.delete(f"/api/school/homework/{p3.json()['next']['id']}")
    client.delete(f"/api/school/homework/{hid}"); client.delete(f"/api/school/homework/{hid2}"); client.delete(f"/api/school/homework/{r3.json()['id']}")


def test_weekly_homework_completion_is_idempotent(monkeypatch):
    r = client.post("/api/school/homework", json={"subject": "Musikk", "title": "Øv på sangen", "due": "2032-02-10", "repeat_weekly": True})
    assert r.status_code == 201
    hid = r.json()["id"]
    url = f"/api/school/homework/{hid}"
    first = client.patch(url, json={"done": True})
    assert first.status_code == 200
    child = first.json()["next"]
    def listed():
        return {h["id"]: h for h in client.get("/api/school/homework").json()["homework"]}
    stamp = listed()[hid]["done_at"]
    with monkeypatch.context() as clock:
        clock.setattr(time, "time", lambda: stamp + 3600)
        retry = client.patch(url, json={"done": True})
        assert retry.status_code == 200 and retry.json()["next"] is None
    assert listed()[hid]["done_at"] == stamp
    assert client.patch(url, json={"done": False}).status_code == 200
    assert listed()[hid]["done_at"] is None
    assert client.patch(url, json={"done": True}).json()["next"] is None
    assert [h["id"] for h in listed().values() if h["title"] == "Øv på sangen" and h["due"] == "2032-02-17"] == [child["id"]]
    for item in (hid, child["id"]):
        assert client.delete(f"/api/school/homework/{item}").status_code == 200
