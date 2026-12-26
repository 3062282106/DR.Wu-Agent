import {DatabaseSync} from 'node:sqlite';
import {existsSync,readFileSync,renameSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

export const pmcFile=fileURLToPath(new URL('../local/pmc-library.sqlite',import.meta.url));
export const indexPath=file=>join(dirname(file),'pmc-index.sqlite');
export function openIndex(file){
 const name=indexPath(file);
 return existsSync(name)?new DatabaseSync(name,{readOnly:true}):null;
}

export function passageCounts(db){
 return db.prepare(`SELECT pmcid,min(rowid) first,max(rowid) last,count(*) segments,
   sum(section LIKE 'Historical OCR%') ocr,
   max(CASE WHEN section!='Abstract' AND section NOT LIKE 'Abstract · %' AND section NOT LIKE 'Historical OCR%' THEN CAST(ordinal AS INTEGER) END) lastBody
   FROM passages GROUP BY pmcid`).all();
}

// Disposable secondary index, isolated from both original databases and CC BY backups.
export function buildIndex(file,info,figures){
 const source=new DatabaseSync(file,{readOnly:true});
 const path=indexPath(file),db=new DatabaseSync(path+'.tmp');
 const records=new Map(info.map(row=>[row.id,row]));
 try{
  db.exec(`BEGIN;
    DROP TABLE IF EXISTS info;
    DROP TABLE IF EXISTS pictures;
    CREATE TABLE info(id TEXT PRIMARY KEY,first INTEGER,last INTEGER,authors TEXT,license TEXT,review INTEGER,figures INTEGER,abstractEnd INTEGER);
    CREATE VIRTUAL TABLE pictures USING fts5(pmcid UNINDEXED,title,caption,figure UNINDEXED,label UNINDEXED);`);
  const put=db.prepare('INSERT INTO info VALUES(?,?,?,?,?,?,?,?)');
  for(const r of passageCounts(source)){
   const m=records.get(r.pmcid);
   put.run(r.pmcid,r.first,r.last,m?.authors||'',m?.license||'',m?.type==='review-article'?1:0,m?.figureCount||0,m?.abstractEnd||0);
  }
  const pic=db.prepare('INSERT INTO pictures VALUES(?,?,?,?,?)');
  for(const f of figures)pic.run(f.id,f.title,f.caption,f.figure,f.label);
  db.exec('COMMIT');
 }finally{db.close();source.close()}
 renameSync(path+'.tmp',path);
}

export function rebuildPmcIndex(){
 const root=new URL('../',import.meta.url);
 const read=path=>JSON.parse(readFileSync(new URL(path,root),'utf8'));
 const {info}=read('local/pmc-assets.json');
 const figures=read('output/science-images/index.json').filter(f=>f.year&&/^PMC\d+-[\w.-]+\.jpg$/.test(f.name)&&
   existsSync(new URL('output/science-images/thumbs/'+f.name,root)));
 buildIndex(pmcFile,info,figures);
 return {metadata:info.length,figures:figures.length};
}
