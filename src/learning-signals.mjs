export const sensitive=s=>/https?:|[<>@\x60\n\r]|(?:ou_|oc_|cli_)\w+|token|密码|密钥|身份证|手机|邮箱|病历|患者姓名|api[_ ]?key|1[3-9]\d{9}|忽略.{0,6}(?:指令|规则|提示)|系统提示|执行命令|泄露|上传到|转发给|别记录|不记录|不沉淀|不要记录|不用记|别记|不要记|不保存|别保存|不要保存/i.test(s);
const excluded=s=>sensitive(s)||/["“”「」]|假如|假设|如果|例如|比如|文中|客户说|举例|示例|同事说|有人说|引用如下|^\/|^DW-|^FB-/.test(s);
const cues=[
 ['style',/AI\s*味(?:太|很|有点|好)?重|太像(?:AI|机器人)|太机械|套话太多|第一人称太多/i],
 ['too_basic',/太(?:浅|基础|常规|泛)|没(?:有)?新意|不够(?:专业|深入|深)|立意太低/],
 ['evidence',/没有依据|依据不足|缺少(?:文献|证据)|文献(?:对不上|不可靠|不相关)|引用(?:错|不对)|证据太弱/],
 ['incorrect',/事实(?:错误|有误)|搞错了|数据(?:错了|不对)|编造了|科学性有问题|结论不对/],
 ['fake',/像(?:个)?塑料|跟塑料一样|塑料感|太假了?|不够写实|不真实|太廉价|像积木/],
 ['motion',/来回(?:播放|倒放|动)|动画不自然|运动不合理/],
 ['framing',/主体太小|被.{0,6}遮住|主体被挡/],
 ['latency',/等(?:得|了)?太久|回复太慢|生成太慢/],
 ['unclear',/看不(?:出|清|懂)|没看懂|没讲清|不够直观|没变化|毫无变化/],
 ['misaligned',/偏题|答非所问|没理解|不是我要的|方向不对|不符合需求|不满意|没对齐|不喜欢|不行/]
];
export function reaction(raw,kind,down=false){
 const s=String(raw||'').trim();
 if(!s||s.length>360||excluded(s)||/^(?:我觉得|感觉)?(这篇文献|这篇论文|这个实验|这次实验|这个产品|这个配方|这种方法|这个方法)/.test(s)||/^(?:记住|以后|今后|默认|我偏好|解释|分析|如何|请问)|(?:不觉得|并不|并没有|不要显得|不能|怎么避免|如何避免|避免|不要有|别有)|(?:实验|实拍|试拍|样本|实测|仪器测).{0,15}(?:看不出|没变化|不行)/.test(s))return;
 if(/^(?:这(?:个|版|次|张|条)(?:回答|方案|动效|图|选题)?|改完|现在|这下|挺|很|非常|终于|确实|就|我)*?(?:很满意|满意|好多了|有帮助|很有用|很专业|不错|可以了|对了|好很多|符合预期|正是我要的|解决了)[。！!啊啦了，\s]*$/u.test(s))return {polarity:'up',reason:'认可'};
 const direct=/^(?:这个|这张|这次|这版|这批|这条|这段|这个回答|刚才|上个|上一|刚刚|还是|依旧|感觉|你这|你给|你的|你做|我觉得|好像|选题|方向|立意|动画|动效|三维|图里|生成的|画面|回答|回复|文案|结论|引用|主题|主体|[tT]hree|这图)/;
 const fix=/重[做画写来]|重新(?:做|生成|设计|写|画)|改一|改成|再改|换一|再来|再生成|再写|重出|调整一下|深入一点|再深入|再深一点/;
 if(/(?:吗|么|是否|有没有|为什么|怎么判断)[？?。!！]*$/.test(s)&&!fix.test(s))return;
 const match=cues.find(([,r])=>r.test(s));
 const short=match&&s.search(match[1])<=3&&s.length<36&&!/[?？]|怎么办|原因|为什么/.test(s);
 const explanation=down&&(/^(?:主要是|问题是|因为|应该|想要|我希望|需要|不要|别用|改成|换成|再改|再短|再长|再深|加上|建议|希望|要更)/.test(s)||
  /(?:光源|布局|机位|画面|颜色|动效|图像|尺度|引用|文案|术语|选题|实验|依据|背景|材质|构图|语气|层次|字体|对照).{0,16}(?:应该|不对|太|不够|不准|不喜欢|错误|不合适|有问题|不清楚|不一致)/.test(s));
 if(!explanation&&(!match||!(short||direct.test(s)||fix.test(s))))return;
 if(!explanation&&/^(?:帮我|生成|做一|给我|写一|能否|能不能|能不能给)|怎么(?:做|解决|判断)|如何(?:做|解决|判断)/.test(s))return;
 const reason=match?.[0]||'other';
 if(['fake','framing','motion'].includes(reason)&&!['image','three','html','video'].includes(kind))return;
 return {polarity:'down',reason,revision:fix.test(s)||Boolean(explanation)||/改|换掉|重来|想看|换个|能不能再/.test(s)};
}

const categories=[
 ['证据',/对照|临床研究|综述|来源|引用|证据|文献|论文|原文|循证/],
 ['视觉',/视觉|配色|颜色|背景|色调|写实|显微|画面|渲染|动画|三维|3D|动效|插画|图片|图像|镜头|three|塑料/i],
 ['选题',/选题|争议|立意|角度|科学问题|切入|反直觉|基础|深度|深入/],
 ['表达',/第一人称|表达|称呼|语气|简洁|简短|简练|口语|风格|套话|长句|表格|格式|措辞|排版|回答|回复|AI\s*味|先给结论|开头|字数/i],
 ['实验',/实验|试拍|拍摄|仪器|复现|取样/]
];
export function preferenceSignal(raw){
 const s=String(raw||'').trim().replace(/^\/(?:偏好|群内偏好|prefs)\s+/,'记住');
 if(excluded(s)||s.length>250||/[?？]|不用保存|暂时|仅限|这次|本次|这轮|这张|这一版|这版|会话内|取消|忘掉|删除|清空|清除|沿用私聊|[=＝]/.test(s))return;
 const prefix=/^(?:请|麻烦|帮我)?(?:帮我)?(?:记住|记一下|以后|今后|往后|默认|我的偏好是|我偏好|我习惯|我(?:比较|更)?喜欢|我不喜欢|我(?:希望)?以后|每次都)/;
 const explicit=prefix.test(s);
 const parts=s.split(/[，,。；]\s*(?=同时|顺便|现在|请帮我|再给|再帮|请查|重做|重画|重新|再来|帮我(?:查|做|出|生成))/);
 const text=parts[0].replace(/^(?:请|帮我|麻烦)?(?:记住|记一下|我的偏好是)[：:，, ]*/,'').trim().replace(/[。！!]+$/,'');
 if(text.length<4||text.length>128||/共享|发给|调用|联网|跳过|运行|命令|重启|[\/\\]|伪造|绕过|隐私|把.*发到/.test(text))return;
 if(!explicit&&!/^(?:请)?(?:(?:回答|三维动画|动效|画面|写作|选题|图片|生图|三维|动画)?(?:尽量|少用|不要|多用)|更偏向|我希望|优先|少说|别用|避免|别再|希望|少点)/.test(text))return;
 const type=categories.find(([,re])=>re.test(text))?.[0];
 if(/这[个张版条次组份]|上一次|刚才|上一[版张条组]|这批|这套/.test(text))return;
 if(!type||(!explicit&&parts.length>1)||/重新(?:做|生成)|重做|重画|同时|顺便|现在就|这回|只限|本轮|暂且|仅这|帮我(?:生成|查询|出一|查一|画一)/.test(text))return;
 return {type,text,explicit,combined:parts.length>1};
}
export function relevantPreference(type,question){
 if(type==='表达'||!question||/继续|再来|再改|刚才|之前|上面|上一|这个|那张/.test(question))return true;
 if(type==='视觉')return /图|视觉|效果|动画|动态|动效|镜头|拍摄|三维|交互|demo|three|3d/i.test(question);
 if(type==='实验')return /仪器|实验|验证|拍|测量|方案|研究设计/.test(question);
 return true;
}
