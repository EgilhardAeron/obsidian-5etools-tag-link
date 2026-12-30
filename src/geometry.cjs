function placement(anchor,width,height,w,h,panels,manual) {
  function clamp(x,y) {
    return {x:Math.max(0,Math.min(x,w-width-6)), y:Math.max(0,Math.min(y,h-height-6))};
  }
  if (manual) return clamp(manual.x,manual.y);
  const candidates = [[anchor.left,anchor.bottom+4],[anchor.left,anchor.top-height-4],
    [anchor.right+6,anchor.top],[anchor.left-width-6,anchor.top]];
  for (const p of panels) candidates.push([p.right+4,p.top],[p.left-width-4,p.top],[p.left,p.bottom+4],[p.left+24,p.top+24]);
  const score = ({x,y})=>panels.reduce((cost,r)=>
    cost + Math.max(0, Math.min(x+width,r.right)-Math.max(x,r.left)) *
           Math.max(0, Math.min(y+height,r.bottom)-Math.max(y,r.top)),0)
    + (anchor.left<x+width && anchor.right>x && anchor.top<y+height && anchor.bottom>y ? width*height : 0);
  return candidates.map(([x,y])=>clamp(x,y)).sort((a,b)=>score(a)-score(b))[0];
}
module.exports = {placement};
