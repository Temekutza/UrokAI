import { useEffect, useMemo, useState } from "react";
import { AssistantPanel } from "./components/AssistantPanel";
import { HomeworkPage } from "./components/HomeworkPage";
import { JournalPage } from "./components/JournalPage";
import { RoleGate } from "./components/RoleGate";
import { IconSpark } from "./components/icons";
import { Sidebar, type Section } from "./components/Sidebar";
import { StudentPage } from "./components/StudentPage";
import { StubPage } from "./components/StubPage";
import { createHomework, isClosed, studentName, type HomeworkItem } from "./data/homework";
import { t } from "./i18n";

type Role = "teacher" | "student";

export default function App() {
  const [role, setRole] = useState<Role | null>(null);
  const [section, setSection] = useState<Section>("homework");
  const [items, setItems] = useState<HomeworkItem[]>(() => createHomework());
  const [toast, setToast] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(() => window.matchMedia("(min-width: 1180px)").matches);
  const reviewCount = useMemo(() => {
    const source = role === "student" ? items.filter((item) => item.studentName === studentName) : items;
    return source.filter((item) => !isClosed(item.status)).length;
  }, [items, role]);

  useEffect(() => {
    document.title = t("homework.title");
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const showAssistant = role === "teacher" && section === "homework" && assistantOpen;

  if (!role) return <RoleGate onPick={(next) => {
    setRole(next);
    setSection(next === "teacher" ? "homework" : "works");
  }} />;

  return (
    <div className={showAssistant ? "app with-assistant" : "app"}>
      <Sidebar
        role={role}
        section={section}
        reviewCount={reviewCount}
        onSelect={setSection}
        onSwitch={() => {
          setRole(null);
          setComposing(false);
          setSelectedId(null);
        }}
      />
      <main className="main">
        {role === "student" ? (
          <StudentPage
            items={items}
            section={section === "journal" ? "journal" : "works"}
            onSubmit={(item) => {
              setItems((current) => [item, ...current]);
              setToast(t("student.submitted"));
            }}
          />
        ) : section === "homework" ? (
          <HomeworkPage
            items={items}
            selectedId={selectedId}
            assistantOpen={assistantOpen}
            onSelect={(id) => {
              setComposing(false);
              setSelectedId(id);
              setAssistantOpen(true);
            }}
            onOpenAssistant={() => setAssistantOpen(true)}
            onAdd={() => {
              setComposing(true);
              setSelectedId(null);
              setAssistantOpen(true);
            }}
          />
        ) : section === "students" ? (
          <JournalPage />
        ) : section === "topics" ? (
          <StubPage section="topics" />
        ) : null}
      </main>
      {showAssistant ? (
        <>
          <button type="button" className="assistant-scrim" aria-label={t("assistant.hide")} onClick={() => setAssistantOpen(false)} />
          <AssistantPanel
            key={composing ? "compose" : selected?.id ?? "chat"}
            item={composing ? null : selected}
            composing={composing}
            onHide={() => setAssistantOpen(false)}
            onSync={(id, patch) => {
              setItems((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
            }}
            onUpsert={(next) => {
              setItems((current) => (current.some((item) => item.id === next.id) ? current.map((item) => (item.id === next.id ? next : item)) : [next, ...current]));
              setSelectedId(next.id);
            }}
            onAccept={(id, score) => {
              setItems((current) => current.map((item) => (item.id === id ? { ...item, score, status: "returned" } : item)));
              setComposing(false);
              setSelectedId(null);
              setToast(t("assistant.accepted"));
            }}
            onToast={setToast}
          />
        </>
      ) : null}
      {role === "teacher" && section === "homework" && !assistantOpen ? (
        <button type="button" className="assistant-fab" aria-label={t("assistant.open")} onClick={() => setAssistantOpen(true)}>
          <IconSpark className="btn-icon" />
        </button>
      ) : null}
      {toast ? (
        <div className="toast" role="status">
          {toast}
        </div>
      ) : null}
    </div>
  );
}
