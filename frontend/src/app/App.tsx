import { lazy, memo, Suspense, useCallback, useEffect, useState } from 'react';
import { Dashboard } from '../features/dashboard/Dashboard';
import type { DidacticType, Material } from '../features/materials/types';
import { commitMaterialCatalog } from '../features/materials/catalogStorage';
import type { TaskDraft } from '../features/tasks/types';
import { defaultClassId } from '../features/classes/mockStudents';
import { demoActiveReviewId } from '../features/review/mockReviews';
import { gradeOf } from '../features/sections/school';
import { saveWorkspace, useWorkspace } from '../features/sections/workspaceStore';
import type { ReviewChanges, ReviewDraft, ReviewMetric } from '../features/review/types';
import { Shell } from '../layout/Shell';
import { getPage } from './getPage';
import { LoadingView } from './LoadingView';
import type { DashboardAction, DialogAction, Page } from './navigation';
import { usePage } from './usePage';

const ReviewPage = lazy(async () => ({ default: (await import('../features/review/ReviewPage')).ReviewPage }));
const MaterialsPage = lazy(async () => ({ default: (await import('../features/materials/MaterialsPage')).MaterialsPage }));
const TasksPage = lazy(async () => ({ default: (await import('../features/tasks/TasksPage')).TasksPage }));
const ClassPage = lazy(async () => ({ default: (await import('../features/classes/ClassPage')).ClassPage }));
const DocumentsPage = lazy(async () => ({ default: (await import('../features/documents/DocumentsPage')).DocumentsPage }));
const SecondaryPage = lazy(async () => ({ default: (await import('../features/sections/SecondaryPage')).SecondaryPage }));
const ActionDialog = lazy(async () => ({ default: (await import('../features/sections/ActionDialog')).ActionDialog }));
const AdaptDialog = lazy(async () => ({ default: (await import('../features/materials/AdaptDialog')).AdaptDialog }));

