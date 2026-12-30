import { useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clipboard,
  Download,
  FileText,
  LoaderCircle,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";

const STEPS = ["Your idea", "The brief", "Client answers", "Export"];
const EXAMPLES = [
  { id: "bakery", label: "Bakery website", icon: "✳" },
  { id: "gym", label: "Gym app", icon: "◉" },
  { id: "college", label: "College event website", icon: "▧" },
];

async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  if (!response.ok) {
    let message = `Request failed (${response.status}). Please try again.`;
    try {
      const body = await response.json();
      message = typeof body.detail === "string" ? body.detail : message;
    } catch {
      // Keep the readable status message when the server does not return JSON.
    }
    throw new Error(message);
  }
  return response;
}

function App() {
  const [step, setStep] = useState(0);
  const [message, setMessage] = useState("");
  const messageRef = useRef("");
  const [brief, setBrief] = useState(null);
  const [savedExample, setSavedExample] = useState(false);
  const [answers, setAnswers] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retryAction, setRetryAction] = useState(null);
  const [notice, setNotice] = useState("");

  const run = async (action, failureMessage = "") => {
    setBusy(true);
    setError("");
    setNotice("");
    setRetryAction(() => action);
    try {
      await action();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : failureMessage || "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const analyse = () =>
    run(async () => {
      const response = await request("/api/analyse", {
        method: "POST",
        body: JSON.stringify({ message: messageRef.current }),
      });
      setBrief(await response.json());
      setSavedExample(false);
      setAnswers({});
      setStep(1);
    });

  const loadExample = (sample) =>
    run(async () => {
      const response = await request(`/api/sample/${sample}`, { method: "POST" });
      const result = await response.json();
      setBrief(result.brief);
      setMessage("");
      messageRef.current = "";
      setSavedExample(true);
      setAnswers({});
      setStep(1);
    });

  const updateBrief = async (changes) => {
    const response = await request(`/api/brief/${brief.id}`, {
      method: "PUT",
      body: JSON.stringify({ ...brief, ...changes }),
    });
    const updated = await response.json();
    setBrief(updated);
    return updated;
  };

  const saveEdits = () =>
    run(async () => {
      await updateBrief({});
      setNotice("Your edits are saved.");
    });

  const continueToAnswers = () =>
    run(async () => {
      await updateBrief({});
      setStep(2);
    });

  const submitAnswers = () =>
    run(async () => {
      const response = await request("/api/update", {
        method: "POST",
        body: JSON.stringify({
          brief_id: brief.id,
          answers: brief.questions.map((question) => ({
            question_id: question.id,
            answer: answers[question.id] || "",
          })),
        }),
      });
      setBrief(await response.json());
      setStep(3);
    });

  const startNew = () => {
    setStep(0);
    setMessage("");
    messageRef.current = "";
    setBrief(null);
    setSavedExample(false);
    setAnswers({});
    setError("");
    setNotice("");
  };

  const copyQuestions = async () => {
    try {
      await navigator.clipboard.writeText(brief.questions.map((item) => item.text).join("\n"));
      setNotice("Questions copied.");
      setError("");
    } catch {
      setError("Could not copy questions. Check your browser's clipboard permission and try again.");
    }
  };

  const download = (format) =>
    run(async () => {
      const response = await request(`/api/brief/${brief.id}/${format}`);
      const file = await response.blob();
      const url = URL.createObjectURL(file);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${brief.title}.${format === "docx" ? "docx" : "pdf"}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    });

  const changeItem = (collection, index, field, value) => {
    const updated = [...brief[collection]];
    updated[index] = { ...updated[index], [field]: value };
    setBrief({ ...brief, [collection]: updated });
  };

  const removeItem = (collection, index) => {
    const updated = [...brief[collection]];
    const [removed] = updated.splice(index, 1);
    const next = { ...brief, [collection]: updated };
    if (collection === "missing") {
      next.questions = brief.questions.filter((question) => question.missing_id !== removed.id);
    }
    if (collection === "questions") {
      next.missing = brief.missing.filter((item) => item.id !== removed.missing_id);
    }
    setBrief(next);
  };

  const addItem = (collection) => {
    const id = `edited-${Date.now()}`;
    if (collection === "confirmed") {
      setBrief({
        ...brief,
        confirmed: [
          ...brief.confirmed,
          { id, category: "purpose", text: "", quote: "", source: "edited" },
        ],
      });
      return;
    }
    const missingId = `${id}-missing`;
    const questionId = `${id}-question`;
    setBrief({
      ...brief,
      missing: [
        ...brief.missing,
        { id: missingId, category: "purpose", text: "", priority: "Medium" },
      ],
      questions: [
        ...brief.questions,
        { id: questionId, missing_id: missingId, text: "" },
      ],
    });
  };

  const missingForQuestion = (question) =>
    brief.missing.find((item) => item.id === question.missing_id);

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={startNew} aria-label="ClearBrief home" disabled={busy}>
          <span className="brand-mark"><FileText size={17} strokeWidth={2.2} /></span>
          <span>clearbrief<span className="brand-period">.</span></span>
        </button>
        <div className="topbar-right">
          <span className="topbar-note">A clearer start for every project</span>
          {brief && <button className="start-new" onClick={startNew} disabled={busy}><Plus size={15} /> Start new</button>}
        </div>
      </header>

      <main className="main-content">
        <div className="stepper" aria-label="Progress">
          {STEPS.map((label, index) => (
            <div className={`step ${index === step ? "active" : ""} ${index < step ? "complete" : ""}`} key={label}>
              <span className="step-number">{index < step ? <Check size={13} /> : `0${index + 1}`}</span>
              <span className="step-label">{label}</span>
              {index < STEPS.length - 1 && <span className="step-line" />}
            </div>
          ))}
        </div>

        {busy && <div className="loading-banner" role="status"><LoaderCircle className="spin" size={16} /> Working on your brief…</div>}
        {error && (
          <div className="alert error-alert" role="alert">
            <div><strong>Something needs attention</strong><p>{error}</p></div>
            {retryAction && <button className="retry-button" disabled={busy} onClick={() => run(retryAction)}>Try again</button>}
          </div>
        )}
        {notice && <div className="alert success-alert" role="status"><CheckCircle2 size={17} />{notice}</div>}

        {step === 0 && (
          <section className="intro-section">
            <div className="eyebrow"><span className="eyebrow-dot" /> FROM IDEA TO CLEAR PLAN</div>
            <h1>Good projects start<br />with <span>a clear brief.</span></h1>
            <p className="intro-copy">Tell us what you have in mind. We’ll shape it into clear requirements and thoughtful questions for your client.</p>
            <div className="input-card">
              <div className="card-heading">
                <div><span className="field-label">YOUR PROJECT IDEA</span><p>Write it just like your client said it.</p></div>
                <Sparkles size={19} className="sparkle" />
              </div>
              <textarea
                value={message}
                onChange={(event) => {
                  setMessage(event.target.value);
                  messageRef.current = event.target.value;
                }}
                maxLength={5000}
                minLength={20}
                placeholder="We need a website for our new bakery. It should show our menu, opening hours, and help people find us..."
                aria-label="Client project request"
              />
              <div className="input-footer"><span>At least 20 characters</span><span>{message.length} / 5000</span></div>
              <button className="primary-button analyse-button" disabled={busy || message.trim().length < 20} onClick={analyse}>
                {busy ? <><LoaderCircle className="spin" size={17} /> Analysing your idea…</> : <>Analyse my idea <ArrowRight size={17} /></>}
              </button>
            </div>
            <div className="examples">
              <span className="examples-label">OR START WITH AN EXAMPLE</span>
              <div className="example-buttons">
                {EXAMPLES.map((example) => (
                  <button key={example.id} className="example-button" disabled={busy} onClick={() => loadExample(example.id)}>
                    <span className="example-icon">{example.icon}</span>{example.label}
                  </button>
                ))}
              </div>
            </div>
            <p className="privacy-note"><span className="privacy-lock">⌑</span> Your idea stays yours. It’s only used to create your brief.</p>
          </section>
        )}

        {step === 1 && brief && (
          <section className="result-section">
            <div className="result-heading">
              <div>
                <div className="eyebrow"><span className="eyebrow-dot" /> {savedExample ? "SAVED EXAMPLE" : "YOUR PROJECT BRIEF"}</div>
                <h1 className="result-title">{brief.title}</h1>
                {savedExample && <span className="saved-badge">Saved example</span>}
                <p className="result-summary">{brief.summary}</p>
              </div>
              <div className="score-card">
                <span className="field-label">READINESS</span>
                <div className="score-number">{brief.score}<span>%</span></div>
                <div className="score-track"><span style={{ width: `${brief.score}%` }} /></div>
                <span className="score-caption">{brief.score >= 75 ? "Nearly ready" : brief.score >= 45 ? "Taking shape" : "Needs a little more"}</span>
              </div>
            </div>
            <div className="brief-sections">
              <section className="brief-card confirmed-card">
                <div className="section-title-row">
                  <div className="section-title"><span className="status-icon confirmed-icon"><Check size={14} /></span><div><h2>Confirmed requirements</h2><p>What we know so far</p></div></div>
                  <span className="count-pill">{brief.confirmed.length}</span>
                </div>
                {brief.confirmed.map((item, index) => (
                  <div className="requirement-item" key={item.id}>
                    <div className="item-fields">
                      <span className="category-label">{item.category}</span>
                      <textarea aria-label={`Confirmed ${item.category}`} value={item.text} onChange={(event) => changeItem("confirmed", index, "text", event.target.value)} />
                      <label className="quote-input">SOURCE QUOTE<input value={item.quote} onChange={(event) => changeItem("confirmed", index, "quote", event.target.value)} /></label>
                    </div>
                    <button className="icon-button delete-button" disabled={busy} onClick={() => removeItem("confirmed", index)} aria-label={`Delete ${item.category}`}><Trash2 size={16} /></button>
                  </div>
                ))}
                <button className="add-item" disabled={busy} onClick={() => addItem("confirmed")}><Plus size={15} /> Add a requirement</button>
              </section>

              <section className="brief-card missing-card">
                <div className="section-title-row">
                  <div className="section-title"><span className="status-icon missing-icon">?</span><div><h2>Missing details</h2><p>A few things to clarify</p></div></div>
                  <span className="count-pill">{brief.missing.length}</span>
                </div>
                {brief.missing.map((item, index) => (
                  <div className="requirement-item" key={item.id}>
                    <div className="item-fields">
                      <span className="category-label">{item.category}</span>
                      <textarea aria-label={`Missing ${item.category}`} value={item.text} onChange={(event) => changeItem("missing", index, "text", event.target.value)} />
                      <label className="priority-label">PRIORITY
                        <select value={item.priority} onChange={(event) => changeItem("missing", index, "priority", event.target.value)}>
                          <option>High</option><option>Medium</option><option>Low</option>
                        </select>
                      </label>
                    </div>
                    <button className="icon-button delete-button" disabled={busy} onClick={() => removeItem("missing", index)} aria-label={`Delete ${item.category}`}><Trash2 size={16} /></button>
                  </div>
                ))}
                <button className="add-item" disabled={busy} onClick={() => addItem("missing")}><Plus size={15} /> Add a missing detail</button>
              </section>

              <section className="brief-card questions-card">
                <div className="section-title-row">
                  <div className="section-title"><span className="status-icon question-icon">?</span><div><h2>Questions for your client</h2><p>Ready to copy and send</p></div></div>
                  <button className="copy-button" onClick={copyQuestions} disabled={busy}><Clipboard size={14} /> Copy questions</button>
                </div>
                {brief.questions.map((question, index) => (
                  <div className="question-row" key={question.id}>
                    <span className="question-index">{String(index + 1).padStart(2, "0")}</span>
                    <div className="question-content">
                      <label className="category-label">{missingForQuestion(question)?.category || "client question"}</label>
                      <input aria-label="Client question" value={question.text} onChange={(event) => changeItem("questions", index, "text", event.target.value)} />
                    </div>
                    <button className="icon-button delete-button" disabled={busy} onClick={() => removeItem("questions", index)} aria-label="Delete question"><Trash2 size={16} /></button>
                  </div>
                ))}
                <button className="add-item" disabled={busy} onClick={() => addItem("missing")}><Plus size={15} /> Add a question</button>
              </section>
            </div>
            <div className="result-actions">
              <button className="secondary-button" disabled={busy} onClick={() => setStep(0)}><ArrowLeft size={16} /> Back</button>
              <button className="secondary-button save-button" disabled={busy} onClick={saveEdits}>Save edits</button>
              <button className="primary-button" disabled={busy} onClick={continueToAnswers}>{busy ? <><LoaderCircle className="spin" size={17} /> Saving…</> : <>Answer questions <ArrowRight size={17} /></>}</button>
            </div>
          </section>
        )}

        {step === 2 && brief && (
          <section className="answers-section">
            <div className="eyebrow"><span className="eyebrow-dot" /> STEP 3 OF 4</div>
            <h1>A few answers,<br /><span>a much clearer plan.</span></h1>
            <p className="intro-copy">Share these questions with your client, then add their answers here. It’s okay if they don’t know yet.</p>
            {brief.questions.length === 0 ? (
              <div className="empty-answers"><CheckCircle2 size={20} /><div><strong>Nothing left to clarify.</strong><p>Your brief is ready to export.</p></div></div>
            ) : (
              <div className="answer-list">
                {brief.questions.map((question, index) => (
                  <label className="answer-item" key={question.id}>
                    <span className="question-index">{String(index + 1).padStart(2, "0")}</span>
                    <span className="answer-fields">
                      <span className="answer-question">{question.text}</span>
                      <textarea value={answers[question.id] || ""} onChange={(event) => setAnswers({ ...answers, [question.id]: event.target.value })} placeholder="Add your client's answer…" maxLength={5000} />
                    </span>
                  </label>
                ))}
              </div>
            )}
            <div className="result-actions">
              <button className="secondary-button" disabled={busy} onClick={() => setStep(1)}><ArrowLeft size={16} /> Back to brief</button>
              <button className="primary-button" disabled={busy} onClick={submitAnswers}>{busy ? <><LoaderCircle className="spin" size={17} /> Updating…</> : <>Update brief <ArrowRight size={17} /></>}</button>
            </div>
          </section>
        )}

        {step === 3 && brief && (
          <section className="export-section">
            <div className="export-check"><Check size={25} /></div>
            <div className="eyebrow"><span className="eyebrow-dot" /> BRIEF UPDATED</div>
            <h1>Your brief is<br /><span>ready to share.</span></h1>
            <p className="intro-copy">Download a polished copy of <strong>{brief.title}</strong> to share with your team or client.</p>
            <div className="export-card">
              <div className="export-file-icon"><FileText size={21} /></div>
              <div className="export-info"><strong>{brief.title}</strong><span>{brief.confirmed.length} confirmed · {brief.missing.length} still to decide · {brief.score}% ready</span></div>
              <span className="export-status"><CheckCircle2 size={15} /> Ready</span>
            </div>
            <div className="download-actions">
              <button className="primary-button" disabled={busy} onClick={() => download("pdf")}>{busy ? <LoaderCircle className="spin" size={17} /> : <Download size={17} />} Download PDF</button>
              <button className="secondary-button" disabled={busy} onClick={() => download("docx")}>{busy ? <LoaderCircle className="spin" size={17} /> : <Download size={17} />} Download Word</button>
            </div>
            <button className="start-over-link" disabled={busy} onClick={startNew}>Start a new brief <ArrowRight size={15} /></button>
          </section>
        )}
      </main>
      <footer className="footer"><span>clearbrief<span className="brand-period">.</span></span><span>Less guessing. Better projects.</span></footer>
    </div>
  );
}

export default App;
