import { useLayoutEffect, useRef } from 'react';
import { useLanguage } from '../i18n/LanguageContext';

let nextErrorId = 0;

const getValidationMessage = (control, translate) => {
  const { validity } = control;
  if (validity.customError) return control.validationMessage;
  if (validity.valueMissing) return translate('formValidation.required');
  if (validity.typeMismatch) {
    return control.type === 'email'
      ? translate('formValidation.email')
      : translate('formValidation.url');
  }
  if (validity.patternMismatch) return translate('formValidation.pattern');
  if (validity.tooShort) return translate('formValidation.tooShort');
  if (validity.tooLong) return translate('formValidation.tooLong');
  if (validity.rangeUnderflow) return translate('formValidation.rangeUnderflow');
  if (validity.rangeOverflow) return translate('formValidation.rangeOverflow');
  if (validity.stepMismatch || validity.badInput) return translate('formValidation.invalidValue');
  return '';
};

const FormValidation = () => {
  const { t } = useLanguage();
  const translateRef = useRef(t);
  translateRef.current = t;

  useLayoutEffect(() => {
    const installedForms = new Map();
    const errorNodes = new WeakMap();
    const previousAriaInvalid = new WeakMap();

    const getMessage = (control) => {
      return getValidationMessage(control, translateRef.current);
    };

    const showError = (control) => {
      const message = getMessage(control);
      if (!message) return;

      let error = errorNodes.get(control);
      if (!error) {
        error = document.createElement('div');
        error.id = `form-field-error-${++nextErrorId}`;
        error.className = 'form-field-validation-error';
        error.setAttribute('role', 'alert');
        error.style.color = '#dc2626';
        error.style.display = 'block';
        error.style.fontSize = '0.75rem';
        error.style.lineHeight = '1.25rem';
        error.style.marginTop = '0.25rem';
        error.style.width = '100%';
        error.style.flexBasis = '100%';

        previousAriaInvalid.set(control, control.getAttribute('aria-invalid'));
        const describedBy = (control.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
        control.setAttribute('aria-describedby', [...describedBy, error.id].join(' '));
        errorNodes.set(control, error);
        control.insertAdjacentElement('afterend', error);
      }

      error.textContent = message;
      control.setAttribute('aria-invalid', 'true');
    };

    const clearError = (control) => {
      const error = errorNodes.get(control);
      if (!error) return;

      error.remove();
      errorNodes.delete(control);

      const describedBy = (control.getAttribute('aria-describedby') || '')
        .split(/\s+/)
        .filter((id) => id && id !== error.id);
      if (describedBy.length) {
        control.setAttribute('aria-describedby', describedBy.join(' '));
      } else {
        control.removeAttribute('aria-describedby');
      }

      const originalAriaInvalid = previousAriaInvalid.get(control);
      if (originalAriaInvalid === null) {
        control.removeAttribute('aria-invalid');
      } else if (originalAriaInvalid !== undefined) {
        control.setAttribute('aria-invalid', originalAriaInvalid);
      }
      previousAriaInvalid.delete(control);
    };

    const installForm = (form) => {
      if (installedForms.has(form)) return;
      form.noValidate = true;

      const handleSubmit = (event) => {
        if (event.submitter?.formNoValidate) return;

        const controls = Array.from(form.elements).filter((control) => control.willValidate);
        const invalidControls = controls.filter((control) => !control.validity.valid);

        controls
          .filter((control) => control.validity.valid)
          .forEach(clearError);

        if (!invalidControls.length) return;

        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        form.dataset.validationAttempted = 'true';
        invalidControls.forEach(showError);
        invalidControls[0].focus();
      };

      const handleFieldChange = (event) => {
        const control = event.target;
        if (!control.willValidate || !errorNodes.has(control)) return;
        if (control.validity.valid) {
          clearError(control);
        } else {
          showError(control);
        }
      };

      form.addEventListener('submit', handleSubmit, true);
      form.addEventListener('input', handleFieldChange, true);
      form.addEventListener('change', handleFieldChange, true);
      installedForms.set(form, { handleSubmit, handleFieldChange });
    };

    const uninstallForm = (form) => {
      const handlers = installedForms.get(form);
      if (!handlers) return;

      form.removeEventListener('submit', handlers.handleSubmit, true);
      form.removeEventListener('input', handlers.handleFieldChange, true);
      form.removeEventListener('change', handlers.handleFieldChange, true);
      Array.from(form.elements).forEach(clearError);
      installedForms.delete(form);
    };

    const installFormsWithin = (node) => {
      if (!(node instanceof Element)) return;
      if (node.matches('form')) installForm(node);
      node.querySelectorAll('form').forEach(installForm);
    };

    document.querySelectorAll('form').forEach(installForm);
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        mutation.addedNodes.forEach(installFormsWithin);
        mutation.removedNodes.forEach((node) => {
          if (!(node instanceof Element)) return;
          if (node.matches('form') && !node.isConnected) uninstallForm(node);
          node.querySelectorAll('form').forEach((form) => {
            if (!form.isConnected) uninstallForm(form);
          });
        });
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      installedForms.forEach((_, form) => uninstallForm(form));
    };
  }, []);

  useLayoutEffect(() => {
    document.querySelectorAll('[aria-invalid="true"]').forEach((control) => {
      if (!control.validity || control.validity.valid) return;
      const errorId = (control.getAttribute('aria-describedby') || '')
        .split(/\s+/)
        .find((id) => document.getElementById(id)?.classList.contains('form-field-validation-error'));
      const error = errorId && document.getElementById(errorId);
      if (error) error.textContent = getValidationMessage(control, t);
    });
  }, [t]);

  return null;
};

export default FormValidation;
