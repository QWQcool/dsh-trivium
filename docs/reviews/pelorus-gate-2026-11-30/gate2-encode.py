import json
from pathlib import Path
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer
from hit_encode import encode,tok
d=Path(__file__).resolve().parent
raw=json.loads((d/'gate2-fixture.json').read_text(encoding='utf-8'))
base=Tokenizer.from_file(str(d/'tokenizer.json'))
base.enable_padding(pad_id=0,pad_token='[PAD]')
base.enable_truncation(max_length=256)
s=ort.InferenceSession(str(d/'minilm.onnx'),providers=['CPUExecutionProvider'])
def base_encode(xs):
    b=base.encode_batch(xs)
    v={k:np.array([getattr(x,a) for x in b],dtype=np.int64) for k,a in [('input_ids','ids'),('attention_mask','attention_mask'),('token_type_ids','type_ids')]}
    h=s.run(None,{k:x for k,x in v.items() if k in {i.name for i in s.get_inputs()}})[0]
    m=v['attention_mask'][:,:,None]
    return ((h*m).sum(1)/m.sum(1)).tolist()
out={}
for lang,f in raw.items():
    n=len(f['rows'])
    xs=[h+'\n'+t for _,h,t in f['rows']]+[q for q,_ in f['q']]
    content=[i for q,_ in f['q'] for i in tok.encode(q).ids if i not in (101,102,0)]
    out[lang]={'hit':encode(xs).tolist(),'base':base_encode(xs),'unknownQueryTokens':content.count(100),'totalQueryTokens':len(content)}
(d/'gate2-vectors.json').write_text(json.dumps(out),encoding='utf-8')
