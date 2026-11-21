import { memo, useCallback, useMemo, useState } from 'react';
import type { ReviewWork } from '../review/types';
import { saveWorkspace, useWorkspace } from '../sections/workspaceStore';
import { createId } from '../../shared/createId';
import { subjectsFor } from '../sections/school';
import { ClassDialog, type ClassDialogState } from './ClassDialog';
import { ClassSummary } from './ClassSummary';
import { rosterPageSize, StudentTable } from './StudentTable';
import { classRoster, findClassStudents, studentNameKey } from './studentData';
import type { ClassStudent, StudentDetails, StudentFilter, StudentName, StudentSort } from './types';
import styles from './ClassPage.module.css';

interface Props {
  onReview: (id: string) => void;
  onReviewStudent: (studentName: string) => void;
  reviews: readonly ReviewWork[];
  classId: string;
  onClass: (id: string) => void;
}

interface Feedback {
  message: string;
  undo?: { id: string; archived: boolean };
}

export const ClassPage = memo(function ClassPage({ onReview, onReviewStudent, reviews, classId, onClass }: Props) {
  const { classes, students, assignments, preferences } = useWorkspace();
  const current = classes.find(({ id }) => id === classId) ?? classes[0];
  return (
    <>
      <header className={styles.masthead}>
        <div><h1>Ученики</h1><p>Активность и задания — в одном месте</p></div>
      </header>
      {current && <ClassWorkspace key={current.id} current={current} classes={classes} students={students} assignments={assignments}
        onClass={onClass} onReview={onReview} onReviewStudent={onReviewStudent} reviews={reviews}
        subjects={subjectsFor(current.name, preferences.subjects).map(({ name }) => name)} />}
    </>
  );
});

type Workspace = ReturnType<typeof useWorkspace>;
type ClassWorkspaceProps = Omit<Props, 'classId'> & Pick<Workspace, 'classes' | 'students' | 'assignments'> & {
  current: Workspace['classes'][number];
  subjects: string[];
};

function ClassWorkspace({ current, classes, students, assignments, onClass, onReview, onReviewStudent, reviews, subjects }: ClassWorkspaceProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<StudentFilter>('active');
  const [sort, setSort] = useState<StudentSort>('name');
  const [page, setPage] = useState(0);
  const [dialog, setDialog] = useState<ClassDialogState | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const roster = useMemo(() => classRoster(students, current.id, reviews), [students, current.id, reviews]);
  const active = useMemo(() => roster.filter(({ archived }) => !archived), [roster]);
  const visible = useMemo(() => findClassStudents(roster, query, filter, sort), [roster, query, filter, sort]);
  const classTasks = assignments.filter(({ className, status }) => className === current.name && status !== 'draft');

  const changeQuery = useCallback((value: string) => { setQuery(value); setPage(0); }, []);
  const changeFilter = useCallback((value: StudentFilter) => { setFilter(value); setPage(0); }, []);
  const changeSort = useCallback((value: StudentSort) => { setSort(value); setPage(0); }, []);
  const reset = useCallback(() => { setQuery(''); setFilter('active'); setPage(0); }, []);
  const showStudent = useCallback((id: string) => setDialog({ type: 'details', id }), []);
  const showProgress = useCallback(() => setDialog({ type: 'progress' }), []);
  const showPending = useCallback(() => {
    setQuery('');
    changeFilter('review');
    document.getElementById('student-filter')?.focus({ preventScroll: true });
    document.getElementById('student-roster')?.scrollIntoView({ block: 'nearest' });
  }, [changeFilter]);

  const makeStudent = (name: StudentName): ClassStudent => ({
    id: createId(), classId: current.id, ...name, progress: 0, pending: 0, completed: 0,
    lastActivity: null, joinedAt: Date.now(), archived: false,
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
    setSort('name');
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
    setSort('name');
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
        onClass={onClass} onPending={showPending} />
      {feedback && <div className={styles.feedback}>
        <span role="status">{feedback.message}</span>
        {feedback.undo && <button type="button" onClick={undo}>Отменить</button>}
        <button type="button" aria-label="Закрыть сообщение" onClick={() => setFeedback(null)}>×</button>
      </div>}
      <div className={styles.overview}>
        <StudentTable students={visible} hasStudents={roster.length > 0} query={query} filter={filter} sort={sort}
          page={Math.min(page, Math.max(0, Math.ceil(visible.length / rosterPageSize) - 1))}
          onQuery={changeQuery} onFilter={changeFilter} onSort={changeSort} onPage={setPage}
          onProgress={showProgress} onOpen={showStudent} onReset={reset} />
      </div>
      {dialog && <ClassDialog state={dialog} students={roster} assignments={classTasks} subjects={subjects} reviews={reviews} className={current.name} onChange={setDialog}
        onClose={() => setDialog(null)} onSave={saveStudent} onImport={importStudents} onArchive={archive} onReview={onReview} onReviewStudent={onReviewStudent} />}
    </>
  );
}
