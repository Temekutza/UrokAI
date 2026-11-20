import { memo } from 'react';
import type { ClassStudent } from './types';
import styles from './ClassPage.module.css';

export const StudentAvatar = memo(function StudentAvatar({ firstName, lastName, photoIndex }: Pick<ClassStudent, 'firstName' | 'lastName' | 'photoIndex'>) {
  const photo = photoIndex !== undefined ? {
    backgroundImage: `url("${import.meta.env.BASE_URL}images/student-portraits.jpg")`,
    backgroundPosition: `${(photoIndex % 3) * 50}% ${Math.floor(photoIndex / 3) * 50}%`,
  } : undefined;
  return <span className={styles.avatar} style={photo} data-photo={!!photo || undefined} aria-hidden="true">
    {photo ? null : `${firstName.charAt(0)}${lastName.charAt(0)}`.toLocaleUpperCase('ru')}
  </span>;
});
