'use strict';
// Claude Opus API draft, tightened by GPT for all-tier structural validation.
// Strict canonical Praat long/short text only. No file I/O, no auto-selection.
const TOL=1e-9, REST='REST';
const LIMITS=Object.freeze({chars:2e6,tokens:350000,tiers:128,items:20000,totalItems:50000});
const NUM_RE=/^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;
const fail=m=>{throw Error('TextGrid: '+m);};
function tokenize(text){
  const toks=[];let i=0,line=1;
  const ws=c=>c===' '||c==='\t'||c==='\r'||c==='\n'||c==='\f'||c==='\v'||c==='\u00a0'||c==='\ufeff';
  while(i<text.length){
    const c=text[i];if(c==='\n'){line++;i++;continue;}if(ws(c)){i++;continue;}
    if(c==='!'){while(i<text.length&&text[i]!=='\n'&&text[i]!=='\r')i++;continue;}
    if(c==='"'){
      const startLine=line;let s='';i++;
      for(;;){
        if(i>=text.length)fail(`unterminated string starting on line ${startLine}`);
        const d=text[i];
        if(d==='"'){if(text[i+1]==='"'){s+='"';i+=2;continue;}i++;break;}
        if(d==='\n')line++;
        s+=d;i++;
      }
      if(i<text.length&&!ws(text[i])&&text[i]!=='!')fail(`line ${line}: unexpected character directly after quote`);
      toks.push({str:true,v:s,line:startLine});
    }else{
      const start=i;
      while(i<text.length&&!ws(text[i])&&text[i]!=='"'&&text[i]!=='!')i++;
      if(i<text.length&&text[i]==='"')fail(`line ${line}: missing delimiter before quoted string`);
      toks.push({str:false,v:text.slice(start,i),line});
    }
    if(toks.length>LIMITS.tokens)fail('file exceeds token limit');
  }
  return toks;
}
function parseTextGrid(text,tierName){
  if(typeof text!=='string'||text.length===0)fail('input must be decoded Unicode text');
  if(typeof tierName!=='string'||tierName.trim()==='')fail('an explicitly named IntervalTier is required');
  if(text.length>LIMITS.chars)fail('input exceeds character limit');
  if(text.includes('\u0000'))fail('NUL in input; binary TextGrid is unsupported');
  const toks=tokenize(text);let p=0,totalItems=0;
  const desc=t=>JSON.stringify(t.v.length>120?t.v.slice(0,120)+'…':t.v);
  const next=()=>{if(p>=toks.length)fail('unexpected end of file; truncated or inconsistent counts');return toks[p++];};
  const word=w=>{const t=next();if(t.str||t.v!==w)fail(`line ${t.line}: expected '${w}', got ${desc(t)}`);};
  const str=what=>{const t=next();if(!t.str)fail(`line ${t.line}: expected quoted string for ${what}`);return t.v;};
  const num=what=>{const t=next();if(t.str||!NUM_RE.test(t.v))fail(`line ${t.line}: expected number for ${what}`);const v=Number(t.v);if(!Number.isFinite(v))fail(`non-finite ${what}`);return v;};
  const int=(what,max)=>{const t=next();if(t.str||!/^\d+$/.test(t.v))fail(`line ${t.line}: expected nonnegative integer for ${what}`);const n=Number(t.v);if(!Number.isSafeInteger(n)||n>max)fail(`${what} exceeds limit ${max}`);return n;};
  let fileType,objClass;
  if(toks.length&&!toks[0].str&&toks[0].v==='File'){
    word('File');word('type');word('=');fileType=str('file type');
    word('Object');word('class');word('=');objClass=str('object class');
  }else{fileType=str('file type');objClass=str('object class');}
  if(fileType!=='ooTextFile'&&fileType!=='ooTextFile short')fail('unsupported text file type');
  if(objClass!=='TextGrid')fail('expected TextGrid object class');
  const long=fileType==='ooTextFile'&&p<toks.length&&!toks[p].str&&toks[p].v==='xmin';
  const lab=(...ws)=>{if(long)ws.forEach(word);};
  lab('xmin','=');const xmin=num('grid xmin');
  lab('xmax','=');const xmax=num('grid xmax');
  if(!(xmax>xmin))fail('grid xmax must be greater than xmin');
  if(xmin!==0)fail('nonzero grid start; create an explicitly zero-based excerpt; no times are shifted');
  lab('tiers?');word('<exists>');lab('size','=');const nTiers=int('tier count',LIMITS.tiers);
  if(!nTiers)fail('TextGrid has no tiers');
  lab('item','[]:');
  const names=new Set();let found=null;
  for(let k=1;k<=nTiers;k++){
    lab('item',`[${k}]:`);lab('class','=');const cls=str('tier class');
    lab('name','=');const name=str('tier name');
    if(names.has(name))fail(`duplicate tier name ${JSON.stringify(name)}`);names.add(name);
    lab('xmin','=');const tmin=num('tier xmin');
    lab('xmax','=');const tmax=num('tier xmax');
    if(tmax<tmin||tmin<xmin-TOL||tmax>xmax+TOL)fail(`invalid time domain for tier ${JSON.stringify(name)}`);
    if(cls==='IntervalTier'){
      lab('intervals:','size','=');const cnt=int('interval count',LIMITS.items);
      totalItems+=cnt;if(totalItems>LIMITS.totalItems)fail('total interval/point count exceeds limit');
      if(!cnt)fail(`interval tier ${JSON.stringify(name)} has no intervals`);
      const ivs=[];let prevEnd=null;
      for(let j=1;j<=cnt;j++){
        lab('intervals',`[${j}]:`);
        lab('xmin','=');const a=num('interval xmin');
        lab('xmax','=');const b=num('interval xmax');
        lab('text','=');const label=str('interval text');
        if(!(b>a)||a<tmin-TOL||b>tmax+TOL)fail(`tier ${JSON.stringify(name)} interval ${j}: invalid interval duration/domain`);
        if(prevEnd!==null){
          const gap=a-prevEnd;
          if(gap>TOL)fail(`tier ${JSON.stringify(name)} interval ${j}: gap before interval`);
          if(gap < -TOL)fail(`tier ${JSON.stringify(name)} interval ${j}: overlap`);
        }
        prevEnd=b;
        // Preserve the exact original text except an intentionally blank
        // label represents an explicit rest. No confidence is inferred.
        if(name===tierName)ivs.push({startSeconds:a,endSeconds:b,phone:label.trim()===''?REST:label});
      }
      if(name===tierName){
        if(Math.abs(tmin-xmin)>TOL||Math.abs(tmax-xmax)>TOL||
          Math.abs(ivs[0].startSeconds-xmin)>TOL||Math.abs(ivs.at(-1).endSeconds-xmax)>TOL)
          fail(`selected tier ${JSON.stringify(name)} must cover the entire grid`);
        found=ivs;
      }
    }else if(cls==='TextTier'){
      if(name===tierName)fail(`tier ${JSON.stringify(name)} is a point tier; select an IntervalTier`);
      lab('points:','size','=');const cnt=int('point count',LIMITS.items);
      totalItems+=cnt;if(totalItems>LIMITS.totalItems)fail('total interval/point count exceeds limit');
      let previous=-Infinity;
      for(let j=1;j<=cnt;j++){
        if(long){word('points');word(`[${j}]:`);const t=next();if(t.str||!['number','time'].includes(t.v))fail('expected point time label');word('=');}
        const time=num('point time');lab('mark','=');str('point mark');
        if(time<tmin-TOL||time>tmax+TOL||time<=previous)fail(`tier ${JSON.stringify(name)} point ${j}: invalid or unordered point time`);
        previous=time;
      }
    }else fail(`unknown tier class ${JSON.stringify(cls)}`);
  }
  if(p!==toks.length)fail(`line ${toks[p].line}: trailing data after last tier; check counts`);
  if(!found)fail(`no IntervalTier named exactly ${JSON.stringify(tierName)}`);
  return {xmin,xmax,tierName,intervals:found};
}
module.exports={parseTextGrid,REST,LIMITS};
