import type { MaterialCatalog } from '../materials/types';
import type { TaskAssignment } from '../tasks/types';
import type { ReviewMetric, ReviewWork } from '../review/types';
import type { Grade, Submission } from '../cabinets/types';
import type { SchoolDocument } from '../documents/types';
import type { ClassStudent } from '../classes/types';

export interface Plan {
  id: string;
  kind: 'lesson' | 'assignment' | 'reminder';
  title: string;
  description: string;
  className: string;
  subject?: string;
  done: boolean;
  remindAt?: string;
}

export interface Classroom {
  id: string;
  name: string;
  note: string;
}

export interface Preferences {
  name: string;
  assistantHistory: boolean;
  subjects: string[];
}

export interface Workspace {
  plans: Plan[];
  assignments: TaskAssignment[];
  classes: Classroom[];
  students: ClassStudent[];
  materialCatalog: MaterialCatalog;
  preferences: Preferences;
  assistantPrompt: string;
  reviews: ReviewWork[];
  journalGrades: Grade[];
  submissions: Submission[];
  reviewMetrics: ReviewMetric[];
  documents: SchoolDocument[];
}
