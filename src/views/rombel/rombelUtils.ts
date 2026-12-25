import { ClassGroup } from '../../types';

export const normalizeClassKey = (raw: string): string => {
  return (raw || '')
    .toUpperCase()
    .replace(/\bXII\b/g, '12')
    .replace(/\bXI\b/g, '11')
    .replace(/\bX\b/g, '10')
    .replace(/[\s\-_./]+/g, '')
    .trim();
};

export const detectGradeLevel = (name: string): NonNullable<ClassGroup['gradeLevel']> => {
  const upper = (name || '').toUpperCase().trim();
  if (/^(XII|12)\b/.test(upper) || /^(XII|12)[\s\-_A-Z0-9]/.test(upper)) return '12';
  if (/^(XI|11)\b/.test(upper) || /^(XI|11)[\s\-_A-Z0-9]/.test(upper)) return '11';
  if (/^(X|10)\b/.test(upper) || /^(X|10)[\s\-_A-Z0-9]/.test(upper)) return '10';
  return 'Lainnya';
};

/**
 * Menghasilkan saran nama kelas tingkat berikutnya dengan tetap menjaga pola penamaan asal.
 * Contoh: "XI A" -> "XII A", "XI-B" -> "XII-B", "11 A" -> "12 A", "X IPA 1" -> "XI IPA 1"
 */
export const suggestNextGradeClassName = (className: string): string => {
  const trimmed = (className || '').trim();
  if (!trimmed) return '';

  if (/^XI([\s\-_]|$)/i.test(trimmed)) {
    return trimmed.replace(/^XI/i, 'XII');
  }
  if (/^11([\s\-_]|$)/.test(trimmed)) {
    return trimmed.replace(/^11/, '12');
  }
  if (/^X([\s\-_]|$)/i.test(trimmed)) {
    return trimmed.replace(/^X/i, 'XI');
  }
  if (/^10([\s\-_]|$)/.test(trimmed)) {
    return trimmed.replace(/^10/, '11');
  }
  if (/^XII([\s\-_]|$)/i.test(trimmed)) {
    return trimmed;
  }
  if (/^12([\s\-_]|$)/.test(trimmed)) {
    return trimmed;
  }
  return `${trimmed} (Lanjut)`;
};

export const getSuggestedNextAcademicYear = (currentYear?: string): string => {
  if (!currentYear) {
    const y = new Date().getFullYear();
    return `${y}/${y + 1}`;
  }
  const match = currentYear.match(/(\d{4})\s*\/\s*(\d{4})/);
  if (!match) return currentYear;
  const start = parseInt(match[1], 10);
  const end = parseInt(match[2], 10);
  return `${start + 1}/${end + 1}`;
};
