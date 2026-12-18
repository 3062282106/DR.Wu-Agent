import {createHash} from 'node:crypto';
export function rank(input,now=new Date()){
 const earliest=new Date(now);earliest.setUTCFullYear(now.getUTCFullYear()-2);
 const groups=new Map(),seen=new Set(),out=[];
 for(const item of input){
  const {platform,source,title,url,day,format,size,category,metric,value,kind}=item;
  const date=new Date(day);
  if(!['蝉妈妈','千川','小红书'].includes(source)||!['抖音','小红书'].includes(platform)||
   ![format,size,category,title,day].every(x=>typeof x==='string'&&x.trim())||
   !['自然','投放'].includes(kind)||!['播放量','点赞量','收藏量','评论量','分享量'].includes(metric)||
   !Number.isSafeInteger(value)||value<=0||!(date>=earliest&&date<=now))continue;
  let u;try{u=new URL(url);}catch{continue;}
  if(u.protocol!=='https:'||u.username||u.password||
    !(platform==='抖音'?/(^|\.)douyin\.com$/:/(^|\.)xiaohongshu\.com$/).test(u.hostname))continue;
  const link=u.origin+u.pathname;
  if(seen.has(link))continue;
  seen.add(link);
  const group=[platform,kind,category,format,size,day.slice(0,7),metric].join('/');
  if(!groups.has(group))groups.set(group,[]);
  groups.get(group).push({...item,link});
 }
 for(const [group,peers] of groups){
  if(peers.length<10)continue;
  peers.sort((a,b)=>b.value-a.value);
  const threshold=peers[Math.ceil(peers.length*.1)-1].value;
  for(const item of peers){
   if(item.value<threshold)break;
   const {title,link,platform,source,day,metric,value}=item;
   const lower=peers.filter(x=>x.value<value).length;
   if(lower/peers.length<.9||!/抗老|抗衰|淡纹|毛孔|保湿|修护|粗糙|祛痘|杏仁酸|水杨酸|控油|提亮|屏障|光泽|皱纹/.test(title))continue;
   out.push({素材标题:title,来源编号:'SOC-'+createHash('sha256').update(link).digest('hex').slice(0,16),
    平台:platform,渠道:source,原始链接:link,发布日期:day,采集日期:now.toISOString(),流量类型:item.kind,比较分组:group,
    同组样本量:peers.length,同组百分位:Math.round(10000*lower/peers.length)/100,[metric]:value,
    核验状态:'待核实',入库时间:now.toISOString()});
  }
 }
 return out;
}
