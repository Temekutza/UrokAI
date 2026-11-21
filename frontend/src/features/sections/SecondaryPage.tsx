import { memo } from 'react';
import { AssistantPage } from './AssistantPage';

export const SecondaryPage = memo(function SecondaryPage({ prompt }: { prompt: string }) {
  return <AssistantPage prompt={prompt} />;
});
