/** Render the original 15s / 1080p / 60fps film using local Chrome WebCodecs.
 * No network assets or paid render service. node scripts/render-brand-film.mjs [--preview]
 */
import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const preview=process.argv.includes('--preview');
const server=createServer(async(req,res)=>{try{if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><body style="margin:0"><canvas id="film" width="1920" height="1080"></canvas></body></html>');return;}const name=req.url?.slice(1);if(!['scene.mjs','mp4.mjs','sound.mjs'].includes(name)){res.writeHead(404);res.end();return;}res.setHeader('Content-Type','text/javascript');res.end(await readFile(root+'scripts/motion/'+name));}catch{res.writeHead(500);res.end();}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-gpu']});
try{
 const page=await browser.newPage({viewport:{width:1920,height:1080}});await page.exposeFunction('progress',message=>console.log(message));await page.goto(`http://127.0.0.1:${server.address().port}`);
 const result=await page.evaluate(async({preview})=>{
  const {drawFrame,DURATION,WIDTH,HEIGHT,FPS}=await import('/scene.mjs');const {muxMp4}=await import('/mp4.mjs');const canvas=document.getElementById('film');const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw new Error('Canvas unavailable in this Chrome renderer.');await document.fonts.ready;
  const posterAt=seconds=>{drawFrame(ctx,seconds);return canvas.toDataURL('image/jpeg',.91).split(',')[1];};const poster=posterAt(1.85);const frames=[1.85,4.8,7.55,10.95,12.65,14.25].map(time=>({time,jpeg:posterAt(time)}));
  const sheet=document.createElement('canvas');sheet.width=1920;sheet.height=720;const sc=sheet.getContext('2d');for(let i=0;i<frames.length;i++){drawFrame(ctx,frames[i].time);sc.drawImage(canvas,(i%3)*640,Math.floor(i/3)*360,640,360);}const contact=sheet.toDataURL('image/jpeg',.92).split(',')[1];
  if(preview)return{poster,frames,contact};
  let videoError;const video={type:'video',width:WIDTH,height:HEIGHT,scale:60000,samples:[],config:null};
  const encoder=new VideoEncoder({output:(chunk,metadata)=>{const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);video.samples.push({data,key:chunk.type==='key',timestamp:chunk.timestamp});if(metadata.decoderConfig?.description)video.config=new Uint8Array(metadata.decoderConfig.description);},error:error=>videoError=error.message});
  encoder.configure({codec:'avc1.42002a',width:WIDTH,height:HEIGHT,bitrate:8500000,framerate:FPS,latencyMode:'realtime',avc:{format:'avc'}});
  for(let i=0;i<DURATION*FPS;i++){drawFrame(ctx,i/FPS);const frame=new VideoFrame(canvas,{timestamp:Math.round(i*1000000/FPS),duration:Math.round(1000000/FPS)});encoder.encode(frame,{keyFrame:i%120===0});frame.close();if(encoder.encodeQueueSize>12)await new Promise(resolve=>encoder.addEventListener('dequeue',resolve,{once:true}));if(i%120===0){await window.progress(`Rendered ${i}/${DURATION*FPS} frames`);await new Promise(r=>setTimeout(r,0));}if(videoError)throw new Error(videoError);}
  await encoder.flush();encoder.close();if(!video.config||video.samples.length!==DURATION*FPS)throw new Error('Incomplete AVC export.');if(video.samples.some((sample,i)=>i&&sample.timestamp<=video.samples[i-1].timestamp))throw new Error('AVC reordered frames; realtime encoder required.');const tracks=[video];let sound='silent';
  if(typeof AudioEncoder!=='undefined'&&(await AudioEncoder.isConfigSupported({codec:'mp4a.40.2',sampleRate:48000,numberOfChannels:2,bitrate:160000})).supported){
   const {synthesize}=await import('/sound.mjs');const {left,right}=synthesize();const audio={type:'audio',scale:48000,samples:[],config:null};let audioError;const ae=new AudioEncoder({output:(chunk,metadata)=>{const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);audio.samples.push({data,key:true,timestamp:chunk.timestamp});if(metadata.decoderConfig?.description)audio.config=new Uint8Array(metadata.decoderConfig.description);},error:e=>audioError=e.message});ae.configure({codec:'mp4a.40.2',sampleRate:48000,numberOfChannels:2,bitrate:160000});
   for(let start=0;start<left.length;start+=1024){const n=Math.min(1024,left.length-start);const pcm=new Float32Array(n*2);pcm.set(left.subarray(start,start+n));pcm.set(right.subarray(start,start+n),n);const data=new AudioData({format:'f32-planar',sampleRate:48000,numberOfFrames:n,numberOfChannels:2,timestamp:Math.round(start*1000000/48000),data:pcm});ae.encode(data);data.close();if(ae.encodeQueueSize>20)await new Promise(r=>ae.addEventListener('dequeue',r,{once:true}));}
   await ae.flush();ae.close();if(audioError)throw new Error(audioError);await window.progress(`Encoded AAC: ${audio.samples.length} packets`);audio.samples=audio.samples.filter(s=>s.timestamp>=0).slice(0,Math.ceil(left.length/1024));if(audio.config&&audio.samples.length===Math.ceil(left.length/1024)){tracks.push(audio);sound='original AAC stereo';}
  }
  const bytes=muxMp4(tracks,DURATION);const base64=await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(new Blob([bytes],{type:'video/mp4'}));});return{poster,frames,contact,base64,summary:{duration:DURATION,width:WIDTH,height:HEIGHT,fps:FPS,frames:video.samples.length,bytes:bytes.length,sound}};
 },{preview});
 await mkdir(root+'frontend/public/motion',{recursive:true});await mkdir(root+'.tools/motion-review',{recursive:true});await writeFile(root+'frontend/public/motion/shinrai-poster.jpg',Buffer.from(result.poster,'base64'));await writeFile(root+'.tools/motion-review/contact-sheet.jpg',Buffer.from(result.contact,'base64'));for(const frame of result.frames)await writeFile(root+`.tools/motion-review/frame-${frame.time}.jpg`,Buffer.from(frame.jpeg,'base64'));
 if(result.base64){await writeFile(root+'frontend/public/motion/shinrai-brand-film.mp4',Buffer.from(result.base64,'base64'));await writeFile(root+'frontend/public/motion/manifest.json',JSON.stringify(result.summary,null,2)+'\n');console.log(JSON.stringify(result.summary));}else console.log('Six storyboard frames and poster rendered.');
}finally{server.closeAllConnections();server.close();await browser.close();}
