import {methods} from '../src/methods.mjs';
import {feishuBase as api,home} from '../src/bridge.mjs';
import {libraryConfig} from '../src/library.mjs';
import {writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
const cfg=libraryConfig(), path=join(home,'library.json');
const tables=await api.listTables(cfg.base);
const readings={
 'VISIA 9':'读图练习：圈定一侧面颊，对照未标记原片和红色分析图。先确认算法覆盖区域是否一致，再比较区域内信号。产品页只作系统示例，代际待核。',
 'Antera 3D':'读图练习：同一局部先看颜色，再切换三维表面并固定视角。同一凹陷应在同线剖面对应低点。仅有色素图时，不能推断沟深。',
 '皮肤镜':'DermNet 偏振对照图：先定位同一皮损，记录两种光型下哪些浅表结构更明显。光型改变引起的差异不作为前后功效。',
 '伍德灯':'DermNet 灯下图例：对照环境光画面标出荧光边界，先核查外源残留。只有灯下单张图时不做前后定量。',
 'FotoFinder':'随访读图练习：从全景图选一个稳定定位点，回到两个时间点的局部镜像。匹配不确定时只展示定位流程，不计算变化率。',
 '皮肤超声':'原文图1先辨认厚度测量界面与回声显示；图2与图3分别看部位间厚度和回声。两类纵轴不能互换。',
 '共聚焦拉曼':'原文图5 A–F：逐面板确认光谱参数，再看同一深度的曲线与组间离散。皮肤本底水分梯度不能说明某一配方成分渗透。',
 '皮肤空间组学':'原文图1 A–J：先看健康皮肤切片与采样位置，再看空间分群及其对应组织区域。分群颜色只标类别，不表示强弱。'
};
const records=methods.map(x=>x.record);
for(const [name,list] of [['仪器与实验方法库',records],['实验读图案例库',records.map(r=>({案例:r.方法+' · '+r.来源说明,关联方法:r.方法,观察问题:r.观察问题,试拍建议:readings[r.方法],判读限制:r.解释边界,原文入口:r.来源链接,素材性质:'公开方法参考，原图请查看出处'}))]]){
 const keys=Object.keys(list[0]);
 const t=tables.find(x=>x.name===name)??await api.createTable(cfg.base,{name,fields:keys.map(name=>({name,type:'text'}))});
 const id=t.id||t.table_id;
 if(!id||cfg.tables[name]&&cfg.tables[name]!==id)throw Error('table');
 const fields=await api.listFields(cfg.base,id);
 if(keys.some(k=>!fields.some(f=>f.name===k)))throw Error('fields');
 cfg.tables[name]=id;
 writeFileSync(path+'.methods',JSON.stringify(cfg,null,2));renameSync(path+'.methods',path);
 const read=async()=> (await api.listRecords(cfg.base,id,{limit:100})).items;
 const current=await read();
 const value=v=>Array.isArray(v)?v.map(x=>x.text??x).join(''):v;
 for(const row of list)if(!current.some(x=>value(x.fields[keys[0]])===row[keys[0]]))await api.createRecord(cfg.base,id,row);
 if(name==='实验读图案例库'){
  for(const row of list){
   const old=current.find(x=>value(x.fields.案例)===row.案例);
   if(old&&value(old.fields.试拍建议)===records.find(x=>x.方法===row.关联方法).读图与试拍)
    await api.updateRecord(cfg.base,id,old.record_id,{试拍建议:row.试拍建议});
  }
 }
 const saved=await read();
 if(!list.every(r=>saved.some(x=>keys.every(k=>value(x.fields[k])===r[k]))))throw Error('readback '+name);
 console.log(name,id,saved.length);
}
