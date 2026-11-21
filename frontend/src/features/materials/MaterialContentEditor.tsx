import { VoiceField } from '../../shared/VoiceButton';
import type { AdaptationResult } from './adaptation';
import styles from './MaterialsPage.module.css';

export function MaterialContentEditor({ value, onChange }: { value: AdaptationResult; onChange: (value: AdaptationResult) => void }) {
  return <div className={styles.modal__form}>
    <label>Название<VoiceField><input data-start value={value.title} required maxLength={180} onChange={(event) => onChange({ ...value, title: event.target.value })} /></VoiceField></label>
    {value.sections.map((section, sectionIndex) => <fieldset className={styles.modal__editorSection} key={sectionIndex}>
      <legend>{section.title}</legend>
      {section.items.map((item, index) => <label key={index}>{index + 1}
        <VoiceField><textarea rows={2} required maxLength={5_000} value={item} onChange={(event) => {
          const text = event.target.value;
          onChange({ ...value, sections: value.sections.map((part, partIndex) => partIndex === sectionIndex
            ? { ...part, items: part.items.map((line, itemIndex) => itemIndex === index ? text : line) } : part) });
        }} /></VoiceField>
      </label>)}
    </fieldset>)}
  </div>;
}

export function cleanMaterialContent(value: AdaptationResult) {
  const title = value.title.trim();
  const sections = value.sections.map((section) => ({ ...section, items: section.items.map((item) => item.trim()) }));
  if (!title || sections.some(({ items }) => items.some((item) => !item))) throw new Error('Введите название и заполните все поля материала.');
  return { ...value, title, sections };
}
