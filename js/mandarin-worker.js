import {pipeline, env} from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js';
import {Converter} from 'https://cdn.jsdelivr.net/npm/opencc-js@1.0.5/dist/esm/full.js';
env.allowLocalModels=false;
env.useBrowserCache=true;
env.backends.onnx.wasm.numThreads=1;
const traditional=Converter({from:'cn',to:'tw'});
let recognize;
self.onmessage=async ({data})=>{
  try {
    recognize ??= await pipeline('automatic-speech-recognition','onnx-community/whisper-base',{
      device:'wasm',dtype:'q8',
      progress_callback:p=>{
        if(p.status==='progress' && p.file.endsWith('.onnx'))
          postMessage({status:'載入'+(p.file.includes('encoder')?'編碼':'解碼')+'模型 '+(p.total?Math.floor(p.loaded*100/p.total)+'%':(p.loaded/1048576).toFixed(1)+' MB')});
      }
    });
    postMessage({status:'正在辨識華語…'});
    const {text}=await recognize(data.samples,{language:'chinese',task:'transcribe'});
    postMessage({text:data.convert?traditional(text.trim()):text.trim()});
  } catch(e){console.error(e);postMessage({error:true});}
};