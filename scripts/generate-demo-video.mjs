// Optional development tool. Requires Chrome and the local frontend on port 5173.
// Generates only synthetic geometry; never imports surveillance footage.
import {chromium} from '@playwright/test';
import{writeFile}from'node:fs/promises';
const browser=await chromium.launch({headless:true,channel:'chrome'});const page=await browser.newPage();await page.goto('http://localhost:5173');
const result=await page.evaluate(async()=>{
const canvas=document.createElement('canvas');canvas.width=640;canvas.height=360;canvas.style.position='fixed';canvas.style.inset='0';canvas.style.zIndex='999999';document.body.append(canvas);const ctx=canvas.getContext('2d');const stream=canvas.captureStream(20);const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'});const chunks=[];const done=new Promise((resolve,reject)=>{recorder.ondataavailable=e=>chunks.push(e.data);recorder.onstop=()=>resolve(new Blob(chunks,{type:'video/webm'}));recorder.onerror=reject;});recorder.start();
for(let i=0;i<100;i++){ctx.fillStyle='#141925';ctx.fillRect(0,0,640,360);ctx.fillStyle='#323b4e';ctx.fillRect(0,95,640,180);ctx.fillStyle='#ab8afa';ctx.fillRect(40+Math.min(i,50)*4,125,90,45);ctx.fillStyle='#85d1b0';ctx.fillRect(500-Math.min(i,50)*4,200,90,45);if(i>50&&i<70){ctx.fillStyle='#f4a1a1';ctx.fillRect(180,80,300,205);}ctx.fillStyle='white';ctx.font='bold 18px sans-serif';ctx.fillText('SHINRAI / SYNTHETIC TRAFFIC DEMO',20,35);ctx.font='14px sans-serif';ctx.fillText('Not real footage. Test the review workflow.',20,330);await new Promise(r=>setTimeout(r,50));}
recorder.stop();const blob=await done;stream.getTracks().forEach(t=>t.stop());canvas.remove();return{size:blob.size,base64:await new Promise(r=>{let fr=new FileReader();fr.onload=()=>r(fr.result.split(',')[1]);fr.readAsDataURL(blob);})};});
await writeFile('frontend/public/demo/synthetic-traffic.webm',Buffer.from(result.base64,'base64'));console.log('Saved real WebM bytes:',result.size);await browser.close();
