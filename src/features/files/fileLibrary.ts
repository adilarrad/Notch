export interface LibraryFile { path: string; name: string; folder: boolean }
export type FileFilter = 'all' | 'folder' | 'document' | 'image' | 'audio' | 'video' | 'archive' | 'other';
export const FILTERS: FileFilter[] = ['all','folder','document','image','audio','video','archive','other'];
export function fileKind(file: LibraryFile): Exclude<FileFilter,'all'> {
  if (file.folder) return 'folder';
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (/^(pdf|txt|md|docx?|xlsx?|pptx?|csv|rtf|odt|ods)$/.test(ext)) return 'document';
  if (/^(png|jpe?g|gif|webp|bmp|svg|tiff?|ico|heic|avif)$/.test(ext)) return 'image';
  if (/^(mp3|wav|flac|aac|m4a|ogg|opus|wma)$/.test(ext)) return 'audio';
  if (/^(mp4|mkv|mov|avi|webm|wmv|m4v)$/.test(ext)) return 'video';
  if (/^(zip|rar|7z|tar|gz|bz2|xz)$/.test(ext)) return 'archive';
  return 'other';
}
export const fileKey = (path: string) => path.replaceAll('/', '\\').toLowerCase();
export function libraryOf(raw: unknown): LibraryFile[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>(), out: LibraryFile[] = [];
  for (const item of raw) {
    if (!item || typeof item.path !== 'string' || !item.path.trim() || typeof item.name !== 'string' || !item.name.trim() || typeof item.folder !== 'boolean') continue;
    const key = fileKey(item.path);
    if (seen.has(key)) continue;
    seen.add(key); out.push({ path: item.path, name: item.name, folder: item.folder });
    if (out.length === 200) break;
  }
  return out;
}
export function toggleFavorite(list: LibraryFile[], file: LibraryFile): LibraryFile[] {
  const current = libraryOf(list);
  return current.some(f=>fileKey(f.path)===fileKey(file.path)) ? current.filter(f=>fileKey(f.path)!==fileKey(file.path)) : libraryOf([file,...current]);
}
export function filterFiles(list: LibraryFile[], query: string, kind: FileFilter): LibraryFile[] {
  const q = query.trim().toLowerCase();
  return libraryOf(list).filter(f=>(kind==='all'||fileKind(f)===kind)&&(!q||`${f.name} ${f.path}`.toLowerCase().includes(q)));
}
