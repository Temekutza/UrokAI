import { useMemo, useState } from "react";
import { formatAllowed, formatsFor, formatsLabel, subjectsOf } from "../data/catalog";
import { processStep, studentName, type HomeworkItem, type HomeworkStatus } from "../data/homework";
import { t } from "../i18n";
import { JournalPage } from "./JournalPage";
import { IconPlus } from "./icons";

type Section = "works" | "journal";

type Props = {
  items: HomeworkItem[];
  section: Section;
  onSubmit: (item: HomeworkItem) => void;
};

const steps = [1, 2, 3, 4, 5, 6] as const;

export function StudentPage({ items, section, onSubmit }: Props) {
  const mine = useMemo(() => items.filter((item) => item.studentName === studentName), [items]);
  const visible = section === "journal" ? mine.filter((item) => item.status === "returned") : mine;
  const [openedId, setOpenedId] = useState<string | null>(mine[0]?.id ?? null);
  const opened = mine.find((item) => item.id === openedId) ?? visible[0] ?? null;
  const [subject, setSubject] = useState(subjectsOf("8")[0]);
  const [fileName, setFileName] = useState("");
  const [formatError, setFormatError] = useState("");

  if (section === "journal") return <JournalPage locked />;

  function submit() {
    if (!fileName) return;
    if (!formatAllowed(subject, fileName)) {
      setFormatError(t("assistant.formatError", { subject, formats: formatsLabel(subject) }));
      return;
    }
    const item: HomeworkItem = {
      id: crypto.randomUUID(),
      studentName,
      topic: `${subject}: ${fileName.replace(/\.[^.]+$/, "")}`,
      assignmentNumber: "1",
      status: "new",
      score: null,
      grade: "8Г",
      submittedAt: new Date().toISOString(),
    };
    onSubmit(item);
    setOpenedId(item.id);
    setFileName("");
    setFormatError("");
  }

  return (
    <section className="homework">
      <header className="page-head">
        <div>
          <h1>{t("student.works")}</h1>
          <p className="subtitle">{t("student.subject")}</p>
        </div>
      </header>
      <form
        className="submit-card"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <label>
          {t("assistant.subject")}
          <select value={subject} onChange={(event) => { setSubject(event.target.value); setFormatError(""); }}>
            {subjectsOf("8").map((rule) => (
              <option key={rule} value={rule}>{rule}</option>
            ))}
          </select>
        </label>
        <p className="format-hint">{t("assistant.formatsHint", { subject, formats: formatsLabel(subject) })}</p>
        <label className="attach-btn">
          <input
            className="file-input"
            type="file"
            accept={formatsFor(subject).map((item) => `.${item}`).join(",")}
            onChange={(event) => {
              const file = event.target.files?.[0];
              setFileName(file?.name ?? "");
              setFormatError("");
              event.target.value = "";
            }}
          />
          {fileName || t("assistant.attach")}
        </label>
        {formatError ? <p className="upload-error">{formatError}</p> : null}
        <button type="submit" className="btn-primary" disabled={!fileName}>
          <IconPlus className="btn-icon" />
          {t("student.submit")}
        </button>
      </form>
      <div className="student-layout">
        <div className="table-card">
          <table>
            <thead>
              <tr>
                <th>{t("homework.colTopic")}</th>
                <th>{t("homework.colStatus")}</th>
                <th className="score-col">{t("homework.colScore")}</th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 ? (
                <tr>
                  <td colSpan={3} className="empty-cell">{t("homework.empty")}</td>
                </tr>
              ) : (
                visible.map((item) => (
                  <tr key={item.id} className={opened?.id === item.id ? "selected" : undefined} onClick={() => setOpenedId(item.id)}>
                    <td>
                      <div className="topic-name">{item.topic}</div>
                      <div className="muted">{t("homework.assignment", { number: item.assignmentNumber })}</div>
                    </td>
                    <td>
                      <span className={`status status-${item.status}`}><i />{t(`status.${item.status}`)}</span>
                    </td>
                    <td className="score-col">{item.score ?? t("homework.noScore")}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {opened ? <ProcessCard item={opened} /> : null}
      </div>
    </section>
  );
}

function ProcessCard({ item }: { item: HomeworkItem }) {
  const current = processStep(item.status);
  const exception = exceptionText(item.status);
  return (
    <article className="process-card">
      <h2>{item.topic}</h2>
      <p className="muted">{t("student.process")}</p>
      <ol className="process-steps">
        {steps.map((step) => {
          const state = item.status === "returned" || step < current ? "done" : step === current ? "current" : "wait";
          return (
            <li key={step} className={`process-step ${state}`}>
              <span>{step}</span>
              <div>
                <strong>{t(`student.step${step}`)}</strong>
                <div className="muted">{step === 1 || step === 4 || step === 5 ? t("student.ownerTeacher") : t("student.ownerAi")}</div>
              </div>
            </li>
          );
        })}
      </ol>
      {exception ? <p className="process-note">{exception}</p> : null}
      {item.status === "returned" ? (
        <div className="process-end">
          <div><strong>{item.score}</strong><span>{t("student.endGrade")}</span></div>
          <div><strong>{t("student.endReturned")}</strong></div>
          <p>{t("student.endReport")}. {t("student.report")}</p>
        </div>
      ) : null}
    </article>
  );
}

function exceptionText(status: HomeworkStatus): string | null {
  if (status === "unreadable") return `${t("student.unreadable")} ${t("student.manual")}`;
  if (status === "unsure") return `${t("student.unsure")} ${t("student.manual")}`;
  return null;
}
