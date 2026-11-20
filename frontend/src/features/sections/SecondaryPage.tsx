import { memo } from 'react';
import type { Page } from '../../app/navigation';
import { AssistantPage } from './AssistantPage';
import { SettingsPage } from './SettingsPage';

interface Props {
  page: Exclude<Page, 'home' | 'review' | 'materials' | 'tasks' | 'classes' | 'documents'>;
  prompt: string;
}

export const SecondaryPage = memo(function SecondaryPage({ page, prompt }: Props) {
  switch (page) {
    case 'assistant': return <AssistantPage prompt={prompt} />;
    case 'settings': return <SettingsPage />;
  }
});
