import { useEffect, useState } from 'react';
import { MagnifyingGlass } from '../../ui/iconset';
import { HeaderActions, HeaderButton, SlotScope } from '../../notch/header';
import { fileSearch, openFile, revealFile, copyFiles } from '../../platform/services';
import { usePresenting } from '../privacy/store';
import { FilesView } from './FilesView';
import { addPaths, job } from './store';
import { FILTERS, fileKey, fileKind, filterFiles, libraryOf, type LibraryFile, type FileFilter } from './fileLibrary';
import { fileFavorites, recentFiles, favoriteFile, rememberFile } from './fileLibraryStore';
import { Button } from '../../ui/controls';

export function FilesEnhancedView() {
  const [search,setSearch] = useState(false);
  const [slot,setSlot] = useState<HTMLDivElement|null>(null);
  const running = job.use(j=>j.running);
  return <>
    <HeaderActions>
      <div ref={setSlot} className="grid" />
      <HeaderButton label={search?'Return to conversions':'Find files'} active={search} onClick={()=>setSearch(v=>!v)}><MagnifyingGlass size={14} weight="bold" /></HeaderButton>
    </HeaderActions>
    {search ? <FileLibrary onConvert={()=>setSearch(false)} running={running}/> : <SlotScope.Provider value={slot}><FilesView/></SlotScope.Provider>}
  </>;
}
const field = 'h-7 min-w-0 rounded-[8px] bg-fill-2 px-2 text-footnote text-label outline-none';
function FileLibrary({onConvert,running}:{onConvert:()=>void;running:boolean}) {
  const presenting = usePresenting();
  const favorites = libraryOf(fileFavorites.use());
  const recent = libraryOf(recentFiles.use());
  const [mode,setMode] = useState<'search'|'favorites'|'recent'>('search');
  const [query,setQuery] = useState('');
  const [kind,setKind] = useState<FileFilter>('all');
  const [results,setResults] = useState<LibraryFile[]>([]);
  const [loading,setLoading] = useState(false);
  const [status,setStatus] = useState('');
  useEffect(()=>{
    let alive=true;
    setResults([]);setLoading(false);setStatus('');
    if(presenting||mode!=='search'||!query.trim()) return;
    setLoading(true);
    const timer=window.setTimeout(()=>{
      void fileSearch.find(query.trim(),60).then(list=>{if(alive)setResults(libraryOf(list));}).catch(()=>{if(alive)setStatus('Search unavailable.');}).finally(()=>{if(alive)setLoading(false);});
    },300);
    return ()=>{alive=false;window.clearTimeout(timer);};
  },[query,mode,presenting]);
  if(presenting)return <div className="flex h-full items-center justify-center text-label-3 text-body">File library hidden while presenting.</div>;
  const items = mode==='search'?filterFiles(results,'',kind):filterFiles(mode==='favorites'?favorites:recent,query,kind);
  const pinned = new Set(favorites.map(f=>fileKey(f.path)));
  const perform = async (action:()=>Promise<void>, message:string, file?:LibraryFile)=>{
    try {await action(); if(file)rememberFile(file);setStatus(message);}catch{setStatus('Unable to complete action. The file may have moved.');}
  };
  return <div className="flex h-full min-h-0 flex-col gap-2 px-4 pt-1 pb-2">
    <div className="flex shrink-0 items-center gap-1.5">
      {(['search','favorites','recent'] as const).map(m=><button key={m} aria-pressed={mode===m} className={`pressable rounded-full px-3 py-1 text-footnote capitalize ${mode===m?'bg-secondary-container text-on-secondary-container':'bg-fill-1 text-label-2'}`} onClick={()=>{setMode(m);setQuery('');}}>{m}</button>)}
      {mode==='recent'&&<Button onClick={()=>{recentFiles.set([]);setStatus('Recent list cleared.');}}>Clear</Button>}
    </div>
    <div className="flex shrink-0 gap-2"><input aria-label="Search files" placeholder={mode==='search'?'Search indexed files by name…':'Filter saved files…'} className={`${field} flex-1`} value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="File type" className={field} value={kind} onChange={e=>setKind(e.target.value as FileFilter)}>{FILTERS.map(k=><option key={k} value={k}>{k}</option>)}</select></div>
    <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:none] flex flex-col gap-1">
      {loading?<p className="text-caption text-label-3">Searching Windows index…</p>:items.length===0?<p className="text-caption text-label-3">{mode==='search'&&!query.trim()?'Enter a file name to search.':mode==='search'?'No matching indexed files. Windows Search indexing may be incomplete.':'No saved files match.'}</p>:null}
      {items.map(f=><div key={fileKey(f.path)} className="flex shrink-0 flex-col gap-1 rounded-[10px] bg-fill-1 p-2">
        <div className="flex min-w-0 items-center gap-2"><button className="min-w-0 flex-1 truncate text-start text-body text-label" title={f.path} onClick={()=>void perform(()=>openFile(f.path),'Opened.',f)}>{f.name}</button><span className="text-caption text-label-3">{fileKind(f)}</span><button aria-label={pinned.has(fileKey(f.path))?'Remove favorite':'Add favorite'} className={`pressable px-2 ${pinned.has(fileKey(f.path))?'text-yellow':'text-label-3'}`} onClick={()=>favoriteFile(f)}>{pinned.has(fileKey(f.path))?'★':'☆'}</button></div>
        <div className="truncate text-caption text-label-3" title={f.path}>{f.path}</div>
        <div className="flex flex-wrap gap-1"><Button onClick={()=>void perform(()=>openFile(f.path),'Opened.',f)}>Open</Button><Button onClick={()=>void perform(()=>revealFile(f.path),'Shown in Explorer.')}>Reveal</Button><Button onClick={()=>void perform(()=>copyFiles([f.path]),'File copied.')}>Copy file</Button><Button onClick={()=>void perform(()=>navigator.clipboard.writeText(f.path),'Path copied.')}>Copy path</Button>{!f.folder&&<Button disabled={running} onClick={()=>{addPaths([f.path]);onConvert();}}>Convert</Button>}</div>
      </div>)}
    </div>
    <div className="flex shrink-0 justify-between gap-2 text-caption text-label-3"><span>{items.length} shown{mode==='search'?' · indexed results only':''}</span><span role="status">{status}</span></div>
  </div>;
}
