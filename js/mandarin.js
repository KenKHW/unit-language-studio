let worker, active;
const panel=document.createElement('dialog');
panel.id='mandarin';
panel.innerHTML=`<h2>華語語音輸入</h2>
<p>每次最多 25 秒。錄音在本機辨識，首次使用需連網下載模型。</p>
<p role="status"></p>
<textarea rows="3" aria-label="校對華語" hidden></textarea>
<label><input type="checkbox" checked> 轉為臺灣繁體字</label>
<label><input type="checkbox"> 填入後翻譯整格華語（限族語欄空白）</label>
<label><input type="checkbox" disabled> 翻譯後合成語音</label>
<small>啟用翻譯或合成會將文字送至族語服務。已有音檔時略過合成。</small>
<div class="tools"><button type="button" class="primary">停止錄音</button><button type="button">取消</button></div>`;
document.body.append(panel);
const status=panel.querySelector('p[role]'),draft=panel.querySelector('textarea');
const [convert,translate,speech]=panel.querySelectorAll('input');
const [ok,cancel]=panel.querySelectorAll('button');
translate.onchange=()=>{speech.disabled=!translate.checked;if(speech.disabled)speech.checked=false;};
function release(job){
  clearInterval(job.timer);
  clearTimeout(job.timeout);
  job.stream?.getTracks().forEach(t=>t.stop());
}
function close(){
  const job=active;
  active=null;
  if(job){
    release(job);
    if(job.pending){worker?.terminate();worker=null;}
  }
  panel.close();
}
cancel.onclick=close;
panel.oncancel=e=>{e.preventDefault();close();};
window.addEventListener('pagehide',close);
function fail(job,message){
  if(active!==job)return;
  release(job);
  if(job.pending){worker?.terminate();worker=null;job.pending=false;}
  ok.disabled=true;
  status.textContent=message;
}
async function processClip(job,blob){
  if(active!==job)return;
  release(job);
  status.textContent='準備本機辨識模型…';
  try{
    const ctx=new OfflineAudioContext(1,16000,16000);
    const samples=(await ctx.decodeAudioData(await blob.arrayBuffer())).getChannelData(0);
    if(active!==job)return;
    if(samples.length<6400 || !samples.some(x=>Math.abs(x)>0.005))
      return fail(job,'錄音太短或沒有聲音，請取消後重試。');
    job.pending=true;
    worker??=new Worker(new URL('./mandarin-worker.js',import.meta.url),{type:'module'});
    const error=()=>fail(job,'模型載入或辨識失敗，請檢查網路和裝置記憶體後重試。');
    job.timeout=setTimeout(error,240000);
    worker.onerror=error;
    worker.onmessage=({data})=>{
      if(active!==job||!job.pending)return;
      if(data.status){status.textContent=data.status;return;}
      if(data.error)return error();
      job.pending=false;
      clearTimeout(job.timeout);
      if(!data.text)return fail(job,'未辨識到華語，請取消後重試。');
      status.textContent='請校對文字，確認後插入原游標位置。';
      draft.value=data.text;draft.hidden=false;
      ok.textContent='填入華語';ok.disabled=false;
      ok.onclick=()=>{
        const text=draft.value.trim();
        if(!text)return;
        if(job.field.maxLength>0&&text.length+job.before.length>job.field.maxLength){
          status.textContent='超過欄位字數限制，請縮短文字。';return;
        }
        const {field,before,pos}=job;
        if(!field.isConnected||field.value!==before)return fail(job,'原欄位已變更，請複製文字後取消。');
        field.setRangeText(text,pos,pos,'end');
        field.dispatchEvent(new Event('input',{bubbles:true}));
        close();field.focus();
        if(!translate.disabled&&translate.checked)job.next(field,speech.checked);
      };
      draft.focus();
    };
    worker.postMessage({samples,convert:convert.checked},[samples.buffer]);
  }catch{fail(job,'無法讀取錄音或啟動模型，請使用新版 Chrome。');}
}
async function start(field,next){
  if(active)return;
  const job=active={field,next,before:field.value,pos:field.dataset.caret==='yes'?field.selectionEnd:field.value.length};
  translate.disabled=!!field.dataset.meta;
  speech.disabled=translate.disabled||!translate.checked;
  panel.showModal();
  draft.hidden=true;draft.value='';
  convert.disabled=false;
  ok.textContent='停止錄音';ok.disabled=true;
  status.textContent='請允許使用麥克風…';
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1}});
    if(active!==job){stream.getTracks().forEach(t=>t.stop());return;}
    job.stream=stream;
    const recorder=new MediaRecorder(stream), chunks=[];
    recorder.ondataavailable=e=>chunks.push(e.data);
    recorder.onerror=()=>{recorder.onstop=null;fail(job,'錄音中斷，請取消後重試。');};
    recorder.onstop=()=>processClip(job,new Blob(chunks,{type:recorder.mimeType}));
    recorder.start();
    let seconds=25;
    status.textContent='錄音中，請說華語…';
    ok.disabled=false;
    ok.onclick=()=>{
      if(recorder.state!=='recording')return;
      ok.disabled=true;convert.disabled=true;
      clearInterval(job.timer);recorder.stop();
    };
    job.timer=setInterval(()=>{
      status.textContent='錄音中，剩下 '+(--seconds)+' 秒';
      if(seconds<=0)ok.click();
    },1000);
  }catch{fail(job,'無法使用麥克風，請檢查權限並使用新版 Chrome。');}
}
export function addMics(root,available,next){
  for(const field of root.querySelectorAll('[data-field="zhHant"],[data-field="translation"],[data-meta="homePractice"]')){
    if(field.dataset.mic)continue;
    field.dataset.mic='yes';
    field.addEventListener('focus',()=>field.dataset.caret='yes');
    const button=document.createElement('button');
    button.type='button';button.className='mandarin-mic';button.textContent='🎙 華語輸入';
    button.onclick=e=>{e.preventDefault();e.stopPropagation();if(available())start(field,next);};
    button.addEventListener('mousedown',e=>e.preventDefault());
    field.after(button);
  }
}