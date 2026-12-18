import * as Lark from '@larksuiteoapi/node-sdk';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { handlers } from './events.mjs';
import { createTeam,concurrency } from './team.mjs';
import { sharedMemory } from './shared-memory.mjs';
import {refreshDigest,feedback} from './intake.mjs';
import { model, provider, thinking } from './bridge.mjs';
import { currentModel } from './agent.mjs';
import { conversationStore } from './sessions.mjs';
import { sendImage } from './imagegen.mjs';
import { createProgress } from './stream-card.mjs';

const home = join(process.env.LOCALAPPDATA, 'DWScienceBot');
const state = { pid: process.pid, connection: 'connecting', provider, model, thinking, access:'team-p2p+internal-group-at',concurrency,events: {} };
function save() {
  writeFileSync(join(home, 'status.json'), JSON.stringify({ ...state, updated: new Date() }), { mode: 0o600 });
}
function report(name) { state.events[name] = new Date(); save(); }
function mark(value) { state.connection = value; save(); }
let ws;
function stop(reason, code) {
  mark(reason);
  ws?.close({ force: true });
  process.exit(code);
}
process.on('uncaughtException', () => stop('runtime_error', 1));
process.on('unhandledRejection', () => stop('runtime_error', 1));
process.on('SIGINT', () => stop('stopped', 0));
process.on('SIGTERM', () => stop('stopped', 0));

const [appId, appSecret] = readFileSync(0, 'utf8').trim().split(/\r?\n/);
if (!/^cli_[a-zA-Z0-9]+$/.test(appId) || !appSecret) stop('invalid_config', 1);
try { state.contextWindow=(await currentModel()).selected.contextWindow; }
catch { stop('model_mismatch',1); }
// Never put SDK requests, chat content, user identifiers or credentials in logs.
const noop = () => {};
const logger = { debug: noop, info: noop, warn: noop, error: noop, trace: noop };
const options = { appId, appSecret, domain: Lark.Domain.Feishu, logger, loggerLevel: Lark.LoggerLevel.error };
import {sampleVideo,sendGloss} from './media.mjs';
const client = new Lark.Client(options);
const dispatcher = new Lark.EventDispatcher({ logger }).register(handlers({
  ...createTeam({appId,report,refresh:refreshDigest,feedback,contextWindow:state.contextWindow,store:conversationStore({report}),brain:sharedMemory({report}),groups:{
    async getChat(chat_id){
      const result=await client.im.chat.get({path:{chat_id}});
      if(result.code===0) return result.data;
    }
  }}),
  appId,menuReply:params=>client.im.message.create(params),
  video:(id,key)=>sampleVideo(client,id,key),
  gloss:(send,scene)=>sendGloss(client,send,scene),
  deliverImage:(buffer,send)=>sendImage(client,buffer,send),
  progressFor:send=>createProgress({api:client.cardkit.v1,send,report,patch:p=>client.im.message.patch(p)}),
  reply: params => client.im.message.reply(params), report
}));
ws = new Lark.WSClient({
  ...options, autoReconnect: true,
  onReady: () => mark('connected'),
  onReconnected: () => mark('connected'),
  onReconnecting: () => mark('reconnecting'),
  onError: () => stop('connection_error', 1)
});
mark('connecting');
setInterval(() => {
  if (existsSync(join(home, 'stop-' + process.pid))) stop('stopped', 0);
}, 1000);
setInterval(save, 15000);
await ws.start({ eventDispatcher: dispatcher });
