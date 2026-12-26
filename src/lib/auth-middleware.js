import { createMiddleware } from '@tanstack/react-start';
import { getRequest, setResponseStatus } from '@tanstack/react-start/server';
import { getCurrentUser } from './db.server';
import { entityStore } from './db.server';

const withDatabase=(next,request=getRequest())=>next({context:{getDB:()=>entityStore(),request}});
export const authMiddleware=createMiddleware({type:'function'}).client(async({next})=>{const token=typeof window!=='undefined'?localStorage.getItem('arena_access_token'):null;return next({headers:token?{Authorization:`Bearer ${token}`}:{}});}).server(({next,request})=>withDatabase(next,request));
export const databaseRequestMiddleware=createMiddleware({type:'request'}).server(({next,request})=>withDatabase(next,request));
const currentUser=async(context)=>getCurrentUser(context.request||getRequest());
export const requireUser=createMiddleware({type:'function'}).server(async({next,context})=>{const user=await currentUser(context);if(!user){setResponseStatus(401);throw Object.assign(new Error('Unauthorized'),{status:401,code:'UNAUTHORIZED'});}return next({context:{user}});});
export const requireUserRoute=createMiddleware({type:'request'}).server(async({next,context})=>{const user=await currentUser(context);if(!user)return Response.json({error:'Unauthorized'},{status:401});return next({context:{user}});});
export const verifyCaller=()=>createMiddleware({type:'request'}).server(({next})=>next());
