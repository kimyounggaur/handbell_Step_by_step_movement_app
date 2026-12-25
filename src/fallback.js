// Educational illustrations use the same arm dimensions, Euler rotation order,
// bell attachment offset and mouth center as the reference Three.js prototype.
import { MOVEMENTS, POSES, samplePose } from './motion.js';

const radians = Math.PI / 180;
const sides = ['L', 'R'];
const views = ['front', 'side', 'diag'];
const handOptions = ['both', 'L', 'R'];
const colors = { L: '#087f7d', R: '#a23c57' };
const add = (a, b) => a.map((v, i) => v + b[i]);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const mul = (a, k) => a.map(v => v * k);
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0]
];
const unit = a => mul(a, 1 / (Math.hypot(...a) || 1));
const rx = (a, v) => {
  const c = Math.cos(a), s = Math.sin(a);
  return [v[0], c * v[1] - s * v[2], s * v[1] + c * v[2]];
};
const ry = (a, v) => {
  const c = Math.cos(a), s = Math.sin(a);
  return [c * v[0] + s * v[2], v[1], -s * v[0] + c * v[2]];
};
const rz = (a, v) => {
  const c = Math.cos(a), s = Math.sin(a);
  return [c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]];
};

function geometry(side, pose) {
  const s = side === 'L' ? 1 : -1;
  const shoulder = [0.19 * s, 1.47, 0];
  const upperRotation = v => ry(-s * pose.sy * radians,
    rx(pose.sx * radians, rz(s * pose.out * radians, v)));
  const foreRotation = v => upperRotation(rx(pose.e * radians, v));
  const wristRotation = v => foreRotation(rx(pose.wx * radians,
    ry(s * pose.wy * radians, rz(s * (pose.wz || 0) * radians, v))));
  const elbow = add(shoulder, upperRotation([0, -0.30, 0]));
  const wrist = add(elbow, foreRotation([0, -0.27, 0]));
  const hand = add(wrist, wristRotation([s * 0.006, -0.042, 0]));
  const grip = add(wrist, wristRotation([-s * 0.014, -0.068, 0]));
  const bell = local => add(grip, wristRotation(local));
  return { shoulder, elbow, wrist, hand, grip, bell };
}

export function fallbackBellMouth(side, pose) {
  return geometry(side, pose).bell([0, 0, .205]);
}

const tableBells = Object.fromEntries(sides.map(side => [side, geometry(side, POSES.grab)]));
const tableCenter = [0, tableBells.L.grip[1] - 0.077, tableBells.L.grip[2] + 0.12];
const tableHeight = tableCenter[1];

function camera(view, center = [0, 1.18, 0.15], scale = 168) {
  const location = {
    front: [0, 1.35, 3.0],
    side: [3.0, 1.35, 0.35],
    diag: [2.1, 1.7, 2.9]
  }[view] || [2.1, 1.7, 2.9];
  const forward = unit(sub([0, 1.15, 0.2], location));
  const right = unit(cross(forward, [0, 1, 0]));
  const up = unit(cross(right, forward));
  const project = v => {
    const w = sub(v, center);
    return [200 + dot(w, right) * scale, 182 - dot(w, up) * scale];
  };
  const depth = v => dot(v, mul(forward, -1));
  return { project, depth, scale, right, up };
}

function svgNumber(value) { return Number(value.toFixed(2)); }
function xy(point) { return point.map(svgNumber).join(','); }
function poly(points, attrs) { return '<polygon points="' + points.map(xy).join(' ') + '" ' + attrs + '/>'; }
function line(a, b, attrs) {
  return '<line x1="' + svgNumber(a[0]) + '" y1="' + svgNumber(a[1]) + '" x2="' + svgNumber(b[0]) + '" y2="' + svgNumber(b[1]) + '" ' + attrs + '/>';
}
function ellipse(p, rx, ry, attrs) {
  return '<ellipse cx="' + svgNumber(p[0]) + '" cy="' + svgNumber(p[1]) + '" rx="' + svgNumber(rx) + '" ry="' + svgNumber(ry) + '" ' + attrs + '/>';
}
function circle(p, r, attrs) { return ellipse(p, r, r, attrs); }

const bellProfile = [
  [.004, .074], [.026, .081], [.034, .090], [.038, .108],
  [.041, .129], [.046, .151], [.054, .169], [.064, .183],
  [.073, .194], [.078, .201], [.076, .205],
];

