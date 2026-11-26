import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import path from 'node:path';
import type { Server } from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
process.env.NODE_ENV='test'; process.env.DEMO_MODE='true'; process.env.JWT_SECRET='community-integration-test-secret-long-enough';
const { createApp } = await import('../dist/app.js'); const { config } = await import('../dist/config.js');
const { seedDemoData } = await import('../dist/services/seed.js'); const { Complaint, Counter } = await import('../dist/models/complaint.js');
const { CommunityComment, CommunityFollow, CommunityReaction } = await import('../dist/models/community.js'); const { Notification } = await import('../dist/models/notification.js');
let db: MongoMemoryServer; let uri: string; let server: Server; let base: string; let citizen: string; let officer: string; let admin: string; let follower: string; let citizenId: string; let followerId: string;
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=','base64');
async function request(url: string, body?: any, cookie='', method?: string) { const form=body instanceof FormData; const result=await fetch(base+url,{method:method||(body===undefined?'GET':'POST'),headers:{Cookie:cookie,...(body!==undefined&&!form?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:form?body:JSON.stringify(body)}:{})});return {status:result.status,data:await result.json(),cookie:result.headers.get('set-cookie')?.split(';')[0]}; }
async function start(){server=createApp().listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));base=`http://127.0.0.1:${(server.address() as any).port}/api`;}
async function stop(){await new Promise<void>(r=>{server.close(()=>r());server.closeAllConnections();});}
const input=()=>({clientRequestId:randomUUID(),title:'Community pothole near garden',description:'A deep pothole on the road near the garden needs repair.',category:'Pothole',hashtags:['ourcity','betterroads'],location:{label:'Community test garden',latitude:28.4,longitude:77.3,source:'MANUAL'}});
async function create(){const r=await request('/complaints',input(),citizen);assert.equal(r.status,201);return r.data.complaint;}
async function comment(id: string,cookie=citizen,body='This needs our attention.',parentId: string|null=null,clientRequestId=randomUUID()){return request(`/community/reports/${id}/comments`,{body,parentId,clientRequestId},cookie);}
before(async()=>{config.uploadDir=await mkdtemp(path.resolve('.data/community-test-'));db=await MongoMemoryServer.create({binary:{version:'8.0.13',downloadDir:path.resolve('.cache/mongodb')}});uri=db.getUri('community');await mongoose.connect(uri);await seedDemoData();await Promise.all([Complaint.init(),Counter.init(),CommunityComment.init(),CommunityFollow.init(),CommunityReaction.init(),Notification.init()]);await start();
 const login=async(email:string)=>(await request('/auth/login',{email,password:config.demoPassword})).cookie!;citizen=await login('citizen@shinrai.demo');officer=await login('officer@shinrai.demo');admin=await login('admin@shinrai.demo');citizenId=(await request('/auth/me',undefined,citizen)).data.user.id;
 const other=await request('/auth/register',{name:'Community Follower',email:`follower-${randomUUID()}@example.com`,password:'CommunityFollower42'});follower=other.cookie!;followerId=other.data.user.id;
});
after(async()=>{if(server)await stop();await mongoose.disconnect();if(db)await db.stop();});
test('every report and original upload is publicly readable before analysis, without exposing private work or account fields',async()=>{
 const body=input();const form=new FormData();for(const [key,value]of Object.entries(body))form.set(key,typeof value==='object'?JSON.stringify(value):value);form.set('images',new Blob([png],{type:'image/png'}),'community.png');const created=await request('/complaints',form,citizen);assert.equal(created.status,201);const item=created.data.complaint;
 await Complaint.updateOne({_id:item.id},{$set:{resolutionNotes:'Internal work notes',workEvidence:[{stage:'BEFORE',kind:'image',storageKey:randomUUID()+'.png',originalName:'internal.png',mimeType:'image/png',size:png.length,uploadedBy:citizenId}]}});
 const feed=await request(`/community/reports?search=${item.complaintId}`);assert.equal(feed.status,200);const report=feed.data.reports[0];assert.equal(report.status,'SUBMITTED');assert.equal(report.author.name,'Aarav Sharma');assert.deepEqual(report.hashtags,['ourcity','betterroads']);assert.equal(report.media.length,1);assert.equal(report.location.latitude,28.4);
 for(const key of ['workEvidence','resolutionNotes','requestHash','notificationOutbox','citizenId','email','events'])assert.equal(report[key],undefined);assert.equal(report.author.email,undefined);
 const media=await fetch(base.replace('/api','')+report.media[0].url);assert.equal(media.status,200);assert.deepEqual(Buffer.from(await media.arrayBuffer()),png);
 const internal=(await Complaint.findById(item.id))!.workEvidence[0];assert.equal((await request(`/community/reports/${item.complaintId}/media/${internal._id}`)).status,404);
 assert.equal((await request(`/complaints/${item.complaintId}`,undefined,follower)).status,404);assert.equal((await request('/community/reports',undefined,'shinrai_session=expired')).status,200);
});
test('public filters use effective linked status, literal search, real nearby coordinates and validated pagination',async()=>{
 const root=await create();const child=await create();await Complaint.updateOne({_id:root.id},{$set:{status:'RESOLVED',urgencyLevel:'HIGH',resolvedAt:new Date(),officerName:'Assigned Official',officerId:new mongoose.Types.ObjectId(),assignedAt:new Date()}});await Complaint.updateOne({_id:child.id},{$set:{parentComplaintId:root.id}});
 const filtered=await request(`/community/reports?status=RESOLVED&search=${child.complaintId}`);assert.equal(filtered.data.total,1);assert.equal(filtered.data.reports[0].status,'RESOLVED');assert.equal(filtered.data.reports[0].assignment.name,'Assigned Official');assert.equal(filtered.data.reports[0].priority,'HIGH');assert.equal((await request(`/community/reports?search=${child.complaintId}&status=OPEN`)).data.total,0);
 const pending=await create();const category=await request(`/community/reports?search=${pending.complaintId}&category=Pothole`);assert.equal(category.data.total,1);assert.equal(category.data.reports[0].category,'Pothole');assert.ok((await request('/community/reports?search=Community%20test%20garden')).data.total>0);assert.ok((await request('/community/discover')).data.categories.find((item:any)=>item.name==='Pothole').count>0);
 assert.equal((await request('/community/reports?search=%5B.*%5D')).data.total,0);assert.ok((await request('/community/reports?latitude=28.4&longitude=77.3')).data.total>0);assert.equal((await request('/community/reports?latitude=0&longitude=0')).data.total,0);
 for(const query of ['page=0','latitude=28.4','status=anything','author=bad'])assert.equal((await request('/community/reports?'+query)).status,400);
});
test('citizens, officers and admins post public comments with trusted badges; anonymous and forged roles are rejected',async()=>{
 const item=await create();assert.equal((await comment(item.complaintId,'')).status,401);
 for(const [cookie,role]of [[citizen,'CITIZEN'],[officer,'OFFICER'],[admin,'ADMIN']] as const){const result=await comment(item.complaintId,cookie);assert.equal(result.status,200);assert.equal(result.data.comment.author.role,role);assert.equal(result.data.comment.author.email,undefined);}
 assert.equal((await request(`/community/reports/${item.complaintId}/comments`,{clientRequestId:randomUUID(),body:'Fake official reply',role:'ADMIN'},citizen)).status,400);
 for(const body of ['', ' '.repeat(3),'x'.repeat(2001)])assert.equal((await comment(item.complaintId,citizen,body)).status,400);
 assert.equal((await request(`/community/reports/${item.complaintId}/comments`)).data.total,3);
});
test('concurrent comment retries create one thread item and one notice for owner and follower, excluding the author',async()=>{
 const item=await create();await request(`/community/reports/${item.complaintId}/follow`,{active:true},follower);const token=randomUUID();const results=await Promise.all([comment(item.complaintId,officer,'We will inspect the road.',null,token),comment(item.complaintId,officer,'We will inspect the road.',null,token)]);assert.ok(results.every(value=>value.status===200));assert.equal(results[0].data.comment.id,results[1].data.comment.id);
 assert.equal((await comment(item.complaintId,officer,'Changed text',null,token)).status,409);assert.equal(await CommunityComment.countDocuments({complaintId:item.id}),1);
 const key=`comment:${results[0].data.comment.id}`;assert.equal(await Notification.countDocuments({key}),2);assert.equal(await Notification.countDocuments({key,userId:citizenId}),1);assert.equal(await Notification.countDocuments({key,userId:followerId}),1);
 await request(`/community/reports/${item.complaintId}/follow`,{active:false},follower);const next=await comment(item.complaintId,officer);assert.equal(await Notification.countDocuments({key:`comment:${next.data.comment.id}`,userId:followerId}),0);
});
test('replies keep parent relationships, reject cross-report parents and enforce a bounded nesting depth',async()=>{
 const item=await create();const other=await create();let root=(await comment(item.complaintId,citizen,'<script>alert(1)</script> stays plain text')).data.comment;
 assert.equal((await comment(other.complaintId,officer,'Invalid reply',root.id)).status,400);
 for(let depth=1;depth<=4;depth++){const reply=await comment(item.complaintId,officer,`Reply level ${depth}`,root.id);assert.equal(reply.status,200);assert.equal(reply.data.comment.depth,depth);assert.equal(reply.data.comment.parentId,root.id);assert.ok(reply.data.comment.parent.body);root=reply.data.comment;}
 assert.equal((await comment(item.complaintId,admin,'One too deep',root.id)).status,400);assert.equal((await request(`/community/reports/${item.complaintId}/comments`)).data.total,5);
});
test('report and comment upvotes are idempotent per user and do not alter duplicate associations',async()=>{
 const item=await create();const entry=(await comment(item.complaintId)).data.comment;
 for(const target of [`reports/${item.complaintId}`,`comments/${entry.id}`]){const path=`/community/${target}/like`;assert.equal((await request(path,{active:true})).status,401);await Promise.all([request(path,{active:true},citizen),request(path,{active:true},citizen)]);assert.equal((await request(path,{active:true},citizen)).data.likes,1);assert.equal((await request(path,{active:true},follower)).data.likes,2);assert.equal((await request(path,{active:false},citizen)).data.likes,1);assert.equal((await request(path,{active:false},citizen)).data.likes,1);}
 assert.equal((await Complaint.findById(item.id))!.parentComplaintId,null);assert.equal((await request(`/community/reports/${item.complaintId}`,undefined,follower)).data.report.liked,true);
});
test('profile bio edits stay scoped to the actor and public profile stats agree with saved data',async()=>{
 assert.equal((await request('/community/profile',{bio:'I care about safer roads.'},follower,'PATCH')).status,200);assert.equal((await request('/community/profile',{bio:'x',role:'ADMIN'},follower,'PATCH')).status,400);assert.equal((await request('/community/profile',{bio:'x'},'','PATCH')).status,401);
 const own=(await request(`/community/profiles/${followerId}`)).data.profile;assert.equal(own.bio,'I care about safer roads.');assert.equal(own.email,undefined);assert.equal(own.role,'CITIZEN');const original=(await request(`/community/profiles/${citizenId}`)).data.profile;assert.equal(original.bio,'');assert.equal(original.stats.reports,await Complaint.countDocuments({citizenId}));assert.equal(original.stats.comments,await CommunityComment.countDocuments({userId:citizenId}));
});
test('comments, following, reactions and notification read state survive API and database reconnect',async()=>{
 const item=await create();await request(`/community/reports/${item.complaintId}/follow`,{active:true},follower);const entry=(await comment(item.complaintId,admin)).data.comment;const notice=(await Notification.findOne({key:`comment:${entry.id}`,userId:followerId}))!;await request(`/notifications/${notice._id}/read`,{},follower,'PATCH');const before=(await request(`/community/reports/${item.complaintId}/comments`)).data;
 await stop();await mongoose.disconnect();await mongoose.connect(uri);await start();assert.deepEqual((await request(`/community/reports/${item.complaintId}/comments`)).data,before);assert.equal((await request(`/community/reports/${item.complaintId}`,undefined,follower)).data.report.following,true);assert.ok((await Notification.findById(notice._id))!.readAt);
});
