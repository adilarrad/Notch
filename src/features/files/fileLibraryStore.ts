import { createStore } from '../../lib/store';
import { libraryOf, toggleFavorite, type LibraryFile } from './fileLibrary';
export const fileFavorites = createStore<LibraryFile[]>([], { persist: 'file-favorites' });
export const recentFiles = createStore<LibraryFile[]>([], { persist: 'file-library-recent' });
export const favoriteFile = (file: LibraryFile) => fileFavorites.set(list=>toggleFavorite(list,file));
export const rememberFile = (file: LibraryFile) => recentFiles.set(list=>libraryOf([file,...libraryOf(list)]).slice(0,50));
