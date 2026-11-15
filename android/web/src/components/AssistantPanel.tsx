import { useEffect, useRef, useState } from "react";
import { formatAllowed, formatsFor, formatsLabel, subjectRules } from "../data/catalog";
import { formatGrade, type HomeworkItem } from "../data/homework";
import { t } from "../i18n";
import {
  IconCheck,
  IconClip,
  IconClose,
  IconCollapse,
  IconDoc,
  IconOpen,
  IconPencil,
  IconSend,
  IconSpark,
  IconWarn,
} from "./icons";

type ChatLine = { id: string; author: "teacher" | "ai"; text: string };
type Phase = "form" | "uploading" | "error" | "empty" | "criteria" | "thinking" | "proposed" | "editing" | "graded";

type Props = {
  item: HomeworkItem | null;
  composing: boolean;
  onHide: () => void;
  onUpsert: (item: HomeworkItem) => void;
  onSync: (id: string, patch: Partial<HomeworkItem>) => void;
  onAccept: (id: string, score: number) => void;
  onToast: (message: string) => void;
};


function scoreLine(value: string): string {
  const parsed = Number(value);
  const grade = Number.isFinite(parsed) ? Math.round(parsed) : 4;
  const done = grade >= 5 ? 4 : grade <= 0 ? 0 : Math.min(4, grade - 1);
  return t("assistant.scoreMeta", { done, percent: done * 25 });
}

