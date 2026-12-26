import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { getRequest } from '@tanstack/react-start/server';
import { entityStore, getCurrentUser, loginUser, registerUser, revokeSession } from './db.server';

export const entityCall = createServerFn({method:'POST'}).validator(z.object({entity:z.string(),action:z.string(),args:z.array(z.any()).default([])})).handler(async ({data})=>{
  const user=await getCurrentUser(getRequest());
  const store=entityStore().entities; const target=store[data.entity]; if(!target) throw new Error('Unknown data entity');
  const write=['create','update','delete','deleteMany','bulkCreate','bulkUpdate'];
  const publicRead=['PlayerMaster'];
  if(write.includes(data.action) && user?.role!=='admin') throw Object.assign(new Error('Administrator access required'),{status:403});
  if(!user && !publicRead.includes(data.entity)) throw Object.assign(new Error('Sign in required'),{status:401});
  if(typeof target[data.action]!=='function') throw new Error('Unsupported database operation');
  return await target[data.action](...data.args);
});
export const authMe = createServerFn({method:'GET'}).handler(async()=>({user:await getCurrentUser(getRequest())}));
export const authLogin = createServerFn({method:'POST'}).validator(z.object({identifier:z.string().min(1).max(254),password:z.string()})).handler(async({data})=>loginUser(data.identifier,data.password));
export const authRegister = createServerFn({method:'POST'}).validator(z.object({email:z.string(),password:z.string(),displayName:z.string().optional()})).handler(async({data})=>{const user=await registerUser(data.email,data.password,data.displayName); const result=await loginUser(data.email,data.password); return {...result,user};});
export const authLogout = createServerFn({method:'POST'}).handler(async()=>{await revokeSession(getRequest());return {success:true};});
