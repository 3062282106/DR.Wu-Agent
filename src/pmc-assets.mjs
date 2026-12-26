import {load} from 'cheerio';

const clean=s=>String(s||'').replace(/\s+/g,' ').trim();
const by=/^https?:\/\/creativecommons\.org\/licenses\/by\/([234]\.0)\/?$/i;
// Keep captions which indicate instrument readouts, not identifiable clinical photos
// or article-selection diagrams. Existing foundation records have their own pipeline.
export function suitablePmcFigure(x){
 return !/photograph|clinical (pictures?|images?|improvement|manifestations?|presentation)|representative (photos?|pictures?)|typical case|facial lesion|\bfaces?\b|\bcheek\b|consent|stock photo|private collection|portrait|forehead|periorbital|nasolabial|facial appearance|clinical case|prisma|study selection|literature search|flow (chart|diagram) of (the )?(study|inclusion|search)/i.test(x.caption);
}
function attribution(node){
 const links=[node.attr('xlink:href'),...node.text().match(/https?:\/\/creativecommons\.org\/licenses\/[a-z-]+\/[0-9.]+\/?/gi)||[]].filter(Boolean);
 if(!links.length||links.some(url=>!by.test(url))||/non.?commercial|no derivatives|share.?alike|CC BY[- ](?:NC|ND|SA)/i.test(node.text()))return '';
 return 'https://creativecommons.org/licenses/by/'+by.exec(links[0])[1]+'/';
}

// Read publisher metadata from each article, never from a neighboring article in the batch.
export function paperAssets(xml){
 const $=load(xml,{xmlMode:true}),out=[];
 for(const article of $('pmc-articleset > article').toArray()){
  const a=$(article),m=a.children('front').children('article-meta');
  const attr=type=>clean(m.children('article-id[pub-id-type="'+type+'"]').first().text());
  const id='PMC'+(attr('pmcid')||attr('pmc')||attr('pmcaid')).replace(/^PMC/i,'');
  if(!/^PMC\d+$/.test(id))continue;
  const version=attr('pmcid-ver')||id+'.1';
  const title=clean(m.find('title-group > article-title').first().text());
  const names=m.children('contrib-group').find('contrib[contrib-type="author"]').toArray().map(x=>{
   const n=$(x).children('name').first();
   return clean(n.children('surname').text()+' '+n.children('given-names').text())||clean($(x).children('collab').text());
  }).filter(Boolean);
  const authors=names.slice(0,8).join(', ')+(names.length>8?' et al.':'');
  const licenses=m.children('permissions').children('license');
  const license=licenses.length===1?attribution(licenses):'';
  const type=a.attr('article-type')||'';
  const body=a.children('body'),nodes=body.find('fig'),figures=[];
  const info={id,authors,license,type,doi:attr('doi'),abstractEnd:m.children('abstract').find('p').length,
   figureCount:nodes.filter((i,e)=>!!$(e).children('caption').text()).length,figures};
  out.push(info);
  if(!authors||!license||!/^PMC\d+\.\d+$/.test(version)||version.split('.')[0]!==id||
    /case report|retract|withdrawn|corrigendum|erratum/i.test(title+' '+type)||
    !/skin|derma|epiderm|cutaneous|acne|melan|cosmetic|photoag|stratum corneum|sebace|keratinocyte|sunscreen|rosacea|melasma|collagen|pigment|wrinkle|seb[oau]|hair follicle/i.test(title+' '+m.children('kwd-group').text()))continue;
  for(const el of nodes.toArray()){
   const n=$(el),key=n.attr('id'),file=n.children('graphic').first().attr('xlink:href'),caption=clean(n.children('caption').text());
   if(!/^[\w.-]{1,100}$/.test(key||'')||!/^[-\w.]+\.jpe?g$/i.test(file||'')||caption.length<20||n.find('permissions,attrib,license,credit').length||
    /reproduc|permission|adapted|courtesy|copyright|©|licensed|created with|biorender|from ref|reprinted|patient|portrait|face of|facial (photo|image)|clinical (photo|image)|case report|year.old|provided by|photograph of|modified from|taken from|stock image|child|infant|nude|genital|breast|vulva/i.test(n.text()))continue;
   const kind=/dermoscop|confocal|microscop|histolog|immunofluorescen|staining|micrograph|tomography|ultrasound|raman|immunohistochem|H&E|trichrome/i.test(caption)?'显微与仪器':
     /hydration|water loss|tewl|elasticity|erythema|wrinkle|pigmentation|skin barrier|ceramide|epiderm|corneum|melanin|sebaceous|skin thickness|collagen/i.test(caption)?'指标与结果':
     /schematic|mechanism|pathway|illustrat|diagram|structure/i.test(caption)?'机制与结构':'';
   if(!kind)continue;
   const candidate={id,title,authors,doi:info.doi,year:clean(m.find('pub-date > year').first().text()),license,
    figure:'https://pmc.ncbi.nlm.nih.gov/articles/'+id+'/figure/'+key+'/',label:clean(n.children('label').text())||key,
    caption,type:kind,src:'https://pmc-oa-opendata.s3.amazonaws.com/'+version+'/'+file,name:id+'-'+key+'.jpg'};
   if(suitablePmcFigure(candidate))figures.push(candidate);
  }
 }
 return out;
}