export const App = memo(function App() {
  const page = usePage();
  const [action, setAction] = useState<{ name: DialogAction | 'adapt'; itemId?: string } | null>(null);
  const [prompt, setPrompt] = useState('');
  const [activeClassId, setActiveClassId] = useState(defaultClassId);
  const { reviews } = useWorkspace();
  const [taskEntry, setTaskEntry] = useState<{ classroom: string; version: number; draft?: TaskDraft }>({ classroom: '', version: 0 });
  const [materialsClass, setMaterialsClass] = useState<{ name: string; type: DidacticType | '' }>({ name: '', type: '' });
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [activeReviewId, setActiveReviewId] = useState(demoActiveReviewId);
  const [reviewAutoAdvance, setReviewAutoAdvance] = useState(true);
  const [reviewEdits, setReviewEdits] = useState<ReadonlyMap<string, Partial<ReviewDraft>>>(() => new Map());
  const pending = reviews.filter(({ status }) => status === 'pending');
  useEffect(() => { if (page !== 'assistant') setPrompt(''); }, [page]);
  useEffect(() => { void commitMaterialCatalog().catch(() => undefined); }, []);

  const updateReview = useCallback((id: string, changes: ReviewChanges) => {
    saveWorkspace((current) => {
      const original = current.reviews.find((work) => work.id === id);
      if (!original) return current;
      const work = { ...original, ...changes };
      const reviews = current.reviews.map((entry) => entry.id === id ? work : entry);
      if (!changes.status) return { ...current, reviews };
      const reviewMetrics = current.reviewMetrics.filter(({ workId }) => workId !== id);
      if (work.status === 'pending') return { ...current, reviews, reviewMetrics };
      const previous = current.reviewMetrics.find(({ workId }) => workId === id);
      const checks = (work.criteria ?? []).map(({ result, teacherDecision }) => ({ result, teacherDecision: teacherDecision ?? null }));
      const fragments: ReviewMetric['fragments'] = { pending: 0, reviewed: 0, accepted: 0, dismissed: 0 };
      for (const { status } of work.annotations) fragments[status]++;
      reviewMetrics.push({
        workId: id, outcome: work.status, subject: work.subject ?? '', gradeLevel: gradeOf(work.className),
        recordedAt: new Date().toISOString(), teacherGrade: work.grade, checks, fragments,
        assignmentId: work.assignmentId ?? null,
        criterionLabels: (work.criteria ?? []).map(({ label }) => label),
        teacherChangedGrade: Boolean(previous?.teacherChangedGrade || (original.grade !== null && original.grade !== work.grade)),
      });
      return { ...current, reviews, reviewMetrics };
    });
    if (!('grade' in changes || 'comment' in changes || 'annotations' in changes || 'criteria' in changes)) return;
    setReviewEdits((current) => {
      if (!current.has(id)) return current;
      const next = new Map(current);
      next.delete(id);
      return next;
    });
  }, []);

  const editReview = useCallback((id: string, changes: Partial<ReviewDraft>) => {
    setReviewEdits((current) => new Map(current).set(id, { ...current.get(id), ...changes }));
  }, []);

  const navigate = useCallback((next: Page) => {
    setAction(null);
    if (next !== 'tasks') setTaskEntry((current) => current.classroom || current.draft ? { classroom: '', version: 0 } : current);
    if (next !== 'materials') setMaterialsClass((current) => current.name ? { name: '', type: '' } : current);
    if (next !== getPage()) {
      window.location.hash = `/${next}`;
      window.scrollTo(0, 0);
    }
  }, []);
  const openPending = useCallback(() => {
    const first = reviews.find(({ status }) => status === 'pending');
    if (first) setActiveReviewId(first.id);
    navigate('review');
  }, [navigate, reviews]);
  const openAction = useCallback((next: DashboardAction, itemId?: string) => {
    if (next === 'assignment') {
      setTaskEntry((current) => ({ classroom: '', version: current.version + 1 }));
      navigate('tasks');
    } else if (next === 'pending-review') openPending();
    else setAction({ name: next, ...(itemId ? { itemId } : {}) });
  }, [navigate, openPending]);
  const openSubmission = useCallback((id: string) => openAction('receive-work', id), [openAction]);
  const closeAction = useCallback(() => setAction(null), []);
  const sendPrompt = useCallback((value: string) => {
    setPrompt(value.trim());
    navigate('assistant');
  }, [navigate]);
  const openStudentReview = useCallback((id: string) => {
    setActiveReviewId(id);
    navigate('review');
  }, [navigate]);
  const openClass = useCallback((id: string) => {
    setActiveClassId(id);
    navigate('classes');
  }, [navigate]);

  const openClassTasks = useCallback((classroom: string) => {
    setTaskEntry((current) => ({ classroom, version: current.version + 1 }));
    navigate('tasks');
  }, [navigate]);
  const useMaterialInTask = useCallback((item: Material) => {
    if (!item.content) return;
    const description = item.content.sections[0]?.items.map((line, index) => (index + 1) + '. ' + line).join('\n') ?? item.description;
    const draft: TaskDraft = {
      title: item.title.slice(0, 100), className: item.className, subject: item.subject ?? '', dueDate: '',
      type: item.type === 'test' ? 'test' : 'homework', status: 'draft', description,
    };
    setTaskEntry((current) => ({ classroom: '', version: current.version + 1, draft }));
    navigate('tasks');
  }, [navigate]);
  const openClassMaterials = useCallback((classroom: string, type: DidacticType | '' = '') => {
    setMaterialsClass({ name: classroom, type });
    navigate('materials');
  }, [navigate]);

  return (
    <>
      <Shell page={page} reviewCount={pending.length} onNavigate={navigate} onAction={openAction}>
        <Suspense fallback={<LoadingView />}>
          {page === 'home'
            ? <Dashboard onNavigate={navigate} onAction={openAction} onClass={openClass} onPending={openPending} reviews={pending} />
            : page === 'review'
            ? <ReviewPage queue={reviews} activeId={activeReviewId} onWorkChange={setActiveReviewId}
                edits={reviewEdits.get(activeReviewId)} onEdit={editReview} onUpdate={updateReview} onAction={openAction}
                autoAdvance={reviewAutoAdvance} onAutoAdvance={setReviewAutoAdvance}
                showAnnotations={showAnnotations} onShowAnnotations={setShowAnnotations} />
            : page === 'materials'
            ? <MaterialsPage onUseInTask={useMaterialInTask} classroomName={materialsClass.name} initialType={materialsClass.type} />
            : page === 'tasks'
            ? <TasksPage key={taskEntry.version} initialClass={taskEntry.classroom} initialDraft={taskEntry.draft} onReceive={openSubmission} />
            : page === 'classes'
            ? <ClassPage onAction={openAction} onReview={openStudentReview} reviews={reviews}
                classId={activeClassId} onClass={openClass} onTasks={openClassTasks} onMaterials={openClassMaterials} />
            : page === 'documents'
            ? <DocumentsPage />
            : <SecondaryPage page={page} prompt={prompt} />}
        </Suspense>
      </Shell>
      {action && (
        <Suspense fallback={null}>
          {action.name === 'adapt' ? <AdaptDialog materialId={action.itemId} onClose={closeAction} />
            : <ActionDialog action={action.name} itemId={action.itemId} onClose={closeAction} onNavigate={navigate} onAction={openAction}
                onAssistantPrompt={sendPrompt} onClass={openClass} onReview={openStudentReview} />}
        </Suspense>
      )}
    </>
  );
});