function bellArt(transform, c, active) {
  const at = v => c.project(transform(v));
  let svg = line(at([0, 0, -.05]), at([0, 0, .058]),
    'stroke="#332f33" stroke-linecap="round" stroke-width="' + svgNumber(c.scale * .028) + '"');
  svg += line(at([0, 0, .054]), at([0, 0, .074]),
    'stroke="#a6772a" stroke-width="' + svgNumber(c.scale * .039) + '" stroke-linecap="round"');
  const point = (profile, angle) => transform([profile[0] * Math.cos(angle), profile[0] * Math.sin(angle), profile[1]]);
  const faces = [];
  const count = 14;
  for (let i = 0; i < bellProfile.length - 1; i++) {
    for (let j = 0; j < count; j++) {
      const a = j * 2 * Math.PI / count, b = (j+1)*2*Math.PI/count;
      const points = [point(bellProfile[i], a), point(bellProfile[i], b),
        point(bellProfile[i+1], b), point(bellProfile[i+1], a)];
      const normal = unit(cross(sub(points[1], points[0]), sub(points[2], points[0])));
      const lighting = Math.max(0, dot(normal, unit([-0.45, 0.75, 0.65])));
      const hue = 40 + lighting * 4;
      const lightness = 35 + 32 * lighting;
      const fill = 'hsl(' + hue.toFixed(1) + ',65%,' + lightness.toFixed(1) + '%)';
      faces.push({
        depth: points.reduce((s, p) => s + c.depth(p), 0) / points.length,
        svg: poly(points.map(c.project), 'fill="' + fill + '" stroke="' + fill + '" stroke-width=".35"')
      });
    }
  }
  const mouth = Array.from({ length: 24 }, (_, i) =>
    point(bellProfile.at(-1), i * 2 * Math.PI / 24));
  const direction = unit(sub(transform([0, 0, .2]), transform([0, 0, 0])));
  if (dot(direction, unit(cross(c.right, c.up))) > 0) {
    faces.push({
      depth: c.depth(transform([0, 0, .205])),
      svg: poly(mouth.map(c.project), 'fill="#5d4023" stroke="#e4b95a" stroke-width="2"') +
        circle(at([0, 0, .165]), c.scale * .012, 'fill="#382d2a"')
    });
  }
  svg += faces.sort((a, b) => a.depth - b.depth).map(face => face.svg).join('');
  return '<g opacity="' + (active ? 1 : .8) + '">' + svg + '</g>';
}

function tableArt(c) {
  const [x, y, z] = tableCenter;
  const points = [
    [x-.76,y,z-.32], [x+.76,y,z-.32], [x+.76,y,z+.32], [x-.76,y,z+.32],
    [x-.76,0,z-.32], [x+.76,0,z-.32], [x+.76,0,z+.32], [x-.76,0,z+.32]
  ];
  const p = points.map(c.project);
  const elements = [];
  for (const [i, j] of [[0,1],[1,2],[2,3],[3,0]]) {
    const dep = (c.depth(points[i]) + c.depth(points[j])) / 2;
    elements.push({ depth: dep,
      svg: poly([p[i], p[j], p[j+4], p[i+4]], 'fill="' + (i % 2 ? '#582835' : '#702f40') + '" stroke="#542c35" stroke-width=".8"')
    });
  }
  // Paint the top after the skirt so the resting gold bells stay clearly visible.
  const skirt = elements.sort((a,b)=>a.depth-b.depth).map(e=>e.svg).join('');
  return skirt + poly(p.slice(0,4), 'fill="#8d4654" stroke="#542c35" stroke-width="1.5"') +
    line(p[2], p[3], 'stroke="#bc7681" stroke-width="2"');
}

