import { memo, useCallback, useMemo, useState } from 'react';
import type { DashboardAction } from '../../app/navigation';
import { didacticTypes, type DidacticType } from '../materials/types';
import type { ReviewWork } from '../review/types';
import { saveWorkspace, useWorkspace } from '../sections/workspaceStore';
import { createId } from '../../shared/createId';
import { subjectsFor } from '../sections/school';
import { ClassDialog, type ClassDialogState } from './ClassDialog';
import { ClassSummary } from './ClassSummary';
import { rosterPageSize, StudentTable } from './StudentTable';
import { classAttendance, classRoster, findClassStudents, studentNameKey } from './studentData';
import type { ClassStudent, StudentDetails, StudentFilter, StudentName, StudentSort } from './types';
import { upcomingTasks } from '../tasks/taskDates';
import styles from './ClassPage.module.css';

interface Props {
  onAction: (action: DashboardAction) => void;
  onTasks: (className: string) => void;
  onMaterials: (className: string, type?: DidacticType) => void;
  onReview: (id: string) => void;
  reviews: readonly ReviewWork[];
  classId: string;
  onClass: (id: string) => void;
}

interface Feedback {
  message: string;
  undo?: { id: string; archived: boolean };
}

export const ClassPage = memo(function ClassPage({ onAction, onReview, reviews, classId, onClass, onTasks, onMaterials }: Props) {
  const { classes, students, assignments, preferences, materialCatalog } = useWorkspace();
  const current = classes.find(({ id }) => id === classId) ?? classes[0];
  return (
    <>
      <header className={styles.masthead}>
        <div><h1>Классы</h1><p>Ученики, активность и задания — в одном месте</p></div>
      </header>
      {current && <ClassWorkspace key={current.id} current={current} classes={classes} students={students} assignments={assignments}
        onAction={onAction} onClass={onClass} onReview={onReview} reviews={reviews} onTasks={onTasks} onMaterials={onMaterials}
        subjects={subjectsFor(current.name, preferences.subjects).map(({ name }) => name)} materials={materialCatalog.items} />}
    </>
  );
});

type Workspace = ReturnType<typeof useWorkspace>;
type ClassWorkspaceProps = Omit<Props, 'classId'> & Pick<Workspace, 'classes' | 'students' | 'assignments'> & {
  current: Workspace['classes'][number];
  subjects: string[];
  materials: Workspace['materialCatalog']['items'];
};

