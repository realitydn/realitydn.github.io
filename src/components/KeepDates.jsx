import React from 'react';
import { CJK_DATE, monthFirst } from '../data/dates';

// A sentence whose dates never break across two lines. Korean dates have
// spaces in them, and Japanese may break between any two characters, so
// "1月" could end one line and "8日" start the next. In the other languages
// a date has nowhere to break: the text is printed as it came.
export default function KeepDates({ lang, children }) {
  const text = Array.isArray(children) ? children.join('') : children;
  if (!monthFirst(lang) || typeof text !== 'string') return children ?? null;
  return text.split(CJK_DATE).map((part, i) =>
    (i % 2 ? <span key={i} className="whitespace-nowrap">{part}</span> : part));
}
