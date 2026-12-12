// The canonical SDK saves a full v2 document, including legacy grant-authorized capacities.
// Only declared uses are editable here; these records do not expand runtime permissions.
import {isDeepStrictEqual} from 'node:util';
export function preserveExtraCapacities(proposed,current,editable) {
 const fail=(message,status)=>{throw Object.assign(Error(message),{status,statusCode:status,expose:true});};
 const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
 if(!record(proposed)||proposed.schemaVersion!=='2.0.0'||!record(proposed.capacities))fail('Choose a valid AI capacity configuration.',400);
 if(!record(current)||current.schemaVersion!=='2.0.0'||!record(current.capacities))fail('The current authorized AI configuration is unavailable. Refresh Profile & AI.',409);
 if(!isDeepStrictEqual(proposed.scope,current.scope)||proposed.revision!==current.revision)fail('Your AI configuration changed. Refresh Profile & AI before saving.',409);
 const protectedKinds=[...new Set([...Object.keys(current.capacities),...Object.keys(proposed.capacities)])].filter(kind=>!editable.includes(kind));
 for(const kind of protectedKinds)if(!isDeepStrictEqual(current.capacities[kind],proposed.capacities[kind]))fail('This app cannot edit, add, or remove an undeclared AI capacity.',403);
 const references=new Set();
 const collect=value=>{if(typeof value==='string')references.add(value);else if(Array.isArray(value))value.forEach(collect);else if(record(value))Object.values(value).forEach(collect);};
 protectedKinds.forEach(kind=>collect(current.capacities[kind]));
 if((proposed.connections!==undefined&&!Array.isArray(proposed.connections))||(current.connections!==undefined&&!Array.isArray(current.connections)))fail('Choose valid AI connection inventory.',400);
 const protectedIds=new Set((current.connections||[]).filter(c=>!editable.includes(c.capability)||references.has(c.id)).map(c=>c.id));
 const inventory=document=>(document.connections||[]).filter(c=>protectedIds.has(c.id)||!editable.includes(c.capability)||references.has(c.id)).map(c=>[c.id,c]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
 if(!isDeepStrictEqual(inventory(current),inventory(proposed)))fail('This app cannot edit, add, or remove connections for an undeclared AI capacity.',403);
 return proposed;
}
