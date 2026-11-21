import { studentCount } from '../classes/studentData';
import type { ReviewWork } from '../review/types';
import { classGroups } from '../sections/school';
import { useWorkspace } from '../sections/workspaceStore';
import { workCount } from './workCount';
import styles from './ClassOverview.module.css';
import cardStyles from './Dashboard.module.css';

interface Props {
  onClass: (id: string) => void;
  reviews: readonly ReviewWork[];
}

export function ClassOverview({ onClass, reviews }: Props) {
  const { classes, students } = useWorkspace();
  const groups = classGroups(classes);
  return (
    <section className={`${cardStyles.panel} ${styles.classes}`} aria-labelledby="classes-heading">
      <header className={`${cardStyles.panel__header} ${styles.classes__header}`}>
        <h2 id="classes-heading" className={cardStyles.panel__heading}>Ученики</h2>
      </header>
      {groups.map(({ label, classes: group }) => (
        <div className={styles.classes__group} key={label}>
          <h3 className={styles.classes__stage}>{label}</h3>
          <ul className={styles.classes__cards}>
            {group.map(({ id, name }) => {
              const pending = reviews.filter(({ className }) => className === name).length;
              const count = students.filter(({ classId, archived }) => classId === id && !archived).length;
              return (
                <li key={id}>
                  <button type="button" className={pending ? styles.classes__card_highlighted : styles.classes__card}
                    onClick={() => onClass(id)}>
                    <span className={styles.classes__name}>{name}</span>
                    <span className={styles.classes__description}>{pending ? `${workCount(pending)} на проверке` : studentCount(count)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
