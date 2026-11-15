import { t } from "../i18n";
import { IconHomework, IconStudents, IconTopics } from "./icons";

export type TeacherSection = "homework" | "topics" | "students";
export type StudentSection = "works" | "journal";
export type Section = TeacherSection | StudentSection;

type Props = {
  role: "teacher" | "student";
  section: Section;
  reviewCount: number;
  onSelect: (section: Section) => void;
  onSwitch: () => void;
};

export function Sidebar({ role, section, reviewCount, onSelect, onSwitch }: Props) {
  const teacher = role === "teacher";
  const items = teacher
    ? [
        { id: "homework" as const, label: t("nav.homework"), icon: IconHomework, badge: reviewCount },
        { id: "topics" as const, label: t("nav.topics"), icon: IconTopics },
        { id: "students" as const, label: t("nav.students"), icon: IconStudents },
      ]
    : [
        { id: "works" as const, label: t("student.works"), icon: IconHomework, badge: reviewCount },
        { id: "journal" as const, label: t("student.journal"), icon: IconStudents },
      ];

  return (
    <aside className="sidebar">
      <div className="profile">
        <div className="avatar avatar-lg" aria-hidden="true" />
        <div className="profile-name">{teacher ? t("teacher.name") : t("student.name")}</div>
        <div className="profile-role">{teacher ? t("teacher.role") : t("student.role")}</div>
        <div className="profile-classes">{teacher ? t("teacher.classes") : t("student.className")}</div>
        <button type="button" className="switch-role" onClick={onSwitch}>{t("student.switch")}</button>
      </div>
      <nav className="nav" aria-label={t("nav.homework")}>
        {items.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button key={item.id} type="button" className={active ? "nav-item active" : "nav-item"} aria-current={active ? "page" : undefined} onClick={() => onSelect(item.id)}>
              <Icon className="nav-icon" />
              <span>{item.label}</span>
              {"badge" in item && item.badge !== undefined ? <span className="nav-badge">{item.badge}</span> : null}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
