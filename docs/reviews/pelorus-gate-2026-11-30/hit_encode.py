import os
os.environ['OPENBLAS_NUM_THREADS']='2'
import hashlib, json, struct, sys
from pathlib import Path
import numpy as np
from scipy.special import erf
from tokenizers import Tokenizer
lab=Path(__file__).parent
model=lab/'hit-model'
cfg=json.loads((model/'config.json').read_text())
pool=json.loads((model/'1_Pooling-config.json').read_text())
assert cfg['hidden_act']=='gelu' and cfg['num_hidden_layers']==6 and cfg['hidden_size']==384
assert pool['pooling_mode_mean_tokens'] and not any(v for k,v in pool.items() if k.startswith('pooling_mode_') and k!='pooling_mode_mean_tokens')
data=(model/'model.safetensors').read_bytes()
l=struct.unpack('<Q',data[:8])[0]
meta=json.loads(data[8:8+l])
W={}
for k,v in meta.items():
    if k=='__metadata__': continue
    assert v['dtype']=='F32', (k,v['dtype'])
    start,end=v['data_offsets']
    W[k.removeprefix('bert.')]=np.frombuffer(data[8+l+start:8+l+end],dtype='<f4').reshape(v['shape'])
tok=Tokenizer.from_file(str(model/'tokenizer.json'))
tok.enable_truncation(max_length=256)
tok.enable_padding(pad_id=0,pad_token='[PAD]')
def linear(x,p): return x@W[p+'.weight'].T+W[p+'.bias']
def norm(x,p):
    t=x-x.mean(axis=-1,keepdims=True)
    return t/np.sqrt(np.mean(t*t,axis=-1,keepdims=True)+np.float32(cfg['layer_norm_eps']))*W[p+'.weight']+W[p+'.bias']
def fwd(texts):
    b=tok.encode_batch(texts)
    ids=np.array([x.ids for x in b])
    mask=np.array([x.attention_mask for x in b],dtype=bool)
    ty=np.array([x.type_ids for x in b])
    B,T=ids.shape
    e='embeddings.'
    h=norm(W[e+'word_embeddings.weight'][ids]+W[e+'position_embeddings.weight'][np.arange(T)]+W[e+'token_type_embeddings.weight'][ty],e+'LayerNorm')
    for i in range(6):
        p=f'encoder.layer.{i}.'
        q,k,v=[linear(h,p+'attention.self.'+n).reshape(B,T,12,32).transpose(0,2,1,3) for n in ('query','key','value')]
        s=(q@k.swapaxes(-1,-2))/np.float32(32**.5)
        s=np.where(mask[:,None,None,:],s,np.float32(-1e9))
        a=np.exp(s-s.max(axis=-1,keepdims=True))
        z=((a/a.sum(axis=-1,keepdims=True))@v).transpose(0,2,1,3).reshape(B,T,384)
        h=norm(h+linear(z,p+'attention.output.dense'),p+'attention.output.LayerNorm')
        z=linear(h,p+'intermediate.dense')
        h=norm(h+linear(z*np.float32(.5)*(1+erf(z/np.float32(2**.5))),p+'output.dense'),p+'output.LayerNorm')
    return ((h*mask[:,:,None]).sum(1)/mask.sum(1)[:,None]).astype(np.float32)
def encode(texts):
    out=np.concatenate([fwd(texts[i:i+8]) for i in range(0,len(texts),8)])
    assert np.isfinite(out).all()
    assert (np.sum(out.astype(np.float64)**2,axis=1)/384<1).all()
    return out
