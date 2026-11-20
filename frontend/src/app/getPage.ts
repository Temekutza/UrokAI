import { pages, type Page } from './navigation';

export const getPage = (): Page => pages.find((page) => window.location.hash === `#/${page}`) ?? 'home';
