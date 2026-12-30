export const esc=s=>String(s??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]))
const paths={
 overview:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 repo:'M5 18V5a2 2 0 0 1 2-2h12v14H7a2 2 0 1 0 0 4h12v-4M9 7v6',
 activity:'M2 12h5l3-9 4 18 3-9h5',
 spark:'M10.5 3c.8 6.2 2.4 8 8.5 9-6.1.9-7.7 2.8-8.5 9C9.6 14.8 8 12.9 2 12c6-1 7.6-2.8 8.5-9ZM19 2v5m-2.5-2.5h5M20 16v4m-2-2h4',
 bell:'M18 9a6 6 0 0 0-12 0c0 5-2.5 6.4-2.5 8h17C20.5 15.4 18 14 18 9ZM10 20a2.7 2.7 0 0 0 4 0',
 settings:'m9.5 3 .4-1h4.2l.7 2.3 2.4 1.4 2.3-.5 2.1 3.6-1.7 1.8v2.8l1.7 1.8-2.1 3.6-2.3-.5-2.4 1.4-.7 2.3H9.9l-.7-2.3-2.4-1.4-2.3.5-2.1-3.6 1.7-1.8v-2.8L2.4 8.8l2.1-3.6 2.3.5 2.4-1.4z M15.5 12a3.5 3.5 0 1 0-7 0 3.5 3.5 0 1 0 7 0',
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
 refresh:'M20 10a8.2 8.2 0 0 0-14-4L3 9m0-5v5h5M4 14a8.2 8.2 0 0 0 14 4l3-3m0 5v-5h-5',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
 filter:'M3 7h3m4 0h11M3 17h11m4 0h3M10 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 right:'m9 6 6 6-6 6', down:'m6 9 6 6 6-6',
 x:'m6 6 12 12M18 6 6 18', check:'m5 12 4 4L19 6',
 book:'M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1Zm0 0v14',
 upload:'M4 15v5h16v-5M12 4v12M7 9l5-5 5 5',
 download:'M4 15v5h16v-5M12 4v12M7 11l5 5 5-5',
 shield:'M12 22C5 19 4 15 4 10V5l8-3 8 3v5c0 5-1 9-8 12ZM8.5 11.5l2.5 2.5 4.5-5',
 eye:'M2 12c4-9 16-9 20 0-4 9-16 9-20 0ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 mail:'M3 5h18v14H3zM3 6l9 7 9-7',
 message:'M20 11c0 5-4 8-9 8a9 9 0 0 1-4-.9L3 20l1-5a8 8 0 0 1-1-4c0-5 4-8 8-8 5 0 9 3 9 8Z',
 branch:'M6 4v12M9 19c6 0 9-3 9-9M21 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0M9 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 plus:'M12 5v14M5 12h14',
 info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5M12 8h.01',
 warn:'M11 3 2 20h20L13 3Z M12 9v4M12 16h.01',
 file:'M5 3h9l5 5v13H5zM13 3v6h6M9 13h6M9 17h4',
 more:'M5 12h.2m6.7 0h.2m6.7 0h.2',
 box:'m3 7 9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5',
 github:'M12 .7A11.55 11.55 0 0 0 8.35 23.2c.58.1.8-.25.8-.56l-.02-2.16c-3.23.7-3.9-1.36-3.9-1.36-.53-1.35-1.29-1.7-1.29-1.7-1.06-.72.08-.7.08-.7 1.17.08 1.78 1.2 1.78 1.2 1.04 1.77 2.72 1.26 3.38.96.1-.76.4-1.26.74-1.55-2.58-.29-5.29-1.29-5.29-5.73 0-1.27.45-2.3 1.2-3.12-.12-.29-.52-1.47.12-3.06 0 0 .98-.31 3.19 1.19a11 11 0 0 1 5.82 0c2.22-1.5 3.19-1.19 3.19-1.19.64 1.59.24 2.77.12 3.06a4.5 4.5 0 0 1 1.2 3.12c0 4.45-2.72 5.43-5.31 5.72.42.36.79 1.07.79 2.15l-.01 3.17c0 .31.21.67.8.56A11.55 11.55 0 0 0 12 .7Z'
}
export function icon(name,size=18) {
  return `<svg class="ico" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${name==='github'?'currentColor':'none'}" stroke="currentColor" stroke-width="${name==='github'?0:1.8}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`
}
export const btn=(act,label,ico='',cls='',val='',title='')=>`<button type="button" class="btn ${cls}" data-do="${act}" data-val="${esc(val)}" ${title?'aria-label="'+esc(title)+'" title="'+esc(title)+'"':''}>${ico?icon(ico):''}${esc(label)}</button>`
export const badge=l=>`<span class="badge ${l.toLowerCase()}"><i></i>${l}</span>`
export function age(t){
  if(!t) return '—'
  const minutes=Math.floor((Date.now()-Date.parse(t))/60000)
  return minutes<1?'Just now':minutes<60?minutes+'m ago':minutes<1440?Math.floor(minutes/60)+'h ago':minutes<43200?Math.floor(minutes/1440)+'d ago':new Date(t).toLocaleDateString()
}
export function terrain(){
  // A decorative wireframe horizon. Its shape never represents incident history.
  const f=(x,d)=>176+95*d - 75*Math.exp(-(((x-178-132*d)/87)**2)) - 129*Math.exp(-(((x-386+58*d)/101)**2)) - 68*Math.exp(-(((x-584-42*d)/104)**2)) + 11*Math.cos(x/43+d*8) - d*56*Math.cos(x/69+d*4)
  const point=(x,d)=>x.toFixed(1)+','+f(x,d).toFixed(1)
  let lines='',dots=''
  for(let i=0;i<=36;i++){
    const d=i/36
    const pts=Array.from({length:95},(_,j)=>point(j*7-20,d)).join(' ')
    lines+=`<polyline points="${pts}" opacity="${.85-d*.55}"/>`
  }
  for(let j=0;j<=70;j++){
    const x=9*j
    lines+=`<polyline points="${Array.from({length:25},(_,i)=>point(x+Math.sin(x/63+1.7)*i*2.4-18*i/24,i/24)).join(' ')}" opacity=".26"/>`
  }
  for(const [x,d] of [[183,.04],[294,.32],[396,.11],[510,.5]]){
    const y=f(x,d)
    dots+=`<circle cx="${x}" cy="${y}" r="20" fill="url(#glow)"/><circle cx="${x}" cy="${y}" r="6" fill="#8bfbd1" fill-opacity=".24" stroke="#94e7ba" stroke-width=".7"/><circle cx="${x}" cy="${y}" r="2.8" fill="#e3ffd7"/>`
  }
  return `<svg aria-hidden="true" class="horizon" viewBox="0 0 600 244" preserveAspectRatio="none"><defs>
    <linearGradient id="line" x1="0" x2="1"><stop offset="0%" stop-color="#35aa85" stop-opacity="0"/><stop offset="35%" stop-color="#58dcae" stop-opacity=".72"/><stop offset="70%" stop-color="#9cf7cd"/><stop offset="100%" stop-color="#50c3b3"/></linearGradient>
    <radialGradient id="glow"><stop stop-color="#a2ffc7" stop-opacity=".82"/><stop offset="1" stop-color="#8dffd3" stop-opacity="0"/></radialGradient>
    <pattern id="grid" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".8" fill="#97ecca" opacity=".26"/></pattern></defs>
    <rect width="600" height="244" fill="url(#grid)"/><g stroke="url(#line)" fill="none" stroke-width=".9">${lines}</g>${dots}</svg>`
}
