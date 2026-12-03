import*as f from'fs'
const{exp,log,abs,imul}=Math
for(const d of f.readdirSync('/input')){let s=1,F,B,g,r=0,Z=0
const[[W,H],...C]=(f.readFileSync(`/input/${d}/puzzle.txt`)+'').trim().split`
`.map(l=>l.split` `.map(Number).filter(x=>x)),N=W*H,Q=new Float64Array(2*N),E=j=>new Set([j/W|0,H+j%W]),b=j=>Q[2*j]+Q[2*j+1],
L=(g,l,D)=>{Z++;const z=+(l>=H),n=z?H:W,X=t=>z?t*W+l-H:l*W+t,p=[0];for(const v of C[l])p.push(...Array(v).fill(1),0);const m=p.length,r=(Y,p)=>{const U=new Float64Array(n*m),F=new Float64Array(m+1);F[1]=1;for(let t=0;t<n;t++){const i=Y(t),q=Q[i*2+1-z],a=(g[i]&1)/(1+exp(q)),b=(g[i]>>1)/(1+exp(-q));for(let s=m;s;s--)U[t*m+s-1]=F[s]=(p[s-1]?0:F[s])+F[s-1],F[s]*=p[s-1]?b:a}return U},U=r(X,p),V=r(t=>X(n+~t),[...p].reverse());let c
for(let t=n;t--;){const i=X(t);let e=0,y=0;for(let s=m;s--;){const x=U[t*m+s]*V[(n-t)*m+~s];p[s]?y+=x:e+=x}c=g[i]&(e>0|2*(y>0));if(c>2){const x=log(y/e);Q[i*2+z]+=((x>6?6:x<-6?-6:x)-Q[i*2+z])/2}if(g[i]-c)g[i]=c,D.add(i/W|0).add(H+i%W)}return c},
P=(g,D)=>{for(const l of D)if(D.delete(l),!L(g,l,D))return 0;return 1},
S=(g,q)=>{if(!q){if(!P(g,new Set(C.keys())))return 0
if(g.filter(v=>v>2).length<300)for(let k=1,j;k;)for(k=j=0;j<N;j++)for(const v of[1,2])if(g[j]>2){const h=g.slice();h[j]=v;if(!P(h,E(j))){if(g[j]=3-v,!P(g,E(j)))return 0;k=1}}
q=[...g.keys()].filter(j=>g[j]>2).map(j=>[abs(b(j))+(r&&(s=imul(s,1103515245)+12345|0,(s>>>8)/2**23)),j]).sort((a,b)=>b[0]-a[0]).slice(0,16).map(x=>x[1]);if(!q.length)return g}
q=q.filter(j=>g[j]>2);if(!q.length)return S(g);const i=q[0],v=b(i)>0?2:1
for(const w of[v,3-v]){const h=g.slice();h[i]=w;if(P(h,E(i))){const x=S(h,q[1]&&q.slice(1));if(x)return x}}if(++F>B)throw 0;return 0}
for(;;r++)try{F=0;B=20*r+20;g=S(new Int8Array(N).fill(3));break}catch{if(Z>2e5){g=new Int8Array(N);break}}
const o=`/output/${d}`,O=o+'/solution.txt';f.mkdirSync(o);f.writeFileSync(O,[...g].map((v,i)=>'.#'[v>>1]+(i%W>W-2?'\n':'')).join``);f.chmodSync(O,420);f.chmodSync(o,493)}
