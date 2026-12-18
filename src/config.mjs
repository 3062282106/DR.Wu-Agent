import {existsSync,readFileSync} from 'node:fs';
const local=new URL('../docs/feishu-sources.json',import.meta.url);
const example=new URL('../docs/feishu-sources.example.json',import.meta.url);
const read=file=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
export const manifest=read(!process.env.NODE_TEST_CONTEXT && existsSync(local)?local:example);
export const origin=new URL(manifest.root.url).origin;
if(!/^https:\/\/[a-zA-Z0-9-]+\.feishu\.cn$/.test(origin))throw Error('invalid_tenant');
export function localJson(name,fallback){
 const file=new URL('../local/'+name+'.json',import.meta.url);
 return !process.env.NODE_TEST_CONTEXT && existsSync(file)?read(file):fallback;
}