function bodyArt(c) {
  const p = c.project, n = c.scale;
  const head = p([0, 1.73, .012]);
  const chest = p([0, 1.36, 0]);
  const hip = p([0, 1.04, 0]);
  const collar = p([0, 1.55, 0]);
  const neck = p([0, 1.6, 0]);
  const bodyWidth = n * (Math.abs(c.right[0]) * .175 + Math.abs(c.right[2]) * .105);
  const hl = [head[0] - n*.09, head[1] - n*.055];
  const hr = [head[0] + n*.09, head[1] - n*.055];
  const chin = [head[0], head[1]+n*.113];
  const faceDirection = c.right[2];
  const face = ellipse([head[0] - faceDirection*n*.025,head[1]-n*.008],
      n*.087, n*.109, 'fill="#d6a184" stroke="#a66b51" stroke-width=".9"');
  const front = p([0,1.741,.1]);
  const hair = '<path d="M' + xy(hl) + ' Q' + xy([head[0]-n*.08,head[1]-n*.14]) + ' ' + xy([head[0],head[1]-n*.132]) +
    ' Q' + xy([head[0]+n*.105,head[1]-n*.13]) + ' ' + xy(hr) +
    ' L' + xy([hr[0]+n*.011,head[1]+n*.09]) + ' L' + xy([head[0]+n*.064,head[1]+n*.091]) +
    ' Q' + xy([head[0]+n*.087,head[1]-n*.026]) + ' ' + xy([head[0]+n*.032,head[1]-n*.074]) +
    ' Q' + xy([head[0]-n*.018,head[1]-n*.092]) + ' ' + xy(hl) + 'Z" fill="#443431"/>';
  const eyes = c.right[0] > .5 ?
    [-.033,.033].map(x=>circle(p([x,1.741,.102]),1.25,'fill="#443431"')).join('') :
    circle([front[0]-faceDirection*n*.018,front[1]],1.3,'fill="#443431"');
  const legs = [-.085,.085].map(x=>{
    const from=p([x,.98,0]), to=p([x*1.05,.50,.01]), end=p([x*1.08,.09,-.005]);
    return line(from,to,'stroke="#494b55" stroke-width="'+svgNumber(n*.139)+'" stroke-linecap="round"') +
      line(to,end,'stroke="#494b55" stroke-width="'+svgNumber(n*.088)+'" stroke-linecap="round"') +
      line(end,p([x*1.08,.06,.10]),'stroke="#393335" stroke-width="'+svgNumber(n*.08)+'" stroke-linecap="round"');
  }).join('');
  return legs + '<path d="M' + xy([chest[0]-bodyWidth,chest[1]-n*.09]) +
    ' Q' + xy([collar[0]-bodyWidth*.7,collar[1]]) + ' ' + xy(collar) +
    ' Q' + xy([collar[0]+bodyWidth*.7,collar[1]]) + ' ' + xy([chest[0]+bodyWidth,chest[1]-n*.09]) +
    ' L' + xy([hip[0]+bodyWidth*.83,hip[1]]) + ' Q' + xy([hip[0],hip[1]+n*.035]) + ' ' + xy([hip[0]-bodyWidth*.83,hip[1]]) +
    ' Z" fill="#e6ded0" stroke="#c0b3a4" stroke-width="1.5"/>' +
    line(collar, neck,'stroke="#ca967a" stroke-width="' + svgNumber(n*.075) + '" stroke-linecap="round"') +
    face + hair + eyes + line([chin[0]-n*.018,chin[1]-n*.028],[chin[0]+n*.018,chin[1]-n*.028], 'stroke="#985c59" stroke-width="1.2" stroke-linecap="round"');
}

function armArt(g, c, side, active) {
  const points = [g.shoulder,g.elbow,g.wrist,g.hand].map(c.project);
  const w = c.scale*.086;
  const mark = colors[side];
  let svg = line(points[0],points[1],'stroke="#c1b5a9" stroke-width="' + svgNumber(w+2) + '" stroke-linecap="round"');
  svg += line(points[1],points[2],'stroke="#c1b5a9" stroke-width="' + svgNumber(w*.85+2) + '" stroke-linecap="round"');
  svg += line(points[0],points[1],'stroke="#e8dfd1" stroke-width="' + svgNumber(w) + '" stroke-linecap="round"');
  svg += line(points[1],points[2],'stroke="#e8dfd1" stroke-width="' + svgNumber(w*.85) + '" stroke-linecap="round"');
  svg += line(points[2],points[3],'stroke="#d6a184" stroke-width="' + svgNumber(w*.64) + '" stroke-linecap="round"');
  svg += circle(points[3],c.scale*.029,'fill="#d6a184" stroke="#a66b51" stroke-width="1"');
  if (active) {
    svg += circle(points[2],c.scale*.028,'fill="none" stroke="' + mark + '" stroke-width="2.7"');
  }
  return svg;
}

