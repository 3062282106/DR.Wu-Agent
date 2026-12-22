const entries=[
['VISIA 9','visia|维萨|红区|棕色斑|卟啉','面部区域的红色分布或色斑是否改变','固定视角、表情、光型与软件版本，重定位复拍；先核对使用的具体代际与分析模块。','同一部位的原片并排，另附同一模式分析图；以相同区域比较面积或计数。','颜色标记是算法输出。跨版本分值、百分位和原始面积不能混用；卟啉点不能直接换算出油量。','https://www.canfieldsci.com/imaging-systems/visia-complexion-analysis/','厂商产品页，核对实际设备版本'],
['Antera 3D','anter|粗糙|细腻|毛孔|皮纹|细纹|地形','局部纹理起伏、皱纹轮廓或毛孔形貌','用相同解剖标记配准，固定分析窗、滤波尺度和探头接触方式，复测估计波动。','先给原图和固定色阶高度图；有标定高度矩阵时才做真实三维重建，附同线剖面。','红色分布与表面高度是不同输出。不得从伪彩截图反算深度，不能把平滑效果当实测。','https://miravex.com/','原厂 Antera 3D 产品及示例'],
['皮肤镜','皮肤镜|皮镜|dermoscop|毛囊|黑头|角栓','毛囊开口及周围可见结构','选择一致的偏振方式、倍率、接触介质与压力，按相邻毛囊定位；保留带比例尺原片。','同一毛囊群前后并排，放大固定小窗，复核可见角栓数与边缘。','表面外观不能证明深部溶解；避免用不同偏振模式对比产品前后。','https://dermnetnz.org/topics/a-comparison-of-polarised-and-nonpolarised-dermoscopy','DermNet 偏振与非偏振图例'],
['伍德灯','伍德|wood.?s? lamp|荧光','暗室下局部荧光分布','统一暗室、曝光、距离和清洁流程，排除残妆、护肤品或纤维自身荧光，另拍可见光定位照。','配对展示可见光与灯下原片，前后比较须使用相同光型。','亮度受曝光和残留物影响，不能直接代表菌量、成分浓度或治疗效果。','https://dermnetnz.org/topics/wood-lamp-skin-examination','DermNet 检查示例与干扰因素'],
['FotoFinder','fotofinder|序列皮肤镜|连续随访','同一部位的长期定位与局部随访','确认设备与成像模块，记录体位、解剖定位、倍率和时间点。检查配准后再比较。','全景定位到局部镜像，按时间顺序并排展示；记录未能匹配的区域。','设备系列不等于某项功效指标。匹配失败或模块不同应单列。','https://www.fotofinder.de/fileadmin/user_upload/11_Footer/FotoFinder_Systems_Information_Brochure_of_performance_and_safety_EN_Apr_2024.pdf','原厂性能资料，按实际型号核对'],
['皮肤超声','超声|ultrasound|真皮厚度|回声','皮层厚度与回声分布','固定探头频率、增益、深度和切面，统一耦合和压力，按同一界面定义重复读数。','原始 B 超切面旁加界面线，保留深度刻度，列出重复测量离散程度。','回声变化不等于胶原新生；疾病研究只作方法参考，不能外推本品。','https://pmc.ncbi.nlm.nih.gov/articles/PMC1755078/','高频超声重复性研究'],
['共聚焦拉曼','拉曼|raman|水分梯度|深度分布','特定光谱信号随深度的分布','先核对特征谱与基质背景，统一表面零点、深度步距和归一化；检查表面残留及谱峰重叠。','用原始谱峰和深度曲线标出测量区间，保留单位与不确定性。','信号不等于绝对浓度或生物活性；不同成像方法的深度数据不能互换。','https://pmc.ncbi.nlm.nih.gov/articles/PMC9907592/','图5，离体皮肤共聚焦拉曼深度曲线'],
['皮肤空间组学','空间组学|空间转录|spatial transcript|空间表达','组织区域与表达信号的空间对应','先核实样本来源、伦理授权、平台分辨率和生物学重复。对齐组织学图与表达图，检查供体和批次效应。','同切片定位图与表达图并排，标明区域、色标和统计单位。','空间共现不能推导因果；表达量不是蛋白活性，疾病样本不能代替健康人功效证据。','https://pmc.ncbi.nlm.nih.gov/articles/PMC10502701/','银屑病空间转录组研究，仅供读图参考']
];
export const methods=entries.map(([方法,pattern,观察问题,复现要点,读图与试拍,解释边界,来源链接,来源说明])=>({pattern,record:{方法,观察问题,复现要点,读图与试拍,解释边界,来源链接,来源说明}}));
export function methodHints(text){
 if(/方法库|仪器库|仪器清单|有哪些.{0,6}(仪器|实验方法)|仪器.{0,5}有哪些/.test(text)){
  return methods.map(({record:{方法,观察问题,来源链接}})=>({方法,观察问题,来源链接}));
 }
 return methods.filter(x=>new RegExp(x.pattern,'i').test(text)).sort((a,b)=>Number(text.toLowerCase().includes(b.record.方法.toLowerCase()))-Number(text.toLowerCase().includes(a.record.方法.toLowerCase()))).slice(0,3).map(x=>x.record);
}
