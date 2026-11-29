import sys, wave, numpy as np
f=sys.argv[1]; a=float(sys.argv[2]); b=float(sys.argv[3])
w=wave.open(f); sr=w.getframerate(); x=np.frombuffer(w.readframes(w.getnframes()),dtype=np.int16).astype(np.float32)/32768
# band-limit crude: diff to suppress wind rumble
x=np.diff(x,prepend=0)
hop=int(sr*0.05)
s=int(a*sr); e=int(b*sr)
line=[]
for i in range(s,e,hop):
    r=np.sqrt(np.mean(x[i:i+hop]**2)+1e-12); db=20*np.log10(r)
    line.append(f"{i/sr:5.2f} {db:6.1f} "+"#"*max(0,int((db+70)/1.5)))
print("\n".join(line))
