import ruLayout from 'convert-layout/ru';
import Fuse from 'fuse.js';

const fuzzy = { threshold: 0.4, ignoreLocation: true, distance: 20, minMatchCharLength: 2 };

const fold = (text: string) => text.toLocaleLowerCase('ru').replace(/ё/gu, 'е').replace(/\s+/gu, ' ').trim();

const tokens = (text: string) => text.split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 1);

const close = (word: string, text: string) => {
  if (text.includes(word)) return true;
  if (word.length < 3) return false;
  return tokens(text).some((token) => Fuse.match(word, token, fuzzy).isMatch);
};

const wordsHit = (query: string, text: string) => {
  const words = fold(query).split(' ').filter(Boolean);
  if (!words.length) return true;
  const hay = fold(text);
  return words.every((word) => close(word, hay));
};

export const textMatches = (query: string, text: string) => {
  const raw = query.trim();
  if (!raw || wordsHit(raw, text)) return true;
  const asRussian = ruLayout.fromEn(raw);
  if (asRussian !== raw && wordsHit(asRussian, text)) return true;
  const asEnglish = ruLayout.toEn(raw);
  return asEnglish !== raw && wordsHit(asEnglish, text);
};
