import { assignmentStatuses, type AssignmentStatus } from '../schoolData';
import styles from './StudentAssignmentsPage.module.css';

export function AssignmentBadge({ status }: { status: AssignmentStatus }) {
  return <span className={styles.assignment__badge} data-status={status}>{assignmentStatuses[status]}</span>;
}

