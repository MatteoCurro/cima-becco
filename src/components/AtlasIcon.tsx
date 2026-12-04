/** Small 24 px line icons for atlas navigation and field semantics. */
const PATHS={
  "arrow-up-right": [
    "M5 19 19 5",
    "M8 5h11v11"
  ],
  "arrow-right": [
    "M4 12h15",
    "m13 6 6 6-6 6"
  ],
  "arrow-left": [
    "M20 12H5",
    "m11 6-6 6 6 6"
  ],
  "arrow-up": [
    "M12 20V5",
    "m6 11 6-6 6 6"
  ],
  "arrow-down": [
    "M12 4v15",
    "m6 13 6 6 6-6"
  ],
  "chevron-left": [
    "m15 5-7 7 7 7"
  ],
  "chevron-right": [
    "m9 5 7 7-7 7"
  ],
  "close": [
    "m6 6 12 12M18 6 6 18"
  ],
  "plus": [
    "M12 5v14M5 12h14"
  ],
  "minus": [
    "M5 12h14"
  ],
  "swap": [
    "M4 8h15l-4-4M20 16H5l4 4"
  ],
  "undo": [
    "M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-2"
  ],
  "map-pin": [
    "M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 0 1 16 0Z",
    "M12 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z"
  ],
  "mountain": [
    "m2 19 7-12 5 8 3-5 5 9Z",
    "m7 11 2 2 2-2"
  ],
  "hut": [
    "m3 12 9-8 9 8M5 10v10h14V10M10 20v-5h4v5"
  ],
  "shelter": [
    "m3 11 9-7 9 7M5 10v10h14V10M9 20v-8h6v8"
  ],
  "ruler": [
    "m4 15 11-11 5 5L9 20Z",
    "m8 11 2 2m1-5 2 2m1-5 2 2"
  ],
  "anchor": [
    "M12 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
    "M12 10v10m-4 0h8M5 7h2m10 0h2"
  ],
  "quickdraw": [
    "M8 13 5 10a3 3 0 0 1 4-4l3 3m4 2 3 3a3 3 0 0 1-4 4l-3-3M9 15l6-6"
  ],
  "elevation-up": [
    "m2 19 6-11 5 8 3-4 6 7Z",
    "M18 10V4m-3 3 3-3 3 3"
  ],
  "elevation-down": [
    "m2 19 6-11 5 8 3-4 6 7Z",
    "M18 3v6m-3-3 3 3 3-3"
  ],
  "info": [
    "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z",
    "M12 11v5m0-8h.01"
  ],
  "sun": [
    "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z",
    "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"
  ],
  "rain": [
    "M6 15a4 4 0 1 1 .9-7.9 5 5 0 0 1 9 1.9H18a3 3 0 1 1 0 6H6Z",
    "m9 18-1 3m6-3-1 3"
  ],
  "snow": [
    "M12 3v18M4 7l16 10M4 17 20 7m-11-3 3 3 3-3m-6 16 3-3 3 3M4 10l4-1-1-4m13 9-4 1 1 4M7 19l1-4-4-1m13-9-1 4 4 1"
  ],
  "dice": [
    "M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Z",
    "M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01"
  ],
  "camera": [
    "M5 7h3l2-3h4l2 3h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z",
    "M12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"
  ],
  "route": [
    "M5 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm14 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z",
    "M7 7h8a3 3 0 1 1 0 6H9a2 2 0 0 0 0 4h8"
  ],
  "eye": [
    "M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z",
    "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"
  ],
  "target": [
    "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"
  ],
  "redo": [
    "m16 5 4 4-4 4M20 9H10a5 5 0 0 0 0 10h2"
  ],
  "refresh": [
    "M20 5v5h-5M20 10a8 8 0 1 0 .4 5"
  ]
} as const;

const SVG_NS='http://www.w3.org/2000/svg';
const SHAPE={fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round'} as const;
export type AtlasIconName=keyof typeof PATHS;
export const isAtlasIconName=(value:unknown):value is AtlasIconName=>
  typeof value==='string'&&Object.prototype.hasOwnProperty.call(PATHS,value);

/** The same decorative drawing is used in React UI and MapLibre-owned DOM. */
export function AtlasIcon({name,size=16,className=''}:{name:AtlasIconName;size?:number;className?:string}){
  return <svg className={'cb-atlas-icon '+className} data-atlas-icon={name} width={size} height={size}
    viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
    aria-hidden="true" focusable="false" style={{verticalAlign:'-.16em',flexShrink:0}}>
    {PATHS[name].map(path=><path key={path} d={path}/>)}
  </svg>;
}

export function createAtlasIcon(name:AtlasIconName,size=16):SVGSVGElement {
  const svg=document.createElementNS(SVG_NS,'svg');
  for(const [key,value] of Object.entries({...SHAPE,viewBox:'0 0 24 24',width:String(size),height:String(size),'aria-hidden':'true',focusable:'false','data-atlas-icon':name}))svg.setAttribute(key,value);
  svg.style.verticalAlign='-.16em';
  svg.style.flexShrink='0';
  for(const d of PATHS[name]){
    const path=document.createElementNS(SVG_NS,'path');
    path.setAttribute('d',d);
    svg.append(path);
  }
  return svg;
}
