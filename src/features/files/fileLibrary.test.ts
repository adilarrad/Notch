import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileKind, libraryOf, toggleFavorite, filterFiles } from './fileLibrary.ts';
const pdf = {path:'C:\\Work\\Report.PDF',name:'Report.PDF',folder:false};
const dir = {path:'C:\\Work',name:'Work',folder:true};
test('classifies folders and case-insensitive extensions',()=>{assert.equal(fileKind(pdf),'document');assert.equal(fileKind(dir),'folder');assert.equal(fileKind({...pdf,name:'music.FLAC'}),'audio');});
test('repairs storage and deduplicates Windows paths',()=>{assert.deepEqual(libraryOf([null,pdf,{...pdf,path:'c:/work/report.pdf'},dir,{}]),[pdf,dir]);});
test('favorite toggling does not duplicate entries',()=>{assert.deepEqual(toggleFavorite([],pdf),[pdf]);assert.deepEqual(toggleFavorite([pdf],{...pdf,path:pdf.path.toLowerCase()}),[]);});
test('filters by name, path and file type',()=>{assert.deepEqual(filterFiles([pdf,dir],'work','document'),[pdf]);assert.deepEqual(filterFiles([pdf,dir],'REPORT','all'),[pdf]);assert.deepEqual(filterFiles([pdf,dir],'missing','all'),[]);});
