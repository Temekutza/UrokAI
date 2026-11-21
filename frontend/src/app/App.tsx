import { lazy, memo, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Dashboard } from '../features/dashboard/Dashboard';
import { type HomeAction, type HomeContentTool, type HomeToolCard } from '../features/dashboard/homeAssistant';
import { taskDraftFrom } from '../features/dashboard/exportWork';
import { createMaterialFromFile, storeGeneratedMaterial, withMaterialContent } from '../features/materials/catalog';
import type { Material, MaterialType } from '../features/materials/types';
import { commitMaterialCatalog } from '../features/materials/catalogStorage';
import { createId } from '../shared/createId';
import { loadImportedMaterials } from '../features/materials/importedCatalog';
import type { TaskDraft } from '../features/tasks/types';
import { defaultClassId } from '../features/classes/mockStudents';
import { endSession, listAssignments, listJournalGrades, listStoredSubmissions, readSessionAccount, requestSlideDeck, saveStoredSubmission } from '../shared/backend';
import { currentEngine } from '../shared/engine';
import { submissionAttempt, workFromSubmission } from '../features/review/storedWork';
import { gradeOf } from '../features/sections/school';
import { saveWorkspace, useWorkspace } from '../features/sections/workspaceStore';
import type { ReviewChanges, ReviewDraft, ReviewMetric } from '../features/review/types';
import { Shell } from '../layout/Shell';
import { getRoute, routeFor, routeHash } from './getPage';
import { LoginScreen } from './LoginScreen';
import { defaultDemoStudent, demoStudentAccounts, demoTeacher, sessionValue, type UserRole } from './demoAccounts';
import { gradeFromStored, teacherMayReview, withJournalGrade } from '../features/cabinets/schoolData';
import { LoadingView } from './LoadingView';
import type { CabinetPage, DashboardAction, DialogAction, Page } from './navigation';
import { useRoute } from './usePage';
import { useVisualViewport } from '../shared/useVisualViewport';

const FamilyCabinet = lazy(async () => ({ default: (await import('../features/cabinets/FamilyCabinet')).FamilyCabinet }));
const ReviewPage = lazy(async () => ({ default: (await import('../features/review/ReviewPage')).ReviewPage }));
const MaterialsPage = lazy(async () => ({ default: (await import('../features/materials/MaterialsPage')).MaterialsPage }));
const TasksPage = lazy(async () => ({ default: (await import('../features/tasks/TasksPage')).TasksPage }));
const ClassPage = lazy(async () => ({ default: (await import('../features/classes/ClassPage')).ClassPage }));
const DocumentsPage = lazy(async () => ({ default: (await import('../features/documents/DocumentsPage')).DocumentsPage }));
const SecondaryPage = lazy(async () => ({ default: (await import('../features/sections/SecondaryPage')).SecondaryPage }));
const ActionDialog = lazy(async () => ({ default: (await import('../features/sections/ActionDialog')).ActionDialog }));
const AdaptDialog = lazy(async () => ({ default: (await import('../features/materials/AdaptDialog')).AdaptDialog }));

