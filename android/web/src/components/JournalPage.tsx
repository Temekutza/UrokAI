import { useMemo, useState } from "react";
import {
  classTree,
  journalRows,
  lettersOf,
  studentsOf,
  subjectsOf,
} from "../data/catalog";
import { studentName } from "../data/homework";
import { downloadTable } from "../data/spreadsheet";
import { t } from "../i18n";

function statusClass(state: string): string {
  if (state === "Загружена") return "status-new";
  if (state === "Проверяет ИИ") return "status-ai";
  if (state === "Ждёт решения") return "status-waiting";
  if (state === "Не распознана") return "status-unreadable";
  if (state === "Сомнения ИИ") return "status-unsure";
  if (state === "Проверена") return "status-checked";
  return "status-returned";
}

type Props = {
  locked?: boolean;
};

export function JournalPage({ locked = false }: Props) {
  const [number, setNumber] = useState(locked ? "8" : "");
  const [letter, setLetter] = useState(locked ? "Г" : "");
  const [name, setName] = useState(locked ? studentName : "");
  const [subject, setSubject] = useState("");

  const letters = number ? lettersOf(number) : [];
  const students = number && letter ? studentsOf(number, letter) : [];
  const subjects = number ? subjectsOf(number) : [];
  const rows = useMemo(() => (name && subject ? journalRows(name, subject) : []), [name, subject]);

  function pickNumber(value: string) {
    setNumber(value);
    setLetter("");
    setName("");
    setSubject("");
  }

  function pickLetter(value: string) {
    setLetter(value);
    setName("");
    setSubject("");
  }

  function pickStudent(value: string) {
    setName(value);
    setSubject("");
  }

  const graded = rows.filter((row) => row.score !== null);
  const average = graded.length
    ? (graded.reduce((sum, row) => sum + (row.score ?? 0), 0) / graded.length).toFixed(1).replace(".", ",")
    : "";
  const classLabel = number && letter ? `${number} «${letter}»` : "";

  function exportRows(kind: "csv" | "xlsx") {
    const headers = [
      t("homework.colTopic"),
      t("journal.workNumber"),
      t("homework.colStatus"),
      t("homework.colScore"),
      t("journal.colClass"),
      t("journal.colStudent"),
      t("journal.colSubject"),
    ];
    const table = rows.map((row) => [
      row.topic,
      row.number,
      row.state,
      row.score === null ? t("homework.noScore") : String(row.score),
      classLabel,
      name,
      subject,
    ]);
    const file = [number + letter, name.split(" ")[0], subject].filter(Boolean).join("_");
    downloadTable(`${file}.${kind}`, headers, table, kind);
  }

  return (
    <section className="homework">
      <header className="page-head">
        <div>
          <h1>{t("journal.title")}</h1>
          <p className="subtitle">
            {locked
              ? t("journal.lockedPath", { number, letter, name })
              : number
                ? [number, letter && `«${letter}»`, name, subject].filter(Boolean).join(" · ")
                : t("journal.hint")}
          </p>
        </div>
      </header>

      {locked ? null : (
        <>
          <div className="pick-label">{t("journal.number")}</div>
          <div className="pick-row">
            {classTree.map((item) => (
              <button key={item.number} type="button" className={number === item.number ? "pick active" : "pick"} onClick={() => pickNumber(item.number)}>
                {item.number}
              </button>
            ))}
          </div>
          {number ? (
            <>
              <div className="pick-label">{t("journal.letter")}</div>
              <div className="pick-row">
                {letters.map((item) => (
                  <button key={item} type="button" className={letter === item ? "pick active" : "pick"} onClick={() => pickLetter(item)}>
                    {item}
                  </button>
                ))}
              </div>
            </>
          ) : null}
          {letter ? (
            <>
              <div className="pick-label">{t("journal.student")}</div>
              <div className="pick-row">
                {students.map((item) => (
                  <button key={item.name} type="button" className={name === item.name ? "pick active" : "pick"} onClick={() => pickStudent(item.name)}>
                    {item.name}
                  </button>
                ))}
              </div>
            </>
          ) : null}
        </>
      )}

      {name ? (
        <>
          <div className="pick-label">{t("journal.subject")}</div>
          <div className="pick-row">
            {subjects.map((item) => (
              <button key={item} type="button" className={subject === item ? "pick active" : "pick"} onClick={() => setSubject(item)}>
                {item}
              </button>
            ))}
          </div>
        </>
      ) : null}

      {subject ? (
        <div className="table-card journal-table">
          <div className="journal-toolbar">
            <div>
              <h2>{subject}</h2>
              <p className="journal-summary">
                {average
                  ? t("journal.summary", { graded: graded.length, total: rows.length, average })
                  : t("journal.summaryEmpty", { graded: graded.length, total: rows.length })}
              </p>
            </div>
            <div className="export-actions">
              <button type="button" className="btn-export" onClick={() => exportRows("csv")}>{t("journal.exportCsv")}</button>
              <button type="button" className="btn-export" onClick={() => exportRows("xlsx")}>{t("journal.exportXlsx")}</button>
            </div>
          </div>
          <table>
            <thead>
              <tr>
                <th>{t("homework.colTopic")}</th>
                <th>{t("journal.workNumber")}</th>
                <th>{t("homework.colStatus")}</th>
                <th className="score-col">{t("homework.colScore")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.number + row.topic}>
                  <td>
                    <div className="topic-name">{row.topic}</div>
                    <div className="muted">{classLabel}</div>
                  </td>
                  <td>{row.number}</td>
                  <td><span className={`status ${statusClass(row.state)}`}><i />{row.state}</span></td>
                  <td className="score-col">
                    <span className={row.score === null ? "mark-score empty" : "mark-score"}>{row.score ?? t("homework.noScore")}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