function trajectoryArt(c, hands, phase) {
  return hands.map(side => {
    const samples = Array.from({ length: 33 }, (_, i) =>
      c.project(fallbackBellMouth(side, samplePose(7, i / 32 * MOVEMENTS[6].duration))));
    const col = colors[side], now = samples[Math.round(phase*32)];
    const path = '<polyline points="' + samples.map(xy).join(' ') + '" fill="none" stroke="' + col + '" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="' +(side === 'L'?'6 4':'2 5') + '"/>';
    const start = circle(samples[0],4,'fill="#ffffff" stroke="' + col + '" stroke-width="2"');
    const end = poly([[samples.at(-1)[0],samples.at(-1)[1]-4],[samples.at(-1)[0]+4,samples.at(-1)[1]],[samples.at(-1)[0],samples.at(-1)[1]+4],[samples.at(-1)[0]-4,samples.at(-1)[1]]], 'fill="' + col + '" stroke="#fff" stroke-width="1"');
    const current = circle(now,5.5,'fill="none" stroke="' + col + '" stroke-width="2"');
    return path + start + end + current;
  }).join('');
}

function handLabelArt(c, side, g, focus) {
  const mouth=c.project(g.bell([0,0,.205]));
  const [x,y]=[
    Math.max(31,Math.min(369,mouth[0]+(side==='L'?24:-24))),
    Math.max(14,Math.min(336,mouth[1]+(side==='L'?-28:28)))
  ];
  const text=side==='L'?'왼손':'오른손';
  const width=focus?64:46;
  return '<rect x="'+svgNumber(x-width/2)+'" y="'+svgNumber(y-9)+'" width="'+width+'" height="18" rx="7" fill="#fff" stroke="'+colors[side]+'" stroke-width="1.2"/>' +
    '<text x="'+svgNumber(x)+'" y="'+svgNumber(y+4)+'" text-anchor="middle" font-family="system-ui,sans-serif" font-size="'+(focus?13:11)+'" font-weight="700" fill="'+colors[side]+'">'+text+'</text>';
}

export function frameElapsed(id, index) {
  if (!id) return 0;
  const motion = MOVEMENTS[id-1];
  return [0, motion.strikeAt ?? motion.duration/2, motion.duration][index];
}
function standardArms(hand,id,index,inactiveHeld) {
  return Object.fromEntries(sides.map(side=>{
    const active = hand==='both' || side===hand;
    return [side, {
      pose: active && id ? samplePose(id,frameElapsed(id,index)) : inactiveHeld?.[side] ? POSES.shoulder : POSES.stand,
      held: active && id ? id > 1 || index === 2 : Boolean(inactiveHeld?.[side])
    }];
  }));
}

