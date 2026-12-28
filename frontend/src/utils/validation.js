// Client-side validation mirrors the backend DTO rules so users get instant feedback.
// The server still validates everything (the browser can be bypassed).
import { ALLOWED_UPLOAD_TYPES, MAX_UPLOAD_MB } from './constants';
import { todayIso } from './format';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const PASSWORD_RE = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;

export function validateEmail(value) {
  if (!value?.trim()) return 'Enter your email address';
  if (!EMAIL_RE.test(value.trim())) return 'Enter an email address like name@example.com';
  return null;
}

export function validatePassword(value) {
  if (!value) return 'Enter a password';
  if (value.length < 8) return 'Use at least 8 characters';
  if (!PASSWORD_RE.test(value)) return 'Include at least one letter and one digit';
  return null;
}

export function validateIndicator(type, value) {
  const v = (value || '').trim();
  if (!v) return 'Enter a value or remove this row';
  switch (type) {
    case 'PHONE': {
      const digits = v.replace(/[\s\-().+]/g, '');
      if (!/^\d+$/.test(digits)) return 'Phone numbers may only contain digits, spaces, dashes and +';
      if (digits.length < 8 || digits.length > 15) return 'Phone number must have 8 to 15 digits';
      return null;
    }
    case 'BANK_ACCOUNT': {
      const compact = v.replace(/[\s-]/g, '').toUpperCase();
      if (!/^[A-Z0-9]{6,34}$/.test(compact)) return 'Use 6 to 34 letters and digits';
      if (/^PK\d{2}/.test(compact) && compact.length !== 24) return 'A Pakistani IBAN is PK followed by 22 characters';
      return null;
    }
    case 'WALLET': {
      const compact = v.replace(/[\s\-().+]/g, '');
      return /^[A-Za-z0-9]{6,34}$/.test(compact) ? null : 'Enter the wallet phone number or ID';
    }
    case 'URL': {
      try {
        const url = new URL(/^[a-z]+:\/\//i.test(v) ? v : `https://${v}`);
        return url.hostname.includes('.') ? null : 'Enter a website address such as example.com';
      } catch {
        return 'Enter a website address such as example.com';
      }
    }
    case 'EMAIL':
      return EMAIL_RE.test(v) ? null : 'Enter an email address like name@example.com';
    case 'SOCIAL_HANDLE': {
      const handle = v.replace(/^https?:\/\/[^/]+\//i, '').replace(/^@/, '').replace(/\/$/, '');
      return /^[A-Za-z0-9._-]{2,100}$/.test(handle) ? null : 'Use the handle (e.g. @page_name) or profile link';
    }
    default:
      return 'Choose an indicator type';
  }
}

/** The type that fits a value better than the chosen one, for example when somebody pastes a website as a phone number. */
export function suggestIndicatorType(type, value) {
  const v = (value || '').trim();
  if (v.length < 5 || !validateIndicator(type, v)) return null;
  if (EMAIL_RE.test(v)) return 'EMAIL';
  if (/^@/.test(v)) return 'SOCIAL_HANDLE';
  if (/^PK\d{2}/i.test(v)) return 'BANK_ACCOUNT';
  if (/^(https?:\/\/)?[\w-]+(\.[\w-]+)+([/?#]|$)/i.test(v)) return 'URL';
  return validateIndicator('PHONE', v) ? null : 'PHONE';
}

export function validateReport(form) {
  const errors = {};
  const title = form.title.trim();
  const description = form.description.trim();
  if (title.length < 5 || title.length > 120) errors.title = 'Title must be 5 to 120 characters';
  if (!form.scamTypeId) errors.scamTypeId = 'Choose the type of scam';
  if (!form.departmentId) errors.departmentId = 'Choose a department, or "Other / Not sure"';
  if (description.length < 20 || description.length > 2000) {
    errors.description = 'Describe what happened in 20 to 2000 characters';
  }
  if (!form.incidentDate) errors.incidentDate = 'Enter the date it happened';
  else if (form.incidentDate > todayIso()) errors.incidentDate = 'The date cannot be in the future';
  if (!form.contactMethod) errors.contactMethod = 'Choose how the scammer contacted you';
  if (form.amountLost !== '' && form.amountLost !== null) {
    const amount = Number(form.amountLost);
    if (Number.isNaN(amount) || amount < 0) errors.amountLost = 'Amount must be 0 or more';
    else if (!/^\d+(\.\d{1,2})?$/.test(String(form.amountLost))) errors.amountLost = 'Use at most 2 decimal places';
  }
  form.indicators.forEach((ind, i) => {
    // An empty row is ignored: scammer details are recommended, not required.
    const message = ind.value.trim() ? validateIndicator(ind.type, ind.value) : null;
    if (message) errors[`indicators.${i}.value`] = message;
  });
  return errors;
}

export function validateFile(file) {
  if (!ALLOWED_UPLOAD_TYPES.includes(file.type)) return `${file.name}: only PNG, JPG and PDF files are allowed`;
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return `${file.name}: files must be ${MAX_UPLOAD_MB} MB or smaller`;
  return null;
}

/** Moves keyboard focus to the first invalid field after a failed submit. */
export function focusFirstError(errors) {
  const first = Object.keys(errors)[0];
  if (!first) return;
  requestAnimationFrame(() => {
    const el = document.getElementById(`field-${first.replace(/\./g, '-')}`);
    el?.focus();
  });
}

export const caseTitleError = (title) => {
  const len = (title ?? '').trim().length;
  return len < 5 || len > 150 ? 'Title must be 5 to 150 characters' : undefined;
};
