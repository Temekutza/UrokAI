import { t } from "../i18n";

type Role = "teacher" | "student";

type Props = {
  onPick: (role: Role) => void;
};

export function RoleGate({ onPick }: Props) {
  return (
    <main className="gate">
      <h1>{t("gate.title")}</h1>
      <p className="subtitle">{t("gate.subtitle")}</p>
      <div className="gate-actions">
        <button type="button" className="gate-card" onClick={() => onPick("teacher")}>
          <strong>{t("gate.teacher")}</strong>
          <span>{t("gate.teacherHint")}</span>
        </button>
        <button type="button" className="gate-card" onClick={() => onPick("student")}>
          <strong>{t("gate.student")}</strong>
          <span>{t("gate.studentHint")}</span>
        </button>
      </div>
    </main>
  );
}