export function makeFallbackSvg({view='diag',hand='both',id=0,index=0,trajectory=false,inactiveHeld,focus=false}) {
  const arms = standardArms(hand,id,index,inactiveHeld);
  const active = id ? (hand==='both'?sides:[hand]) : [];
  const g = Object.fromEntries(sides.map(side=>[side,geometry(side,arms[side].pose)]));
  const focusSide = hand==='both'?'R':hand;
  const c = focus ? camera(view, g[focusSide].grip, 480) : camera(view);
  const scene = [];
  if(!focus){
    scene.push({depth: c.depth([0,1.4,.04]), svg: bodyArt(c)});
    scene.push({depth: c.depth([0,tableHeight,tableCenter[2]])+.02, svg: tableArt(c)});
  }
  for (const side of sides) {
    if(focus && side!==focusSide) continue;
    const a=g[side], selected=active.includes(side);
    scene.push({
      depth: c.depth(mul(add(a.shoulder,a.wrist),.5)),
      svg: armArt(a,c,side,selected)
    });
    const bellG = arms[side].held ? a : tableBells[side];
    scene.push({depth: c.depth(bellG.bell([0,0,.1]))+.012, svg: bellArt(bellG.bell,c,selected || !id)});
  }
  let art = '';
  if (id===7 && trajectory && !focus) art += trajectoryArt(c,active,[0,.5,1][index]);
  // The trajectory is drawn before the character and instrument so a path does
  // not obscure the physical object.
  art += scene.sort((a,b)=>a.depth-b.depth).map(x=>x.svg).join('');
  if (id===5 && index===1) {
    for (const side of active) {
      if(focus && side!==focusSide) continue;
      const mouth=c.project(g[side].bell([0,0,.205]));
      art += circle(mouth,c.scale*.105,'fill="none" stroke="#c48132" stroke-width="2" stroke-dasharray="5 4"');
    }
  }
  for (const side of active) {
    if(focus && side!==focusSide) continue;
    art += handLabelArt(c,side,g[side],focus);
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="350" viewBox="0 0 400 350">' +
    '<rect width="400" height="350" fill="#ede7dd"/><path d="M0 285H400V350H0Z" fill="#d9cec1"/>' +
    '<path d="M0 286H400" stroke="#c4b7a7" stroke-width="1"/>' + art + '</svg>';
}

export function assetName({view,hand,id,index,trajectory=false,focus=false}) {
  return view+'-'+hand+'-'+id+'-'+index+(trajectory?'-path':'')+(focus?'-wrist':'')+'.svg';
}

export function* fallbackAssets() {
  for (const view of views) {
    for (const hand of handOptions) {
      for(let id=0;id<=7;id++) {
        const indices = id ? [0,1,2] : [0];
        for (const index of indices) {
          for (const trajectory of (id===7?[false,true]:[false])) {
            const args={view,hand,id,index,trajectory};
            yield [assetName(args),makeFallbackSvg(args)];
          }
          if(id===5) {
            const args={view,hand,id,index,focus:true};
            yield [assetName(args),makeFallbackSvg(args)];
          }
        }
      }
    }
  }
}

function imageSrc(args, dynamic) {
  return (dynamic || document.documentElement.hasAttribute('data-standalone'))
    ? 'data:image/svg+xml;charset=UTF-8,'+encodeURIComponent(makeFallbackSvg(args))
    : './assets/fallback/'+assetName(args);
}

export function createFallback(element) {
  let renderedKey = '', frames=[], wristImage=null, activeImage=null, activeLabel=null, activeIndex=-1;
  let activeImageArgs = null, wristImageArgs = null;
  function bindFallbackError(img, getArgs) {
    img.addEventListener('error', () => {
      if (img.src.startsWith('data:')) return;
      const args = getArgs();
      if (args) img.src = imageSrc(args, true);
    });
  }
  const style = element.style;
  style.display ||= 'grid';
  style.alignContent='center';
  style.padding='12px';
  style.overflow='hidden';

  function render(state, settings={}) {
    if(!state || !element) return;
    const id = state.current || 0;
    const hand = state.hand || 'both';
    const view = views.includes(settings.view)?settings.view:'diag';
    const trajectory = Boolean(id===7 && settings.trajectory);
    const focus = Boolean(id===5 && settings.wristFocus);
    const compact = element.clientWidth>0 && element.clientWidth<620;
    const inactiveHeld = hand==='both'?{}:Object.fromEntries(sides.filter(s=>s!==hand).map(s=>[s, Boolean(state.arms?.[s]?.held)]));
    const dynamic = Object.values(inactiveHeld).some(Boolean);
    const options={view,hand,id,trajectory,inactiveHeld};
    let index=0;
    if(id) {
      const movement=MOVEMENTS[id-1], elapsed=state.elapsed||0, duration=movement.duration;
      if(elapsed>=duration) index=2;
      else if(elapsed>=(movement.strikeAt ?? duration/2)) index=1;
    }
    const key=JSON.stringify([options,focus,state.captions,compact]);
    if(renderedKey!==key) {
      renderedKey=key;
      activeIndex=-1;
      element.replaceChildren();
      const layout=document.createElement('div');
      layout.style.cssText='width:100%;max-width:100%;display:grid;gap:6px;min-width:0;align-content:center';
      element.append(layout);
      const container=document.createElement('div');
      container.style.cssText='display:grid;gap:8px;align-items:stretch;grid-template-columns:repeat('+(id?3:1)+',minmax(0,1fr));width:100%;max-width:'+(id?'100%':'420px')+';margin:auto';
      wristImage=null;
      activeImage=null;
      activeLabel=null;
      if(compact && id){
        const preview=document.createElement('div');
        preview.style.cssText='display:grid;grid-template-columns:'+ (focus?'minmax(0,1fr) minmax(0,.8fr)':'minmax(0,1fr)') +';gap:6px;align-items:center;justify-items:center';
        const figure=document.createElement('figure');
        figure.style.cssText='min-width:0;margin:0;text-align:center';
        activeImage=document.createElement('img');
        activeImage.style.cssText='height:125px;max-height:125px;width:100%;object-fit:contain;display:block;border-radius:8px';
        bindFallbackError(activeImage, () => activeImageArgs);
        activeLabel=document.createElement('figcaption');
        activeLabel.style.cssText='font-size:12px;font-weight:750;color:#702f40;margin-top:3px';
        figure.append(activeImage,activeLabel); preview.append(figure);
        if(focus){
          const wrist=document.createElement('figure');
          wrist.style.cssText='min-width:0;margin:0;text-align:center';
          wristImage=document.createElement('img');
          wristImage.alt='손목과 핸드벨 입구 확대 이미지';
          wristImage.style.cssText='height:105px;max-height:105px;width:100%;object-fit:contain;border:1px solid #d3c7b8;border-radius:8px';
          bindFallbackError(wristImage, () => wristImageArgs);
          const cap=document.createElement('figcaption');
          cap.style.cssText='font-size:11px;color:#493934';
          cap.textContent=hand==='both'?'오른손 확대 · 양손 동시':hand==='L'?'왼손 확대':'오른손 확대';
          wrist.append(wristImage,cap);
          preview.append(wrist);
        }
        layout.append(preview);
      }
      frames=[];
      const midLabel = id === 5 && state.captions !== false ? '울림' : '중간';
      for (const i of id?[0,1,2]:[0]) {
        const card=document.createElement('figure');
        card.style.cssText='margin:0;border:2px solid transparent;border-radius:12px;padding:5px;background:#fff8;min-width:0';
        const img=document.createElement('img');
        img.src=imageSrc({...options,index:i},dynamic);
        img.alt= id ? ['출발 자세','중간 자세','도착 자세'][i] : '테이블 위에 놓인 핸드벨 두 개와 연주자';
        img.style.cssText='width:100%;height:auto;max-height:'+(compact&&id?60:focus?145:240)+'px;object-fit:contain;display:block;border-radius:7px';
        img.addEventListener('error',()=>{img.src=imageSrc({...options,index:i},true);},{once:true});
        const label=document.createElement('figcaption');
        label.style.cssText='font-size:clamp(10px,1.25vw,14px);font-weight:700;text-align:center;margin:6px 0 2px;color:#493934';
        label.textContent=id ? ['출발',midLabel,'도착'][i]:'준비 자세';
        card.append(img,label); container.append(card); frames.push(card);
      }
      layout.append(container);
      if(focus && !compact) {
        const wrapper=document.createElement('div');
        wrapper.style.cssText='display:flex;align-items:center;justify-content:center;gap:8px;margin-top:8px;font-size:12px;color:#493934';
        wristImage=document.createElement('img');
        wristImage.alt='손목과 핸드벨 입구 확대 이미지';
        wristImage.style.cssText='height:85px;width:auto;object-fit:contain;border:1px solid #d3c7b8;border-radius:8px';
        bindFallbackError(wristImage, () => wristImageArgs);
        wrapper.append(wristImage,hand==='both'?'오른손 확대 · 양손 동시':hand==='L'?'왼손 확대':'오른손 확대');
        layout.append(wrapper);
      }
    }
    if(activeIndex!==index) {
      activeIndex=index;
      const midLabel = id === 5 && state.captions !== false ? '울림' : '중간';
      frames.forEach((frame,i)=>{
        const current=i===index;
        frame.style.borderColor=current?'#9a4257':'transparent';
        frame.style.boxShadow=current?'0 2px 12px #702f4022':'none';
        if(current) frame.setAttribute('aria-current','step');
        else frame.removeAttribute('aria-current');
      });
      if(wristImage) {
        wristImageArgs={...options,index,focus:true};
        wristImage.src=imageSrc(wristImageArgs,dynamic);
      }
      if(activeImage){
        activeImageArgs={...options,index};
        activeImage.src=imageSrc(activeImageArgs,dynamic);
        activeImage.alt=['현재 출발 자세','현재 '+midLabel+' 자세','현재 도착 자세'][index];
        activeLabel.textContent='현재 · '+['출발',midLabel,'도착'][index];
      }
    }
  }
  return {render};
}
