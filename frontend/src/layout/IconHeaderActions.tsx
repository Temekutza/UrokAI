import { memo, useEffect, useState } from 'react';
import { demoTeacher } from '../app/demoAccounts';
import { accountPhoto } from '../shared/accountProfile';
import { AccountDialog } from './AccountDialog';
import styles from './IconHeaderActions.module.css';

export const IconHeaderActions = memo(function IconHeaderActions({
  accountId, accountName, profileRequest = 0,
}: {
  accountId: string;
  accountName: string;
  profileRequest?: number;
}) {
  const initials = accountName.trim().split(/\s+/u).slice(0, 2).map((word) => word[0]).join('').toLocaleUpperCase('ru');
  const [open, setOpen] = useState(false);
  const [photo, setPhoto] = useState(() => accountPhoto(accountId));
  useEffect(() => { setPhoto(accountPhoto(accountId)); }, [accountId]);
  useEffect(() => { if (profileRequest > 0) setOpen(true); }, [profileRequest]);

  return (
    <div className={styles.account}>
      <button className={styles.account__profile} type="button" aria-label={'Профиль · ' + accountName} onClick={() => setOpen(true)}>
        {photo ? <img src={photo} alt="" /> : initials || demoTeacher.name[0]}
      </button>
      {open && <AccountDialog accountId={accountId} name={accountName} onClose={() => setOpen(false)} onPhoto={setPhoto} />}
    </div>
  );
});
