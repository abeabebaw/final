# Amharic Language Support for CRPRS

## Overview
The CRPRS system now supports both English and Amharic languages without any changes to the existing logic. The internationalization (i18n) is implemented using React Context API.

## Files Created
1. `src/i18n/translations.js` - Contains all translations for English and Amharic
2. `src/i18n/LanguageContext.jsx` - React Context for language management
3. `src/components/LanguageSwitcher.jsx` - UI component to switch languages
4. `src/main.jsx` - Updated to wrap app with LanguageProvider

## How to Use in Your Components

### Method 1: Using the useLanguage Hook (Recommended)

```jsx
import { useLanguage } from '../i18n/LanguageContext';

function MyComponent() {
  const { t, language, toggleLanguage } = useLanguage();
  
  return (
    <div>
      <h1>{t('welcome')}</h1>
      <p>{t('systemTitle')}</p>
      <button onClick={toggleLanguage}>
        Switch Language
      </button>
    </div>
  );
}
```

### Method 2: Add Language Switcher to Navigation

```jsx
import LanguageSwitcher from '../components/LanguageSwitcher';

function Navigation() {
  return (
    <nav>
      <LanguageSwitcher />
    </nav>
  );
}
```

### Method 3: Check Current Language

```jsx
const { isAmharic, isEnglish, language } = useLanguage();

if (isAmharic) {
  // Show Amharic-specific content
}
```

## Available Translation Keys

### Common
- welcome, login, logout, username, password
- submit, cancel, save, edit, delete, view
- search, filter, export, print, close
- yes, no, loading, noData
- error, success, warning, info

### Navigation
- dashboard, applications, documents, parcels
- transactions, users, settings, reports

### Application Status
- pending, approved, rejected, inProgress, completed

### User Roles
- admin, fdo, do, ro, sro, go, sgo

### Form Labels
- fullName, email, phoneNumber, address
- region, woreda, kebele
- applicationNumber, applicantName, applicationType
- applicationDate, status

### Actions
- newApplication, viewApplication, editApplication
- deleteApplication, approveApplication, rejectApplication

### Messages
- loginSuccess, loginFailed, logoutSuccess
- saveSuccess, saveFailed, deleteSuccess, deleteFailed

### Titles
- systemTitle, loginTitle, dashboardTitle

## Adding New Translations

Edit `src/i18n/translations.js`:

```javascript
export const translations = {
  en: {
    myNewKey: "My New Text",
    anotherKey: "Another Text"
  },
  am: {
    myNewKey: "የእኔ አዲስ ጽሁፍ",
    anotherKey: "ሌላ ጽሁፍ"
  }
};
```

Then use it:
```jsx
const { t } = useLanguage();
<p>{t('myNewKey')}</p>
```

## Example: Update Login Page

```jsx
import { useLanguage } from '../i18n/LanguageContext';
import LanguageSwitcher from '../components/LanguageSwitcher';

export default function Login() {
  const { t } = useLanguage();
  
  return (
    <div>
      {/* Add language switcher */}
      <div className="absolute top-4 right-4">
        <LanguageSwitcher />
      </div>
      
      <h1>{t('loginTitle')}</h1>
      
      <form>
        <label>{t('username')}</label>
        <input type="text" placeholder={t('username')} />
        
        <label>{t('password')}</label>
        <input type="password" placeholder={t('password')} />
        
        <button>{t('login')}</button>
      </form>
    </div>
  );
}
```

## Example: Update Application List

```jsx
import { useLanguage } from '../i18n/LanguageContext';

export default function ApplicationList() {
  const { t } = useLanguage();
  
  return (
    <div>
      <h1>{t('applications')}</h1>
      <button>{t('newApplication')}</button>
      
      <table>
        <thead>
          <tr>
            <th>{t('applicationNumber')}</th>
            <th>{t('applicantName')}</th>
            <th>{t('status')}</th>
          </tr>
        </thead>
      </table>
    </div>
  );
}
```

## Features
- ✅ No logic changes required
- ✅ Automatic language persistence in localStorage
- ✅ Easy language toggle
- ✅ Accessible (sets HTML lang attribute)
- ✅ Lightweight (no external dependencies beyond React)
- ✅ Extensible (easy to add more translations)

## Notes
- Language preference is saved in browser's localStorage
- Default language is English
- The system automatically sets the HTML lang attribute for accessibility
- Amharic text is properly rendered using Unicode
- No impact on existing functionality

## Current Application Coverage

The language provider wraps the full application. The language switcher is available on the sign-in page, staff navigation, and public portal pages. Shared navigation, login, application status badges, the public portal/status pages, the application list, and the analytics dashboard have English and Amharic text.

When adding interface text to another page, add matching keys to both language maps in `translations.js` and use `const { t } = useLanguage()` in the component. Keep status values and other data codes unchanged; translate only their displayed labels.