function ClassWorkspace({ current, classes, students, assignments, onAction, onClass, onReview, reviews, subjects, materials, onTasks, onMaterials }: ClassWorkspaceProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<StudentFilter>('active');
  const [sort, setSort] = useState<StudentSort>('activity');
  const [page, setPage] = useState(0);
  const [dialog, setDialog] = useState<ClassDialogState | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const roster = useMemo(() => classRoster(students, current.id, reviews), [students, current.id, reviews]);
  const active = useMemo(() => roster.filter(({ archived }) => !archived), [roster]);
  const visible = useMemo(() => findClassStudents(roster, query, filter, sort), [roster, query, filter, sort]);
  const classTasks = assignments.filter(({ className, status }) => className === current.name && status !== 'draft');
  const upcoming = upcomingTasks(classTasks);
  const classroomMaterials = materials.filter(({ className, use }) => className === current.name && use === 'classroom');

  const changeQuery = useCallback((value: string) => { setQuery(value); setPage(0); }, []);
  const changeFilter = useCallback((value: StudentFilter) => { setFilter(value); setPage(0); }, []);
  const changeSort = useCallback((value: StudentSort) => { setSort(value); setPage(0); }, []);
  const reset = useCallback(() => { setQuery(''); setFilter('active'); setPage(0); }, []);
  const add = useCallback(() => setDialog({ type: 'add' }), []);
  const addClass = useCallback(() => onAction('add-class'), [onAction]);
  const openTasks = () => onTasks(current.name);
  const showStudent = useCallback((id: string) => setDialog({ type: 'details', id }), []);
  const showMenu = useCallback((id: string) => setDialog({ type: 'actions', id }), []);
  const showProgress = useCallback(() => setDialog({ type: 'progress' }), []);
  const showPending = useCallback(() => {
    setQuery('');
    changeFilter('review');
    document.getElementById('student-filter')?.focus({ preventScroll: true });
    document.getElementById('student-roster')?.scrollIntoView({ block: 'nearest' });
  }, [changeFilter]);

  const makeStudent = (name: StudentName): ClassStudent => ({
    id: createId(), classId: current.id, ...name, progress: 0, pending: 0, completed: 0,
    present: 0, lessons: 0, lastActivity: null, joinedAt: Date.now(), archived: false,
  });

  const saveStudent = (details: StudentDetails, id?: string) => {
    if (id) {
      saveWorkspace((workspace) => {
        const student = workspace.students.find((item) => item.id === id);
        if (!student) return workspace;
        return {
          ...workspace,
          students: workspace.students.map((item) => item.id === id ? { ...item, ...details } : item),
          reviews: workspace.reviews.map((work) => work.studentId === id || work.id === student.reviewId
            ? { ...work, student: `${details.firstName} ${details.lastName}` } : work),
        };
      });
      setFeedback({ message: 'Изменения ученика сохранены.' });
      return;
    }
    const student = { ...makeStudent(details), ...details };
    saveWorkspace((workspace) => ({ ...workspace, students: [student, ...workspace.students] }));
    reset();
    setSort('newest');
    setFeedback({ message: 'Ученик добавлен в класс.' });
  };

  const importStudents = (names: StudentName[]) => {
    const known = new Set(roster.map(studentNameKey));
    const fresh = names.filter((name) => {
      const key = studentNameKey(name);
      if (known.has(key)) return false;
      known.add(key);
      return true;
    });
    if (!fresh.length) return 'Все ученики из списка уже есть в классе.';
    saveWorkspace((workspace) => ({ ...workspace, students: [...fresh.map(makeStudent), ...workspace.students] }));
    reset();
    setSort('newest');
    setDialog(null);
    const skipped = names.length - fresh.length;
    setFeedback({ message: `Добавлено учеников — ${fresh.length}.${skipped ? ` Пропущено совпадений — ${skipped}.` : ''}` });
  };

  const changeArchive = (id: string, archived: boolean) => {
    saveWorkspace((workspace) => ({
      ...workspace, students: workspace.students.map((student) => student.id === id ? { ...student, archived } : student),
    }));
  };
  const archive = (id: string, archived: boolean) => {
    changeArchive(id, archived);
    setFeedback({ message: archived ? 'Ученик перемещён в архив.' : 'Ученик возвращён в класс.', undo: { id, archived: !archived } });
  };
  const undo = () => {
    if (!feedback?.undo) return;
    changeArchive(feedback.undo.id, feedback.undo.archived);
    setFeedback({ message: 'Действие отменено.' });
  };

  return (
    <>
      <ClassSummary current={current} classes={classes} count={active.length}
        pending={active.reduce((sum, student) => sum + student.pending, 0)}
        newTasks={upcoming.length} attendance={classAttendance(active)}
        onClass={onClass} onAddClass={addClass} onAddStudent={add} onPending={showPending} onAssignments={openTasks} />
      {feedback && <div className={styles.feedback}>
        <span role="status">{feedback.message}</span>
        {feedback.undo && <button type="button" onClick={undo}>Отменить</button>}
        <button type="button" aria-label="Закрыть сообщение" onClick={() => setFeedback(null)}>×</button>
      </div>}
      <div className={styles.overview}>
        <div className={styles.overview__tools}>
          <button className={styles.primary} type="button" onClick={() => setDialog({ type: 'import' })}>Добавить список учеников</button>
        </div>
        <section className={`${styles.panel} ${styles.overview__didactic}`} aria-labelledby="class-didactic">
          <h2 id="class-didactic">Дидактика для уроков класса</h2>
          <div className={styles.overview__tools}>
            {(Object.keys(didacticTypes) as DidacticType[]).map((type) => <button key={type} className={styles.overview__materials}
              type="button" onClick={() => onMaterials(current.name, type)}>
              {didacticTypes[type]} <span>{classroomMaterials.filter((item) => item.type === type).length}</span>
            </button>)}
          </div>
        </section>
        <StudentTable students={visible} hasStudents={roster.length > 0} query={query} filter={filter} sort={sort}
          page={Math.min(page, Math.max(0, Math.ceil(visible.length / rosterPageSize) - 1))}
          onQuery={changeQuery} onFilter={changeFilter} onSort={changeSort} onPage={setPage}
          onProgress={showProgress} onOpen={showStudent} onMenu={showMenu} onAdd={add} onReset={reset} />
      </div>
      {dialog && <ClassDialog state={dialog} students={roster} assignments={classTasks} subjects={subjects} reviews={reviews} className={current.name} onChange={setDialog}
        onClose={() => setDialog(null)} onSave={saveStudent} onImport={importStudents} onArchive={archive} onReview={onReview} onTasks={openTasks} />}
    </>
  );
}
