import { useEffect, useState } from "react";
import { supabase as sb } from "./supabase";
import { schedule, planDay, Rating } from "./fsrs";

type P = any;
const Bar = ({ v }: { v: number }) => <div className="bar"><div style={{ width: `${v}%` }} /></div>;

export default function App() {
  const [session, setSession] = useState<P>(undefined);
  const [profile, setProfile] = useState<P>(undefined);
  const [tab, setTab] = useState("dash");
  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!session) return;
    sb.from("profiles").select("*").eq("id", session.user.id).maybeSingle().then(({ data }) => setProfile(data));
  }, [session]);

  if (session === undefined) return <main>Loading…</main>;
  if (!session) return <Auth />;
  if (profile === undefined) return <main>Loading…</main>;
  if (profile === null) return <Onboarding uid={session.user.id} done={setProfile} />;
  return (
    <main>
      <nav>
        {[["dash", "Dashboard"], ["courses", "My Courses"], ["review", "Today's Revision"]].map(([k, l]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>
        ))}
        <button onClick={() => sb.auth.signOut()}>Sign out</button>
      </nav>
      {tab === "dash" && <Dash profile={profile} go={setTab} />}
      {tab === "courses" && <Courses />}
      {tab === "review" && <Review profile={profile} />}
    </main>
  );
}

function Auth() {
  const [email, setEmail] = useState(""), [pw, setPw] = useState(""), [up, setUp] = useState(false), [msg, setMsg] = useState("");
  async function go(e: any) {
    e.preventDefault();
    const r: P = up ? await sb.auth.signUp({ email, password: pw }) : await sb.auth.signInWithPassword({ email, password: pw });
    setMsg(r.error?.message ?? (up && !r.data.session ? "Check your email to confirm your account." : ""));
  }
  return (
    <main><div className="card"><h2>{up ? "Create account" : "Sign in"}</h2>
      <form onSubmit={go}>
        <input type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required />
        <input type="password" placeholder="Password (min 6)" value={pw} onChange={e => setPw(e.target.value)} minLength={6} required />
        <button className="p">{up ? "Sign up" : "Sign in"}</button>
      </form>
      <p className="mut">{msg}</p>
      <button onClick={() => setUp(!up)}>{up ? "I have an account" : "Create an account"}</button>
    </div></main>
  );
}

function Onboarding({ uid, done }: P) {
  const [f, setF] = useState<P>({ skill_level: "beginner", daily_study_minutes: 60 });
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  async function save(e: any) {
    e.preventDefault();
    const row = { ...f, id: uid, daily_study_minutes: +f.daily_study_minutes };
    const { error } = await sb.from("profiles").upsert(row);
    if (!error) done(row); else alert(error.message);
  }
  return (
    <main><form className="card" onSubmit={save}><h2>Tell us about you</h2>
      <input placeholder="Full name" required onChange={set("full_name")} />
      <input placeholder="Education level (student, graduate…)" onChange={set("education_level")} />
      <input placeholder="Main career field (e.g. Cloud & DevOps)" onChange={set("career_field")} />
      <input placeholder="Career goal (e.g. DevOps Engineer)" onChange={set("career_goal")} />
      <select value={f.skill_level} onChange={set("skill_level")}>
        <option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option>
      </select>
      <input type="number" min={5} max={600} value={f.daily_study_minutes} onChange={set("daily_study_minutes")} />
      <span className="mut">Study minutes per day</span><br />
      <button className="p">Continue</button>
    </form></main>
  );
}

function Dash({ profile, go }: P) {
  const [s, setS] = useState<P>({});
  useEffect(() => {
    (async () => {
      const c = (q: P) => q.then((r: P) => r.count ?? 0);
      const head = { count: "exact" as const, head: true };
      setS({
        due: await c(sb.from("cards").select("id", head).lte("due", new Date().toISOString())),
        cards: await c(sb.from("cards").select("id", head)),
        done: await c(sb.from("lectures").select("id", head).not("completed_at", "is", null)),
        lec: await c(sb.from("lectures").select("id", head)),
      });
    })();
  }, []);
  const plan = planDay(profile.daily_study_minutes, profile.plan_split);
  return (
    <>
      <h2>Hi {profile.full_name} 👋</h2>
      <div className="card">
        <b>{s.due ?? "…"} reviews due</b> <span className="mut">(~{Math.ceil((s.due ?? 0) * 0.5)} min)</span><br />
        <button className="p" onClick={() => go("review")}>Start Today's Revision</button>
      </div>
      <div className="card"><b>Today's plan ({profile.daily_study_minutes} min)</b>
        <p>{plan.revision} min revision · {plan.new} min new content · {plan.practice} min practice</p></div>
      <div className="card"><b>Course progress</b> <span className="mut">{s.done ?? 0}/{s.lec ?? 0} lectures · {s.cards ?? 0} cards</span>
        <Bar v={s.lec ? (100 * s.done) / s.lec : 0} /></div>
    </>
  );
}

function Courses() {
  const [list, setList] = useState<P[]>([]), [open, setOpen] = useState<P>(null), [t, setT] = useState("");
  const load = async () => setList((await sb.from("courses").select("*").order("created_at")).data ?? []);
  useEffect(() => { load(); }, []);
  if (open) return <Course c={open} back={() => setOpen(null)} />;
  return (
    <>
      <div className="row"><input placeholder="New course title" value={t} onChange={e => setT(e.target.value)} />
        <button className="p" onClick={async () => { if (t.trim()) { await sb.from("courses").insert({ title: t }); setT(""); load(); } }}>Add</button></div>
      {list.map(c => (
        <div className="card row" key={c.id}>
          <b style={{ flex: 1, cursor: "pointer" }} onClick={() => setOpen(c)}>{c.title}</b>
          <button onClick={async () => { if (confirm("Delete this course?")) { await sb.from("courses").delete().eq("id", c.id); load(); } }}>Delete</button>
        </div>
      ))}
    </>
  );
}