export const App = memo(function App() {
  useVisualViewport();
  const route = useRoute();
  const { role } = route;
  const page = role === 'teacher' ? route.page : 'home';
  const sessionAccount = readSessionAccount();
  const studentAccount = (sessionAccount?.role === 'student'
    ? demoStudentAccounts.find(({ id }) => id === sessionAccount.id)
    : undefined) ?? defaultDemoStudent;
  const account = role === 'teacher' ? demoTeacher : studentAccount;
  const [action, setAction] = useState<{ name: DialogAction | 'adapt'; itemId?: string; seed?: { title: string; description: string } } | null>(null);
  const [signedOut, setSignedOut] = useState(() => !readSessionAccount());
  const [reviewStudent, setReviewStudent] = useState('');
  const [prompt, setPrompt] = useState('');
  const [activeClassId, setActiveClassId] = useState(defaultClassId);
  const workspace = useWorkspace();
  const savedWorks = useRef(new Set<string>());
  const reviews = workspace.reviews.filter(teacherMayReview);
  const [taskEntry, setTaskEntry] = useState<{ classroom: string; version: number; draft?: TaskDraft }>({ classroom: '', version: 0 });
  const [materialsClass, setMaterialsClass] = useState<{ name: string; type: MaterialType | '' }>({ name: '', type: '' });
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [activeReviewId, setActiveReviewId] = useState('');
  const [reviewAutoAdvance, setReviewAutoAdvance] = useState(true);
  const [reviewEdits, setReviewEdits] = useState<ReadonlyMap<string, Partial<ReviewDraft>>>(() => new Map());
  const pending = reviews.filter(({ status }) => status === 'pending');
  useEffect(() => { if (role === 'teacher' && page !== 'assistant') setPrompt(''); }, [page, role]);
  useEffect(() => {
    sessionValue('urokai.demo.page.' + role, route.page);
    const canonical = routeHash(role, route.page);
    if (window.location.hash && window.location.hash !== canonical) window.history.replaceState(window.history.state, '', canonical);
  }, [role, route.page]);
  useEffect(() => { if (role !== 'teacher') setAction(null); }, [role]);
  useEffect(() => { void commitMaterialCatalog().then(() => loadImportedMaterials()).catch(() => undefined); }, []);
  useEffect(() => {
    if (signedOut) return;
    let active = true;
    listStoredSubmissions()
      .then((items) => {
        if (!active) return;
        const loaded = items.map(workFromSubmission);
        const attempts = loaded.flatMap((work) => {
          const attempt = submissionAttempt(work);
          return attempt ? [attempt] : [];
        });
        saveWorkspace((current) => {
          const known = new Set(loaded.map(({ id }) => id));
          const fresh = current.reviews.filter(({ id }) => id.startsWith('srv-') && !known.has(id));
          const attemptIds = new Set(attempts.map(({ id }) => id));
          return {
            ...current,
            reviews: [...fresh, ...loaded],
            submissions: [...attempts, ...current.submissions.filter(({ id }) => !attemptIds.has(id))],
          };
        });
        setActiveReviewId((current) => current || loaded[0]?.id || '');
      })
      .catch(() => undefined);
    listAssignments()
      .then((items) => {
        if (!active) return;
        saveWorkspace((current) => ({ ...current, assignments: items as typeof current.assignments }));
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [signedOut]);
  useEffect(() => {
    if (signedOut) return;
    let active = true;
    listJournalGrades()
      .then((items) => {
        if (!active) return;
        const loaded = items.flatMap((item) => {
          const record = gradeFromStored(item);
          return record ? [record] : [];
        });
        saveWorkspace((current) => ({ ...current, journalGrades: loaded }));
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [signedOut]);

  const updateReview = useCallback((id: string, changes: ReviewChanges) => {
    saveWorkspace((current) => {
      const original = current.reviews.find((work) => work.id === id);
      if (!original || !teacherMayReview(original)) return current;
      const work = { ...original, ...changes };
      const reviews = current.reviews.map((entry) => entry.id === id ? work : entry);
      const journalGrades = changes.status ? withJournalGrade(current.journalGrades, work) : current.journalGrades;
      if (!changes.status) return { ...current, reviews };
      const reviewMetrics = current.reviewMetrics.filter(({ workId }) => workId !== id);
      if (work.status === 'pending') return { ...current, reviews, reviewMetrics, journalGrades };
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
      return { ...current, reviews, reviewMetrics, journalGrades };
    });
    if (id.startsWith('srv-')) {
      void saveStoredSubmission(id, { ...changes, teacherId: demoTeacher.id }).catch(() => undefined);
    }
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
    const hash = routeHash('teacher', next);
    if (window.location.hash !== hash) {
      window.location.hash = hash;
      window.scrollTo(0, 0);
    }
  }, []);
  const navigateCabinet = useCallback((next: CabinetPage) => {
    const currentRole = getRoute().role;
    const target = routeFor(currentRole, next);
    if (target.role === 'teacher') { navigate(target.page); return; }
    const hash = routeHash(target.role, target.page);
    if (window.location.hash !== hash) {
      window.location.hash = hash;
      window.scrollTo(0, 0);
    }
  }, [navigate]);
  const switchRole = useCallback((next: UserRole) => {
    const current = getRoute();
    if (next === current.role) return;
    sessionValue('urokai.demo.page.' + current.role, current.page);
    const target = routeFor(next, sessionValue('urokai.demo.page.' + next) ?? 'home');
    setAction(null);
    window.location.hash = routeHash(target.role, target.page);
    window.scrollTo(0, 0);
  }, []);
  useEffect(() => {
    const session = readSessionAccount();
    if (!session || getRoute().role === session.role) return;
    switchRole(session.role);
  }, [switchRole]);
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
  const logout = useCallback(() => {
    void endSession();
    sessionValue('urokai.demo.signedOut', 'true');
    setAction(null);
    setSignedOut(true);
  }, []);
  const login = useCallback(() => {
    sessionValue('urokai.demo.signedOut', 'false');
    setSignedOut(false);
  }, []);
  const sendPrompt = useCallback((value: string) => {
    setPrompt(value.trim());
    navigate('assistant');
  }, [navigate]);
  const openStudentReview = useCallback((id: string) => {
    setActiveReviewId(id);
    setReviewStudent('');
    navigate('review');
  }, [navigate]);
  const openStudentWorks = useCallback((studentName: string) => {
    const own = reviews.filter((work) => work.student === studentName);
    const first = own.find((work) => work.status === 'pending') ?? own[0];
    if (first) setActiveReviewId(first.id);
    setReviewStudent(studentName);
    navigate('review');
  }, [navigate, reviews]);
  const openClass = useCallback((id: string) => {
    setActiveClassId(id);
    navigate('classes');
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
  const rememberWork = useCallback(async (card: HomeToolCard) => {
    const key = [card.tool, card.title, ...card.items].join('\n');
    if (savedWorks.current.has(key)) return;
    savedWorks.current.add(key);
    try {
      const className = workspace.classes.find(({ id }) => id === activeClassId)?.name ?? '';
      if (card.tool === 'presentation') {
        const slides = card.slides.length ? card.slides : card.items.map((title) => ({ title, body: '' }));
        let file: File | undefined;
        if (slides.length) {
          try {
            const built = await requestSlideDeck(card.title, currentEngine(), slides, card.draw === true);
            const blob = await fetch(built.url).then((response) => response.blob());
            URL.revokeObjectURL(built.url);
            file = new File([blob], built.name, { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
          } catch {
            file = undefined;
          }
        }
        const base = file ? createMaterialFromFile(file, Date.now(), null) : {
          id: createId(), title: card.title, description: card.items[0] ?? '', folderId: null, className,
          type: 'presentation' as const, format: 'presentation' as const, modifiedAt: Date.now(), bytes: 0,
        };
        await storeGeneratedMaterial({
          ...base,
          title: card.title.slice(0, 180),
          description: card.items[0] ?? '',
          className,
          type: 'presentation',
        });
        return;
      }
      const sections = card.sections.length ? card.sections : [{ title: card.title, items: card.items }];
      const kind: Exclude<HomeContentTool, 'presentation'> = card.tool;
      const base: Material = {
        id: createId(), title: card.title, description: card.items[0] ?? '', folderId: null, className,
        type: kind, format: kind === 'test' ? 'test' : 'document', modifiedAt: Date.now(), bytes: 0,
      };
      await storeGeneratedMaterial(withMaterialContent(base, { title: card.title, sections }));
    } catch (error) {
      savedWorks.current.delete(key);
      throw error;
    }
  }, [activeClassId, workspace.classes]);
  const attachHomeCard = useCallback(async (card: HomeToolCard) => {
    await rememberWork(card);
  }, [rememberWork]);
  const assignHomeCard = useCallback((card: HomeToolCard) => {
    const className = workspace.classes.find(({ id }) => id === activeClassId)?.name ?? '';
    setTaskEntry((current) => ({ classroom: '', version: current.version + 1, draft: taskDraftFrom(card, className) }));
    navigate('tasks');
  }, [activeClassId, navigate, workspace.classes]);
  const openLibrary = useCallback((tool: HomeContentTool) => {
    setMaterialsClass({ name: '', type: tool });
    navigate('materials');
  }, [navigate]);
  const runHomeTool = useCallback((tool: HomeAction, result: { title: string; items: string[] }) => {
    if (tool === 'lesson' || tool === 'worksheet' || tool === 'presentation' || tool === 'test') {
      const card: HomeToolCard = { tool, title: result.title, items: result.items, sections: [], slides: [], provider: '' };
      void rememberWork(card);
    }
    if (tool === 'lesson') {
      setAction({
        name: 'lesson',
        seed: {
          title: result.title.slice(0, 100),
          description: result.items.map((line, index) => `${index + 1}. ${line}`).join('\n').slice(0, 4000),
        },
      });
    }
    else if (tool === 'upload') openAction('upload');
    else if (tool === 'review') navigate('review');
    else if (tool === 'classes') navigate('classes');
    else if (tool === 'materials' || tool === 'presentation') {
      setMaterialsClass({ name: '', type: '' });
      navigate('materials');
    } else if (tool === 'worksheet') {
      setMaterialsClass({ name: '', type: 'worksheet' });
      navigate('materials');
    } else if (tool === 'test') {
      const draft: TaskDraft = {
        title: result.title.slice(0, 100), className: '', subject: '', dueDate: '',
        type: 'test', status: 'draft', description: result.items.map((line, index) => `${index + 1}. ${line}`).join('\n'),
      };
      setTaskEntry((current) => ({ classroom: '', version: current.version + 1, draft }));
      navigate('tasks');
    }
  }, [navigate, openAction, rememberWork]);

  if (signedOut) {
    return <LoginScreen onSuccess={(account) => { switchRole(account.role); login(); }} />;
  }

  return (
    <>
      <Shell page={route.page} role={role} accountId={account.id} accountName={account.name}
        reviewCount={pending.length} onNavigate={navigateCabinet} onLogout={logout}>
        <Suspense fallback={<LoadingView />}>
          {route.role !== 'teacher' && account.role !== 'teacher'
            ? <FamilyCabinet key={account.id} user={studentAccount} />
            : page === 'home'
            ? <Dashboard onTool={runHomeTool} onAttach={attachHomeCard} onOpenMaterials={openLibrary} onAssign={assignHomeCard} />
            : page === 'review'
            ? <ReviewPage queue={reviews} activeId={activeReviewId} focusStudent={reviewStudent} onWorkChange={setActiveReviewId}
                edits={reviewEdits.get(activeReviewId)} onEdit={editReview} onUpdate={updateReview} onAction={openAction}
                autoAdvance={reviewAutoAdvance} onAutoAdvance={setReviewAutoAdvance}
                showAnnotations={showAnnotations} onShowAnnotations={setShowAnnotations} />
            : page === 'materials'
            ? <MaterialsPage onUseInTask={useMaterialInTask} classroomName={materialsClass.name} initialType={materialsClass.type} />
            : page === 'tasks'
            ? <TasksPage key={taskEntry.version} initialClass={taskEntry.classroom} initialDraft={taskEntry.draft} onReceive={openSubmission} />
            : page === 'classes'
            ? <ClassPage onReview={openStudentReview} onReviewStudent={openStudentWorks} reviews={reviews}
                classId={activeClassId} onClass={openClass} />
            : page === 'documents'
            ? <DocumentsPage />
            : <SecondaryPage prompt={prompt} />}
        </Suspense>
      </Shell>
      {role === 'teacher' && action && (
        <Suspense fallback={null}>
          {action.name === 'adapt' ? <AdaptDialog materialId={action.itemId} onClose={closeAction} />
            : <ActionDialog action={action.name} itemId={action.itemId} seed={action.seed} onClose={closeAction} onNavigate={navigate} onAction={openAction}
                onAssistantPrompt={sendPrompt} onClass={openClass} onReview={openStudentReview} />}
        </Suspense>
      )}
    </>
  );
});
