import React from 'react';
import Icon from './Icon';
import Button from './Button';
import { useTranslation } from 'react-i18next';

interface LoadMoreProps {
  loading: boolean;
  /** Why the last attempt failed; the button then offers a retry instead. */
  error?: string | null;
  onClick: () => void;
}

/** The button under a paged list: fetches the next page, or offers a retry when that failed. */
const LoadMore = ({ loading, error, onClick }: LoadMoreProps) => {
  const { t } = useTranslation('common');
  return (
    <div className="flex justify-center pt-3">
      <Button variant="out" size="sm" type="button" disabled={loading} onClick={onClick}>
        {loading && <Icon name="loader" size={14} className="animate-spin" />}
        <span>{error ? t('actions.loadMoreRetry') : loading ? t('status.loading') : t('actions.loadMore')}</span>
      </Button>
    </div>
  );
};

export default LoadMore;
