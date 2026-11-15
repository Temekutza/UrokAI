import { useEffect, useId, useState } from "react";
import { grades, type HomeworkItem } from "../data/homework";
import { formatGrade } from "../data/homework";
import { t } from "../i18n";

type Props = {
  onClose: () => void;
  onCreate: (item: HomeworkItem) => void;
};

export function AddHomeworkModal({ onClose, onCreate }: Props) {
  const titleId = useId();
  const [studentName, setStudentName] = useState("");
  const [topic, setTopic] = useState("");
  const [assignmentNumber, setAssignmentNumber] = useState("");
  const [grade, setGrade] = useState<string>(grades[3]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const name = studentName.trim();
    const theme = topic.trim();
    const number = assignmentNumber.trim();
    if (!name || !theme || !number) return;
    onCreate({
      id: crypto.randomUUID(),
      studentName: name,
      topic: theme,
      assignmentNumber: number,
      status: "new",
      score: null,
      grade,
      submittedAt: new Date().toISOString(),
    });
  }

  return (
    <div className="overlay" onMouseDown={onClose}>
      <form
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(event) => event.stopPropagation()}
        onSubmit={submit}
      >
        <h2 id={titleId}>{t("add.title")}</h2>
        <label>
          {t("add.student")}
          <input
            value={studentName}
            placeholder={t("add.studentPlaceholder")}
            onChange={(event) => setStudentName(event.target.value)}
            required
          />
        </label>
        <label>
          {t("add.topic")}
          <input
            value={topic}
            placeholder={t("add.topicPlaceholder")}
            onChange={(event) => setTopic(event.target.value)}
            required
          />
        </label>
        <div className="form-row">
          <label>
            {t("add.number")}
            <input
              value={assignmentNumber}
              placeholder={t("add.numberPlaceholder")}
              onChange={(event) => setAssignmentNumber(event.target.value)}
              required
            />
          </label>
          <label>
            {t("add.grade")}
            <select value={grade} onChange={(event) => setGrade(event.target.value)}>
              {grades.map((code) => (
                <option key={code} value={code}>
                  {formatGrade(code)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn-ghost" onClick={onClose}>
            {t("add.cancel")}
          </button>
          <button type="submit" className="btn-primary">
            {t("add.save")}
          </button>
        </div>
      </form>
    </div>
  );
}
