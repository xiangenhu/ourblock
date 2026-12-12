import {isDeepStrictEqual} from 'node:util';
const declared=['text','speech'];
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
export function parseCapacityIntent(value){
 if(value===undefined)return undefined;
 if(typeof value!=='string'||value.length>32)fail('Invalid AI save intent.');
 const capabilities=value==='none'?[]:value.split(',');
 if(capabilities.some(cap=>!declared.includes(cap))||new Set(capabilities).size!==capabilities.length)fail('Choose declared AI save capacities.');
 return {capabilities};
}
export function activatedCapacities(document,current,options){
 const changed=declared.filter(cap=>!isDeepStrictEqual(document?.capacities?.[cap],current?.capacities?.[cap]));
 if(options===undefined)return changed; // Legacy SDKs infer activation from a real delta.
 const capabilities=options?.capabilities;
 if(!Array.isArray(capabilities)||capabilities.length>declared.length||capabilities.some(cap=>!declared.includes(cap))||new Set(capabilities).size!==capabilities.length)fail('Choose declared AI save capacities.');
 if(changed.some(cap=>!capabilities.includes(cap)))fail('AI save intent does not match the changed capacities.',403);
 return [...capabilities];
}
