import { useLanguage } from '../i18n/LanguageContext';

export default function StatusBadge({ status }) {
  const { t } = useLanguage();
  const normalized = (status || '').toLowerCase();
  const translatedStatus = t(`status_${normalized}`);
  return <span className={`badge badge-${normalized}`}>{translatedStatus === `status_${normalized}` ? status?.replace(/_/g, ' ') : translatedStatus}</span>;
}