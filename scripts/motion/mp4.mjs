/** Minimal ISO BMFF muxer for deterministic WebCodecs AVC/AAC exports.
 * Each track uses one contiguous chunk. Realtime AVC encoding avoids B frames.
 */
const cat = (...parts) => { const out = new Uint8Array(parts.reduce((n,p)=>n+p.length,0)); let at=0; for(const part of parts){out.set(part,at);at+=part.length;}return out; };
const zero = n => new Uint8Array(n);
const u16 = n => new Uint8Array([(n>>>8)&255,n&255]);
const u32 = n => new Uint8Array([(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255]);
const str = value => new TextEncoder().encode(value);
const box = (type,...parts) => {const data=cat(...parts);return cat(u32(data.length+8),str(type),data);};
const full = (type,flags,...parts) => box(type,u32(flags),...parts);
const matrix=cat(u32(65536),u32(0),u32(0),u32(0),u32(65536),u32(0),u32(0),u32(0),u32(0x40000000));
const descriptor=(tag,data)=>cat(new Uint8Array([tag,data.length]),data);
function audioDescription(config){return full('esds',0,descriptor(3,cat(u16(2),new Uint8Array([0]),descriptor(4,cat(new Uint8Array([0x40,0x15,0,0,0]),u32(192000),u32(160000),descriptor(5,config))),descriptor(6,new Uint8Array([2])))));}
function entry(track){if(track.type==='video')return box('avc1',zero(6),u16(1),zero(16),u16(track.width),u16(track.height),u32(0x480000),u32(0x480000),zero(4),u16(1),zero(32),u16(24),u16(65535),box('avcC',track.config));
 return box('mp4a',zero(6),u16(1),zero(8),u16(2),u16(16),zero(4),u32(track.scale*65536),audioDescription(track.config));}
function trak(track,id,offset,duration){const {samples}=track;const video=track.type==='video';const total=Math.round(duration*track.scale);const nominal=video?track.scale/60:1024;const regular=Math.min(samples.length-1,Math.floor(total/nominal));const last=total-regular*nominal;
 if(regular!==samples.length-1||last<=0)throw new Error('Unexpected sample timing for '+track.type);
 const stts=full('stts',0,u32(last===nominal?1:2),u32(last===nominal?samples.length:regular),u32(nominal),...(last===nominal?[]:[u32(1),u32(last)]));
 const keys=samples.map((s,i)=>s.key?i+1:0).filter(Boolean);
 const stbl=box('stbl',full('stsd',0,u32(1),entry(track)),stts,full('stsc',0,u32(1),u32(1),u32(samples.length),u32(1)),full('stsz',0,u32(0),u32(samples.length),...samples.map(s=>u32(s.data.length))),full('stco',0,u32(1),u32(offset)),...(video?[full('stss',0,u32(keys.length),...keys.map(u32))]:[]));
 const minf=box('minf',video?full('vmhd',1,zero(8)):full('smhd',0,zero(4)),box('dinf',full('dref',0,u32(1),full('url ',1))),stbl);
 return box('trak',full('tkhd',7,zero(8),u32(id),zero(4),u32(duration*1000),zero(8),zero(4),u16(video?0:256),zero(2),matrix,u32((track.width||0)*65536),u32((track.height||0)*65536)),box('mdia',full('mdhd',0,zero(8),u32(track.scale),u32(total),u16(0x55c4),zero(2)),full('hdlr',0,zero(4),str(video?'vide':'soun'),zero(12),str(video?'SHINRAI Motion\0':'SHINRAI Original Sound\0')),minf));
}
export function muxMp4(tracks,duration=15){const ftyp=box('ftyp',str('isom'),u32(512),str('isomiso2avc1mp41'));let offset=ftyp.length+8;const traks=tracks.map((track,i)=>{const data=trak(track,i+1,offset,duration);offset+=track.samples.reduce((n,s)=>n+s.data.length,0);return data;});const mdat=box('mdat',...tracks.flatMap(track=>track.samples.map(s=>s.data)));const moov=box('moov',full('mvhd',0,zero(8),u32(1000),u32(duration*1000),u32(65536),u16(256),zero(10),matrix,zero(24),u32(tracks.length+1)),...traks);
 // Fast-start layout: move moov ahead of mdat and shift the single chunk offset in each track.
 offset=ftyp.length+moov.length+8;const fastTracks=tracks.map((track,i)=>{const result=trak(track,i+1,offset,duration);offset+=track.samples.reduce((n,s)=>n+s.data.length,0);return result;});return cat(ftyp,box('moov',full('mvhd',0,zero(8),u32(1000),u32(duration*1000),u32(65536),u16(256),zero(10),matrix,zero(24),u32(tracks.length+1)),...fastTracks),mdat);}
