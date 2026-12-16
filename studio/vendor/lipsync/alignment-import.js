#!/usr/bin/env node
'use strict';
// Local review-only TextGrid import; no network, audio or picture processing.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {TextDecoder}=require('node:util');
const {buildAlignmentPreview}=require('./build-alignment-preview');
const ROOT=String.raw`C:\Users\jason`, LIMIT=4*1024*1024;
function inside(value){
  const rel=path.relative(ROOT,value);
  if(rel===''||path.isAbsolute(rel)||rel==='..'||rel.startsWith('..'+path.sep)||
      value.split(/[\\/]/).some(x=>/^onedrive/i.test(x)))throw Error('Use an approved local path below the user folder, outside OneDrive.');
  return value;
}
function local(value,ext,existing){
  if(typeof value!=='string'||!path.isAbsolute(value)||value.includes('\0')||/^(?:\\\\|\/\/)/.test(value)||
      path.extname(value).toLowerCase()!==ext)throw Error('Expected an absolute local file with '+ext+' extension.');
  const absolute=inside(path.resolve(value));
  const actual=inside(existing?fs.realpathSync(absolute):path.join(fs.realpathSync(path.dirname(absolute)),path.basename(absolute)));
  if(path.extname(actual).toLowerCase()!==ext)throw Error('Resolved file extension differs.');
  if(existing&&!fs.statSync(actual).isFile())throw Error('Input must be a regular local file.');
  if(!existing&&fs.existsSync(actual))throw Error('Output already exists; choose a new name.');
  return actual;
}
function readBounded(file){
  const handle=fs.openSync(file,'r');
  try{
    const info=fs.fstatSync(handle);
    if(!info.isFile()||info.size>LIMIT)throw Error('Input is not a regular file or exceeds 4 MiB.');
    const buf=Buffer.alloc(LIMIT+1); let n=0;
    while(n<buf.length){const k=fs.readSync(handle,buf,n,buf.length-n,null);if(k===0)break;n+=k;}
    if(n>LIMIT)throw Error('Input grew beyond 4 MiB while reading.');
    return buf.subarray(0,n);
  }finally{fs.closeSync(handle);}
}
function decodeText(buf){
  let encoding='utf-8',offset=0;
  if(buf.length>=2&&buf[0]===0xff&&buf[1]===0xfe){encoding='utf-16le';offset=2;}
  else if(buf.length>=2&&buf[0]===0xfe&&buf[1]===0xff){encoding='utf-16be';offset=2;}
  else if(buf.length>=3&&buf[0]===0xef&&buf[1]===0xbb&&buf[2]===0xbf)offset=3;
  let text;
  try{text=new TextDecoder(encoding,{fatal:true}).decode(buf.subarray(offset));}
  catch{throw Error('Unsupported/invalid Unicode TextGrid. Export UTF-8 or BOM-marked UTF-16 text.');}
  if(text.includes('\0'))throw Error('Binary or unsupported TextGrid; export a text file.');
  return text;
}
function createExclusive(file,body){
  const temp=inside(path.join(path.dirname(file),'.alignment-preview-'+crypto.randomUUID()+'.tmp'));
  let fd,created=false;
  try{
    fd=fs.openSync(temp,'wx');created=true;
    fs.writeFileSync(fd,body,'utf8');fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
    fs.linkSync(temp,file); // exclusive publication; never replace an existing file
  }finally{if(fd!==undefined)fs.closeSync(fd);if(created)fs.unlinkSync(temp);}
}
function main(args){
  if(args.length===1&&['--help','-h'].includes(args[0])){
    console.log('Usage: node alignment-import.js INPUT.TextGrid NEW.json --tier NAME --fps 24|25|30 --frames N [--run]\nDefault is read-only dry-run. Outputs require review and are never approved render plans.');return 0;
  }
  if(args.length<2)throw Error('Provide input and NEW output paths; see --help.');
  const input=local(args[0],'.textgrid',true),out=local(args[1],'.json',false);
  const seen=new Set(),opts={};let execute=false;
  for(let i=2;i<args.length;i++){
    const k=args[i];if(seen.has(k))throw Error('Duplicate option '+k);seen.add(k);
    if(k==='--run'){execute=true;continue;}
    if(!['--tier','--fps','--frames'].includes(k)||i+1>=args.length||args[i+1].startsWith('--'))throw Error('Unknown/incomplete option '+k);
    opts[k]=args[++i];
  }
  if(typeof opts['--tier']!=='string'||!opts['--tier'].trim()||
    !/^(24|25|30)$/.test(opts['--fps']||'')||!/^\d+$/.test(opts['--frames']||''))throw Error('Explicit --tier, supported --fps and integer --frames required.');
  const fps=Number(opts['--fps']),totalFrames=Number(opts['--frames']);
  if(!Number.isSafeInteger(totalFrames)||totalFrames<1||totalFrames>fps*60*20)throw Error('Invalid exact frame count (1–20 minutes).');
  const bytes=readBounded(input),text=decodeText(bytes);
  const review=buildAlignmentPreview({text,tierName:opts['--tier'],fps,totalFrames});
  if(review.approved!==false||review.renderReady!==false)throw Error('Review gate was not preserved; no output created.');
  const result={...review,inputFile:path.basename(input),inputSha256:crypto.createHash('sha256').update(bytes).digest('hex')};
  const body=JSON.stringify(result,null,2)+'\n';
  if(execute)createExclusive(out,body);
  console.log(JSON.stringify({status:execute?'PREVIEW SAVED — NOT APPROVED':'DRY RUN — NOT APPROVED',tier:opts['--tier'],fps,totalFrames,warningCount:review.diagnostics?.length??null,approved:false,renderReady:false,requiresReview:true,inputSha256:result.inputSha256,output:execute?out:null,apiCalls:0},null,2));
  return 0;
}
if(require.main===module){try{process.exitCode=main(process.argv.slice(2));}catch(e){console.error('Error: '+e.message);process.exitCode=1;}}
module.exports={main,decodeText};
