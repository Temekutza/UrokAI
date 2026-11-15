import { useMemo, useState } from "react";
import {
  formatGrade,
  grades,
  initials,
  isClosed,
  statuses,
  type HomeworkItem,
  type HomeworkStatus,
} from "../data/homework";
import { t } from "../i18n";
import { Dropdown } from "./Dropdown";
import { IconCheck, IconChevron, IconDoc, IconPlus, IconSearch, IconSpark } from "./icons";

type Tab = "all" | "review";
type Sort = "new" | "old";

type Props = {
  items: HomeworkItem[];
  selectedId: string | null;
  assistantOpen: boolean;
  onSelect: (id: string) => void;
  onOpenAssistant: () => void;
  onAdd: () => void;
};

function formatWhen(value: string): string {
  const date = new Date(value);
  const now = new Date();
  const startOf = (item: Date) => new Date(item.getFullYear(), item.getMonth(), item.getDate()).getTime();
  const dayDiff = Math.round((startOf(now) - startOf(date)) / 86_400_000);
  const time = date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  if (dayDiff === 0) return `${t("time.today")}, ${time}`;
  if (dayDiff === 1) return `${t("time.yesterday")}, ${time}`;
  return `${date.toLocaleDateString("ru-RU", { day: "numeric", month: "short" })}, ${time}`;
}

export function HomeworkPage({ items, selectedId, assistantOpen, onSelect, onOpenAssistant, onAdd }: Props) {
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  const [grade, setGrade] = useState("8Г");
  const [status, setStatus] = useState<HomeworkStatus | "all">("all");
  const [sort, setSort] = useState<Sort>("new");

  const classItems = useMemo(
    () => items.filter((item) => grade === "all" || item.grade === grade),
    [items, grade],
  );
  const total = classItems.length;
  const reviewCount = classItems.filter((item) => !isClosed(item.status)).length;
  const checkedCount = total - reviewCount;

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return classItems
      .filter((item) => (tab === "review" ? !isClosed(item.status) : true))
      .filter((item) => (status === "all" ? true : item.status === status))
      .filter((item) => {
        if (!needle) return true;
        return (
          item.studentName.toLowerCase().includes(needle) ||
          item.topic.toLowerCase().includes(needle) ||
          item.assignmentNumber.toLowerCase().includes(needle)
        );
      })
      .slice()
      .sort((a, b) => {
        const delta = new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime();
        return sort === "new" ? -delta : delta;
      });
  }, [classItems, tab, status, query, sort]);

  const gradeOptions = [
    { value: "all", label: t("homework.allGrades") },
    ...grades.map((code) => ({ value: code, label: formatGrade(code) })),
  ];
  const statusOptions = [
    { value: "all", label: t("homework.allStatuses") },
    ...statuses.map((code) => ({ value: code, label: t(`status.${code}`) })),
  ];

  return (
    <section className="homework">
      <header className="page-head">
        <div>
          <h1>{t("homework.title")}</h1>
          <p className="subtitle">{t("homework.subject")}</p>
        </div>
        <div className="head-actions">
          <button type="button" className="btn-primary" onClick={onAdd}>
            <IconPlus className="btn-icon" />
            {t("homework.add")}
          </button>
          {assistantOpen ? null : (
            <button type="button" className="btn-spark" aria-label={t("assistant.open")} onClick={onOpenAssistant}>
              <IconSpark className="btn-icon" />
            </button>
          )}
        </div>
      </header>

      <div className="stats">
        <article className="stat-card">
          <IconDoc className="stat-icon" />
          <div>
            <div className="stat-value">{total}</div>
            <div className="stat-label">{t("homework.total")}</div>
          </div>
        </article>
        <article className="stat-card">
          <IconSpark className="stat-icon accent" />
          <div>
            <div className="stat-value">{reviewCount}</div>
            <div className="stat-label">{t("homework.toReview")}</div>
          </div>
        </article>
        <article className="stat-card">
          <IconCheck className="stat-icon" />
          <div>
            <div className="stat-value">{checkedCount}</div>
            <div className="stat-label">{t("homework.checked")}</div>
          </div>
        </article>
      </div>

      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "all"} className={tab === "all" ? "tab active" : "tab"} onClick={() => setTab("all")}>
          {t("homework.tabAll")} <span className="tab-count">{total}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === "review"} className={tab === "review" ? "tab active" : "tab"} onClick={() => setTab("review")}>
          {t("homework.tabReview")} <span className="tab-count">{reviewCount}</span>
        </button>
      </div>

      <div className="toolbar">
        <label className="search">
          <IconSearch className="search-icon" />
          <input value={query} placeholder={t("homework.search")} onChange={(event) => setQuery(event.target.value)} aria-label={t("homework.search")} />
        </label>
        <Dropdown label={t("add.grade")} value={grade} options={gradeOptions} onChange={setGrade} />
        <Dropdown label={t("homework.colStatus")} value={status} options={statusOptions} onChange={(value) => setStatus(value as HomeworkStatus | "all")} />
      </div>

      <div className="table-card">
        <table>
          <thead>
            <tr>
              <th>{t("homework.colStudent")}</th>
              <th>{t("homework.colTopic")}</th>
              <th>{t("homework.colStatus")}</th>
              <th className="score-col">{t("homework.colScore")}</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr>
                <td colSpan={4} className="empty-cell">{t("homework.empty")}</td>
              </tr>
            ) : (
              visible.map((item) => (
                <tr
                  key={item.id}
                  className={item.id === selectedId ? "selected" : undefined}
                  onClick={() => onSelect(item.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onSelect(item.id);
                    }
                  }}
                  tabIndex={0}
                >
                  <td>
                    <div className="student-cell">
                      <div className="avatar" aria-hidden="true">{initials(item.studentName)}</div>
                      <div>
                        <div className="student-name">{item.studentName}</div>
                        <div className="muted">{formatWhen(item.submittedAt)}</div>
                      </div>
                    </div>
                  </td>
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
        <footer className="table-foot">
          <span>{t("homework.shown", { shown: visible.length, total })}</span>
          <button type="button" className="sort-btn" onClick={() => setSort((value) => (value === "new" ? "old" : "new"))}>
            {sort === "new" ? t("homework.sortNew") : t("homework.sortOld")}
            <IconChevron className="chevron" />
          </button>
        </footer>
      </div>
    </section>
  );
}
