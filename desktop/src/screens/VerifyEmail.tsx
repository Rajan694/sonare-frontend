import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Button from '../components/ui/Button';
import { verifyEmail } from '../api/auth';
import { errorText } from '../i18n';

type Status = 'checking' | 'verified' | 'failed';

/** Opened from the emailed verification link: /verify-email?token=… */
const VerifyEmail = () => {
  const navigate = useNavigate();
  const token = useSearchParams()[0].get('token') ?? '';
  const { t } = useTranslation('auth');
  const [status, setStatus] = useState<Status>(token ? 'checking' : 'failed');
  const [error, setError] = useState(t('verifyEmail.incompleteLink'));
  // The token works once; StrictMode runs effects twice in development.
  const sent = useRef(false);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    verifyEmail(token)
      .then(() => setStatus('verified'))
      .catch((err) => {
        setError(errorText(err, t('verifyEmail.failedTitle')));
        setStatus('failed');
      });
  }, [token, t]);

  return (
    <div className="flex items-center justify-center h-full p-8">
      <div className="surf flex flex-col gap-4 p-8 w-full max-w-[400px]">
        <h1 className="text-h1 text-t1">{t('verifyEmail.title')}</h1>
        {status === 'checking' && <span className="text-body-m text-t2">{t('verifyEmail.checking')}</span>}
        {status === 'verified' && (
          <span className="text-body-m text-t2" role="status">
            {t('verifyEmail.verifiedTitle')}
          </span>
        )}
        {status === 'failed' && (
          <span className="text-body-m text-red" role="alert">
            {error}
          </span>
        )}
        <Button variant="acc" onClick={() => navigate('/home', { replace: true })}>
          {t('verifyEmail.goToSonare')}
        </Button>
      </div>
    </div>
  );
};
export default VerifyEmail;
