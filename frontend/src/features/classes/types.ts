export interface ClassStudent {
  id: string;
  classId: string;
  firstName: string;
  lastName: string;
  progress: number;
  pending: number;
  completed: number;
  lastActivity: string | null;
  joinedAt: number;
  archived: boolean;
  photoIndex?: number;
  reviewId?: string;
}

export interface ClassAssignment {
  id: string;
  classId: string;
  title: string;
  subject: string;
  dueDate: string;
  description: string;
  isNew: boolean;
}

export type StudentFilter = 'active' | 'review' | 'inactive' | 'archived';
export type StudentSort = 'name' | 'progress' | 'activity';
export type StudentName = Pick<ClassStudent, 'firstName' | 'lastName'>;
export type StudentDetails = StudentName;