export function AssistantPanel({ item, composing, onHide, onUpsert, onSync, onAccept, onToast }: Props) {
  const [draft, setDraft] = useState("");
  const [general, setGeneral] = useState<ChatLine[]>([]);
  const [extra, setExtra] = useState<ChatLine[]>([]);
  const [fileVisible, setFileVisible] = useState(true);
  const [editing, setEditing] = useState(false);
  const [comment, setComment] = useState(t("assistant.commentStub"));
  const [score, setScore] = useState("4");
  const [scoreOpen, setScoreOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("form");
  const [progress, setProgress] = useState(0);
  const [lastName, setLastName] = useState(t("assistant.lastNameValue"));
  const [firstName, setFirstName] = useState(t("assistant.firstNameValue"));
  const [middleName, setMiddleName] = useState(t("assistant.middleNameValue"));
  const [grade, setGrade] = useState(t("assistant.gradeValue"));
  const [topic, setTopic] = useState(t("assistant.topicValue"));
  const [subject, setSubject] = useState(subjectRules[0].name);
  const [pickedName, setPickedName] = useState<string | null>(null);
  const [criterion, setCriterion] = useState("");
  const workId = useRef<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const timer = useRef<number | null>(null);
  const thinkTimer = useRef<number | null>(null);

  useEffect(() => {
    setDraft("");
    setExtra([]);
    setFileVisible(true);
    setEditing(false);
    setComment(t("assistant.commentStub"));
    setScore(item?.score?.toString() ?? "4");
    setScoreOpen(false);
  }, [item?.id]);

  useEffect(() => () => {
    if (timer.current) window.clearInterval(timer.current);
    if (thinkTimer.current) window.clearTimeout(thinkTimer.current);
  }, []);

  const studentName = [lastName, firstName, middleName].map((part) => part.trim()).filter(Boolean).join(" ");
  const flowActive = composing && !item;
  const locked = flowActive && phase === "uploading";
  const reviewed = phase === "proposed" || phase === "editing" || phase === "graded";
  const changeEnabled = Boolean(item) || (flowActive && (reviewed));
  const acceptEnabled = Boolean(item) || (flowActive && (phase === "proposed" || phase === "editing"));

  function flowStatus(): HomeworkItem["status"] {
    if (phase === "thinking") return "ai";
    if (phase === "proposed" || phase === "editing") return "waiting";
    if (phase === "graded") return "checked";
    return "new";
  }

  function subtitle(): string {
    if (!flowActive) return item ? t("assistant.ready") : t("assistant.askAnything");
    if (phase === "form") return t("assistant.addSubtitle");
    if (phase === "uploading") return t("assistant.loadingSubtitle");
    if (phase === "thinking") return t("assistant.thinkingSubtitle");
    if (phase === "editing") return t("assistant.editingSubtitle");
    if (phase === "graded") return t("assistant.gradedSubtitle");
    if (phase === "proposed") return t("assistant.ready");
    return t("assistant.loadedSubtitle");
  }

  function placeholder(): string {
    if (locked) return t("assistant.loadingPlaceholder");
    if (item || (flowActive && reviewed) || phase === "thinking") return t("assistant.followupPlaceholder");
    return t("assistant.criterionPlaceholder");
  }

  function draftItem(status: HomeworkItem["status"]): HomeworkItem {
    const id = workId.current ?? crypto.randomUUID();
    workId.current = id;
    return {
      id,
      studentName: studentName || t("assistant.studentPlaceholder"),
      topic: topic.trim() || t("assistant.topicPlaceholderShort"),
      assignmentNumber: "1",
      status,
      score: null,
      grade: grade.trim() || "8Г",
      submittedAt: new Date().toISOString(),
    };
  }

  function finish(fileName: string | null) {
    const next: Phase = !fileName ? "empty" : formatAllowed(subject, fileName) ? "criteria" : "error";
    setPhase(next);
    onUpsert(draftItem("new"));
  }

  function runUpload(fileName: string | null) {
    if (timer.current) window.clearInterval(timer.current);
    setPickedName(fileName);
    setPhase("uploading");
    setProgress(8);
    if (!workId.current) workId.current = crypto.randomUUID();
    onUpsert(draftItem("new"));
    let value = 8;
    timer.current = window.setInterval(() => {
      value = Math.min(100, value + 8);
      setProgress(value);
      if (value >= 100 && timer.current) {
        window.clearInterval(timer.current);
        timer.current = null;
        finish(fileName);
      }
    }, 160);
  }

  function startFromForm() {
    if (!studentName || !topic.trim() || !grade.trim()) return;
    runUpload(pickedName);
  }

  function chooseFile(file: File | undefined) {
    if (!file) return;
    if (phase === "form") {
      setPickedName(file.name);
      return;
    }
    runUpload(file.name);
  }

  function clearFile() {
    if (thinkTimer.current) window.clearTimeout(thinkTimer.current);
    setPickedName(null);
    setCriterion("");
    setPhase("empty");
    if (workId.current) onUpsert(draftItem("new"));
  }

  function send() {
    if (locked) return;
    const text = draft.trim();
    if (!text) return;
    if (flowActive && phase === "criteria") {
      setCriterion(text);
      setDraft("");
      setPhase("thinking");
      onUpsert(draftItem("ai"));
      if (thinkTimer.current) window.clearTimeout(thinkTimer.current);
      thinkTimer.current = window.setTimeout(() => {
        setPhase("proposed");
        onUpsert(draftItem("waiting"));
      }, 1400);
      return;
    }
    const note: ChatLine = { id: crypto.randomUUID(), author: "teacher", text };
    const reply: ChatLine = {
      id: crypto.randomUUID(),
      author: "ai",
      text: item || reviewed ? t("assistant.replyNoted") : t("assistant.askWork"),
    };
    if (item || flowActive) setExtra((lines) => [...lines, note, reply]);
    else setGeneral((lines) => [...lines, note, reply]);
    setDraft("");
  }

  function beginEdit() {
    if (flowActive) {
      setPhase("editing");
      if (workId.current) onSync(workId.current, { status: "waiting", score: null });
      return;
    }
    setEditing(true);
  }

  function accept() {
    const id = item?.id ?? workId.current;
    if (!id || !acceptEnabled) return;
    const value = Number(score);
    if (!Number.isFinite(value) || value < 0 || value > 5) return;
    if (flowActive) {
      setPhase("graded");
      onSync(id, { score: value, status: "checked" });
      return;
    }
    onAccept(id, value);
  }

  const showFile = flowActive && Boolean(pickedName) && phase !== "form" && phase !== "empty";
  const fileBroken = phase === "error";

  return (
    <aside className={item || flowActive ? "assistant review" : "assistant"} aria-label={t("assistant.title")}>
      <header className="assistant-head">
        <div className="assistant-mark" aria-hidden="true">
          <IconSpark className="btn-icon" />
        </div>
        <div className="assistant-heading">
          <div className="assistant-title">{t("assistant.title")}</div>
          <div className="assistant-sub">{subtitle()}</div>
        </div>
        <button type="button" className="icon-btn" aria-label={t("assistant.hide")} onClick={onHide}>
          <IconCollapse className="btn-icon" />
        </button>
      </header>

      <div className="assistant-body">
        {flowActive ? (
          <>
            {phase !== "form" ? (
              <>
                <div className="review-title-row">
                  <h2>{studentName || t("assistant.studentPlaceholder")}</h2>
                  <span className={`status status-${flowStatus()}`}>
                    <i />
                    {t(`status.${flowStatus()}`)}
                  </span>
                </div>
                <p className="review-meta">
                  {formatGrade(grade.trim() || "8Г")} · {topic.trim() || t("assistant.topicPlaceholderShort")} · {t("homework.assignment", { number: t("assistant.numberPlaceholder") })}
                </p>
              </>
            ) : null}

            {phase === "form" ? (
              <form
                className="add-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  startFromForm();
                }}
              >
                <label>
                  {t("assistant.lastName")}
                  <input value={lastName} onChange={(event) => setLastName(event.target.value)} />
                </label>
                <label>
                  {t("assistant.firstName")}
                  <input value={firstName} onChange={(event) => setFirstName(event.target.value)} />
                </label>
                <label>
                  {t("assistant.middleName")}
                  <input value={middleName} onChange={(event) => setMiddleName(event.target.value)} />
                </label>
                <label>
                  {t("add.grade")}
                  <input value={grade} onChange={(event) => setGrade(event.target.value)} />
                </label>
                <label>
                  {t("add.topic")}
                  <input value={topic} onChange={(event) => setTopic(event.target.value)} />
                </label>
                <label>
                  {t("assistant.subject")}
                  <select value={subject} onChange={(event) => setSubject(event.target.value)}>
                    {subjectRules.map((rule) => (
                      <option key={rule.name} value={rule.name}>{rule.name}</option>
                    ))}
                  </select>
                </label>
                <p className="format-hint">{t("assistant.formatsHint", { subject, formats: formatsLabel(subject) })}</p>
                <button type="button" className="attach-btn" onClick={() => fileRef.current?.click()}>
                  <IconDoc className="btn-icon" />
                  {pickedName ?? t("assistant.attach")}
                </button>
                <button type="submit" className="btn-accept upload-btn">
                  {t("assistant.upload")}
                </button>
              </form>
            ) : null}

            {showFile ? (
              <div className={fileBroken ? "file-card broken" : "file-card"}>
                <IconDoc className="file-icon" />
                <div>
                  <div className="file-name">{pickedName}</div>
                  <div className="muted">{t("assistant.fileMeta")}</div>
                </div>
                {phase === "uploading" || phase === "graded" ? null : (
                  <button type="button" className="icon-btn" aria-label={t("assistant.removeFile")} onClick={clearFile}>
                    <IconClose className="btn-icon" />
                  </button>
                )}
                {phase !== "uploading" && phase !== "error" ? (
                  <button type="button" className="icon-btn" aria-label={t("assistant.openFile")} onClick={() => onToast(t("assistant.fileSoon"))}>
                    <IconOpen className="btn-icon" />
                  </button>
                ) : null}
              </div>
            ) : null}

            {phase === "uploading" ? (
              <div className="upload-progress">
                <div className="progress-track">
                  <span style={{ width: `${progress}%` }} />
                </div>
                <p>{t("assistant.loading", { progress })}</p>
              </div>
            ) : null}

            {phase === "error" ? (
              <p className="upload-error">{t("assistant.formatError", { subject, formats: formatsLabel(subject) })}</p>
            ) : null}

            {phase === "empty" ? (
              <button type="button" className="attach-btn" onClick={() => fileRef.current?.click()}>
                <IconDoc className="btn-icon" />
                {t("assistant.attach")}
              </button>
            ) : null}

            {phase === "thinking" || reviewed ? (
              <div className="bubble">
                <div className="bubble-meta">{t("assistant.you")} · {t("assistant.time")}</div>
                <p>{criterion || t("assistant.criterionStub")}</p>
              </div>
            ) : null}
            {phase === "thinking" ? (
              <div className="ai-block">
                <div className="bubble-meta">
                  <IconSpark className="mini-icon" />
                  {t("assistant.title")} {t("assistant.time")}
                </div>
                <p>{t("assistant.thinkingText")}</p>
              </div>
            ) : null}
            {reviewed ? (
              <>
                <div className="ai-block">
                  <div className="bubble-meta">
                    <IconSpark className="mini-icon" />
                    {t("assistant.title")} {t("assistant.time")}
                  </div>
                  <p>{t("assistant.replyStub")}</p>
                  <div className="check-line ok">
                    <IconCheck className="mini-icon" />
                    <div>
                      <strong>{t("assistant.correctTitle")}</strong>
                      <div className="muted">{t("assistant.correctNote")}</div>
                    </div>
                  </div>
                  <div className="check-line bad">
                    <IconWarn className="mini-icon" />
                    <div>
                      <strong>{t("assistant.wrongTitle")}</strong>
                      <div className="muted">{t("assistant.wrongNote")}</div>
                    </div>
                  </div>
                </div>
                <div className="score-card">
                  {phase === "editing" || scoreOpen ? (
                    <input
                      className="score-input"
                      inputMode="numeric"
                      value={score}
                      aria-label={t("assistant.recommended")}
                      autoFocus
                      onChange={(event) => setScore(event.target.value)}
                      onBlur={() => setScoreOpen(false)}
                    />
                  ) : (
                    <div className="score-big">{score}</div>
                  )}
                  <div>
                    <strong>{phase === "graded" ? t("assistant.finalScore") : t("assistant.recommended")}</strong>
                    <div className="muted">{scoreLine(score)}</div>
                  </div>
                  {phase === "graded" ? null : (
                    <button type="button" className="icon-btn" aria-label={t("assistant.change")} onClick={() => setScoreOpen(true)}>
                      <IconPencil className="btn-icon" />
                    </button>
                  )}
                </div>
                <div className="comment-card">
                  <div className="comment-head">
                    <span>{t("assistant.commentTitle")}</span>
                    {phase === "graded" ? null : (
                      <button type="button" className="icon-btn" aria-label={t("assistant.editComment")} onClick={beginEdit}>
                        <IconPencil className="btn-icon" />
                      </button>
                    )}
                  </div>
                  {phase === "editing" ? (
                    <textarea value={comment} onChange={(event) => setComment(event.target.value)} rows={3} />
                  ) : (
                    <p>{comment}</p>
                  )}
                </div>
                {extra.map((line) => (
                  <div key={line.id} className={line.author === "teacher" ? "bubble" : "ai-block"}>
                    <div className="bubble-meta">{line.author === "teacher" ? t("assistant.you") : t("assistant.title")}</div>
                    <p>{line.text}</p>
                  </div>
                ))}
              </>
            ) : null}
          </>
        ) : item ? (
          <>
            <div className="review-title-row">
              <h2>{item.studentName}</h2>
              <span className={`status status-${item.status}`}>
                <i />
                {t(`status.${item.status}`)}
              </span>
            </div>
            <p className="review-meta">
              {formatGrade(item.grade)} · {item.topic} · {t("homework.assignment", { number: item.assignmentNumber })}
            </p>
            {fileVisible ? (
              <div className="file-card">
                <IconDoc className="file-icon" />
                <div>
                  <div className="file-name">{t("assistant.fileName")}</div>
                  <div className="muted">{t("assistant.fileMeta")}</div>
                </div>
                <button type="button" className="icon-btn" aria-label={t("assistant.removeFile")} onClick={() => setFileVisible(false)}>
                  <IconClose className="btn-icon" />
                </button>
                <button type="button" className="icon-btn" aria-label={t("assistant.openFile")} onClick={() => onToast(t("assistant.fileSoon"))}>
                  <IconOpen className="btn-icon" />
                </button>
              </div>
            ) : null}
            <div className="bubble">
              <div className="bubble-meta">{t("assistant.you")} · {t("assistant.time")}</div>
              <p>{t("assistant.criterionStub")}</p>
            </div>
            <div className="ai-block">
              <div className="bubble-meta">
                <IconSpark className="mini-icon" />
                {t("assistant.title")} {t("assistant.time")}
              </div>
              <p>{t("assistant.replyStub")}</p>
              <div className="check-line ok">
                <IconCheck className="mini-icon" />
                <div>
                  <strong>{t("assistant.correctTitle")}</strong>
                  <div className="muted">{t("assistant.correctNote")}</div>
                </div>
              </div>
              <div className="check-line bad">
                <IconWarn className="mini-icon" />
                <div>
                  <strong>{t("assistant.wrongTitle")}</strong>
                  <div className="muted">{t("assistant.wrongNote")}</div>
                </div>
              </div>
            </div>
            <div className="score-card">
              {editing ? (
                <input className="score-input" inputMode="numeric" value={score} aria-label={t("assistant.recommended")} onChange={(event) => setScore(event.target.value)} />
              ) : (
                <div className="score-big">{score}</div>
              )}
              <div>
                <strong>{t("assistant.recommended")}</strong>
                <div className="muted">{scoreLine(score)}</div>
              </div>
              <button type="button" className="icon-btn" aria-label={t("assistant.change")} onClick={() => setEditing(true)}>
                <IconPencil className="btn-icon" />
              </button>
            </div>
            <div className="comment-card">
              <div className="comment-head">
                <span>{t("assistant.commentTitle")}</span>
                <button type="button" className="icon-btn" aria-label={t("assistant.editComment")} onClick={() => setEditing(true)}>
                  <IconPencil className="btn-icon" />
                </button>
              </div>
              {editing ? (
                <textarea value={comment} onChange={(event) => setComment(event.target.value)} rows={3} />
              ) : (
                <p>{comment}</p>
              )}
            </div>
            {extra.map((line) => (
              <div key={line.id} className={line.author === "teacher" ? "bubble" : "ai-block"}>
                <div className="bubble-meta">{line.author === "teacher" ? t("assistant.you") : t("assistant.title")}</div>
                <p>{line.text}</p>
              </div>
            ))}
          </>
        ) : (
          general.map((line) => (
            <div key={line.id} className={line.author === "teacher" ? "bubble" : "ai-block"}>
              <div className="bubble-meta">{line.author === "teacher" ? t("assistant.you") : t("assistant.title")}</div>
              <p>{line.text}</p>
            </div>
          ))
        )}
      </div>

      <input
        ref={fileRef}
        className="file-input"
        accept={formatsFor(subject).map((item) => `.${item}`).join(",")}
        type="file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          chooseFile(file);
          event.target.value = "";
        }}
      />

      <form
        className={locked ? "composer locked" : "composer"}
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <textarea
          value={draft}
          rows={2}
          disabled={locked}
          placeholder={placeholder()}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              send();
            }
          }}
        />
        <div className="composer-actions">
          <button type="button" className="icon-btn" disabled={locked} aria-label={t("assistant.attach")} onClick={() => fileRef.current?.click()}>
            <IconClip className="btn-icon" />
          </button>
          <button type="submit" className={draft.trim() && phase !== "thinking" && !locked ? "send-btn ready" : "send-btn"} disabled={locked || phase === "thinking" || (phase === "criteria" && !draft.trim())} aria-label={t("assistant.title")}>
            <IconSend className="btn-icon" />
          </button>
        </div>
      </form>

      {item || flowActive ? (
        <div className="review-actions">
          <button type="button" className="btn-ghost" disabled={!changeEnabled} onClick={beginEdit}>
            {t("assistant.change")}
          </button>
          <button type="button" className={phase === "graded" ? "btn-ghost" : "btn-accept"} disabled={!acceptEnabled} onClick={accept}>
            <IconCheck className="btn-icon" />
            {phase === "graded" ? t("assistant.gradedButton") : t("assistant.accept")}
          </button>
        </div>
      ) : null}
      <p className="assistant-note">{item || flowActive ? t("assistant.gradeDisclaimer") : t("assistant.disclaimer")}</p>
    </aside>
  );
}
