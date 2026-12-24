import fs from 'node:fs';
const dir='local/open/';
fs.mkdirSync(dir,{recursive:true});
const topics=['skin anatomy','epidermal barrier','skin microbiome','keratinocytes','skin lipids','skin pigmentation','melasma','melanogenesis','acne vulgaris','rosacea','sensitive skin','skin hydration','moisturizers','skin pH','skin surface','skin wrinkles','skin rejuvenation','collagen peptides','topical retinoids','retinol','ascorbic acid','niacinamide','salicylic acid','glycolic acid','hyaluronic acid','photoprotection','ultraviolet radiation','skin elasticity','dermoscopy','reflectance confocal microscopy','optical coherence tomography','high frequency ultrasound','Raman spectroscopy','skin microrelief','cosmetic formulations','emulsions','topical delivery','skin permeation','sunscreens','skin irritation','epidermal lipids','skin inflammation','skin oxidative stress','skin aging','facial skin','sebum','epidermal thickness','human skin','cutaneous aging','epidermal differentiation','skin structure','skin physiology','cutaneous absorption','skin collagen','skin barrier','ceramide','filaggrin','photoaging','skin hydration','skin imaging','sunscreen','skin elasticity','skin penetration','transepidermal water loss','skin aging','stratum corneum'];
if(process.argv.includes('--expand')){
 topics.splice(0,topics.length,...('skin anatomy|skin physiology|cutaneous innervation|skin genetics|skin microbiota|skin immunity|dermatology clinical trials|patient reported outcomes|dermatology education|evidence based dermatology|skin quality of life|skin rehabilitation|contact dermatitis|cosmetic allergy|pruritus|melanocytic nevi|acne severity|acne scars|chemical peels|sensitive skin|emollients|rosacea|melasma|sunburn|photoprotection|topical pharmacokinetics|transdermal drug delivery|cutaneous drug delivery|topical formulations|skin metabolism|skin pharmacology|skin absorption|topical bioavailability|skin biomarkers|skin proteomics|cutaneous biology|epidermal homeostasis|skin development|skin lipids|collagen synthesis|elastin|skin glycation|skin antioxidants|skin extracellular matrix|skin enzymes|epidermal differentiation|skin barrier function|keratinization|filaggrin|cosmetic safety|cosmetic efficacy|cosmetic ingredients|cosmetic products|cosmeceuticals|fragrance allergy|fragrance allergens|fragrances|essential oils|linalool|limonene|fragrance contact dermatitis|skin sensitization|skin models|human skin equivalents|skin toxicity|skin irritation|skin measurements|skin hydration|skin elasticity|skin microtopography|skin imaging|dermoscopy|confocal microscopy|optical coherence tomography|multiphoton microscopy|skin ultrasound|skin spectroscopy|skin histology|skin microscopy|skin color|skin surface pH|skin capacitance|cosmetic emulsions|nanoemulsions|liposomes|lipid nanoparticles|skin delivery|cosmetic formulation|sunscreen formulations|encapsulation|surfactants|rheology|moisturizers|skin penetration|retinoids|vitamin C|peptides|squalene|hyaluronic acid|niacinamide|ceramides|photoaging').split('|'))
}
async function collect(){while(topics.length){
 const t=topics.shift();
 try{
 const u=new URL('https://www.ebi.ac.uk/europepmc/webservices/rest/search');
 u.search=new URLSearchParams({query:'TITLE:"'+t+'" AND (TITLE_ABS:skin OR TITLE_ABS:epidermal OR TITLE_ABS:cutaneous) AND OPEN_ACCESS:Y AND LICENSE:"cc by" AND HAS_ABSTRACT:Y AND SRC:MED NOT PUB_TYPE:"Retracted Publication"',format:'json',resultType:'core',pageSize:45});
 const data=await (await fetch(u,{signal:AbortSignal.timeout(9000)})).json();
 let n=0;
 for(const p of data.resultList.result.filter(p=>/^PMC\d+$/.test(p.pmcid)&&p.license==='cc by'&&p.pmcid&&p.doi&&/\b(skin|epidermal|dermal|cutaneous|dermatolog|keratinocyte|melasma|acne|rosacea|photoaging|sunscreen|dermoscop)/i.test(p.title+" "+p.abstractText)&&!/pets|glioblastoma|amphibian|e-skin|fish skin|poultry|broiler|porcine meat|alzheimer|masld|ulcerative colitis|dog skin|canine|bovine|food packaging|wastewater|retract|withdraw|protocol|correction|preprint|erratum/i.test(p.title)).sort((a,b)=>Number(/review/i.test(b.pubTypeList.pubType.join()))-Number(/review/i.test(a.pubTypeList.pubType.join()))).slice(0,12)){
 const f=dir+p.pmcid;
 try{if(process.argv.includes('--expand')&&fs.existsSync(f+'.xml'))continue;if(!fs.existsSync(f+'.xml')){
 const res=await fetch('https://www.ebi.ac.uk/europepmc/webservices/rest/'+p.pmcid+'/fullTextXML',{signal:AbortSignal.timeout(9000)});
 if(!res.ok)continue;
 const xml=await res.text();
 if(!xml.includes('</body>')||!xml.includes('creativecommons.org/licenses/by/'))continue;
 fs.writeFileSync(f+'.json',JSON.stringify(p));fs.writeFileSync(f+'.xml',xml)
 }
 if(++n===(process.argv.includes('--expand')?4:6))break
 }catch{console.warn(p.pmcid,"download failed")}
 }
 console.log(t,n)
 }catch(e){console.log(t,e.message)}
}}
topics.splice(0,topics.length,...new Set(topics));
await Promise.all(Array.from({length:5},collect))

