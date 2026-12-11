import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import Icon from '../../components/ui/Icon';
import Button from '../../components/ui/Button';
import { AccountDetails } from '../../components/account/AccountDetails';
import { VerifyEmailCode } from '../../components/account/VerifyEmailCode';
import { signOut } from '../../api/auth';
import { showToast } from '../../store/toasts';
import { useAuth } from '../../api/hooks';

export const AccountSection = () => {
  const { t } = useTranslation(['settings', 'common']);
  const navigate = useNavigate();
  const { user } = useAuth();

  const handleSignOut = async () => {
    await signOut();
    showToast({ title: t('signOut.toastTitle'), description: t('signOut.toastDescription'), icon: 'logout' });
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="surf flex flex-wrap items-center gap-4 p-5 rounded-2xl">
        {user ? (
          <>
            <span className="flex items-center justify-center flex-none w-12 h-12 rounded-full bg-acc text-accink text-title-l font-semibold">
              {user.displayName.charAt(0).toUpperCase() || 'U'}
            </span>
            <span className="flex flex-col grow basis-40 min-w-0">
              <span className="text-title-l text-t1 truncate">{user.displayName || t('account.signedIn')}</span>
              <span className="text-body-s text-t3 truncate">{user.email}</span>
            </span>
            <Button variant="out" icon="logout" onClick={handleSignOut}>
              {t('signOut.confirm')}
            </Button>
          </>
        ) : (
          <>
            <span className="flex items-center justify-center flex-none w-12 h-12 rounded-full bg-s4 text-t2">
              <Icon name="user" size={22} />
            </span>
            <span className="flex flex-col grow basis-40 min-w-0">
              <span className="text-title-l text-t1">{t('account.guestTitle')}</span>
              <span className="text-body-s text-t3">{t('account.guestDescription')}</span>
            </span>
            <span className="flex flex-wrap gap-2">
              <Button variant="acc" onClick={() => navigate('/signin', { state: { mode: 'signup' } })}>
                {t('account.createAccount')}
              </Button>
              <Button variant="out" onClick={() => navigate('/signin', { state: { mode: 'signin' } })}>
                {t('account.signIn')}
              </Button>
            </span>
          </>
        )}
      </div>
      {user?.emailVerified === false && (
        <div className="surf flex flex-col gap-4 p-5 rounded-2xl">
          <span className="flex flex-col min-w-0 gap-0.5">
            <span className="text-body-m text-t1 font-medium">{t('account.emailNotVerified')}</span>
            <span className="text-body-s text-t3">
              {t('account.emailNotVerifiedDescription', { email: user.email })}
            </span>
          </span>
          <VerifyEmailCode email={user.email} />
        </div>
      )}
      {user && <AccountDetails key={user.id} user={user} />}
    </div>
  );
};