function Course({ c, back }: P) {
  const [secs, setSecs] = useState<P[]>([]), [lecs, setLecs] = useState<P[]>([]), [t, setT] = useState(""), [cardFor, setCardFor] = useState<string | null>(null);
  const load = async () => {
    const s = (await sb.from("sections").select("*").eq("course_id", c.id).order("position")).data ?? [];
    setSecs(s);
    setLecs(s.length ? (await sb.from("lectures").select("*").in("section_id", s.map((x: P) => x.id)).order("position")).data ?? [] : []);
  };
  useEffect(() => { load(); }, []);
  const done = lecs.filter(l => l.completed_at).length;
  return (
    <>
      <button onClick={back}>← Back</button><h2>{c.title}</h2>
      <Bar v={lecs.length ? (100 * done) / lecs.length : 0} /><p className="mut">{done}/{lecs.length} lectures completed</p>
      <div className="row"><input placeholder="New section" value={t} onChange={e => setT(e.target.value)} />
        <button className="p" onClick={async () => { if (t.trim()) { await sb.from("sections").insert({ course_id: c.id, title: t, position: secs.length }); setT(""); load(); } }}>Add section</button></div>
      {secs.map(s => (
        <div className="card" key={s.id}><b>{s.title}</b>
          {lecs.filter(l => l.section_id === s.id).map(l => (
            <div key={l.id}>
              <div className="row">
                <input type="checkbox" style={{ width: "auto" }} checked={!!l.completed_at}
                  onChange={async e => { await sb.from("lectures").update({ completed_at: e.target.checked ? new Date().toISOString() : null }).eq("id", l.id); load(); }} />
                <span style={{ flex: 1 }}>{l.title}</span>
                <button onClick={() => setCardFor(cardFor === l.id ? null : l.id)}>+ card</button>
              </div>
              {cardFor === l.id && <CardForm lecture={l.id} close={() => setCardFor(null)} />}
            </div>
          ))}
          <LectureAdd section={s.id} n={lecs.filter(l => l.section_id === s.id).length} reload={load} />
        </div>
      ))}
    </>
  );
}

function LectureAdd({ section, n, reload }: P) {
  const [t, setT] = useState("");
  return (
    <div className="row"><input placeholder="New lecture" value={t} onChange={e => setT(e.target.value)} />
      <button onClick={async () => { if (t.trim()) { await sb.from("lectures").insert({ section_id: section, title: t, position: n }); setT(""); reload(); } }}>Add</button></div>
  );
}

function CardForm({ lecture, close }: P) {
  const [q, setQ] = useState(""), [a, setA] = useState(""), [p, setP] = useState("medium");
  async function save() {
    if (!q.trim() || !a.trim()) return;
    const { data: con, error } = await sb.from("concepts").insert({ lecture_id: lecture, name: q.slice(0, 80), priority: p, priority_reason: "Set by you" }).select("id").single();
    if (error) return alert(error.message);
    await sb.from("cards").insert({ lecture_id: lecture, concept_id: con.id, question: q, answer: a });
    close();
  }
  return (
    <div className="card">
      <textarea placeholder="Question" value={q} onChange={e => setQ(e.target.value)} />
      <textarea placeholder="Answer" value={a} onChange={e => setA(e.target.value)} />
      <select value={p} onChange={e => setP(e.target.value)}><option value="high">High priority</option><option value="medium">Medium priority</option><option value="low">Low priority</option></select>
      <button className="p" onClick={save}>Save card</button>
    </div>
  );
}

function Review({ profile }: P) {
  const [q, setQ] = useState<P[] | null>(null), [i, setI] = useState(0), [show, setShow] = useState(false);
  useEffect(() => {
    sb.from("cards").select("*, concepts(priority)").lte("due", new Date().toISOString()).order("due").limit(profile.max_daily_reviews ?? 30)
      .then(({ data }) => setQ(data ?? []));
  }, []);
  if (!q) return <p>Loading…</p>;
  const c = q[i];
  if (!c) return <div className="card">All done for now 🎉</div>;
  async function rate(g: Rating) {
    const r = schedule({ state: c.state, stability: c.stability, difficulty: c.difficulty, reps: c.reps, lapses: c.lapses, lastReview: c.last_review ? new Date(c.last_review) : null }, g, c.concepts?.priority ?? "medium");
    await sb.from("cards").update({ state: r.state, stability: r.stability, difficulty: r.difficulty, reps: r.reps, lapses: r.lapses, last_review: r.lastReview!.toISOString(), due: r.due.toISOString() }).eq("id", c.id);
    await sb.from("review_logs").insert({ card_id: c.id, rating: g, elapsed_days: r.elapsedDays, scheduled_days: r.scheduledDays, stability_after: r.stability, difficulty_after: r.difficulty });
    setShow(false); setI(i + 1);
  }
  return (
    <div className="card">
      <p className="mut">{i + 1} / {q.length}</p><Bar v={(100 * i) / q.length} />
      <h3>{c.question}</h3>
      {!show ? <button className="p" onClick={() => setShow(true)}>Show answer</button> : (
        <><p>{c.answer}</p>
          <div className="row">
            <button onClick={() => rate(1)}>Again</button><button onClick={() => rate(2)}>Hard</button>
            <button className="p" onClick={() => rate(3)}>Good</button><button onClick={() => rate(4)}>Easy</button>
          </div></>
      )}
    </div>
  );
}
