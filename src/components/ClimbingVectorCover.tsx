/** Editorial SVG placeholder: decorative, never a purported photograph or map. */
export function ClimbingVectorCover({variant='crag'}:{variant?:'crag'|'trail'}){
  return <svg className="cb-crag-vector-cover" viewBox="0 0 800 520"
      xmlns="http://www.w3.org/2000/svg" aria-label="Illustrazione vettoriale originale di pareti alpine"
      role="img" preserveAspectRatio="xMidYMid slice">
    <rect width="800" height="520" fill="#dfe8d7"/>
    <circle cx="640" cy="106" r="52" fill="#f3d9a1" opacity=".82"/>
    <path d="M0 235C155 180 250 210 390 163S645 132 800 170V520H0Z" fill="#b9cfb8"/>
    <path d="M0 320L162 161 273 265 371 107 514 321 623 182 800 344V520H0Z" fill="#8dad98"/>
    <path d="M-30 520L178 244 246 332 360 128 524 383 652 252 850 470V560Z" fill="#426d59"/>
    <path d="M0 520L189 316 271 398 373 230 500 427 632 342 800 470V520Z" fill="#214d3d"/>
    <g fill="none" stroke="#f2f1e4" strokeWidth="4" opacity=".7"
       strokeLinecap="round" strokeLinejoin="round">
      <path d="M177 246l-28 88 47-27-15 58 51 9"/>
      <path d="M358 135l-27 79 31-22-9 63 42 21"/>
      <path d="M640 254l-15 64 34-28-3 72"/>
    </g>
    <g fill="none" stroke="#cae0c3" strokeWidth="2" opacity=".45">
      <path d="M-20 440q170-55 305-9t255 16q110-20 290-3"/>
      <path d="M-20 466q170-55 305-9t255 16q110-20 290-3"/>
      <path d="M-20 492q170-55 305-9t255 16q110-20 290-3"/>
    </g>
    {variant==='trail'&&<path d="M110 520C142 466 212 459 262 448S400 402 469 385"
      fill="none" stroke="#f4d18a" strokeWidth="9" strokeLinecap="round"
      strokeDasharray="14 12"/>}
    <rect x="30" y="30" width="118" height="35" rx="4" fill="#193e30" opacity=".9"/>
    <text x="89" y="53" fontSize="16" fontWeight="800" letterSpacing="3" textAnchor="middle"
       fill="#f3f5e6">CIMA BECCO</text>
    <text x="40" y="486" fill="#f1f8e9" fontSize="17" fontWeight="800"
       letterSpacing="4">{variant==='trail'?'SENTIERI':'FALESIE'}</text>
  </svg>;
}
