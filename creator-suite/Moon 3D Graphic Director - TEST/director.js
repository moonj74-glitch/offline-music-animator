(function(r,f){if(typeof module==='object'&&module.exports)module.exports=f(require('./parser'),require('./validate-intent'),require('./build-scene'),require('../Moon 3D Asset Foundry - TEST/asset-forge'));else r.Direction3=f(r.Direction3Parser,r.Direction3Validate,r.Direction3Build,r.AssetForge)})(typeof self!=='undefined'?self:this,function(P,V,B,D){'use strict';
function fromIntent(input){let intent=V.validate(input);let design=B.build(intent,D);let compiled=D.compile(design);return{intent:JSON.parse(JSON.stringify(intent)),design,plan:compiled.plan,report:compiled.report};}
const fromText=text=>fromIntent(P.parse(text));
/* JSON.parse validates syntax; this bounded walk rejects duplicate (including escaped)
   object keys rather than silently retaining the final conflicting member. */
function fromJSON(text){
 if(typeof text!=='string'||text.length>16000)throw Error('Intent exceeds 16000 characters');
 const value=JSON.parse(text);let i=0;const ws=()=>{while(/[\x20\t\r\n]/.test(text[i]||'')&&i<text.length)i++;};
 function str(){let a=i++;while(i<text.length){let c=text[i++];if(c==='\\'){i++;continue;}if(c==='"')return JSON.parse(text.slice(a,i));}throw Error('Unclosed JSON string');}
 function walk(depth){if(depth>16)throw Error('Intent nesting too deep');ws();if(text[i]==='{'){i++;let keys=new Set();ws();if(text[i]==='}'){i++;return;}for(;;){ws();let key=str();if(keys.has(key))throw Error('Duplicate JSON key: '+key);keys.add(key);ws();i++;walk(depth+1);ws();if(text[i++]==='}')return;}}
 else if(text[i]==='['){i++;ws();if(text[i]===']'){i++;return;}for(;;){walk(depth+1);ws();if(text[i++]===']')return;}}
 else if(text[i]==='"'){str();}else{while(i<text.length&&!/[\x20\t\r\n,\]}]/.test(text[i]))i++;}}
 walk(0);return fromIntent(value);
}
return{fromText,fromIntent,fromJSON};
});