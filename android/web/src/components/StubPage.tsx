import { t } from "../i18n";

export function StubPage({ section }: { section: "topics" | "students" }) {
  const title = section === "topics" ? t("stub.topicsTitle") : t("stub.studentsTitle");
  const text = section === "topics" ? t("stub.topicsText") : t("stub.studentsText");
  return (
    <section className="stub">
      <h1>{title}</h1>
      <p>{text}</p>
    </section>
  );
}
