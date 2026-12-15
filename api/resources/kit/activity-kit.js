(function(){
// Noon activity kit: lets a child draw, write and colour on any HTML activity, and hands the app a finished copy.
var MODE='__MODE__';if(window.__noonKit)return;window.__noonKit=1;
var P=function(m){m.noon=1;try{parent.postMessage(m,'*')}catch(e){}};
var strokes=[],cur=null,on=false,color=MODE==='review'?'#E11D48':'#1E3A8A',size=4,eraser=false,ink,ctx,W=0,H=0,R=1;
function docSize(){var d=document.documentElement,b=document.body||d;return[Math.max(d.scrollWidth,b.scrollWidth,d.clientWidth),Math.max(d.scrollHeight,b.scrollHeight,d.clientHeight)]}
function fit(){var s=docSize();if(s[0]===W&&s[1]===H&&ink)return;W=s[0];H=s[1];R=Math.max(0.5,Math.min(window.devicePixelRatio||1,2,Math.sqrt(16e6/(W*H))));
ink.width=Math.floor(W*R);ink.height=Math.floor(H*R);ink.style.width=W+'px';ink.style.height=H+'px';ctx=ink.getContext('2d');redraw()}
function paint(s){ctx.save();ctx.scale(R,R);ctx.globalCompositeOperation=s.e?'destination-out':'source-over';
if(s.t){ctx.fillStyle=s.c;ctx.font='600 '+(s.w*5+12)+'px system-ui,sans-serif';ctx.textBaseline='top';ctx.fillText(s.t,s.p[0][0],s.p[0][1]);ctx.restore();return}
ctx.strokeStyle=s.c;ctx.lineWidth=s.e?s.w*4:s.w;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();var p=s.p;ctx.moveTo(p[0][0],p[0][1]);
if(p.length===1)ctx.lineTo(p[0][0]+0.1,p[0][1]+0.1);for(var i=1;i<p.length;i++)ctx.lineTo(p[i][0],p[i][1]);ctx.stroke();ctx.restore()}
function redraw(){if(!ctx)return;ctx.clearRect(0,0,ink.width,ink.height);strokes.forEach(paint)}
function pt(e){return[e.pageX,e.pageY]}
function setOn(v){on=v;ink.style.pointerEvents=v?'auto':'none';ink.style.touchAction=v?'none':'auto';ink.style.cursor=v?'crosshair':'default';if(v)fit();ui()}
var bar,btns={};
function b(k,label,html,fn){var x=document.createElement('button');x.type='button';x.title=label;x.setAttribute('aria-label',label);x.innerHTML=html;x.onclick=function(ev){ev.preventDefault();fn()};btns[k]=x;return x}
var COLORS=['#1E3A8A','#111827','#E11D48','#16A34A','#F59E0B','#7C3AED','#0EA5E9','#EC4899'];
function ui(){if(!bar)return;bar.className=on?'open':'';btns.pen.className=on&&!eraser&&!textMode?'sel':'';btns.er.className=on&&eraser?'sel':'';btns.tx.className=on&&textMode?'sel':'';
COLORS.forEach(function(c,i){btns['c'+i].className=(c===color&&!eraser)?'sw sel':'sw'});btns.s.textContent=size>4?'●':'•'}
var textMode=false;
function build(){
var st=document.createElement('style');st.id='noon-kit-style';st.textContent='#noon-kit{position:fixed;left:10px;bottom:10px;z-index:2147483001;display:flex;flex-wrap:wrap;align-items:center;gap:6px;max-width:calc(100vw - 20px);padding:6px;border-radius:26px;background:#fff;box-shadow:0 6px 24px rgba(11,42,53,.22);font:600 14px system-ui,sans-serif}#noon-kit button{width:38px;height:38px;border-radius:19px;border:0;background:#EEF2F7;color:#0B2A35;font-size:18px;line-height:38px;padding:0;cursor:pointer}#noon-kit button.sel{background:#5B3FD9;color:#fff}#noon-kit .sw{width:28px;height:28px;border:3px solid #fff;box-shadow:0 0 0 1px #CBD5E1}#noon-kit .sw.sel{box-shadow:0 0 0 3px #5B3FD9}#noon-kit:not(.open) .x{display:none}#noon-kit .main{background:linear-gradient(135deg,#1E5A6E,#5B3FD9);color:#fff}@media print{#noon-kit{display:none!important}}';
document.head?document.head.appendChild(st):document.documentElement.appendChild(st);
ink=document.createElement('canvas');ink.id='noon-ink';ink.style.cssText='position:absolute;top:0;left:0;z-index:2147483000;pointer-events:none';document.documentElement.appendChild(ink);
ink.addEventListener('pointerdown',function(e){if(!on)return;e.preventDefault();
if(textMode){var t=prompt('Type your words');if(t){strokes.push({t:t,c:color,w:size,p:[pt(e)]});paint(strokes[strokes.length-1])}return}
try{ink.setPointerCapture(e.pointerId)}catch(_){}cur={c:color,w:size,e:eraser,p:[pt(e)]};strokes.push(cur);redraw()});
ink.addEventListener('pointermove',function(e){if(!cur)return;e.preventDefault();var ev=e.getCoalescedEvents?e.getCoalescedEvents():[e];ev.forEach(function(x){cur.p.push(pt(x))});redraw()});
var end=function(){cur=null};ink.addEventListener('pointerup',end);ink.addEventListener('pointercancel',end);
bar=document.createElement('div');bar.id='noon-kit';
bar.appendChild(b('main',on?'Stop drawing':'Draw and write','✏️',function(){setOn(!on)}));btns.main.className='main';
var x=function(el){el.classList.add('x');bar.appendChild(el);return el};
x(b('pen','Pen','🖊️',function(){eraser=false;textMode=false;ui()}));
COLORS.forEach(function(c,i){var s=b('c'+i,'Colour','',function(){color=c;eraser=false;ui()});s.style.background=c;x(s)});
x(b('s','Pen size','•',function(){size=size>4?4:10;ui()}));
x(b('tx','Type words','Aa',function(){textMode=!textMode;eraser=false;ui()}));
x(b('er','Eraser','🧽',function(){eraser=!eraser;textMode=false;ui()}));
x(b('un','Undo','↶',function(){strokes.pop();redraw()}));
x(b('cl','Clear my drawing','🗑️',function(){if(strokes.length&&confirm('Clear everything you drew?')){strokes=[];redraw()}}));
x(b('dn','Done — use the page','✋',function(){setOn(false)}));
document.body.appendChild(bar);fit();ui();
window.addEventListener('resize',function(){W=0;fit()});
}
function snapshot(){
document.querySelectorAll('input').forEach(function(i){var t=(i.type||'').toLowerCase();if(t==='checkbox'||t==='radio'){if(i.checked)i.setAttribute('checked','checked');else i.removeAttribute('checked')}else if(t!=='file'&&t!=='password')i.setAttribute('value',i.value)});
document.querySelectorAll('textarea').forEach(function(t){t.textContent=t.value});
document.querySelectorAll('select').forEach(function(s){Array.prototype.forEach.call(s.options,function(o){if(o.selected)o.setAttribute('selected','selected');else o.removeAttribute('selected')})});
var cv=[].slice.call(document.querySelectorAll('canvas')).filter(function(c){return c.id!=='noon-ink'});
var data=cv.map(function(c){try{return c.toDataURL('image/png')}catch(e){return null}}),rects=cv.map(function(c){return c.getBoundingClientRect()});
var clone=document.documentElement.cloneNode(true);
[].slice.call(clone.querySelectorAll('canvas')).filter(function(c){return c.id!=='noon-ink'}).forEach(function(c,i){if(!data[i])return;var img=document.createElement('img');img.src=data[i];
['id','class','style'].forEach(function(a){if(c.getAttribute(a))img.setAttribute(a,c.getAttribute(a))});img.style.width=rects[i].width+'px';img.style.height=rects[i].height+'px';c.parentNode.replaceChild(img,c)});
var k;if((k=clone.querySelector('#noon-ink')))k.remove();if((k=clone.querySelector('#noon-kit')))k.remove();if((k=clone.querySelector('#noon-kit-style')))k.remove();
if(strokes.length){fit();var im=document.createElement('img');im.className='noon-ink-img';im.src=ink.toDataURL('image/png');im.style.cssText='position:absolute;top:0;left:0;width:'+W+'px;height:'+H+'px;pointer-events:none;z-index:2147482999';clone.appendChild(im)}
clone.querySelectorAll('script').forEach(function(s){s.remove()});
clone.querySelectorAll('*').forEach(function(el){[].slice.call(el.attributes).forEach(function(a){if(/^on/i.test(a.name))el.removeAttribute(a.name)})});
var m=document.createElement('meta');m.setAttribute('name','noon-snapshot');m.setAttribute('content',MODE);var h=clone.querySelector('head');if(h)h.insertBefore(m,h.firstChild);
return '<!DOCTYPE html>\n'+clone.outerHTML}
window.addEventListener('message',function(e){var d=e.data;if(!d||!d.noon||e.source!==parent)return;
if(d.type==='snapshot'){var html='';try{html=snapshot()}catch(err){P({type:'snapshot-error',message:String(err&&err.message||err)});return}P({type:'snapshot',html:html,marks:strokes.length})}
else if(d.type==='print'){setOn(false);setTimeout(function(){window.print()},50)}
else if(d.type==='draw'){setOn(!!d.on)}});
function start(){if(MODE!=='view')build();P({type:'kit-ready',mode:MODE})}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
