import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bookConfig, consolidate, openBooks } from '../src/books.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = name => JSON.parse(readFileSync(join(root, 'local', 'acquisition', name), 'utf8').replace(/^\uFEFF/, ''));
const sources = read('sources.json');
const db = openBooks(bookConfig());
const catalog = consolidate(db.snapshot().rows);
const stats = db.stats();
db.close();
const today = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'long' }).format(new Date());
const label = status => ({
  ingested: '已进入本机检索索引（未人工核实）',
  needs_pdf: '需业务提供已授权 PDF',
  metadata_mismatch: '先确认版本与书目信息，再提供 PDF',
  needs_institution: '需机构订阅或提供已获授权 PDF',
  needs_permission: '现行许可限非商业，需另行取得授权',
  access_blocked: '全文链接跳转购买提示，需采购或机构授权',
  needs_fulltext_review: '待核查来源与许可，优先确认公司是否有可用正文',
}[status] || status);
const escape = value => String(value ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const rows = sources.map(entry => {
  const item = catalog.find(x => x.id === entry.id);
  return { ...entry, item, action: label(entry.status) };
});
const counts = Object.fromEntries(Object.entries(rows.reduce((counts, row) => {
  counts[row.status] = (counts[row.status] || 0) + 1;
  return counts;
}, {})).map(([status, count]) => [label(status), count]));
const acquired = rows.filter(row => row.status === 'ingested');
const lines = [
  '# 教材与指南正文采集报告', '',
  `核对日期：${today}。范围：飞书清单合并后的全部 ${rows.length} 项。书目快照修订号 r${stats.revision}。`, '',
  '## 结果摘要', '',
  `- 本机检索索引共 ${stats.passages} 个正文分段，来自 ${acquired.length} 份官方公开全文。全部标为「已有正文，未核实」，没有冒充人工核实或真实产品实验数据。`,
  ...Object.entries(counts).map(([name, count]) => `- ${name}：${count} 项。`),
  '- 本机采集只面向内部分析，全文与解析文件不运行对外发布。官方公开可读不代表可以再次传播；需正式再利用、对外分发或接入妙搭公开展示时，另行确认许可。',
  '- 教材/专著暂未取得可确认开放许可的指定版本正文。付费或需机构订阅的书目不等于已授权入库。', '',
  '## 已入库正文', '',
  '| 序号 | 学科 | 标题 | 正文字符 | PDF 页数 | 分段 | DOI/来源 |',
  '|---:|---|---|---:|---:|---:|---|',
  ...acquired.map(({ item, stats: info, relations, officialPage }) => `| ${item.locations[0].row} | ${item.locations[0].subject} | ${escape(item.title)} | ${info.characters} | ${info.pageCount || '-'} | ${sources.find(s => s.id === item.id).passages} | ${escape((relations || []).join('、') || officialPage)} |`),
  '', '## 待补充清单', '',
  '“需业务提供已授权 PDF”指优先请业务确认公司是否有权提供；如果能通过公司订阅、图书馆或采购获取，也可以按对应渠道补齐。', '',
  '| 序号 | 学科 | 标题 | 版本/年份 | 当前动作 | 官方或出版社入口 |',
  '|---:|---|---|---|---|---|',
  ...rows.filter(row => row.status !== 'ingested').map(({ item, action, officialPage, fullTextUrl }) => {
    const loc = item.locations[0];
    return `| ${loc.row} | ${loc.subject} | ${escape(item.title)} | ${escape([item.edition, item.year].filter(Boolean).join(' / ') || '清单未注明')} | ${action} | ${escape(fullTextUrl || officialPage || '未核实到官方页面')} |`;
  }),
  '', '## 判定边界', '',
  '- 本次从官方页面取得 PDF 的 11 份资料，已按内部研究用途保存全文与检索分段。理由仅是公开可取得，不表示取得了 CC 或商业再利用许可。',
  '- 有 1 项页面可下载但实际返回「尚未购买」提示，没有取得正文；2 项国际指南的许可为 CC BY-NC-ND 或 CC BY-NC，不纳入公司知识库。',
  '- 其余书目是付费教材、需机构权限、非开放许可或未找到完整官方正文。28 项的书名、版次、出版社、年份或 ISBN 信息不足，先核对版本才能采购或索要正确 PDF。',
  '', '逐项官方链接、许可证据和备注见 `local/acquisition/sources.json`、`guidelines-research.json`、`textbooks-research.json`。',
];
mkdirSync(join(root, 'output'), { recursive: true });
writeFileSync(join(root, 'output', '教材与指南正文采集报告.md'), lines.join('\n'), 'utf8');
console.log(JSON.stringify({ catalog: rows.length, ingestedDocuments: acquired.length, passages: stats.passages, counts }, null, 2));
