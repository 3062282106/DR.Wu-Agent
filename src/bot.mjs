import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {record,stage} from './performance.mjs';
import createProxyAgent from 'https-proxy-agent';
import * as Lark from '@larksuiteoapi/node-sdk';
import { readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { handlers } from './events.mjs';
import { createTeam,concurrency } from './team.mjs';
import { sharedMemory } from './shared-memory.mjs';
import {refreshDigest,feedback} from './intake.mjs';
import { model, provider, thinking } from './bridge.mjs';
import { currentModel } from './agent.mjs';
import { conversationStore } from './sessions.mjs';
import { cleanDrafts,sendImage } from './imagegen.mjs';
import { createProgress } from './stream-card.mjs';
import { createAnswerFeedback } from './feedback.mjs';

import {createProfiles} from './profiles.mjs';
const home = join(process.env.LOCALAPPDATA, 'DWScienceBot');
let ratings,profiles;
const state = { pid: process.pid, connection: 'connecting', provider, model, thinking, access:'team-p2p+internal-group-at',concurrency,events: {} };
function save() {
  const tmp=join(home,'status.tmp');
  try{
    writeFileSync(tmp,JSON.stringify({...state,updated:new Date()}),{mode:0o600});
    renameSync(tmp,join(home,'status.json'));
  }catch{ /* A locked diagnostic file must not break message delivery. */ }
}
function report(name,elapsed) {
  if(Number.isFinite(elapsed))state.lastSyncMs=elapsed;
  stage(name); state.events[name] = new Date(); save(); }
let disconnected=Date.now();
function mark(value) {
  if(value==='connected')disconnected=0;
  else disconnected ||= Date.now();
  state.connection = value; save(); }
let ws;
function stop(reason, code) {
  mark(reason);
  try{profiles?.close();}catch{}
  try{ratings?.close();}catch{}
  ws?.close({ force: true });
  process.exit(code);
}
process.on('uncaughtException', () => stop('runtime_error', 1));
process.on('unhandledRejection', () => stop('runtime_error', 1));
process.on('SIGINT', () => stop('stopped', 0));
process.on('SIGTERM', () => stop('stopped', 0));

const [appId, appSecret] = readFileSync(0, 'utf8').trim().split(/\r?\n/);
if (!/^cli_[a-zA-Z0-9]+$/.test(appId) || !appSecret) stop('invalid_config', 2);
try { state.contextWindow=(await currentModel()).selected.contextWindow; }
catch { stop('model_mismatch',2); }
// Never put SDK requests, chat content, user identifiers or credentials in logs.
cleanDrafts();
const noop = () => {};
const logger = { debug: noop, info: noop, warn: noop, error: noop, trace: noop };
const options = { appId, appSecret, domain: Lark.Domain.Feishu, logger, loggerLevel: Lark.LoggerLevel.error };
import {openBooks,bookConfig} from './books.mjs';
import {workflow} from './workflow.mjs';
import {review} from './review.mjs';
import {publishWork} from './miaoda.mjs';
import {sampleVideo,sendGloss,messageImage} from './media.mjs';
const client = new Lark.Client(options);
try{ratings=createAnswerFeedback({model,provider,report});}catch{report('feedback_unavailable');}
if(process.env.DW_LEARNING!=='off'){
 try{profiles=createProfiles();profiles.sweep().catch(()=>report('profile_sweep_failed'))}catch{report('profiles_unavailable')}
}
const flow=workflow(undefined,undefined,{publish:publishWork,report});
flow.queue.start();
let books;
try{
  const config=bookConfig();
  if(config)books=openBooks(config);
}catch{report('books_unavailable')}
const team=createTeam({planCommands:true,books,flow,profiles,appId,review,publish:publishWork,report,refresh:refreshDigest,feedback,ratings,contextWindow:state.contextWindow,store:conversationStore({report}),brain:sharedMemory({report}),groups:{
    async getChat(chat_id){
      const result=await client.im.chat.get({path:{chat_id}});
      if(result.code===0) return result.data;
    }
  }});
let active=0,lastUse=Date.now();
const dispatcher = new Lark.EventDispatcher({ logger }).register(handlers({
  ...team,saveTrace:data=>record(home,data),
  async schedule(...args){
    active++;
    try{return await team.schedule(...args)}
    finally{active--;lastUse=Date.now()}
  },
  appId,menuReply:params=>client.im.message.create(params),
  ratings,
  image:(id,keys)=>messageImage(client,id,keys),
  video:(id,key)=>sampleVideo(client,id,key),
  gloss:(send,scene)=>sendGloss(client,send,scene),
  deliverImage:(buffer,send)=>sendImage(client,buffer,send),
  progressFor:send=>createProgress({api:client.cardkit.v1,send,report,patch:p=>client.im.message.patch(p)}),
  reply: params => client.im.message.reply(params), report
}));
ws = new Lark.WSClient({
  ...options, autoReconnect: true,handshakeTimeoutMs:15000,
  ...(/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(process.env.DW_WS_PROXY||'')?
    {agent:createProxyAgent(process.env.DW_WS_PROXY)}:{}),
  onReady: () => mark('connected'),
  onReconnected: () => mark('connected'),
  onReconnecting: () => mark('reconnecting'),
  onError: () => stop('connection_error', 1)
});
mark('connecting');
setInterval(() => {
  if (existsSync(join(home,'stop-supervisor')) || existsSync(join(home, 'stop-' + process.pid))) stop('stopped', 0);
}, 1000);
setInterval(()=>{
  if(disconnected&&!active&&Date.now()-disconnected>180000)stop('reconnect_timeout',1);
  save();
},15000);
// Opt-in only. Start maintenance in separate processes, never from a chat request.
if(process.env.DW_DAILY==='1'){
  const stamp=join(home,'daily-stamp');
  let running=false;
  setInterval(async()=>{
    if(running||active||disconnected||Date.now()-lastUse<300000)return;
    running=true;
    try{
      const today=new Date().toDateString();
      if(existsSync(stamp)&&readFileSync(stamp,'utf8')===today)return;
      writeFileSync(stamp,today);
      for(const [name,...args] of [['index-visuals'],['collect','--daily','--apply']]){
        try{
          await promisify(execFile)(process.execPath,[fileURLToPath(new URL('../scripts/'+name+'.mjs',import.meta.url)),...args],
            {windowsHide:true,timeout:900000});
          report(name==='collect'?'papers_updated':'index_updated');
        }catch{report(name==='collect'?'papers_incomplete':'index_incomplete')}
      }
    }catch{report('daily_failed')}
    finally{running=false}
  },60000).unref();
}
await ws.start({ eventDispatcher: dispatcher });
