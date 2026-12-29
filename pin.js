'use strict';
const fs=require('node:fs'),crypto=require('node:crypto');
module.exports=function pin(raw,files){
  const hash=()=>crypto.createHash('sha256');
  const job=hash().update(hash().update(raw).digest());
  const buf=Buffer.alloc(1024*1024);
  for(const file of files){
    const h=hash(),fd=fs.openSync(file,'r');
    try{let n;while((n=fs.readSync(fd,buf,0,buf.length,null)))h.update(buf.subarray(0,n));}
    finally{fs.closeSync(fd);}
    job.update(h.digest());
  }
  return job.digest('hex');
};
