import React from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import { Settings } from 'lucide-react';

const LanguageSwitcher = ({ className = '' }) => {
  const { language, setLanguage, t } = useLanguage();

  return (
    <div className="group relative inline-block">
      <button
        type="button"
        aria-label={t('settings')}
        className={`flex h-10 w-10 items-center justify-center rounded-lg bg-white border border-slate-300 hover:bg-slate-50 transition-colors ${className}`}
        title={t('settings')}
      >
        <Settings className="h-5 w-5 text-slate-700" aria-hidden="true" />
      </button>
      <div className="invisible absolute right-0 top-full z-50 pt-2 opacity-0 transition-opacity group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100">
        <div className="min-w-24 rounded-lg border border-slate-200 bg-white p-1 shadow-lg" aria-label={t('settings')}>
          <button
            type="button"
            onClick={() => setLanguage('am')}
            aria-label={t('switchToAmharic')}
            aria-pressed={language === 'am'}
            className="block w-full rounded-md px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-100 focus:bg-slate-100 focus:outline-none"
          >
            ኣማ
          </button>
          <button
            type="button"
            onClick={() => setLanguage('en')}
            aria-label={t('switchToEnglish')}
            aria-pressed={language === 'en'}
            className="block w-full rounded-md px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-100 focus:bg-slate-100 focus:outline-none"
          >
            EN
          </button>
        </div>
      </div>
    </div>
  );
};

export default LanguageSwitcher;
