export const pages = ['home', 'materials', 'tasks', 'review', 'classes', 'documents', 'assistant', 'settings'] as const;
export type Page = (typeof pages)[number];
export type FamilyPage = 'home' | 'attendance' | 'grades' | 'tasks' | 'settings';
export type CabinetPage = Page | FamilyPage;

export type DashboardAction =
  | 'search' | 'pending-review' | 'profile' | 'lesson' | 'assignment' | 'upload'
  | 'adapt' | 'resume-lesson' | 'reminder' | 'material-seasons'
  | 'material-fractions' | 'material-climate' | 'add-class'
  | 'receive-work' | 'review-metrics' | 'add-reminder';

export type DialogAction = Exclude<DashboardAction, 'assignment' | 'pending-review' | 'adapt'>;
