function cover(id){
  var key=String(id==null?'orbite':id).toLowerCase();
  if(key==='puzzle'||key==='phare'||key==='pharedenuit'||key==='lighthouse'||key==='1'){
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Phare de nuit, faisceau doré sur les vagues indigo">
<defs>
  <linearGradient id="pz-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050826"/><stop offset=".48" stop-color="#111b57"/><stop offset=".82" stop-color="#272e80"/><stop offset="1" stop-color="#3b368f"/></linearGradient>
  <radialGradient id="pz-moonhalo"><stop offset="0" stop-color="#fff2b8" stop-opacity=".48"/><stop offset=".45" stop-color="#b9c8ff" stop-opacity=".2"/><stop offset="1" stop-color="#8fa6ff" stop-opacity="0"/></radialGradient>
  <radialGradient id="pz-moon" cx="38%" cy="32%" r="72%"><stop offset="0" stop-color="#fffde7"/><stop offset=".55" stop-color="#ffeab5"/><stop offset="1" stop-color="#e8bf8d"/></radialGradient>
  <pattern id="pz-stars" width="76" height="62" patternUnits="userSpaceOnUse"><circle cx="8" cy="11" r="1.15" fill="#dfe8ff" opacity=".8"/><circle cx="29" cy="5" r=".75" fill="#fff5c8" opacity=".65"/><circle cx="48" cy="24" r="1.4" fill="#b5c7ff" opacity=".7"/><circle cx="68" cy="12" r=".7" fill="#fff" opacity=".65"/><circle cx="19" cy="43" r=".8" fill="#ffe8b0" opacity=".55"/><circle cx="59" cy="48" r="1.05" fill="#dfe8ff" opacity=".7"/><circle cx="38" cy="36" r=".6" fill="#fff" opacity=".5"/></pattern>
  <linearGradient id="pz-beam" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff1ae" stop-opacity=".72"/><stop offset=".38" stop-color="#ffdc82" stop-opacity=".34"/><stop offset=".78" stop-color="#ffd27a" stop-opacity=".12"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></linearGradient>
  <linearGradient id="pz-beamcore" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fffbd6" stop-opacity=".82"/><stop offset=".55" stop-color="#ffeaa0" stop-opacity=".24"/><stop offset="1" stop-color="#ffeaa0" stop-opacity="0"/></linearGradient>
  <radialGradient id="pz-lamp"><stop offset="0" stop-color="#fffde8"/><stop offset=".22" stop-color="#ffe89a" stop-opacity=".95"/><stop offset=".55" stop-color="#ffc958" stop-opacity=".42"/><stop offset="1" stop-color="#ffb84d" stop-opacity="0"/></radialGradient>
  <linearGradient id="pz-tower" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff7dc"/><stop offset=".42" stop-color="#d8dcf5"/><stop offset=".8" stop-color="#8d92d0"/><stop offset="1" stop-color="#50589f"/></linearGradient>
  <linearGradient id="pz-roof" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff9b7a"/><stop offset=".55" stop-color="#e85369"/><stop offset="1" stop-color="#9d2c62"/></linearGradient>
  <linearGradient id="pz-cliff" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#283b83"/><stop offset=".45" stop-color="#162357"/><stop offset="1" stop-color="#090d2e"/></linearGradient>
  <linearGradient id="pz-sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3c3b9d"/><stop offset=".3" stop-color="#202d7e"/><stop offset="1" stop-color="#080e36"/></linearGradient>
  <linearGradient id="pz-wave1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2d44ad"/><stop offset="1" stop-color="#19256d"/></linearGradient>
  <linearGradient id="pz-wave2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#243b9c"/><stop offset="1" stop-color="#131f5e"/></linearGradient>
  <linearGradient id="pz-wave3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1e338c"/><stop offset="1" stop-color="#0e184d"/></linearGradient>
  <linearGradient id="pz-wave4" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#172a78"/><stop offset="1" stop-color="#070c2a"/></linearGradient>
  <linearGradient id="pz-curl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3d70f4"/><stop offset=".45" stop-color="#2242ad"/><stop offset="1" stop-color="#0b154d"/></linearGradient>
  <linearGradient id="pz-gold" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffe7a3" stop-opacity="0"/><stop offset=".18" stop-color="#ffe7a3" stop-opacity=".85"/><stop offset=".72" stop-color="#ffd06c" stop-opacity=".6"/><stop offset="1" stop-color="#ffd06c" stop-opacity="0"/></linearGradient>
  <pattern id="pz-dots" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#7bdcff" opacity=".6"/></pattern>
  <clipPath id="pz-towerclip"><path d="M74 174 L80 91 L96 91 L102 174 Z"/></clipPath>
</defs>
<rect width="400" height="240" fill="url(#pz-sky)"/>
<rect width="400" height="156" fill="url(#pz-stars)"/>
<ellipse cx="317" cy="54" rx="122" ry="84" fill="url(#pz-moonhalo)"/>
<g fill="#fff6d2">
  <path d="M47 35 l1.6 4.4 4.4 1.6 -4.4 1.6 -1.6 4.4 -1.6 -4.4 -4.4 -1.6 4.4 -1.6Z" opacity=".85"/>
  <path d="M196 24 l1.2 3.4 3.4 1.2 -3.4 1.2 -1.2 3.4 -1.2 -3.4 -3.4 -1.2 3.4 -1.2Z" opacity=".75"/>
  <path d="M366 91 l1.1 3 3 1.1 -3 1.1 -1.1 3 -1.1 -3 -3 -1.1 3 -1.1Z" opacity=".8"/>
  <circle cx="136" cy="58" r="1.2" opacity=".7"/><circle cx="242" cy="47" r=".9" opacity=".65"/><circle cx="30" cy="105" r="1" opacity=".6"/>
</g>
<circle cx="318" cy="48" r="34" fill="url(#pz-moonhalo)"/>
<circle cx="318" cy="48" r="24.5" fill="url(#pz-moon)"/>
<g fill="#deb887" opacity=".38"><circle cx="310" cy="41" r="4.2"/><circle cx="325" cy="55" r="3"/><circle cx="312" cy="58" r="2"/><circle cx="327" cy="39" r="1.7"/></g>
<circle cx="318" cy="48" r="24.5" fill="none" stroke="#fff4ca" stroke-opacity=".5" stroke-width="1.2"/>
<g fill="none" stroke-linecap="round">
  <path d="M232 72 C256 63 280 63 300 67 C312 69 320 68 329 66" stroke="#8898e8" stroke-width="5" opacity=".22"/>
  <path d="M328 84 C346 78 366 77 390 82" stroke="#8898e8" stroke-width="4" opacity=".24"/>
  <path d="M270 38 C282 34 296 34 309 36" stroke="#b9c6ff" stroke-width="2" opacity=".25"/>
</g>
<circle cx="88" cy="76" r="50" fill="url(#pz-lamp)"/>
<polygon points="95,71 400,30 400,134" fill="url(#pz-beam)"/>
<polygon points="95,71 400,58 400,108" fill="url(#pz-beamcore)"/>
<polygon points="82,73 0,46 0,102" fill="#ffe6a0" opacity=".14"/>
<rect x="0" y="148" width="400" height="92" fill="url(#pz-sea)"/>
<path d="M0 160 C28 150 54 168 88 160 C122 152 148 165 180 159 C214 152 242 166 276 159 C308 152 336 166 368 158 C380 155 390 156 400 160 L400 240 L0 240Z" fill="url(#pz-wave1)"/>
<g fill="none" stroke="#8ed6ff" stroke-linecap="round" opacity=".4"><path d="M112 158 C128 155 142 156 156 158" stroke-width="1.6"/><path d="M222 158 C238 155 254 155 268 157" stroke-width="1.6"/><path d="M316 157 C332 155 346 155 360 157" stroke-width="1.4"/></g>
<path d="M0 176 C34 165 62 181 98 173 C134 165 162 183 200 174 C236 165 264 183 300 173 C334 165 366 179 400 171 L400 240 L0 240Z" fill="url(#pz-wave2)"/>
<g fill="none" stroke="#78b8ff" stroke-linecap="round" opacity=".34"><path d="M84 171 C104 167 124 168 142 171" stroke-width="1.8"/><path d="M202 172 C222 168 244 168 262 171" stroke-width="1.8"/><path d="M306 172 C324 169 342 168 360 170" stroke-width="1.5"/></g>
<g fill="none" stroke="url(#pz-gold)" stroke-linecap="round">
  <path d="M126 162 C150 159 176 159 200 162" stroke-width="2.4" opacity=".85"/>
  <path d="M212 164 C232 162 252 161 272 163" stroke-width="1.8" opacity=".75"/>
  <path d="M292 162 C310 160 328 161 344 163" stroke-width="2.2" opacity=".8"/>
  <path d="M162 178 C190 175 218 175 244 178" stroke-width="2.8" opacity=".75"/>
  <path d="M258 181 C282 178 308 179 334 181" stroke-width="2" opacity=".7"/>
  <path d="M196 195 C222 192 248 192 272 195" stroke-width="2.6" opacity=".55"/>
  <path d="M296 194 C314 192 332 193 348 195" stroke-width="1.8" opacity=".55"/>
</g>
<g fill="none" stroke="#ffe4a0" stroke-linecap="round" opacity=".48"><path d="M300 163 C314 161 327 161 340 163" stroke-width="2"/><path d="M308 176 C318 175 327 175 336 176" stroke-width="1.6"/></g>
<path d="M0 240 L0 178 L12 168 L27 172 L41 165 L58 171 L70 180 L84 177 L99 181 L115 174 L132 177 L146 186 L160 191 L171 203 L166 218 L158 240 Z" fill="url(#pz-cliff)"/>
<g opacity=".6"><path d="M41 165 L58 171 L51 190 L34 184Z" fill="#3e559b"/><path d="M99 181 L115 174 L126 193 L108 196Z" fill="#2f4587"/><path d="M12 168 L27 172 L24 192 L10 187Z" fill="#354b91"/><path d="M132 177 L146 186 L149 204 L133 199Z" fill="#1e2d6a"/></g>
<g opacity=".35" fill="none" stroke="#ffd67a" stroke-linecap="round"><path d="M60 174 C64 180 68 185 76 188" stroke-width="2"/><path d="M72 181 C77 186 80 190 86 193" stroke-width="1.5"/></g>
<circle cx="88" cy="78" r="34" fill="url(#pz-lamp)" opacity=".72"/>
<g>
  <path d="M74 175 L80 91 L96 91 L102 175 Z" fill="url(#pz-tower)"/>
  <g clip-path="url(#pz-towerclip)">
    <rect x="68" y="110" width="44" height="11" fill="#24357f"/>
    <rect x="68" y="136" width="48" height="12" fill="#1d2c70"/>
    <rect x="68" y="162" width="52" height="8" fill="#1a2867"/>
    <path d="M82 91 L88 91 L84 175 L75 175 Z" fill="#ffffff" opacity=".22"/>
    <path d="M93 91 L96 91 L102 175 L95 175 Z" fill="#11194f" opacity=".32"/>
    <rect x="87" y="112" width="4" height="6" rx="2" fill="#ffd76a"/><rect x="89" y="142" width="4.5" height="7" rx="2.2" fill="#ffd76a"/>
  </g>
  <path d="M74 175 L80 91 L96 91 L102 175 Z" fill="none" stroke="#0c1442" stroke-width="1.1"/>
  <rect x="72" y="86" width="32" height="5" rx="2.5" fill="#141d56"/>
  <g stroke="#17235c" stroke-width="1.4"><path d="M75 86 V80"/><path d="M82 86 V80"/><path d="M90 86 V80"/><path d="M99 86 V80"/></g>
  <path d="M73 80 H102" stroke="#ffd76a" stroke-width="1.4" stroke-linecap="round"/>
  <rect x="80" y="66" width="16" height="21" rx="3" fill="#ffd568" stroke="#141d56" stroke-width="1.8"/>
  <rect x="83" y="69" width="9" height="14" rx="2" fill="#fff8c8"/>
  <g stroke="#18245e" stroke-width="1.4"><path d="M86.5 67 V86"/><path d="M91 67 V86"/><path d="M81 76.5 H95"/></g>
  <path d="M76 67 Q88 40 100 67 Z" fill="url(#pz-roof)" stroke="#6a1e4b" stroke-width="1.2"/>
  <path d="M82 62 Q88 48 94 62" fill="none" stroke="#ffc7a2" stroke-width="1.4" opacity=".6" stroke-linecap="round"/>
  <path d="M88 47 V38" stroke="#17245c" stroke-width="1.6"/><circle cx="88" cy="37.5" r="2.4" fill="#ffd76a"/>
</g>
<path d="M0 192 C40 180 74 198 114 189 C152 181 184 198 224 190 C264 181 296 199 336 188 C360 182 382 184 400 190 L400 240 L0 240Z" fill="url(#pz-wave3)"/>
<g fill="none" stroke="#62aeff" stroke-linecap="round" opacity=".36"><path d="M24 190 C46 186 66 188 84 192" stroke-width="1.8"/><path d="M128 189 C150 186 172 188 190 192" stroke-width="1.6"/><path d="M262 192 C280 188 298 190 314 192" stroke-width="1.6"/></g>
<path d="M0 218 C38 203 72 219 112 212 C154 205 186 223 228 214 C266 206 300 220 336 212 C364 206 384 210 400 215 L400 240 L0 240Z" fill="url(#pz-wave4)"/>
<rect x="0" y="190" width="122" height="50" fill="url(#pz-dots)" opacity=".35"/>
<path d="M232 240 C236 205 258 176 290 168 C317 162 343 177 343 200 C343 219 324 232 304 225 C288 219 283 201 294 190 C302 181 320 184 323 198 C325 207 316 214 307 210 C300 207 300 197 308 194 C312 193 314 197 311 200 C307 194 294 194 290 204 C286 217 300 225 316 223 C340 219 357 195 365 174 C371 160 385 154 400 154 L400 240 Z" fill="url(#pz-curl)"/>
<g fill="none" stroke-linecap="round">
  <path d="M242 224 C250 192 270 173 295 169 C319 166 338 180 339 198" stroke="#a8ecff" stroke-width="3.3" opacity=".72"/>
  <path d="M280 211 C282 195 296 184 310 188 C322 191 327 203 320 211 C314 218 301 215 300 205 C299 198 306 193 312 197" stroke="#63cdff" stroke-width="2.6" opacity=".68"/>
  <path d="M266 195 C272 183 284 176 298 176" stroke="#d5f5ff" stroke-width="1.8" opacity=".55"/>
  <path d="M348 206 C355 188 369 171 386 162" stroke="#7cd8ff" stroke-width="2" opacity=".42"/>
</g>
<g fill="#d9f5ff"><circle cx="264" cy="174" r="2.3" opacity=".82"/><circle cx="348" cy="184" r="2.1" opacity=".8"/><circle cx="352" cy="194" r="1.5" opacity=".7"/><circle cx="302" cy="164" r="1.6" opacity=".75"/><circle cx="377" cy="168" r="2" opacity=".7"/><circle cx="255" cy="185" r="1.4" opacity=".7"/><circle cx="360" cy="172" r="1.3" opacity=".72"/></g>
<g fill="none" stroke="url(#pz-gold)" stroke-linecap="round" opacity=".7"><path d="M198 214 C218 211 238 212 256 214" stroke-width="2.4"/><path d="M274 207 C284 205 293 204 302 205" stroke-width="1.7"/></g>
<g fill="#ffe6a3"><circle cx="140" cy="85" r="1.1" opacity=".7"/><circle cx="205" cy="103" r=".9" opacity=".6"/><circle cx="357" cy="112" r="1.1" opacity=".7"/><circle cx="245" cy="131" r=".8" opacity=".5"/></g>
</svg>`;
  }
  if(key==='fusion'||key==='jardin'||key==='garden'||key==='lunar'||key==='2'){
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Jardin lunaire émeraude, fleurs colorées et croissant de lune">
<defs>
  <linearGradient id="fu-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#021720"/><stop offset=".42" stop-color="#063c3a"/><stop offset=".78" stop-color="#0a6650"/><stop offset="1" stop-color="#0f7c58"/></linearGradient>
  <radialGradient id="fu-glow"><stop offset="0" stop-color="#e6ffb3" stop-opacity=".62"/><stop offset=".38" stop-color="#72f5b4" stop-opacity=".26"/><stop offset="1" stop-color="#22c78e" stop-opacity="0"/></radialGradient>
  <radialGradient id="fu-moon" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#ffffd9"/><stop offset=".55" stop-color="#e4f7a4"/><stop offset="1" stop-color="#93d9a6"/></radialGradient>
  <mask id="fu-moonmask"><rect width="400" height="240" fill="#fff"/><circle cx="334" cy="42" r="29" fill="#000"/></mask>
  <pattern id="fu-stars" width="94" height="68" patternUnits="userSpaceOnUse"><circle cx="12" cy="15" r="1" fill="#e6ffd0" opacity=".8"/><circle cx="49" cy="9" r=".7" fill="#fff6b8" opacity=".75"/><circle cx="80" cy="27" r="1.25" fill="#bbffe0" opacity=".65"/><circle cx="30" cy="46" r=".65" fill="#fff" opacity=".6"/><circle cx="63" cy="54" r=".9" fill="#ffe7a1" opacity=".65"/><circle cx="7" cy="59" r=".55" fill="#d8ffe9" opacity=".7"/></pattern>
  <linearGradient id="fu-hill1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#17a371"/><stop offset="1" stop-color="#064940"/></linearGradient>
  <linearGradient id="fu-hill2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0c7b59"/><stop offset="1" stop-color="#032d30"/></linearGradient>
  <linearGradient id="fu-leafdark" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#09815d"/><stop offset=".55" stop-color="#075a4d"/><stop offset="1" stop-color="#022b33"/></linearGradient>
  <linearGradient id="fu-leaflight" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0b845c"/><stop offset=".48" stop-color="#2fc482"/><stop offset="1" stop-color="#b8f77f"/></linearGradient>
  <radialGradient id="fu-pink" cx="38%" cy="14%" r="92%"><stop offset="0" stop-color="#ffe6f1"/><stop offset=".32" stop-color="#ff87be"/><stop offset=".72" stop-color="#e3469c"/><stop offset="1" stop-color="#891b74"/></radialGradient>
  <radialGradient id="fu-gold" cx="38%" cy="14%" r="92%"><stop offset="0" stop-color="#ffffd6"/><stop offset=".3" stop-color="#ffe26a"/><stop offset=".68" stop-color="#ff9e3d"/><stop offset="1" stop-color="#c7444f"/></radialGradient>
  <radialGradient id="fu-blue" cx="38%" cy="14%" r="92%"><stop offset="0" stop-color="#e8fdff"/><stop offset=".32" stop-color="#6cecff"/><stop offset=".68" stop-color="#5a78ff"/><stop offset="1" stop-color="#5127a8"/></radialGradient>
  <radialGradient id="fu-coral" cx="38%" cy="14%" r="92%"><stop offset="0" stop-color="#fff4d4"/><stop offset=".3" stop-color="#ffb47c"/><stop offset=".7" stop-color="#ff5f73"/><stop offset="1" stop-color="#a8245d"/></radialGradient>
  <radialGradient id="fu-c-gold" cx="36%" cy="32%" r="76%"><stop offset="0" stop-color="#fffbd2"/><stop offset=".45" stop-color="#ffc94f"/><stop offset="1" stop-color="#c5611d"/></radialGradient>
  <radialGradient id="fu-c-plum" cx="38%" cy="34%" r="76%"><stop offset="0" stop-color="#ffc85e"/><stop offset=".45" stop-color="#c95558"/><stop offset="1" stop-color="#56193f"/></radialGradient>
  <radialGradient id="fu-c-cyan" cx="36%" cy="32%" r="76%"><stop offset="0" stop-color="#ffffff"/><stop offset=".48" stop-color="#b8f8ff"/><stop offset="1" stop-color="#42bfe8"/></radialGradient>
  <g id="fu-petal-pink"><path d="M0 3 C-20 -13 -24 -42 0 -64 C24 -42 20 -13 0 3 Z" fill="url(#fu-pink)" stroke="#77185f" stroke-width="1.15"/><path d="M0 -8 C-4 -24 -3 -39 0 -53" fill="none" stroke="#ffe4f0" stroke-opacity=".52" stroke-width="1.5" stroke-linecap="round"/></g>
  <g id="fu-petal-gold"><path d="M0 3 C-23 -12 -27 -42 0 -63 C27 -42 23 -12 0 3 Z" fill="url(#fu-gold)" stroke="#983b37" stroke-width="1.15"/><path d="M0 -8 C-4 -24 -3 -39 0 -52" fill="none" stroke="#fffce0" stroke-opacity=".58" stroke-width="1.5" stroke-linecap="round"/></g>
  <g id="fu-petal-blue"><path d="M0 3 C-15 -17 -13 -46 0 -61 C13 -46 15 -17 0 3 Z" fill="url(#fu-blue)" stroke="#32228b" stroke-width="1.1"/><path d="M0 -7 C-3 -22 -2 -37 0 -50" fill="none" stroke="#e6fdff" stroke-opacity=".55" stroke-width="1.3" stroke-linecap="round"/></g>
  <g id="fu-petal-coral"><path d="M0 3 C-19 -13 -23 -41 0 -62 C23 -41 19 -13 0 3 Z" fill="url(#fu-coral)" stroke="#8b224f" stroke-width="1.1"/><path d="M0 -8 C-3 -23 -2 -37 0 -50" fill="none" stroke="#fff3da" stroke-opacity=".55" stroke-width="1.4" stroke-linecap="round"/></g>
  <g id="fu-leaf-dark"><path d="M0 0 C20 -34 66 -40 110 -10 C86 24 40 40 0 0 Z" fill="url(#fu-leafdark)" stroke="#02232d" stroke-width="1.3"/><path d="M7 -2 C38 -9 74 -13 102 -9" fill="none" stroke="#63e9ae" stroke-opacity=".4" stroke-width="1.7" stroke-linecap="round"/><path d="M28 -7 C40 -19 54 -25 70 -28 M44 -10 C58 -6 72 -4 86 -6 M24 -4 C31 6 40 13 52 19" fill="none" stroke="#63e9ae" stroke-opacity=".28" stroke-width="1.25" stroke-linecap="round"/></g>
  <g id="fu-leaf-light"><path d="M0 0 C20 -32 64 -39 108 -10 C84 24 38 38 0 0 Z" fill="url(#fu-leaflight)" stroke="#064a3b" stroke-width="1.15"/><path d="M7 -2 C38 -9 74 -13 101 -9" fill="none" stroke="#efffbe" stroke-opacity=".56" stroke-width="1.6" stroke-linecap="round"/><path d="M30 -7 C42 -19 55 -24 70 -27 M46 -10 C60 -6 73 -4 86 -6 M26 -4 C33 6 42 13 54 18" fill="none" stroke="#efffbe" stroke-opacity=".36" stroke-width="1.15" stroke-linecap="round"/></g>
  <pattern id="fu-spores" width="19" height="19" patternUnits="userSpaceOnUse"><circle cx="3" cy="4" r="1" fill="#c7ff9d" opacity=".55"/><circle cx="13" cy="14" r=".7" fill="#8effd0" opacity=".5"/></pattern>
</defs>
<rect width="400" height="240" fill="url(#fu-sky)"/>
<rect width="400" height="148" fill="url(#fu-stars)"/>
<circle cx="320" cy="55" r="112" fill="url(#fu-glow)"/>
<g mask="url(#fu-moonmask)"><circle cx="319" cy="50" r="34" fill="url(#fu-moon)"/><circle cx="306" cy="38" r="6" fill="#c6e79f" opacity=".35"/><circle cx="314" cy="66" r="4" fill="#c6e79f" opacity=".32"/><circle cx="299" cy="58" r="2.4" fill="#c6e79f" opacity=".3"/></g>
<g fill="#f7ffd2"><path d="M256 32 l1.5 4.1 4.1 1.5 -4.1 1.5 -1.5 4.1 -1.5 -4.1 -4.1 -1.5 4.1 -1.5Z" opacity=".9"/><path d="M372 92 l1.2 3.4 3.4 1.2 -3.4 1.2 -1.2 3.4 -1.2 -3.4 -3.4 -1.2 3.4 -1.2Z" opacity=".8"/><circle cx="234" cy="68" r="1.4" opacity=".7"/><circle cx="390" cy="54" r="1.1" opacity=".7"/></g>
<path d="M0 148 C50 134 90 140 142 148 C200 156 250 142 300 140 C346 139 382 145 400 152 L400 240 L0 240Z" fill="url(#fu-hill1)"/>
<g fill="none" stroke="#8cf4ba" stroke-linecap="round" opacity=".26"><path d="M35 142 C68 138 100 141 130 148" stroke-width="1.8"/><path d="M238 147 C262 143 286 141 310 141" stroke-width="1.6"/></g>
<path d="M0 172 C60 158 110 166 164 176 C220 185 280 168 332 166 C362 166 388 170 400 175 L400 240 L0 240Z" fill="url(#fu-hill2)"/>
<rect x="0" y="154" width="400" height="86" fill="url(#fu-spores)" opacity=".55"/>
<g fill="none" stroke="#7ef0b1" stroke-linecap="round" opacity=".3"><path d="M14 170 C48 164 82 167 112 175" stroke-width="2"/><path d="M286 168 C316 164 348 165 376 171" stroke-width="1.8"/></g>
<use href="#fu-leaf-dark" transform="translate(6 247) rotate(-78) scale(1.38)"/>
<use href="#fu-leaf-dark" transform="translate(397 248) rotate(-103) scale(1.4)"/>
<use href="#fu-leaf-dark" transform="translate(42 150) rotate(-124) scale(.82)"/>
<use href="#fu-leaf-dark" transform="translate(368 143) rotate(-57) scale(.86)"/>
<use href="#fu-leaf-light" transform="translate(-4 203) rotate(-24) scale(1.02)"/>
<use href="#fu-leaf-light" transform="translate(404 207) rotate(-157) scale(1.04)"/>
<use href="#fu-leaf-light" transform="translate(174 246) rotate(-102) scale(.68)"/>
<use href="#fu-leaf-light" transform="translate(246 249) rotate(-63) scale(.62)"/>
<g transform="translate(200 116) scale(.56)">
  <g><use href="#fu-petal-blue"/><use href="#fu-petal-blue" transform="rotate(36)"/><use href="#fu-petal-blue" transform="rotate(72)"/><use href="#fu-petal-blue" transform="rotate(108)"/><use href="#fu-petal-blue" transform="rotate(144)"/><use href="#fu-petal-blue" transform="rotate(180)"/><use href="#fu-petal-blue" transform="rotate(216)"/><use href="#fu-petal-blue" transform="rotate(252)"/><use href="#fu-petal-blue" transform="rotate(288)"/><use href="#fu-petal-blue" transform="rotate(324)"/></g>
  <g transform="rotate(18) scale(.65)"><use href="#fu-petal-blue"/><use href="#fu-petal-blue" transform="rotate(36)"/><use href="#fu-petal-blue" transform="rotate(72)"/><use href="#fu-petal-blue" transform="rotate(108)"/><use href="#fu-petal-blue" transform="rotate(144)"/><use href="#fu-petal-blue" transform="rotate(180)"/><use href="#fu-petal-blue" transform="rotate(216)"/><use href="#fu-petal-blue" transform="rotate(252)"/><use href="#fu-petal-blue" transform="rotate(288)"/><use href="#fu-petal-blue" transform="rotate(324)"/></g>
  <circle r="16" fill="url(#fu-c-cyan)" stroke="#19628b" stroke-width="1.6"/><circle r="10.5" fill="none" stroke="#0a678d" stroke-width="3.4" stroke-dasharray="1.4 5.2" stroke-linecap="round"/><ellipse cx="-4" cy="-5" rx="4.6" ry="2.7" fill="#fff" opacity=".5"/>
</g>
<g transform="translate(104 176) scale(1.06)">
  <g><use href="#fu-petal-pink"/><use href="#fu-petal-pink" transform="rotate(45)"/><use href="#fu-petal-pink" transform="rotate(90)"/><use href="#fu-petal-pink" transform="rotate(135)"/><use href="#fu-petal-pink" transform="rotate(180)"/><use href="#fu-petal-pink" transform="rotate(225)"/><use href="#fu-petal-pink" transform="rotate(270)"/><use href="#fu-petal-pink" transform="rotate(315)"/></g>
  <g transform="rotate(22.5) scale(.65)"><use href="#fu-petal-pink"/><use href="#fu-petal-pink" transform="rotate(45)"/><use href="#fu-petal-pink" transform="rotate(90)"/><use href="#fu-petal-pink" transform="rotate(135)"/><use href="#fu-petal-pink" transform="rotate(180)"/><use href="#fu-petal-pink" transform="rotate(225)"/><use href="#fu-petal-pink" transform="rotate(270)"/><use href="#fu-petal-pink" transform="rotate(315)"/></g>
  <circle r="21" fill="url(#fu-c-gold)" stroke="#9a4717" stroke-width="1.6"/><circle r="14.5" fill="none" stroke="#a95514" stroke-width="4.4" stroke-dasharray="1.7 5.7" stroke-linecap="round"/><ellipse cx="-5.5" cy="-7" rx="6" ry="3.4" fill="#fffbd5" opacity=".48"/>
</g>
<g transform="translate(292 169) scale(.94)">
  <g><use href="#fu-petal-gold"/><use href="#fu-petal-gold" transform="rotate(40)"/><use href="#fu-petal-gold" transform="rotate(80)"/><use href="#fu-petal-gold" transform="rotate(120)"/><use href="#fu-petal-gold" transform="rotate(160)"/><use href="#fu-petal-gold" transform="rotate(200)"/><use href="#fu-petal-gold" transform="rotate(240)"/><use href="#fu-petal-gold" transform="rotate(280)"/><use href="#fu-petal-gold" transform="rotate(320)"/></g>
  <g transform="rotate(20) scale(.67)"><use href="#fu-petal-gold"/><use href="#fu-petal-gold" transform="rotate(40)"/><use href="#fu-petal-gold" transform="rotate(80)"/><use href="#fu-petal-gold" transform="rotate(120)"/><use href="#fu-petal-gold" transform="rotate(160)"/><use href="#fu-petal-gold" transform="rotate(200)"/><use href="#fu-petal-gold" transform="rotate(240)"/><use href="#fu-petal-gold" transform="rotate(280)"/><use href="#fu-petal-gold" transform="rotate(320)"/></g>
  <circle r="21" fill="url(#fu-c-plum)" stroke="#3e1338" stroke-width="1.6"/><circle r="14" fill="none" stroke="#ffe58b" stroke-width="3.8" stroke-dasharray="1.5 5.4" stroke-linecap="round"/><ellipse cx="-5" cy="-7" rx="5.5" ry="3" fill="#ffe6a1" opacity=".32"/>
</g>
<g transform="translate(196 209) scale(.45)">
  <g><use href="#fu-petal-coral"/><use href="#fu-petal-coral" transform="rotate(60)"/><use href="#fu-petal-coral" transform="rotate(120)"/><use href="#fu-petal-coral" transform="rotate(180)"/><use href="#fu-petal-coral" transform="rotate(240)"/><use href="#fu-petal-coral" transform="rotate(300)"/></g>
  <g transform="rotate(30) scale(.62)"><use href="#fu-petal-coral"/><use href="#fu-petal-coral" transform="rotate(60)"/><use href="#fu-petal-coral" transform="rotate(120)"/><use href="#fu-petal-coral" transform="rotate(180)"/><use href="#fu-petal-coral" transform="rotate(240)"/><use href="#fu-petal-coral" transform="rotate(300)"/></g>
  <circle r="19" fill="url(#fu-c-gold)" stroke="#8f3f20" stroke-width="1.8"/><circle r="12.5" fill="none" stroke="#a64c19" stroke-width="4" stroke-dasharray="1.5 5.3" stroke-linecap="round"/>
</g>
<g fill="none" stroke-linecap="round"><path d="M62 242 C70 222 80 208 98 194" stroke="#0a6e52" stroke-width="2.4"/><path d="M74 228 C64 217 60 205 60 194" stroke="#16a16d" stroke-width="1.7"/><path d="M310 242 C312 224 308 210 296 199" stroke="#0a6e52" stroke-width="2.2"/><path d="M323 238 C332 223 344 212 358 205" stroke="#17a16d" stroke-width="1.6"/></g>
<g fill="#0b6a51"><path d="M0 232 C22 221 36 228 52 213 C54 226 50 235 46 240 L0 240Z"/><path d="M400 230 C380 222 366 229 350 214 C347 226 351 235 356 240 L400 240Z"/></g>
<g><circle cx="61" cy="95" r="7" fill="#d9ff8b" opacity=".16"/><circle cx="61" cy="95" r="2" fill="#f6ffb2"/><circle cx="166" cy="68" r="6" fill="#d9ff8b" opacity=".15"/><circle cx="166" cy="68" r="1.7" fill="#f4ff9f"/><circle cx="236" cy="92" r="5" fill="#bbffbb" opacity=".15"/><circle cx="236" cy="92" r="1.5" fill="#e7ffa6"/><circle cx="370" cy="127" r="7" fill="#d9ff8b" opacity=".16"/><circle cx="370" cy="127" r="2" fill="#f9ffb2"/><circle cx="30" cy="132" r="5" fill="#c6ffbb" opacity=".15"/><circle cx="30" cy="132" r="1.5" fill="#e8ff9e"/><circle cx="344" cy="92" r="4" fill="#d9ff8b" opacity=".15"/><circle cx="344" cy="92" r="1.2" fill="#f7ffb0"/></g>
</svg>`;
  }
  if(key==='arcade'||key==='avion'||key==='plane'||key==='flight'||key==='3'){
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Avion blanc et or au-dessus d'un canyon désertique au coucher du soleil">
<defs>
  <linearGradient id="ar-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f46f77"/><stop offset=".3" stop-color="#ff9076"/><stop offset=".58" stop-color="#ffb775"/><stop offset=".82" stop-color="#ffd88c"/><stop offset="1" stop-color="#ffeab0"/></linearGradient>
  <radialGradient id="ar-sun" cx="42%" cy="38%" r="70%"><stop offset="0" stop-color="#fffde2"/><stop offset=".5" stop-color="#ffe278"/><stop offset="1" stop-color="#ffab54"/></radialGradient>
  <radialGradient id="ar-halo"><stop offset="0" stop-color="#fff3b0" stop-opacity=".75"/><stop offset=".38" stop-color="#ffd37a" stop-opacity=".32"/><stop offset="1" stop-color="#ffb46b" stop-opacity="0"/></radialGradient>
  <linearGradient id="ar-cloud" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1cf" stop-opacity=".8"/><stop offset="1" stop-color="#ffab8c" stop-opacity=".3"/></linearGradient>
  <linearGradient id="ar-distant" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f29d84"/><stop offset="1" stop-color="#d87472"/></linearGradient>
  <linearGradient id="ar-midL" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e87559"/><stop offset=".55" stop-color="#bd4b55"/><stop offset="1" stop-color="#7b2e50"/></linearGradient>
  <linearGradient id="ar-midR" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ed8160"/><stop offset=".5" stop-color="#c95756"/><stop offset="1" stop-color="#81304f"/></linearGradient>
  <linearGradient id="ar-river" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe4a2"/><stop offset=".5" stop-color="#ffb184"/><stop offset="1" stop-color="#e47780"/></linearGradient>
  <linearGradient id="ar-fg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6a294c"/><stop offset="1" stop-color="#381a3e"/></linearGradient>
  <linearGradient id="ar-wing" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff7b8"/><stop offset=".35" stop-color="#ffd95c"/><stop offset=".72" stop-color="#ffab3b"/><stop offset="1" stop-color="#e86d37"/></linearGradient>
  <linearGradient id="ar-wingfar" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3a4"/><stop offset=".55" stop-color="#ffc84e"/><stop offset="1" stop-color="#e8893d"/></linearGradient>
  <linearGradient id="ar-body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#fff6e8"/><stop offset="1" stop-color="#e8c9be"/></linearGradient>
  <linearGradient id="ar-glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d9fbff"/><stop offset=".45" stop-color="#55c5e8"/><stop offset="1" stop-color="#24409c"/></linearGradient>
  <linearGradient id="ar-trail" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#fff4d6" stop-opacity="0"/><stop offset=".42" stop-color="#fff4d6" stop-opacity=".72"/><stop offset="1" stop-color="#fff7df" stop-opacity=".9"/></linearGradient>
  <linearGradient id="ar-trail2" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#ffe2b0" stop-opacity="0"/><stop offset=".5" stop-color="#ffe2b0" stop-opacity=".5"/><stop offset="1" stop-color="#ffefd0" stop-opacity=".72"/></linearGradient>
  <pattern id="ar-dots" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.05" fill="#fff0c5" opacity=".55"/></pattern>
  <pattern id="ar-lines" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)"><rect width="3" height="9" fill="#ffd7a2" opacity=".22"/></pattern>
</defs>
<rect width="400" height="240" fill="url(#ar-sky)"/>
<rect width="400" height="150" fill="url(#ar-lines)" opacity=".5"/>
<g fill="#ffdca0"><circle cx="38" cy="27" r="1.7" opacity=".65"/><circle cx="86" cy="48" r="1.1" opacity=".55"/><circle cx="142" cy="20" r="1.3" opacity=".55"/><circle cx="230" cy="64" r="1.2" opacity=".55"/><circle cx="365" cy="38" r="1.4" opacity=".6"/><circle cx="18" cy="92" r="1.1" opacity=".5"/></g>
<circle cx="326" cy="116" r="102" fill="url(#ar-halo)"/>
<g fill="none" stroke="#ffe7ae" opacity=".38"><circle cx="326" cy="116" r="62" stroke-width="1.2"/><circle cx="326" cy="116" r="85" stroke-width="1" stroke-dasharray="2 9" stroke-linecap="round"/></g>
<g fill="#fff3d0"><path d="M62 61 C82 54 102 55 118 60 C102 64 84 66 62 61Z" opacity=".45"/><path d="M248 34 C272 26 302 27 326 33 C298 39 274 40 248 34Z" opacity=".38"/><path d="M314 72 C337 67 360 68 380 73 C358 77 335 78 314 72Z" opacity=".32"/></g>
<circle cx="326" cy="116" r="47" fill="url(#ar-sun)"/>
<g fill="none" stroke="#fff7d0" opacity=".25"><circle cx="326" cy="116" r="34" stroke-width="2"/><circle cx="326" cy="116" r="23" stroke-width="1.4"/></g>
<g fill="#ffb474" opacity=".38"><path d="M246 108 C268 100 288 102 302 106 C286 111 266 112 246 108Z"/><path d="M342 145 C361 139 382 141 397 145 C380 149 361 150 342 145Z"/></g>
<g fill="none" stroke="#7a415b" stroke-width="1.6" stroke-linecap="round" opacity=".6"><path d="M44 88 Q49 83 54 88 Q59 83 64 88"/><path d="M66 75 Q70 71 74 75 Q78 71 82 75"/><path d="M24 106 Q28 102 32 106 Q36 102 40 106"/></g>
<path d="M0 174 L0 153 L18 151 L28 140 L66 140 L78 152 L92 153 L100 164 L100 240 L0 240Z" fill="url(#ar-distant)" opacity=".88"/>
<path d="M345 173 L345 148 L357 137 L383 135 L394 147 L400 148 L400 240 L334 240 L334 187Z" fill="url(#ar-distant)" opacity=".9"/>
<path d="M66 140 L78 152 L68 168 L52 155 L48 143Z" fill="#ffd0a4" opacity=".45"/><path d="M357 137 L383 135 L394 147 L369 153Z" fill="#ffd0a4" opacity=".42"/>
<path d="M0 240 L0 155 C38 151 72 159 98 174 C80 158 108 152 132 163 C118 156 134 153 154 170 L170 195 L160 240 Z" fill="url(#ar-midL)" opacity=".25"/>
<path d="M0 240 L0 170 C32 161 65 169 91 183 C108 192 122 206 132 240 Z" fill="url(#ar-midL)"/>
<path d="M400 240 L400 164 C368 156 337 164 307 180 C286 192 275 208 264 240 Z" fill="url(#ar-midR)"/>
<path d="M0 174 C36 165 69 173 94 188 C108 197 119 209 128 232 L112 228 C101 207 83 192 57 184 C38 178 18 175 0 174Z" fill="#ffbf8a" opacity=".55"/>
<path d="M400 168 C369 160 339 168 312 183 C294 193 282 207 272 231 L288 226 C299 203 319 188 346 179 C364 173 383 169 400 168Z" fill="#ffd09a" opacity=".5"/>
<g fill="none" stroke-linecap="round" opacity=".48">
  <path d="M0 187 C37 180 68 191 94 206 C107 214 116 224 123 238" stroke="#ff9c7a" stroke-width="2.2"/>
  <path d="M0 201 C31 195 59 205 80 221 C88 228 94 234 97 240" stroke="#732e4e" stroke-width="2.6"/>
  <path d="M400 182 C370 175 339 186 314 201 C298 211 288 224 281 240" stroke="#ffab84" stroke-width="2.2"/>
  <path d="M400 197 C371 192 345 201 322 219 C316 225 310 232 307 240" stroke="#6c294a" stroke-width="2.7"/>
  <path d="M400 213 C378 209 355 217 338 231 C334 235 331 238 329 240" stroke="#4f1f43" stroke-width="2.3"/>
  <path d="M0 214 C25 209 48 216 66 231 C70 235 74 238 76 240" stroke="#4f1f43" stroke-width="2.3"/>
</g>
<g fill="#ffd29a" opacity=".28"><path d="M53 178 L66 185 L58 195 L42 187Z"/><path d="M88 197 L99 206 L92 216 L77 207Z"/><path d="M331 188 L343 195 L336 207 L320 200Z"/><path d="M371 174 L385 180 L381 191 L365 185Z"/></g>
<g fill="none" stroke="#702d50" stroke-width="1.3" opacity=".55"><path d="M58 178 L61 190 M70 182 L66 194 M90 199 L89 211 M335 190 L329 204 M366 177 L370 189"/></g>
<path d="M220 166 C232 177 210 188 220 199 C228 208 212 218 198 240 L272 240 C282 224 253 219 252 207 C251 197 272 183 250 172 C240 167 230 165 220 166Z" fill="url(#ar-river)"/>
<g fill="none" stroke="#fff4c7" stroke-linecap="round" opacity=".62"><path d="M228 177 C235 182 232 188 224 192" stroke-width="1.8"/><path d="M220 204 C225 210 221 218 212 226" stroke-width="2"/><path d="M238 203 C243 210 240 221 234 230" stroke-width="1.4"/><path d="M250 184 C256 190 250 197 244 200" stroke-width="1.3"/></g>
<g fill="none" stroke="#8e3d5a" stroke-linecap="round" opacity=".65"><path d="M196 205 C204 208 212 208 220 205" stroke-width="1.8"/><path d="M254 213 C264 216 273 216 281 212" stroke-width="1.8"/><path d="M206 225 C218 229 232 228 245 224" stroke-width="1.6"/></g>
<path d="M0 206 C31 196 62 203 88 219 C107 231 114 236 120 240 L0 240Z" fill="url(#ar-fg)"/>
<path d="M400 202 C367 194 340 203 314 218 C298 228 286 235 276 240 L400 240Z" fill="url(#ar-fg)"/>
<g fill="none" stroke="#ff9c7b" stroke-linecap="round" opacity=".7"><path d="M0 205 C30 196 61 203 86 218" stroke-width="2"/><path d="M400 201 C368 194 342 203 317 217" stroke-width="2"/></g>
<g fill="none" stroke="#3a183e" stroke-width="2.1" stroke-linecap="round"><path d="M30 239 C27 228 23 220 15 211 M32 239 C33 225 36 216 45 207 M35 239 C40 228 47 221 56 217 M34 239 C34 232 31 224 26 219"/></g>
<g fill="none" stroke="#4a1f42" stroke-width="2" stroke-linecap="round"><path d="M368 239 C363 227 355 216 343 209 M372 239 C372 225 370 214 364 204 M376 239 C382 226 390 218 399 214 M374 239 C376 231 380 224 386 220"/></g>
<rect x="0" y="196" width="150" height="44" fill="url(#ar-dots)" opacity=".38"/>
<g fill="none" stroke-linecap="round">
  <path d="M78 170 C79 154 108 135 150 117 C133 134 105 154 82 172Z" fill="url(#ar-trail)" stroke="none" opacity=".92"/>
  <path d="M104 155 C134 132 162 112 198 95" stroke="url(#ar-trail2)" stroke-width="2.2" opacity=".7"/>
  <path d="M130 146 C150 132 173 118 200 104" stroke="url(#ar-trail2)" stroke-width="1.3" opacity=".6"/>
</g>
<g transform="translate(192 84) rotate(-22)">
  <ellipse cx="-10" cy="4" rx="96" ry="58" fill="#ffd9b0" opacity=".13"/>
  <path d="M-2 -3 C14 -25 38 -37 69 -43 C81 -45 88 -37 80 -29 C61 -16 36 -7 18 4 Z" fill="url(#ar-wingfar)" stroke="#9a4b2e" stroke-width="1.1"/>
  <path d="M13 -10 C35 -26 55 -35 76 -39" fill="none" stroke="#fff4b0" stroke-width="1.6" stroke-linecap="round" opacity=".75"/>
  <path d="M32 -13 C43 -22 55 -30 68 -34" fill="none" stroke="#b7572e" stroke-width="1" opacity=".35"/>
  <path d="M-84 13 C-81 -3 -70 -24 -48 -33 C-45 -20 -42 -6 -36 8 Z" fill="url(#ar-wing)" stroke="#9a4b2e" stroke-width="1.15"/>
  <path d="M-75 6 C-72 -9 -63 -23 -51 -29" fill="none" stroke="#fff7c2" stroke-width="1.5" stroke-linecap="round" opacity=".8"/>
  <path d="M-82 17 C-78 26 -67 31 -54 32 C-41 32 -28 27 -18 22 L-52 19 Z" fill="#ffd05e" stroke="#9a4b2e" stroke-width="1.05"/>
  <path d="M-88 12 C-64 -2 -38 -9 -8 -11 C24 -14 55 -12 82 -3 C62 10 32 16 0 17 C-32 19 -60 20 -88 12 Z" fill="url(#ar-body)" stroke="#a55042" stroke-width="1.25"/>
  <path d="M-78 14 C-48 19 -18 19 12 16 C35 14 52 9 64 5 C42 13 12 17 -18 18 C-42 19 -63 18 -78 14Z" fill="#dba89d" opacity=".55"/>
  <path d="M-84 12 C-78 3 -70 -7 -58 -13 C-54 -4 -50 4 -44 10 C-59 13 -72 14 -84 12Z" fill="#f3b34b" opacity=".8"/>
  <path d="M28 -8 C38 -14 52 -11 61 -4 C49 -1 38 -2 28 -8Z" fill="url(#ar-glass)" stroke="#24468f" stroke-width="1.2"/>
  <path d="M32 -8 C40 -11 48 -10 54 -6" fill="none" stroke="#ffffff" stroke-width="1.7" stroke-linecap="round" opacity=".85"/>
  <path d="M-8 -10 C18 -13 46 -12 74 -4" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" opacity=".8"/>
  <ellipse cx="82" cy="-2" rx="4" ry="5.5" fill="#ffd66b" stroke="#9a4b2e" stroke-width="1"/>
  <ellipse cx="86" cy="-2" rx="9" ry="16" fill="#fff3c9" opacity=".23"/>
  <path d="M85 -4 C91 -14 93 -21 96 -27" fill="none" stroke="#ffe9a4" stroke-width="2.2" stroke-linecap="round" opacity=".65"/>
  <path d="M86 -1 C92 9 94 16 96 23" fill="none" stroke="#ffe9a4" stroke-width="2" stroke-linecap="round" opacity=".55"/>
  <path d="M-12 5 C5 16 28 36 57 51 C70 58 85 48 75 36 C57 17 34 6 15 -1 Z" fill="url(#ar-wing)" stroke="#9a4b2e" stroke-width="1.35"/>
  <path d="M0 9 C20 23 42 40 64 48" fill="none" stroke="#fff8c8" stroke-width="2.1" stroke-linecap="round" opacity=".82"/>
  <path d="M14 8 C27 19 41 30 57 38" fill="none" stroke="#b6572f" stroke-width="1.1" opacity=".32"/>
  <path d="M26 7 C38 15 50 24 62 31" fill="none" stroke="#fff1ac" stroke-width="1.1" opacity=".52"/>
  <circle cx="47" cy="29" r="11" fill="#fff6ce" stroke="#c0742d" stroke-width="1.2" opacity=".92"/>
  <g stroke="#d08a35" stroke-width="1.6" stroke-linecap="round"><path d="M47 21 V37 M39 29 H55 M41.3 23.3 L52.7 34.7 M52.7 23.3 L41.3 34.7"/></g>
  <circle cx="47" cy="29" r="3.2" fill="#ffb741"/>
  <path d="M60 50 C68 54 77 48 74 39" fill="none" stroke="#ffe58a" stroke-width="1.4" stroke-linecap="round" opacity=".8"/>
  <circle cx="-36" cy="7" r="2.4" fill="#ff8b63" opacity=".8"/><circle cx="-44" cy="8" r="1.3" fill="#fff5d4" opacity=".75"/>
  <circle cx="-30" cy="8" r="1.1" fill="#fff5d4" opacity=".7"/>
</g>
<g fill="#fff2c8"><circle cx="108" cy="133" r="1.6" opacity=".75"/><circle cx="88" cy="151" r="1.1" opacity=".65"/><circle cx="152" cy="111" r="1.1" opacity=".6"/><circle cx="294" cy="160" r="1.2" opacity=".6"/><circle cx="174" cy="143" r=".9" opacity=".55"/></g>
</svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Orbite, planète orange anneau et petite fusée blanche dans l'espace violet">
<defs>
  <linearGradient id="ob-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#090322"/><stop offset=".48" stop-color="#1b0a4a"/><stop offset="1" stop-color="#3a1267"/></linearGradient>
  <radialGradient id="ob-neb1"><stop offset="0" stop-color="#ff3d9a" stop-opacity=".42"/><stop offset=".5" stop-color="#a51eff" stop-opacity=".16"/><stop offset="1" stop-color="#6a17c9" stop-opacity="0"/></radialGradient>
  <radialGradient id="ob-neb2"><stop offset="0" stop-color="#3f7cff" stop-opacity=".46"/><stop offset=".52" stop-color="#4e2ed8" stop-opacity=".18"/><stop offset="1" stop-color="#23106b" stop-opacity="0"/></radialGradient>
  <radialGradient id="ob-neb3"><stop offset="0" stop-color="#ffb14f" stop-opacity=".2"/><stop offset="1" stop-color="#ff7a59" stop-opacity="0"/></radialGradient>
  <pattern id="ob-stars" width="86" height="74" patternUnits="userSpaceOnUse"><circle cx="9" cy="12" r="1.1" fill="#fff5dc" opacity=".85"/><circle cx="31" cy="7" r=".7" fill="#c9d9ff" opacity=".7"/><circle cx="57" cy="20" r="1.35" fill="#ffe5a8" opacity=".75"/><circle cx="76" cy="9" r=".65" fill="#fff" opacity=".7"/><circle cx="21" cy="45" r=".8" fill="#ffd8ec" opacity=".7"/><circle cx="66" cy="46" r="1" fill="#c6d6ff" opacity=".75"/><circle cx="42" cy="62" r=".6" fill="#fff" opacity=".55"/><circle cx="80" cy="66" r=".85" fill="#ffe6b8" opacity=".65"/></pattern>
  <pattern id="ob-dots" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.05" fill="#ff8ccf" opacity=".7"/></pattern>
  <radialGradient id="ob-planet" cx="33%" cy="28%" r="82%"><stop offset="0" stop-color="#fff5b0"/><stop offset=".28" stop-color="#ffb347"/><stop offset=".62" stop-color="#f45a2e"/><stop offset="1" stop-color="#8d164f"/></radialGradient>
  <radialGradient id="ob-shadow" cx="72%" cy="76%" r="72%"><stop offset="0" stop-color="#260747" stop-opacity=".82"/><stop offset=".58" stop-color="#3b0a54" stop-opacity=".3"/><stop offset="1" stop-color="#3b0a54" stop-opacity="0"/></radialGradient>
  <linearGradient id="ob-rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffbd1"/><stop offset=".38" stop-color="#ffd67a" stop-opacity=".65"/><stop offset=".72" stop-color="#ff8c7a" stop-opacity="0"/></linearGradient>
  <linearGradient id="ob-ringback" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7e3fe0"/><stop offset=".28" stop-color="#ff76ae"/><stop offset=".56" stop-color="#ffe597"/><stop offset=".78" stop-color="#ff9a7c"/><stop offset="1" stop-color="#8e4be4"/></linearGradient>
  <linearGradient id="ob-ringfront" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff8ed0"/><stop offset=".25" stop-color="#ffd477"/><stop offset=".5" stop-color="#fffad0"/><stop offset=".72" stop-color="#ffb15e"/><stop offset="1" stop-color="#ff78b0"/></linearGradient>
  <linearGradient id="ob-rocket" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#fff3f7"/><stop offset="1" stop-color="#c8b7e9"/></linearGradient>
  <linearGradient id="ob-flame" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff7b0"/><stop offset=".45" stop-color="#ffb24f"/><stop offset="1" stop-color="#ff5883" stop-opacity=".2"/></linearGradient>
  <radialGradient id="ob-glow"><stop offset="0" stop-color="#ffb15a" stop-opacity=".7"/><stop offset="1" stop-color="#ff5c8a" stop-opacity="0"/></radialGradient>
  <linearGradient id="ob-trail" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3c4" stop-opacity=".9"/><stop offset="1" stop-color="#ffb4d9" stop-opacity="0"/></linearGradient>
  <clipPath id="ob-pclip"><circle cx="166" cy="128" r="70"/></clipPath>
  <clipPath id="ob-rclip"><path d="M0 -31 C11 -19 13 -2 9 15 L-9 15 C-13 -2 -11 -19 0 -31Z"/></clipPath>
</defs>
<rect width="400" height="240" fill="url(#ob-sky)"/>
<circle cx="46" cy="74" r="158" fill="url(#ob-neb1)"/>
<circle cx="354" cy="186" r="170" fill="url(#ob-neb2)"/>
<circle cx="165" cy="128" r="130" fill="url(#ob-neb3)"/>
<rect width="400" height="240" fill="url(#ob-stars)"/>
<path d="M20 196 C70 150 108 112 149 82" fill="none" stroke="#9e6dff" stroke-width="34" opacity=".08" stroke-linecap="round"/>
<path d="M362 52 C322 82 286 106 245 132" fill="none" stroke="#ff6bb5" stroke-width="28" opacity=".07" stroke-linecap="round"/>
<g fill="#fff6da">
  <path d="M48 42 l1.8 5 5 1.8 -5 1.8 -1.8 5 -1.8 -5 -5 -1.8 5 -1.8Z" opacity=".95"/>
  <path d="M306 35 l1.5 4.2 4.2 1.5 -4.2 1.5 -1.5 4.2 -1.5 -4.2 -4.2 -1.5 4.2 -1.5Z" opacity=".9"/>
  <path d="M270 171 l1.2 3.4 3.4 1.2 -3.4 1.2 -1.2 3.4 -1.2 -3.4 -3.4 -1.2 3.4 -1.2Z" opacity=".8"/>
  <path d="M26 145 l1.1 3 3 1.1 -3 1.1 -1.1 3 -1.1 -3 -3 -1.1 3 -1.1Z" opacity=".8"/>
  <path d="M364 91 l1 2.8 2.8 1 -2.8 1 -1 2.8 -1 -2.8 -2.8 -1 2.8 -1Z" opacity=".75"/>
  <circle cx="117" cy="46" r="1.5" opacity=".7"/><circle cx="241" cy="69" r="1.24" opacity=".65"/><circle cx="294" cy="115" r="1" opacity=".7"/><circle cx="72" cy="170" r="1.1" opacity=".6"/>
</g>
<path d="M0 240 L0 203 C35 194 69 205 96 220 L122 240 Z" fill="#1c0c47" opacity=".72"/>
<path d="M400 240 L400 195 C365 189 335 201 310 216 L286 240 Z" fill="#250b4f" opacity=".62"/>
<rect x="0" y="192" width="142" height="48" fill="url(#ob-dots)" opacity=".28"/>
<g transform="translate(166 128) rotate(-16)">
  <ellipse rx="137" ry="34" fill="none" stroke="#ff8acb" stroke-width="20" opacity=".1"/>
  <ellipse rx="132" ry="31" fill="none" stroke="url(#ob-ringback)" stroke-width="8.5" opacity=".9"/>
  <ellipse rx="146" ry="38" fill="none" stroke="#ffb0eb" stroke-width="1.5" opacity=".45"/>
  <ellipse rx="119" ry="25" fill="none" stroke="#ffd3f2" stroke-width="2" opacity=".42"/>
</g>
<circle cx="166" cy="128" r="70" fill="url(#ob-planet)"/>
<g clip-path="url(#ob-pclip)">
  <path d="M90 106 C130 88 194 90 240 112" fill="none" stroke="#ffe99a" stroke-width="11" opacity=".35" stroke-linecap="round"/>
  <path d="M86 128 C137 112 199 117 249 140" fill="none" stroke="#ffd46e" stroke-width="8" opacity=".3" stroke-linecap="round"/>
  <path d="M94 149 C140 135 197 141 242 161" fill="none" stroke="#b82b5e" stroke-width="12" opacity=".32" stroke-linecap="round"/>
  <path d="M111 170 C147 160 190 164 222 177" fill="none" stroke="#ffbd63" stroke-width="6" opacity=".3" stroke-linecap="round"/>
  <ellipse cx="200" cy="137" rx="13" ry="6" fill="#ffe17c" opacity=".55" transform="rotate(12 200 137)"/>
  <ellipse cx="200" cy="137" rx="8.5" ry="3.2" fill="#c43c48" opacity=".52" transform="rotate(12 200 137)"/>
  <ellipse cx="129" cy="112" rx="20" ry="9" fill="#fff0a8" opacity=".28" transform="rotate(-24 129 112)"/>
  <circle cx="166" cy="128" r="70" fill="url(#ob-shadow)"/>
  <ellipse cx="129" cy="94" rx="25" ry="10" fill="#fffbe0" opacity=".32" transform="rotate(-30 129 94)"/>
</g>
<circle cx="166" cy="128" r="70" fill="none" stroke="url(#ob-rim)" stroke-width="2.2"/>
<g transform="translate(166 128) rotate(-16)">
  <path d="M-132 0 A 132 31 0 0 0 132 0" fill="none" stroke="#ffc2dc" stroke-width="18" opacity=".15" stroke-linecap="round"/>
  <path d="M-132 0 A 132 31 0 0 0 132 0" fill="none" stroke="url(#ob-ringfront)" stroke-width="9.5" stroke-linecap="round"/>
  <path d="M-146 0 A 146 38 0 0 0 146 0" fill="none" stroke="#ffd0e8" stroke-width="2" opacity=".72" stroke-linecap="round"/>
  <path d="M-113 0 A 113 24 0 0 0 113 0" fill="none" stroke="#ffe6a0" stroke-width="2.8" opacity=".7" stroke-linecap="round"/>
  <path d="M-132 0 A 132 31 0 0 0 -48 28" fill="none" stroke="#fffbe8" stroke-width="2.1" opacity=".7" stroke-linecap="round"/>
</g>
<g fill="#fff6d8"><circle cx="69" cy="120" r="1.7" opacity=".9"/><circle cx="246" cy="155" r="1.4" opacity=".85"/><circle cx="280" cy="132" r="1.1" opacity=".8"/><circle cx="111" cy="79" r="1.2" opacity=".8"/></g>
<path d="M320 122 C336 144 352 164 384 188" fill="none" stroke="url(#ob-trail)" stroke-width="2.8" stroke-dasharray="1 8" stroke-linecap="round"/>
<g transform="translate(307 98) rotate(-38)">
  <ellipse cx="0" cy="36" rx="16" ry="32" fill="url(#ob-glow)"/>
  <path d="M-6 15 C-7 28 -3 35 0 48 C3 35 7 28 6 15Z" fill="url(#ob-flame)"/>
  <path d="M-3 16 C-3.5 25 -1.5 30 0 38 C1.5 30 3.5 25 3 16Z" fill="#fffbd0" opacity=".85"/>
  <path d="M-8 8 C-15 13 -17 20 -16 27 L-7 18Z" fill="#ff5e86" stroke="#9c2769" stroke-width=".9"/>
  <path d="M8 8 C15 13 17 20 16 27 L7 18Z" fill="#ff5e86" stroke="#9c2769" stroke-width=".9"/>
  <path d="M0 -31 C11 -19 13 -2 9 15 L-9 15 C-13 -2 -11 -19 0 -31Z" fill="url(#ob-rocket)" stroke="#b864a6" stroke-width="1"/>
  <g clip-path="url(#ob-rclip)">
    <rect x="-15" y="-23" width="30" height="8" fill="#ff6d8f"/>
    <rect x="-15" y="7" width="30" height="5" fill="#ffb44d"/>
    <rect x="-15" y="-12" width="30" height="2" fill="#bba8ff" opacity=".75"/>
  </g>
  <circle cx="0" cy="-3" r="4.4" fill="#48dcff" stroke="#1e4d9e" stroke-width="1.2"/>
  <circle cx="-1.3" cy="-4.4" r="1.4" fill="#ffffff" opacity=".9"/>
  <path d="M-5 15 L5 15 L6.5 19 L-6.5 19Z" fill="#a84c96"/>
  <path d="M-8 -14 C-6 -21 -3 -26 0 -30" fill="none" stroke="#ffffff" stroke-width="1.4" stroke-linecap="round" opacity=".9"/>
</g>
<g fill="#ffd58a"><circle cx="289" cy="138" r="1.7" opacity=".9"/><circle cx="332" cy="148" r="1.15" opacity=".8"/><circle cx="355" cy="165" r="1.4" opacity=".75"/><circle cx="275" cy="150" r="1" opacity=".7"/></g>
</svg>`;
}
