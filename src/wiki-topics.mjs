// Seeds for the first collection. Teams can extend these via local/wiki/topics.json.
const seeds=[
 ['mechanics','皮肤力学与测量重复性','皮肤力学|生物力学|弹性测量|回弹性','skin mechanical properties|skin biomechanics|skin stiffness','collagen imaging aging'],
 ['multiphoton','多光子成像与组织结构','多光子|双光子|二次谐波|SHG','multiphoton|second harmonic generation','imaging collagen mechanics'],
 ['senescence','皮肤细胞衰老与组织变化','细胞衰老|衰老细胞|衰老成纤维细胞','skin senescence|cellular senescence|senescent fibroblasts','aging collagen'],
 ['pollution','颗粒物暴露与皮肤屏障','颗粒物|空气污染|PM2.5','particulate matter|air pollution','barrier aging'],
 ['skin-model','重建表皮与皮肤模型','皮肤模型|重建表皮|重建皮肤|离体模型','reconstructed human epidermis|skin model','barrier delivery imaging'],
 ['panthenol','泛醇与皮肤状态','泛醇|维生素原B5|右泛醇','dexpanthenol|panthenol','hydration barrier dermatitis'],
 ['barrier','角质层屏障','皮肤屏障|屏障修复|皮肤屏障修复|角质层|屏障','skin barrier|epidermal barrier|stratum corneum','ceramide hydration tewl'],
 ['ceramide','神经酰胺与脂质排列','神经酰胺|细胞间脂质|皮肤脂质','ceramide|epidermal lipids|skin lipids','barrier filaggrin'],
 ['hydration','保湿与角质层含水量','保湿|补水|含水量|润肤','skin hydration|moisturizer|moisturiser|emollient','tewl barrier'],
 ['tewl','经皮水分流失','经表皮水分流失|水分流失|TEWL','transepidermal water loss|tewl','hydration barrier'],
 ['filaggrin','丝聚蛋白与角化','丝聚蛋白|聚丝蛋白|角化|FLG','filaggrin|epidermal differentiation','barrier dermatitis'],
 ['acne','痤疮与粉刺','痘痘|粉刺|角栓|痤疮|祛痘','acne vulgaris|comedone|acne','sebum exfoliation'],
 ['sebum','皮脂与皮脂腺','油皮|皮脂|控油|出油|毛孔','sebum|sebaceous|oily skin|sebocyte','acne microbiome'],
 ['exfoliation','酸类与角质更新','刷酸|果酸|杏仁酸|化学剥脱|水杨酸','chemical peel|salicylic acid|glycolic acid|mandelic acid','acne pigmentation'],
 ['rosacea','玫瑰痤疮与红斑','玫瑰痤疮|红斑|泛红','rosacea|facial erythema','sensitive microbiome'],
 ['sensitive','敏感性皮肤','敏感肌|敏感皮肤|刺痛|敏感','sensitive skin|skin sensitivity|skin irritation','barrier rosacea'],
 ['microbiome','皮肤微生态','菌群|微生态|微生物组','skin microbiome|skin microbiota|cutaneous microbiome|skin microbiom','acne dermatitis'],
 ['dermatitis','特应性皮炎与屏障','皮炎|湿疹|特应性皮炎','atopic dermatitis|eczema','barrier filaggrin'],
 ['aging','皮肤老化与光老化','抗衰|光老化|皱纹|衰老|老化|抗老','skin aging|skin ageing|photoaging|photoageing|wrinkle','collagen sunscreen retinoid'],
 ['collagen','胶原与真皮基质','真皮|胶原蛋白|胶原|弹性','skin collagen|dermal collagen|skin elasticity|dermal fibroblast','aging imaging'],
 ['sunscreen','防晒与光防护','日晒|防晒|光防护|紫外线','sunscreen|photoprotection|ultraviolet radiation','aging pigmentation'],
 ['pigmentation','色素沉着与黑素生成','色沉|色素|黑色素|美白|提亮','hyperpigmentation|melanogenesis|skin pigmentation','melasma niacinamide'],
 ['melasma','黄褐斑','黄褐斑|肝斑|淡斑','melasma','sunscreen pigmentation'],
 ['niacinamide','烟酰胺','烟酰胺|维生素B3','niacinamide|nicotinamide','pigmentation barrier'],
 ['retinoid','维A类与皮肤变化','维A|视黄醇|A醇|维甲酸','retinoid|retinol|tretinoin|retinaldehyde','aging acne'],
 ['delivery','经皮渗透与递送','渗透|递送|经皮吸收|透皮','skin penetration|percutaneous absorption|cutaneous delivery|topical delivery|skin permeation','barrier raman'],
 ['imaging','皮肤无创成像','皮肤成像|共聚焦|高频超声|皮肤超声|OCT|皮肤镜','reflectance confocal microscopy|skin ultrasound|skin imaging|optical coherence tomography|dermoscopy','raman collagen'],
 ['raman','拉曼光谱与皮肤测量','拉曼|光谱','raman spectroscopy|raman microscopy|confocal raman','hydration delivery'],
 ['vitaminc','维生素C与氧化应激','维C|维生素C|抗坏血酸|抗氧化','vitamin c|ascorbic acid|oxidative stress','aging pigmentation'],
 ['matrix','透明质酸与皮肤状态','玻尿酸|透明质酸|透明质酸钠','hyaluronic acid|hyaluronan','hydration collagen']
];
export const topics=seeds.map(([id,title,aliases,keywords,links])=>({
 id,title,aliases:aliases.split('|'),keywords:keywords.split('|'),links:links.split(' ')
}));
