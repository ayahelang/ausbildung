/* Ausbildung Deutsch Prep v3 – Full Package
   TTS per kata & kalimat, unlock 90%, password unlock, profil user, admin CRUD unlock codes
*/
(function(){
"use strict";
let currentUser=null, curriculum=null, progress={}, currentSession=null;
let quizSet=[], quizPos=0, quizAnswers=[], quizType="posttest";
let mockMeta=null, mockTimer=null, mockTimerLeft=0, isMock=false;
let sprechenData=null, sprechenPos=0, sprechenScores=[], recStream=null, mediaRecorder=null, recChunks=[];
let adminToken=null;
let unlockCodes=[]; // cached for local mode
let lastTapTime=0, lastTapTarget=null;
let soundOn=true;
let audioCtx=null;
let optionClickTimer=null;
let optionClickCount=0;
let optionClickIdx=-1;
let optionClickBtn=null;

const $=id=>document.getElementById(id);
const $$=sel=>document.querySelectorAll(sel);
function toast(msg,ms=2800){const t=$("toast");if(!t)return;t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),ms)}
function page(name){
  $$(".page").forEach(p=>p.classList.remove("active"));
  const el=$(name);if(el)el.classList.add("active");
  $$(".nav-item").forEach(n=>n.classList.remove("active"));
  const nav=document.querySelector(`.nav-item[data-page="${name}"]`);
  if(nav)nav.classList.add("active");
  window.scrollTo({top:0,behavior:"smooth"});
}

/* ========== TTS ENGINE ========== */
let ttsVoice=null;      // German
let ttsVoiceId=null;    // Indonesian
function initTTS(){
  if(!window.speechSynthesis)return;
  const load=()=>{
    const voices=speechSynthesis.getVoices()||[];
    // German preference
    const preferDe = (v)=> {
      const n=(v.name||"").toLowerCase();
      const lang=(v.lang||"").toLowerCase();
      if(!lang.startsWith("de")) return 0;
      if(n.includes("google")) return 100;
      if(n.includes("microsoft") || n.includes("helena") || n.includes("katja") || n.includes("stefan")) return 90;
      if(n.includes("anna") || n.includes("de-de")) return 80;
      if(n.includes("enhanced") || n.includes("premium") || n.includes("neural")) return 85;
      return 50;
    };
    const rankedDe = voices.filter(v=>(v.lang||"").toLowerCase().startsWith("de")).sort((a,b)=>preferDe(b)-preferDe(a));
    ttsVoice = rankedDe[0] || voices.find(v=>(v.lang||"").toLowerCase().startsWith("de")) || null;

    // Indonesian preference
    const preferId = (v)=> {
      const n=(v.name||"").toLowerCase();
      const lang=(v.lang||"").toLowerCase();
      if(!(lang.startsWith("id") || lang.startsWith("in"))) return 0;
      if(n.includes("google")) return 100;
      if(n.includes("microsoft") || n.includes("damayanti")) return 90;
      if(n.includes("enhanced") || n.includes("neural")) return 85;
      return 50;
    };
    const rankedId = voices.filter(v=>{
      const l=(v.lang||"").toLowerCase();
      return l.startsWith("id") || l.startsWith("in");
    }).sort((a,b)=>preferId(b)-preferId(a));
    ttsVoiceId = rankedId[0] || voices.find(v=>{
      const l=(v.lang||"").toLowerCase();
      return l.startsWith("id") || l.startsWith("in");
    }) || null;
  };
  load();
  if(speechSynthesis.onvoiceschanged!==undefined)speechSynthesis.onvoiceschanged=load;
}
/* TTS user prefs (volume 0–1, rate 0.6–1.4) — disimpan di localStorage */
let ttsUserVol = 1.0;
let ttsUserRate = 0.92;
let ttsUserRepeat = 1; // berapa kali diputar (1–3)
function loadTtsSettings(){
  try{
    const s = JSON.parse(localStorage.getItem("adp_tts_settings")||"{}");
    if(typeof s.vol === "number") ttsUserVol = Math.min(1, Math.max(0.3, s.vol));
    if(typeof s.rate === "number") ttsUserRate = Math.min(1.4, Math.max(0.6, s.rate));
    if(typeof s.repeat === "number") ttsUserRepeat = Math.min(3, Math.max(1, Math.round(s.repeat)));
  }catch(_){}
}
function saveTtsSettings(){
  localStorage.setItem("adp_tts_settings", JSON.stringify({vol:ttsUserVol, rate:ttsUserRate, repeat:ttsUserRepeat}));
}
function openTtsSettings(){
  const m = $("ttsSettingsModal");
  if(!m) return;
  const vol = $("ttsVolSlider"), rate = $("ttsRateSlider");
  const volL = $("ttsVolLabel"), rateL = $("ttsRateLabel");
  if(vol){ vol.value = Math.round(ttsUserVol*100); if(volL) volL.textContent = Math.round(ttsUserVol*100)+"%"; }
  if(rate){ rate.value = Math.round(ttsUserRate*100); if(rateL) rateL.textContent = ttsUserRate.toFixed(2)+"x"; }
  const rep = $("ttsRepeatSlider"), repL = $("ttsRepeatLabel");
  if(rep){ rep.value = ttsUserRepeat; if(repL) repL.textContent = ttsUserRepeat + "×"; }
  m.classList.remove("hidden");
  m.style.display = "flex";
  document.body.style.overflow = "hidden";
}
function closeTtsSettings(){
  const m = $("ttsSettingsModal");
  if(!m) return;
  m.classList.add("hidden");
  m.style.display = "";
  document.body.style.overflow = "";
}

/* Generation counter: batalkan TTS lama saat pindah soal / speak baru */
let speakGen = 0;
function stopAllTts(){
  speakGen++;
  try{ speechSynthesis.cancel(); }catch(_){}
  if(window._ttsAudio){
    try{ window._ttsAudio.pause(); window._ttsAudio.src=""; }catch(_){}
    window._ttsAudio=null;
  }
}

function speak(text,isSentence=false,lang="de"){
  const str=String(text||"").trim();
  if(!str) return;
  const myGen = ++speakGen;
  try{ speechSynthesis.cancel(); }catch(_){}
  if(window._ttsAudio){
    try{ window._ttsAudio.pause(); window._ttsAudio.src=""; }catch(_){}
    window._ttsAudio=null;
  }
  try{ if(speechSynthesis.paused) speechSynthesis.resume(); }catch(_){}

  const isId = (lang||"").toLowerCase().startsWith("id") || (lang||"").toLowerCase().startsWith("in");
  const baseRate = isSentence ? ttsUserRate : Math.max(0.6, ttsUserRate * 0.95);
  const times = Math.min(3, Math.max(1, Number(ttsUserRepeat)||1));
  let left = times;

  const playOne = ()=>{
    if(myGen !== speakGen || left <= 0) return;
    left--;
    const u=new SpeechSynthesisUtterance(str);
    u.lang = isId ? "id-ID" : (CONFIG.TTS_LANG||"de-DE");
    u.rate = baseRate;
    u.pitch = CONFIG.TTS_PITCH||1;
    u.volume = Math.min(1, Math.max(0.3, ttsUserVol));
    if(isId && ttsVoiceId) u.voice = ttsVoiceId;
    else if(!isId && ttsVoice) u.voice = ttsVoice;
    u.onend = ()=>{ if(left > 0 && myGen === speakGen) setTimeout(playOne, 180); };
    try{ speechSynthesis.speak(u); }catch(_){}
  };
  playOne();
}

/* Sequential karaoke-style reader: plays text blocks in order with word highlight */
let karaokeGen = 0;
let karaokePaused = false;
let karaokeQueue = [];
let karaokeIdx = 0;

function stopKaraoke(){
  karaokeGen++;
  karaokePaused = false;
  karaokeQueue = [];
  karaokeIdx = 0;
  try{ speechSynthesis.cancel(); }catch(_){}
  document.querySelectorAll(".karaoke-word.karaoke-active, .tts-word.tts-active, .tts-sentence.tts-active").forEach(el=>{
    el.classList.remove("karaoke-active","tts-active");
  });
}

function pauseKaraoke(){
  karaokePaused = true;
  try{ speechSynthesis.cancel(); }catch(_){}
}

function collectKaraokeUnits(root){
  const units = [];
  if(!root) return units;
  // Collect .de and .id blocks in document order, plus plain text in section titles if needed
  const nodes = root.querySelectorAll(".de, .id, .grammar-summary, .example-id, h3, h4, p, li");
  const seen = new Set();
  nodes.forEach(node=>{
    if(seen.has(node) || !node.textContent.trim()) return;
    // Prefer leaf-ish content: if it has nested .de/.id children, skip parent
    if(node.querySelector && node.querySelector(".de, .id")) return;
    seen.add(node);
    const isId = node.classList.contains("id") || node.classList.contains("example-id") ||
                 (node.closest && node.closest(".id"));
    const text = node.textContent.trim();
    if(text.length < 2) return;
    units.push({ node, text, lang: isId ? "id" : "de" });
  });
  return units;
}

function ensureWordSpans(node){
  if(node.dataset.karaokeReady) return Array.from(node.querySelectorAll(".karaoke-word"));
  const text = node.textContent;
  const parts = text.split(/(\s+)/);
  node.textContent = "";
  const words = [];
  parts.forEach(p=>{
    if(!p) return;
    if(/^\s+$/.test(p)){
      node.appendChild(document.createTextNode(p));
    } else {
      const span = document.createElement("span");
      span.className = "karaoke-word";
      span.textContent = p;
      node.appendChild(span);
      words.push(span);
    }
  });
  node.dataset.karaokeReady = "1";
  return words;
}

function playKaraokeFrom(root, startIdx){
  stopKaraoke();
  const myGen = karaokeGen;
  karaokeQueue = collectKaraokeUnits(root);
  karaokeIdx = Math.max(0, startIdx||0);
  karaokePaused = false;

  const playNext = ()=>{
    if(myGen !== karaokeGen || karaokePaused) return;
    if(karaokeIdx >= karaokeQueue.length){
      toast("Selesai membaca modul/halaman");
      return;
    }
    const unit = karaokeQueue[karaokeIdx++];
    // clear previous highlights
    document.querySelectorAll(".karaoke-word.karaoke-active").forEach(el=>el.classList.remove("karaoke-active"));

    const words = ensureWordSpans(unit.node);
    const isId = unit.lang === "id";
    const fullText = unit.text;

    // Prefer boundary events for word sync; fallback to timed approx
    const u = new SpeechSynthesisUtterance(fullText);
    u.lang = isId ? "id-ID" : (CONFIG.TTS_LANG||"de-DE");
    u.rate = ttsUserRate;
    u.pitch = CONFIG.TTS_PITCH||1;
    u.volume = Math.min(1, Math.max(0.3, ttsUserVol));
    if(isId && ttsVoiceId) u.voice = ttsVoiceId;
    else if(!isId && ttsVoice) u.voice = ttsVoice;

    let wordPtr = 0;
    u.onboundary = (ev)=>{
      if(myGen !== karaokeGen) return;
      if(ev.name === "word" || ev.name === "Word"){
        // advance highlight
        if(wordPtr > 0 && words[wordPtr-1]) words[wordPtr-1].classList.remove("karaoke-active");
        if(words[wordPtr]) {
          words[wordPtr].classList.add("karaoke-active");
          try{ words[wordPtr].scrollIntoView({block:"nearest", behavior:"smooth"}); }catch(_){}
        }
        wordPtr++;
      }
    };
    // Fallback timed highlight if boundary not fired (some browsers)
    let fallbackTimer = null;
    const startFallback = ()=>{
      if(!words.length) return;
      const perWord = Math.max(180, (fullText.length / Math.max(1,words.length)) * (isId?55:70) / ttsUserRate);
      let i = 0;
      fallbackTimer = setInterval(()=>{
        if(myGen !== karaokeGen || karaokePaused){ clearInterval(fallbackTimer); return; }
        words.forEach(w=>w.classList.remove("karaoke-active"));
        if(i < words.length){
          words[i].classList.add("karaoke-active");
          try{ words[i].scrollIntoView({block:"nearest", behavior:"smooth"}); }catch(_){}
          i++;
        } else clearInterval(fallbackTimer);
      }, perWord);
    };

    u.onstart = ()=>{
      // if no boundary support detected quickly, start fallback
      setTimeout(()=>{
        if(wordPtr === 0 && words.length) startFallback();
      }, 400);
    };
    u.onend = ()=>{
      if(fallbackTimer) clearInterval(fallbackTimer);
      words.forEach(w=>w.classList.remove("karaoke-active"));
      if(myGen === karaokeGen && !karaokePaused) setTimeout(playNext, 280);
    };
    u.onerror = ()=>{
      if(fallbackTimer) clearInterval(fallbackTimer);
      if(myGen === karaokeGen && !karaokePaused) setTimeout(playNext, 200);
    };
    try{ speechSynthesis.speak(u); }catch(_){ setTimeout(playNext, 200); }
  };
  playNext();
}

function playLessonPage(){
  const root = $("lessonContent");
  if(!root) return toast("Tidak ada konten pelajaran");
  playKaraokeFrom(root, 0);
}
function playCompleteModule(){
  const root = $("completeModuleContent");
  if(!root) return toast("Buka modul lengkap dulu");
  playKaraokeFrom(root, 0);
}

function speakDialogue(text){
  const raw = String(text||"").trim();
  if(!raw) return;
  const parts = raw.split(/(?=\b[AB]:\s*)/).map(s=>s.trim()).filter(Boolean);
  if(parts.length<=1){ speak(raw, true); return; }
  stopAllTts();
  const myGen = speakGen;
  try{ if(speechSynthesis.paused) speechSynthesis.resume(); }catch(_){}
  let i=0;
  const layers = 1; // sequential repeat handled in speak()
  const playNext=()=>{
    if(myGen !== speakGen) return;
    if(i>=parts.length) return;
    const seg = parts[i++].replace(/^[AB]:\s*/," ").trim();
    const label = parts[i-1].match(/^([AB]):/);
    const line = (label? label[1]+". ":"")+seg;
    for(let li=0; li<layers; li++){
      const u = new SpeechSynthesisUtterance(line);
      u.lang = CONFIG.TTS_LANG||"de-DE";
      u.rate = ttsUserRate * (label && label[1]==="B" ? 0.96 : 1);
      u.pitch = (CONFIG.TTS_PITCH||1) * (label && label[1]==="B" ? 1.08 : 0.95) * (1+li*0.01);
      u.volume = 1;
      if(ttsVoice) u.voice = ttsVoice;
      if(li===0){
        u.onend = ()=> setTimeout(playNext, 300);
        u.onerror = ()=> setTimeout(playNext, 300);
      }
      try{ speechSynthesis.speak(u); }catch(_){}
    }
  };
  playNext();
}

function clearHighlights(root){
  if(!root) root=document;
  root.querySelectorAll(".tts-word.tts-active, .tts-sentence.tts-active").forEach(el=>{
    el.classList.remove("tts-active");
  });
}
/** Angka → kata Jerman agar TTS mengucapkan "siebzehn" bukan "seventeen/seventeen digit" */
const DE_NUM = {
  "0":"null","1":"eins","2":"zwei","3":"drei","4":"vier","5":"fünf","6":"sechs","7":"sieben","8":"acht","9":"neun",
  "10":"zehn","11":"elf","12":"zwölf","13":"dreizehn","14":"vierzehn","15":"fünfzehn","16":"sechzehn","17":"siebzehn","18":"achtzehn","19":"neunzehn",
  "20":"zwanzig","21":"einundzwanzig","22":"zweiundzwanzig","30":"dreißig","40":"vierzig","50":"fünfzig","60":"sechzig","70":"siebzig","80":"achtzig","90":"neunzig",
  "100":"hundert","1000":"tausend"
};
function numberToGerman(token){
  const t=String(token||"").trim();
  if(DE_NUM[t]) return DE_NUM[t];
  // 23-99 general: ones+und+tens if simple
  if(/^\d{1,4}$/.test(t)){
    const n=parseInt(t,10);
    if(n>21 && n<100){
      const ones=n%10, tens=Math.floor(n/10)*10;
      const onesW=["","eins","zwei","drei","vier","fünf","sechs","sieben","acht","neun"][ones];
      const tensW=DE_NUM[String(tens)];
      if(onesW && tensW) return onesW+"und"+tensW;
    }
    if(n>100 && n<1000){
      const h=Math.floor(n/100), rest=n%100;
      const hW = h===1 ? "einhundert" : (DE_NUM[String(h)]||"")+"hundert";
      return rest ? hW+numberToGerman(String(rest)) : hW;
    }
  }
  return t; // biarkan kata biasa
}
function ttsSpeakToken(token){
  // Jika murni angka → ucapkan versi Jerman
  const raw=String(token||"").trim();
  if(/^\d+$/.test(raw)) return numberToGerman(raw);
  // pola "17" di dalam "siebzehn (17)" — jika token hanya digit di kurung sudah terpisah
  return raw;
}

/** Wrap plain German text nodes into per-word spans + sentence container */
function wrapGermanText(node){
  if(node.dataset.ttsReady) return;
  node.dataset.ttsReady="1";
  const original = node.textContent.trim();
  if(!original) return;
  node.dataset.fullText = original;
  node.classList.add("tts-sentence");
  node.title = "Klik kata/angka = dengar · Double-tap / double-klik = dengar kalimat";

  // Split keeping punctuation; ANGKA (digit) ikut jadi token kata
  const parts = original.split(/(\s+)/);
  const frag = document.createDocumentFragment();
  parts.forEach(part=>{
    if(/^\s+$/.test(part)){
      frag.appendChild(document.createTextNode(part));
      return;
    }
    if(!part) return;
    // huruf Jerman ATAU digit = kata; sisanya tanda baca
    const m = part.match(/^([^A-Za-zÄÖÜäöüß0-9]*)(.*?)([^A-Za-zÄÖÜäöüß0-9]*)$/);
    if(m){
      if(m[1]) frag.appendChild(document.createTextNode(m[1]));
      if(m[2]){
        // pecah lagi campuran huruf+angka? biarkan utuh dulu; digit murni OK
        // split internal digit groups for "18Jahre" → rare; mostly "18" or "achtzehn"
        const chunks = m[2].match(/[A-Za-zÄÖÜäöüß]+|\d+/g) || [m[2]];
        chunks.forEach(ch=>{
          const span = document.createElement("span");
          span.className = "tts-word";
          span.textContent = ch;
          span.dataset.word = ch;
          span.dataset.speak = ttsSpeakToken(ch);
          frag.appendChild(span);
        });
      }
      if(m[3]) frag.appendChild(document.createTextNode(m[3]));
    } else {
      const span = document.createElement("span");
      span.className = "tts-word";
      span.textContent = part;
      span.dataset.word = part;
      span.dataset.speak = ttsSpeakToken(part);
      frag.appendChild(span);
    }
  });
  node.textContent = "";
  node.appendChild(frag);

  const playWord = (w)=>{
    clearHighlights(node);
    w.classList.add("tts-active");
    const toSpeak = w.dataset.speak || w.dataset.word || w.textContent;
    speak(toSpeak, false);
    setTimeout(()=>w.classList.remove("tts-active"), 800);
  };
  const playSentence = ()=>{
    clearHighlights();
    node.classList.add("tts-active");
    // Ganti digit murni di kalimat jadi kata Jerman agar TTS fasih
    const spoken = original.replace(/\b(\d{1,4})\b/g, (_,n)=> numberToGerman(n));
    speak(spoken, true);
    setTimeout(()=>node.classList.remove("tts-active"), 1400);
  };

  // Word: klik / tap = TTS kata saja (stopPropagation agar tidak memicu sentence)
  node.querySelectorAll(".tts-word").forEach(w=>{
    w.addEventListener("mouseenter", ()=>{
      clearHighlights(node);
      w.classList.add("tts-active");
    });
    w.addEventListener("mouseleave", ()=>{ w.classList.remove("tts-active"); });
    w.addEventListener("click", e=>{
      e.preventDefault();
      e.stopPropagation();
      if(e.ctrlKey || e.metaKey){ playSentence(); return; }
      playWord(w);
    });
    // Mobile: pointerup lebih andal daripada mengandalkan click setelah touch
    w.addEventListener("pointerup", e=>{
      if(e.pointerType === "mouse") return; // biarkan click handle mouse
      e.preventDefault();
      e.stopPropagation();
      playWord(w);
    }, {passive:false});
  });

  // Sentence: HANYA double-click / double-tap / Ctrl+click — BUKAN single click
  node.addEventListener("click", e=>{
    // jika klik di atas .tts-word, sudah di-stop di handler kata
    if(e.target.closest && e.target.closest(".tts-word")) return;
    if(e.ctrlKey || e.metaKey){
      e.preventDefault();
      e.stopPropagation();
      playSentence();
    }
    // single click di area kosong kalimat = tidak play (hindari play kalimat tidak sengaja)
  });
  node.addEventListener("dblclick", e=>{
    e.preventDefault();
    e.stopPropagation();
    playSentence();
  });

  // Mobile double-tap on sentence container (bukan pada kata — kata sudah di-handle pointerup)
  node.addEventListener("touchend", e=>{
    if(e.target.closest && e.target.closest(".tts-word")) return;
    const now = Date.now();
    if(lastTapTarget === node && (now - lastTapTime) < 350){
      e.preventDefault();
      playSentence();
      lastTapTime = 0;
      lastTapTarget = null;
    } else {
      lastTapTime = now;
      lastTapTarget = node;
    }
  }, {passive:false});
}
function makeGermanSpeakable(el){
  if(!el) return;
  // If element itself is the text container (e.g. #questionText / .feedback)
  if(el.classList && (el.classList.contains("question-text") || el.id==="questionText" || el.classList.contains("feedback") || el.classList.contains("de"))){
    wrapGermanText(el);
  }
  el.querySelectorAll(".de, .vocab-item .de, .grammar-block .de, .ex, .dialogue-bubble .de, .question-text").forEach(node=>{
    wrapGermanText(node);
  });
}

/* ========== STORAGE & API ========== */
function saveLocal(){
  if(!currentUser)return;
  localStorage.setItem("adp_user",JSON.stringify(currentUser));
  localStorage.setItem("adp_prog_"+currentUser.name,JSON.stringify(progress));
}
function loadLocalProgress(){
  if(!currentUser)return;
  try{progress=JSON.parse(localStorage.getItem("adp_prog_"+currentUser.name)||"{}")}catch(e){progress={}}
}

async function api(action,data={}){
  // Auth actions (login/register) MUST hit the database when GAS_URL is set.
  // Do not silently fall back to localStorage for login — that is why
  // accounts created by admin in the spreadsheet appear as "belum terdaftar".
  const isAuth = action==="login" || action==="register";
  const useGas = CONFIG.GAS_URL && !String(CONFIG.GAS_URL).includes("YOUR_DEPLOYMENT");
  if(!useGas) return localApi(action,data);

  try{
    const controller = new AbortController();
    const timeoutId = setTimeout(()=>controller.abort(), 12000); // 12s max
    const res = await fetch(CONFIG.GAS_URL,{
      method:"POST",
      headers:{"Content-Type":"text/plain"},
      body:JSON.stringify({action,...data}),
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    // GAS sometimes returns HTML error pages (405/redirect) — treat as failure
    const ct = (res.headers.get("content-type")||"").toLowerCase();
    const raw = await res.text();
    if(!res.ok || ct.includes("text/html") || raw.trim().startsWith("<!")){
      throw new Error("GAS unavailable (HTTP "+res.status+")");
    }
    let json;
    try{ json = JSON.parse(raw); }catch(_){ throw new Error("Invalid JSON from server"); }
    return json;
  }catch(e){
    console.warn("api error:", action, e);
    // For login/register: NEVER fall back to localStorage when GAS is configured.
    // User accounts live in the spreadsheet; local fallback causes "nama belum terdaftar".
    if(isAuth || CONFIG.USE_LOCAL_FALLBACK === false){
      const msg = e.name==="AbortError"
        ? "Koneksi ke server terlalu lama. Coba lagi."
        : "Tidak bisa terhubung ke database. Coba lagi atau hubungi admin.";
      return {ok:false, msg};
    }
    // Non-auth actions may still use local fallback
    return localApi(action,data);
  }
}

function localApi(action,data){
  const users=JSON.parse(localStorage.getItem("adp_users")||"{}");
  const codes=JSON.parse(localStorage.getItem("adp_unlock_codes")||"[]");

  if(action==="register"){
    const exists = Object.keys(users).some(k=>k.toLowerCase()===String(data.name||"").toLowerCase());
    if(exists)
  if(action==="trackVisit"){
    const s=getLocalStats(); s.visits=s.visits||{}; const d=data.date||todayKey();
    s.visits[d]=(s.visits[d]||0)+1; s.totalVisits=(s.totalVisits||0)+1; saveLocalStats(s);
    return {ok:true};
  }
  if(action==="trackDonateOpen"){
    const s=getLocalStats(); s.donateOpens=(s.donateOpens||0)+1; saveLocalStats(s);
    return {ok:true};
  }
  if(action==="adminGetStats"){
    if(!adminToken)return{ok:false,msg:"Unauthorized"};
    const s=getLocalStats();
    return {ok:true, today:(s.visits||{})[todayKey()]||0, yesterday:(s.visits||{})[yesterdayKey()]||0, total:s.totalVisits||0, donateOpens:s.donateOpens||0};
  }
return{ok:false,msg:"Nama sudah dipakai"};
    users[data.name]={name:data.name,fullName:data.fullName||data.name,pass:data.pass,created:Date.now()};
    localStorage.setItem("adp_users",JSON.stringify(users));
    return{ok:true,user:{name:data.name,fullName:data.fullName||data.name}};
  }
  if(action==="login"){
    // case-insensitive name match (same as GAS)
    const key = Object.keys(users).find(k=>k.toLowerCase()===String(data.name||"").toLowerCase());
    if(!key||users[key].pass!==data.pass)return{ok:false,msg:"Nama atau password salah"};
    return{ok:true,user:{name:users[key].name||key,fullName:users[key].fullName||key}};
  }
  if(action==="updateProfile"){
    if(!users[data.name])return{ok:false,msg:"User tidak ditemukan"};
    if(data.fullName)users[data.name].fullName=data.fullName;
    if(data.newPass&&data.newPass.length>=4)users[data.name].pass=data.newPass;
    localStorage.setItem("adp_users",JSON.stringify(users));
    return{ok:true,user:{name:data.name,fullName:users[data.name].fullName}};
  }
  if(action==="adminLogin"){
    if(data.password==="Bismillaah9999#"){adminToken="local-admin";return{ok:true,adminToken}}
    return{ok:false,msg:"Password admin salah (local mode)"};
  }
  if(action==="adminListUsers"){
    if(!adminToken)return{ok:false,msg:"Unauthorized"};
    return{ok:true,users:Object.keys(users).map(k=>({name:k,fullName:users[k].fullName||k,created:users[k].created,lastLogin:"",role:"user"}))};
  }
  if(action==="adminCreateUser"){
    if(!adminToken)return{ok:false,msg:"Unauthorized"};
    return localApi("register",{name:data.name,pass:data.pass,fullName:data.fullName||data.name});
  }
  if(action==="adminUpdateUser"){
    if(!adminToken)return{ok:false,msg:"Unauthorized"};
    const old=data.oldName, neu=data.newName, np=data.newPass;
    if(!users[old])return{ok:false,msg:"User tidak ditemukan"};
    if(neu&&neu!==old){if(users[neu])return{ok:false,msg:"Nama baru sudah dipakai"};users[neu]={...users[old],name:neu};delete users[old]}
    const key=neu||old;if(np&&np.length>=4)users[key].pass=np;
    if(data.fullName)users[key].fullName=data.fullName;
    localStorage.setItem("adp_users",JSON.stringify(users));
    return{ok:true,msg:"Diperbarui"};
  }
  if(action==="adminDeleteUser"){
    if(!adminToken)return{ok:false,msg:"Unauthorized"};
    delete users[data.name];localStorage.setItem("adp_users",JSON.stringify(users));
    return{ok:true,msg:"Dihapus"};
  }
  if(action==="adminGetScores")return{ok:true,scores:[]};
  if(action==="getMyScores")return{ok:true,scores:[]};
  if(action==="saveProgress")return{ok:true};
  if(action==="getProgress")return{ok:true,progress};

  // Unlock codes CRUD
  if(action==="adminListUnlockCodes"){
    if(!adminToken)return{ok:false,msg:"Unauthorized"};
    return{ok:true,codes:JSON.parse(localStorage.getItem("adp_unlock_codes")||"[]")};
  }
  if(action==="adminCreateUnlockCode"){
    if(!adminToken)return{ok:false,msg:"Unauthorized"};
    const list=JSON.parse(localStorage.getItem("adp_unlock_codes")||"[]");
    if(list.find(c=>c.code===data.code))return{ok:false,msg:"Kode sudah ada"};
    list.push({code:data.code,note:data.note||"",created:Date.now(),usedBy:[]});
    localStorage.setItem("adp_unlock_codes",JSON.stringify(list));
    return{ok:true,msg:"Kode dibuat"};
  }
  if(action==="adminDeleteUnlockCode"){
    if(!adminToken)return{ok:false,msg:"Unauthorized"};
    let list=JSON.parse(localStorage.getItem("adp_unlock_codes")||"[]");
    list=list.filter(c=>c.code!==data.code);
    localStorage.setItem("adp_unlock_codes",JSON.stringify(list));
    return{ok:true,msg:"Kode dihapus"};
  }
  if(action==="useUnlockCode"){
    const list=JSON.parse(localStorage.getItem("adp_unlock_codes")||"[]");
    const found=list.find(c=>c.code===data.code);
    if(!found)return{ok:false,msg:"Kode tidak valid"};
    // mark used
    if(!found.usedBy)found.usedBy=[];
    if(!found.usedBy.includes(data.name))found.usedBy.push(data.name);
    localStorage.setItem("adp_unlock_codes",JSON.stringify(list));
    return{ok:true,msg:"Kode diterima"};
  }
  return{ok:true};
}

/* ========== AUTH ========== */
async function doAuth(isReg){
  const name=$("authName").value.trim(), pass=$("authPass").value;
  const fullName=($("authFullName")&&$("authFullName").value.trim())||name;
  if(name.length<2)return toast("Nama minimal 2 karakter");
  if(pass.length<4)return toast("Password minimal 4 karakter");

  const btn=$("authBtn");
  const originalText=btn.textContent;
  btn.disabled=true;
  btn.textContent=isReg?"Mendaftar...":"Masuk...";

  try{
    // 1) Auth against database (GAS) — required for multi-user
    const res=await api(isReg?"register":"login",{name,pass,fullName});
    if(!res.ok){
      toast(res.msg||"Gagal");
      return;
    }

    // 2) Instant enter: use local progress cache first so UI appears immediately
    currentUser=res.user;
    loadLocalProgress();
    saveLocal();
    enterApp(); // → home page right away
    toast(isReg?"Berhasil daftar! 🎉":"Selamat datang!");

    // 3) Background: sync progress from database, then refresh levels if still on home
    api("getProgress",{name:currentUser.name}).then(r=>{
      if(!r||!r.ok||!r.progress)return;
      // merge server progress over local (server is source of truth for scores)
      Object.keys(r.progress).forEach(sid=>{
        progress[sid]=Object.assign({}, progress[sid]||{}, r.progress[sid]);
      });
      saveLocal();
      if(document.getElementById("home")?.classList.contains("active")){
        renderLevels();
      }
    }).catch(()=>{});
  }finally{
    btn.disabled=false;
    btn.textContent=originalText;
  }
}
/* Nama tampilan singkat: lewati prefix umum (Muhammad, Ahmad, Abdul, …) */
const NAME_COMMON_PREFIX = /^(muhammad|mohammad|mohamed|muhamad|mochammad|moch|ahmad|ahmed|abdul|abdullah|siti|nur|bin|binti)\.?$/i;
function shortDisplayName(fullName, username){
  const raw = String(fullName||username||"").trim();
  if(!raw) return username||"?";
  const parts = raw.split(/\s+/).filter(Boolean);
  if(parts.length===1) return parts[0];
  let i=0;
  while(i < parts.length-1 && NAME_COMMON_PREFIX.test(parts[i])) i++;
  // Ambil max 2 token mulai dari nama khusus (hemat vertikal)
  const special = parts.slice(i, i+2).join(" ");
  return special || parts[parts.length-1];
}
let nameExpanded = false;
function updateUserChip(expand){
  if(!currentUser) return;
  const full = (currentUser.fullName && currentUser.fullName.trim()) || currentUser.name;
  const short = shortDisplayName(full, currentUser.name);
  nameExpanded = !!expand;
  const el = $("userNameDisplay");
  if(el){
    el.textContent = nameExpanded ? full : short;
    el.title = full;
    el.style.maxWidth = nameExpanded ? "none" : "9.5em";
    el.style.whiteSpace = "nowrap";
    el.style.overflow = "hidden";
    el.style.textOverflow = "ellipsis";
  }
  if($("avatarLetter")) $("avatarLetter").textContent = short.charAt(0).toUpperCase();
}
function enterApp(){
  updateUserChip(false);
  page("home");renderLevels();renderMocks();refreshHomeExtras();
}
function logout(){
  currentUser=null;progress={};adminToken=null;
  localStorage.removeItem("adp_user");
  page("auth");
}

/* ========== LEVELS & SESSIONS ========== */
function renderLevels(){
  const box=$("levelList");if(!curriculum)return;
  box.innerHTML=curriculum.levels.map(lv=>{
    const done=lv.sessions.filter(s=>progress[s.id]?.completed).length;
    const pct=lv.sessions.length?Math.round(done/lv.sessions.length*100):0;
    return`<div class="card level-card" style="border-color:${lv.color}" data-level="${lv.id}">
      <div style="display:flex;align-items:center;gap:10px"><span style="font-size:1.6rem">${lv.emoji}</span>
      <div><h3 style="margin:0">${lv.name}</h3><p style="font-size:.85rem;color:var(--muted);margin:0">${lv.nameId}</p></div></div>
      <div class="meta"><span>${done}/${lv.sessions.length} sesi</span><span>${pct}%</span></div>
      <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div></div>`;
  }).join("");
  box.querySelectorAll(".level-card").forEach(el=>el.onclick=()=>openLevel(el.dataset.level));
}

function openLevel(levelId){
  const lv=curriculum.levels.find(l=>l.id===levelId);if(!lv)return;
  $("levelTitle").textContent=lv.emoji+" "+lv.name;$("levelSubtitle").textContent=lv.nameId;
  let unlocked=true;
  $("sessionList").innerHTML=lv.sessions.map((s,idx)=>{
    const p=progress[s.id]||{};
    const done=!!p.completed;                    // hanya true jika skor ≥90%
    const forcedOpen=!!p.unlockedByCode;
    if(idx>0){
      const prev=progress[lv.sessions[idx-1].id]||{};
      unlocked = !!(prev.completed || prev.unlockedByCode);
    }
    const locked = !unlocked && !done && !forcedOpen;
    const scoreColor = (p.posttest!=null && p.posttest>=90) ? "var(--success)" : "#b45309";
    return`<div class="session-item ${done?"done":""} ${locked?"locked":""}" data-sid="${s.id}" data-locked="${locked}">
      <div class="session-num">${done?"✓":s.order}</div>
      <div class="session-info"><h4>${s.titleId}</h4><p>${s.title} · ${s.duration}</p>
      ${p.posttest!=null?`<p style="color:${scoreColor};font-size:.8rem">Post-test: ${p.posttest}%</p>`:""}
      ${forcedOpen&&!done?`<p style="color:#7c3aed;font-size:.78rem">🔓 Dibuka via kode (belum lulus skor ≥90%)</p>`:""}
      </div>
      ${locked?'<span style="margin-left:auto;color:#94a3b8">🔒</span>':""}</div>`;
  }).join("");
  $("sessionList").querySelectorAll(".session-item").forEach(el=>{
    el.onclick=()=>{
      if(el.dataset.locked==="true"){
        // offer password unlock
        showUnlockModal(el.dataset.sid);
        return;
      }
      openSession(el.dataset.sid);
    };
  });
  // Complete module panel: default hidden
  const panel = $("completeModulePanel");
  const btnToggle = $("btnToggleCompleteModule");
  if(panel){ panel.classList.add("hidden"); panel.dataset.level = levelId; }
  if(btnToggle){
    btnToggle.textContent = "📚 Modul Super Lengkap (Standar Goethe / CEFR) — klik untuk tampilkan";
    btnToggle.onclick = ()=> toggleCompleteModule(levelId);
  }
  page("level");
}

async function toggleCompleteModule(levelId){
  const panel = $("completeModulePanel");
  const btn = $("btnToggleCompleteModule");
  if(!panel) return;
  const isHidden = panel.classList.contains("hidden");
  if(!isHidden){
    panel.classList.add("hidden");
    if(btn) btn.textContent = "📚 Modul Super Lengkap (Standar Goethe / CEFR) — klik untuk tampilkan";
    stopKaraoke();
    return;
  }
  // load if needed
  if(panel.dataset.loaded !== levelId){
    await loadAndRenderCompleteModule(levelId);
    panel.dataset.loaded = levelId;
  }
  panel.classList.remove("hidden");
  if(btn) btn.textContent = "📚 Sembunyikan Modul Super Lengkap ▲";
}

async function loadAndRenderCompleteModule(levelId){
  const box = $("completeModuleContent");
  if(!box) return;
  box.innerHTML = "<p style='color:var(--muted)'>Memuat modul lengkap…</p>";
  try{
    const res = await fetch("data/complete-modules/"+levelId+".json");
    if(!res.ok) throw new Error("not found");
    const m = await res.json();
    let html = `<h3 style="margin-top:0;color:#6d28d9">${m.titleId||m.title}</h3>
      <p style="font-size:.85rem;color:var(--muted)">Sumber: ${m.source||""}</p>
      <div class="cm-section"><h4>📋 Format Ujian Goethe</h4>
        <ul style="padding-left:18px;font-size:.9rem">
          <li><strong>Hören:</strong> ${m.examFormat?.hören||"-"}</li>
          <li><strong>Lesen:</strong> ${m.examFormat?.lesen||"-"}</li>
          <li><strong>Schreiben:</strong> ${m.examFormat?.schreiben||"-"}</li>
          <li><strong>Sprechen:</strong> ${m.examFormat?.sprechen||"-"}</li>
          ${m.examFormat?.note?`<li style="margin-top:4px;color:#7c3aed">${m.examFormat.note}</li>`:""}
        </ul></div>
      <div class="cm-section"><h4>🎯 Target kemampuan (Can-Do)</h4><ul style="padding-left:18px">`;
    (m.canDo||[]).forEach(c=> html += `<li style="margin-bottom:4px">${c}</li>`);
    html += `</ul></div>
      <div class="cm-section"><h4>📐 Grammatik inti</h4><ul style="padding-left:18px">`;
    (m.coreGrammar||[]).forEach(g=> html += `<li class="de" style="margin-bottom:3px">${g}</li>`);
    html += `</ul></div>`;

    (m.themes||[]).forEach((th,i)=>{
      html += `<div class="cm-section cm-theme"><h4>${i+1}. ${th.titleId||th.title} <span class="de" style="font-weight:400;font-size:.9rem">(${th.title})</span></h4>`;
      if(th.vocab) html += `<p><strong>Kosakata:</strong> <span class="de">${(th.vocab||[]).join(", ")}</span></p>`;
      if(th.dialog){
        html += `<div class="dialogue-bubble" style="margin:8px 0"><div class="de" style="white-space:pre-line">${th.dialog.de||""}</div>
          <div class="id" style="white-space:pre-line;margin-top:6px;color:#64748b">${th.dialog.id||""}</div></div>`;
      }
      if(th.hörenTip) html += `<p style="font-size:.85rem">🎧 Hören: ${th.hörenTip}</p>`;
      if(th.lesenTip) html += `<p style="font-size:.85rem">📖 Lesen: ${th.lesenTip}</p>`;
      if(th.schreiben) html += `<p style="font-size:.85rem">✍️ Schreiben: ${th.schreiben}</p>`;
      if(th.sprechen) html += `<p style="font-size:.85rem">🗣️ Sprechen: ${th.sprechen}</p>`;
      html += `</div>`;
    });

    if(m.emailExamples && m.emailExamples.length){
      html += `<div class="cm-section"><h4>✉️ Contoh Email / Pesan</h4>`;
      m.emailExamples.forEach(em=>{
        html += `<div style="margin-bottom:12px;padding:10px;background:#fff;border-radius:8px;border:1px solid #e9d5ff">
          <strong>${em.title}</strong>
          <div class="de" style="white-space:pre-line;margin-top:6px;font-size:.9rem">${em.de||""}</div>
          <div class="id" style="white-space:pre-line;margin-top:6px;font-size:.85rem;color:#64748b">${em.id||""}</div>
        </div>`;
      });
      html += `</div>`;
    }

    if(m.fieldVariants){
      html += `<div class="cm-section"><h4>🏢 Varian Bidang (Umum · Perhotelan · IT)</h4>`;
      ["umum","perhotelan","it"].forEach(key=>{
        const fv = m.fieldVariants[key];
        if(!fv) return;
        html += `<div style="margin-bottom:12px;padding:10px;background:#fff;border-radius:8px;border:1px solid #ddd6fe">
          <strong>${fv.title}</strong>
          <p style="font-size:.9rem;margin:4px 0">${fv.focus||""}</p>`;
        if(fv.vocabExtra) html += `<p style="font-size:.85rem"><strong>Kosakata ekstra:</strong> <span class="de">${fv.vocabExtra.join(", ")}</span></p>`;
        if(fv.dialog){
          html += `<div class="dialogue-bubble" style="margin-top:6px"><div class="de" style="white-space:pre-line">${fv.dialog.de||""}</div>
            <div class="id" style="white-space:pre-line;margin-top:4px;color:#64748b">${fv.dialog.id||""}</div></div>`;
        }
        if(fv.schreibenTip) html += `<p style="font-size:.85rem;margin-top:4px">✍️ ${fv.schreibenTip}</p>`;
        html += `</div>`;
      });
      html += `</div>`;
    }

    html += `<div class="cm-section"><h4>🛤️ Jalur belajar realistis</h4>
      <p>${m.studyPath||""}</p>
      <p style="font-size:.9rem;color:var(--muted)">Estimasi jam: ${m.hoursEstimate||"-"}</p>
      <p style="font-size:.8rem;color:#7c3aed;margin-top:8px">Catatan: Sertifikat yang diakui untuk visa biasanya dari Goethe / telc / ÖSD (ALTE). Materi DW bagus untuk belajar gratis.</p>
    </div>`;

    box.innerHTML = html;
    makeGermanSpeakable(box);
    // also make id text clickable for ID voice (simple)
    box.querySelectorAll(".id").forEach(node=>{
      if(node.dataset.ttsIdReady) return;
      node.dataset.ttsIdReady = "1";
      node.style.cursor = "pointer";
      node.title = "Klik untuk dengar (suara Indonesia)";
      node.addEventListener("click", e=>{
        e.stopPropagation();
        speak(node.textContent, true, "id");
      });
    });
  }catch(e){
    console.warn(e);
    box.innerHTML = `<p style="color:#b91c1c">Gagal memuat modul. Pastikan file data/complete-modules/${levelId}.json ada.</p>`;
  }
}

function showUnlockModal(sid){
  const code=prompt("Sesi terkunci. Masukkan password unlock dari admin (atau selesaikan sesi sebelumnya dengan skor ≥90):");
  if(!code)return;
  useUnlockCode(code,sid);
}

async function useUnlockCode(code,sid){
  const res=await api("useUnlockCode",{code:code.trim(),name:currentUser.name});
  if(!res.ok)return toast(res.msg||"Kode tidak valid");
  // Hanya buka akses, JANGAN set completed=true → progress bar & centang hijau hanya dari skor ≥90%
  if(!progress[sid])progress[sid]={};
  progress[sid].unlockedByCode=true;
  progress[sid].posttest=progress[sid].posttest??0;
  saveLocal();
  // Sync unlock ke database (score 0 agar tidak dianggap lulus)
  api("saveProgress",{name:currentUser.name,sessionId:sid,type:"unlock",score:0}).catch(()=>{});
  toast("Sesi berhasil dibuka dengan kode! ✅ (centang hijau tetap butuh skor ≥90%)");
  // re-render level
  const lv=curriculum.levels.find(l=>l.sessions.some(s=>s.id===sid));
  if(lv)openLevel(lv.id);
}

async function openSession(sid){
  currentSession=null;
  curriculum.levels.forEach(lv=>{const f=lv.sessions.find(s=>s.id===sid);if(f)currentSession=f});
  if(!currentSession)return;
  $("sessionTitle").textContent=currentSession.titleId;
  $("sessionMeta").textContent=currentSession.title+" · "+currentSession.duration;
  const p=progress[sid]||{};
  // mark as read
  if(!progress[sid])progress[sid]={};
  progress[sid].read=true;
  progress[sid].lastRead=Date.now();
  saveLocal();

  if(currentSession.hasPretest&&p.pretest==null){startQuiz(sid,"pretest");return}
  try{
    const res=await fetch(`data/lessons-${sid}.json`);
    if(res.ok){renderLesson(await res.json());page("lesson")}
    else{renderSimpleLesson();page("lesson")}
  }catch(e){renderSimpleLesson();page("lesson")}
}

function renderLesson(lesson){
  let html="";
  (lesson.sections||[]).forEach(sec=>{
    if(sec.type==="intro"){
      html+=`<div class="lesson-section card">`;
      if(sec.contentDe) html+=`<p class="de" style="font-weight:600">${sec.contentDe}</p>`;
      if(sec.contentId) html+=`<p class="id" style="margin-top:6px;color:var(--muted)">${sec.contentId}</p>`;
      html+=`</div>`;
    }
    if(sec.type==="vocab"){html+=`<div class="lesson-section"><h3>${sec.title}</h3><div class="vocab-grid">`;
      (sec.items||[]).forEach(v=>{
        // Jangan tampilkan exampleId yang kosong / hanya "Contoh: <teks DE>" / sama persis dengan example
        let exIdHtml = "";
        if(v.exampleId){
          const raw = String(v.exampleId).trim();
          const clean = raw.replace(/^Contoh:\s*/i,"").trim();
          const isSameAsDe = v.example && clean.toLowerCase() === String(v.example).trim().toLowerCase();
          if(raw && !isSameAsDe){
            exIdHtml = `<div class="ex-id">${raw.replace(/^Contoh:\s*/i,"")}</div>`;
          }
        }
        html+=`<div class="vocab-item"><div class="de">${v.de||""}</div><div class="id">${v.id||""}</div>${v.example?`<div class="ex de">${v.example}</div>${exIdHtml}`:""}</div>`;
      });
      html+=`</div></div>`}
    if(sec.type==="grammar"){html+=`<div class="lesson-section"><h3>${sec.title}</h3>`;
      (sec.blocks||[]).forEach((b,bi)=>{
        const detailId = "gdetail-"+Math.random().toString(36).slice(2,9);
        const explId = b.explanationId ? `<p class="grammar-summary-id">${b.explanationId}</p>` : "";
        // Examples always visible with ID translation under each DE line
        let exHtml = "";
        if(b.examples && b.examples.length){
          exHtml = `<p style="font-weight:600;margin:10px 0 4px">Contoh:</p><ul style="padding-left:18px;margin:0">`;
          b.examples.forEach((ex,ei)=>{
            const tr = (b.examplesId && b.examplesId[ei]) ? `<div class="example-id">${b.examplesId[ei]}</div>` : "";
            if(typeof ex === "object" && ex.de){
              exHtml+=`<li style="margin-bottom:8px"><span class="de">${ex.de}</span>${ex.id?`<div class="example-id">${ex.id}</div>`:(tr||"")}</li>`;
            } else {
              exHtml+=`<li style="margin-bottom:8px"><span class="de">${ex}</span>${tr}</li>`;
            }
          });
          exHtml+=`</ul>`;
        }
        html+=`<div class="grammar-block">
          <h4>${b.title}</h4>
          <p class="grammar-summary de">${b.explanation||""}</p>
          ${explId}
          ${exHtml}
          ${b.notes?`<p style="margin-top:8px;font-size:.85rem;color:var(--muted)">${b.notes}</p>`:""}
          ${b.notesId?`<p style="margin-top:4px;font-size:.85rem;color:var(--muted)">${b.notesId}</p>`:""}
        </div>`;
      });
      html+=`</div>`}
    if(sec.type==="dialogue"){html+=`<div class="lesson-section"><h3>${sec.title}</h3>`;
      (sec.lines||[]).forEach(l=>{html+=`<div class="dialogue-line"><div class="dialogue-speaker">${l.speaker}</div><div class="dialogue-bubble"><div class="de">${l.de}</div><div class="id">${l.id||""}</div></div></div>`});
      html+=`</div>`}
    if(sec.type==="tips"){html+=`<div class="lesson-section card"><h3>${sec.title}</h3><ul style="padding-left:18px">`;
      (sec.items||[]).forEach(t=>html+=`<li style="margin-bottom:6px">${t}</li>`);html+=`</ul></div>`}
  });
  $("lessonContent").innerHTML=html;
  // wire collapsible grammar details
  $("lessonContent").querySelectorAll(".btn-collapse").forEach(btn=>{
    btn.onclick=()=>{
      const t=$(btn.dataset.target);
      if(!t)return;
      const open=!t.classList.contains("hidden");
      t.classList.toggle("hidden", open);
      btn.textContent = open ? "▼ Detail & contoh lengkap" : "▲ Sembunyikan detail";
    };
  });
  makeGermanSpeakable($("lessonContent"));
  $("btnStartPosttest").onclick=()=>startQuiz(currentSession.id,"posttest");
}
function renderSimpleLesson(){
  const s=currentSession;
  $("lessonContent").innerHTML=`<div class="card"><h3>${s.titleId}</h3><p class="de" style="color:var(--muted)">${s.title}</p>
    <p><strong>Topik:</strong> ${(s.topics||[]).join(", ")}</p><p><strong>Grammatik:</strong> ${(s.grammar||[]).join(", ")}</p>
    <p style="margin-top:12px;font-size:.9rem;color:var(--muted)">Klik teks Jerman untuk mendengar pengucapan.</p></div>`;
  makeGermanSpeakable($("lessonContent"));
  $("btnStartPosttest").onclick=()=>startQuiz(s.id,"posttest");
}

/* ========== QUIZ ========== */

async function renderMocks(){
  const box=$("mockExamList"); if(!box) return;
  try{
    const res=await fetch("data/mocks-index.json"); if(!res.ok) throw 0;
    const list=await res.json();
    box.innerHTML=list.map(m=>{
      const isSp = m.mode==="sprechen" || String(m.id).startsWith("sprechen-");
      const p = progress[m.id] || {};
      const score = isSp ? p.sprechen : p.mock;
      const passed = isSp
        ? (p.sprechenPassed || (score!=null && score>=90))
        : (p.mockPassed || (score!=null && score>=90));
      // Progress bar akurat: 0% jika belum, skor aktual jika sudah, 100% HANYA jika lulus ≥90%
      const pct = score==null ? 0 : Math.min(100, Math.max(0, Number(score)||0));
      const barColor = passed ? "var(--success)" : (score!=null ? "#f59e0b" : "var(--border)");
      const meta = isSp ? `${m.count} tugas lisan` : `${m.count} soal`;
      const prereq = m.prereq ? `<p style="font-size:.78rem;color:#0369a1;margin-top:4px">📚 ${m.prereq}</p>` : "";
      const scoreLine = score!=null
        ? `<div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;font-size:.82rem">
             <span style="color:${passed?"var(--success)":"#b45309"};font-weight:600">${passed?"✅ Lulus":"Skor"}: ${score}%</span>
             <span style="color:var(--muted)">${passed?"Target tercapai":"Target ≥90%"}</span>
           </div>`
        : `<div style="margin-top:8px;font-size:.8rem;color:var(--muted)">Belum dikerjakan</div>`;
      return `<div class="mock-card ${passed?"mock-passed":""}" data-mid="${m.id}" data-mode="${isSp?"sprechen":"written"}">
      <h4>${m.level} · ${m.title}</h4>
      <p>${meta} · target ≥ ${m.passScore}% · ${m.description}</p>
      ${prereq}
      ${scoreLine}
      <div class="progress-bar" style="margin-top:8px">
        <div class="progress-fill" style="width:${pct}%;background:${barColor}"></div>
      </div>
    </div>`;
    }).join("");
    box.querySelectorAll(".mock-card").forEach(el=>{
      el.onclick=()=>{
        if(el.dataset.mode==="sprechen") startSprechen(el.dataset.mid);
        else startMock(el.dataset.mid);
      };
    });
  }catch(e){
    box.innerHTML="<p style='color:var(--muted)'>Mock belum tersedia. Coba muat ulang halaman atau hubungi admin.</p>";
  }
}

function clearMockTimer(){
  if(mockTimer){ clearInterval(mockTimer); mockTimer=null; }
  const t=$("quizTimer"); if(t){ t.classList.add("hidden"); t.textContent="⏱ --:--"; }
}

function startModuleTimer(min){
  clearMockTimer();
  if(!min) return;
  mockTimerLeft=min*60;
  const t=$("quizTimer"); if(!t) return;
  t.classList.remove("hidden");
  const tick=()=>{
    const m=Math.floor(mockTimerLeft/60), s=mockTimerLeft%60;
    t.textContent=`⏱ ${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}`;
    if(mockTimerLeft<=0){ clearMockTimer(); toast("Waktu modul habis — lanjutkan sisa soal atau selesai."); return; }
    mockTimerLeft--;
  };
  tick();
  mockTimer=setInterval(tick,1000);
}

async function startMock(mockId){
  try{
    const res=await fetch(`data/${mockId}.json`); if(!res.ok) throw 0;
    const data=await res.json();
    mockMeta=data; isMock=true; quizType="mock";
    quizSet=prepareQuizSet(data.questions||[]); quizPos=0; quizAnswers=[];
    $("quizTitle").textContent=data.title||"Mock Exam";
    // start timer for first module
    const mod=(data.modules||[])[0];
    if(mod&&mod.timeMin) startModuleTimer(mod.timeMin);
    else clearMockTimer();
    renderQuestion(); page("quiz");
    toast("Mode simulasi: target latihan ≥ 90%");
  }catch(e){ toast("Gagal memuat mock"); }
}

function currentMockModule(){
  if(!mockMeta||!mockMeta.modules) return null;
  const n=quizPos+1;
  return mockMeta.modules.find(m=>n>=m.from && n<=m.to) || null;
}


/* ========== SPRECHEN (rekaman opsional, skor ke database) ========== */
function stopRecordingOnly(){
  try{ if(mediaRecorder && mediaRecorder.state==="recording") mediaRecorder.stop(); }catch(_){}
  try{ if(recStream){ recStream.getTracks().forEach(t=>t.stop()); recStream=null; } }catch(_){}
}

async function startSprechen(id){
  try{
    const res=await fetch(`data/${id}.json`); if(!res.ok) throw 0;
    sprechenData=await res.json();
    sprechenPos=0; sprechenScores=[];
    stopRecordingOnly(); clearMockTimer();
    $("sprechenTitle").textContent=sprechenData.title||"Sprechen";
    renderSprechenPart();
    page("sprechen");
    toast("Sprechen: rekaman opsional. Skor checklist tersimpan otomatis.");
  }catch(e){ toast("Gagal memuat modul Sprechen"); }
}

function renderSprechenPart(){
  stopRecordingOnly(); clearMockTimer();
  const parts=sprechenData.parts||[];
  const part=parts[sprechenPos];
  if(!part){ finishSprechen(); return; }
  $("sprechenProgress").textContent=`${sprechenPos+1} / ${parts.length}`;
  $("btnSprechenNext").classList.add("hidden");

  // redemittel bisa string ATAU objek {de, id} — fix [object Object]
  const red=(part.redemittel||[]).map((r,ri)=>{
    const de = (typeof r === "string") ? r : (r && r.de ? r.de : String(r||""));
    const id = (typeof r === "object" && r && r.id) ? r.id : "";
    const sid = pronSessionId(de);
    const pr = progress[sid]||{};
    const sc = pr.pronounce;
    const passed = pr.pronouncePassed || (sc!=null && sc>=90);
    const badge = sc==null ? "" : (passed
      ? `<span class="badge-pass" title="Rekor pengucapan">✅ ${sc}%</span>`
      : `<span class="badge-fail" title="Rekor pengucapan">${sc}%</span>`);
    return `<div class="redemittel-item ${passed?"pron-passed":""}">
      <span class="de">${de}</span>
      ${id?`<span class="id redemittel-tip">${id}</span>`:""}
      <button type="button" class="btn btn-outline btn-sm btn-pronounce-item" data-text="${de.replace(/"/g,"&quot;")}" title="Latihan pengucapan">🎤 Latih</button>
      ${badge}
    </div>`;
  }).join("");
  const checks=(part.checklist||[]).map((c,i)=>`
    <label><input type="checkbox" class="sp-check" data-i="${i}"/> <span>${c}</span></label>`).join("");

  $("sprechenBody").innerHTML=`
    <div class="phase-badge">${part.title||("Teil "+(sprechenPos+1))}</div>
    <div class="sprechen-prompt">
      <div class="de">${part.prompt||""}</div>
      ${part.promptId?`<div class="id" style="margin-top:6px">${part.promptId}</div>`:""}
    </div>
    <p style="font-weight:600;margin:0 0 4px">Redemittel</p>
    <div class="redemittel-list">${red}</div>
    <div class="rec-box">
      <p style="margin:0 0 8px;font-weight:600">🎤 Rekaman latihan (opsional)</p>
      <p class="listen-hint" style="margin:0 0 8px">Rekaman opsional, boleh dilewati.</p>
      <div class="listen-controls">
        <button type="button" class="btn btn-primary btn-sm" id="btnRecStart">Mulai rekam</button>
        <button type="button" class="btn btn-outline btn-sm" id="btnRecStop" disabled>Stop</button>
        <button type="button" class="btn btn-outline btn-sm" id="btnPrepTimer">Timer siap ${part.prepSec||30}d</button>
        <button type="button" class="btn btn-outline btn-sm" id="btnSpeakTimer">Timer bicara ${part.speakSec||60}d</button>
      </div>
      <audio id="recPlayback" controls class="hidden"></audio>
    </div>
    <p style="font-weight:600;margin:12px 0 4px">Checklist penilaian mandiri</p>
    <div class="checklist" id="spChecklist">${checks}</div>
    <button type="button" class="btn btn-accent btn-block" id="btnSpSubmitPart" style="margin-top:12px">Simpan skor bagian ini</button>
    <p class="offline-note">Skor tersimpan ke database jika koneksi aktif.</p>
  `;
  makeGermanSpeakable($("sprechenBody"));
  // tombol latih pengucapan per redemittel
  $("sprechenBody").querySelectorAll(".btn-pronounce-item").forEach(btn=>{
    btn.onclick = (e)=>{ e.stopPropagation(); openPronouncePractice(btn.dataset.text||""); };
  });

  const tEl=$("sprechenTimer");
  const runTimer=(sec)=>{
    clearMockTimer();
    mockTimerLeft=sec;
    if(tEl){ tEl.classList.remove("hidden"); }
    const tick=()=>{
      const m=Math.floor(mockTimerLeft/60), s=mockTimerLeft%60;
      if(tEl) tEl.textContent=`⏱ ${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}`;
      if(mockTimerLeft<=0){ clearMockTimer(); toast("Waktu habis"); return; }
      mockTimerLeft--;
    };
    tick(); mockTimer=setInterval(tick,1000);
  };
  $("btnPrepTimer").onclick=()=>runTimer(part.prepSec||30);
  $("btnSpeakTimer").onclick=()=>runTimer(part.speakSec||60);

  $("btnRecStart").onclick=async()=>{
    try{
      recChunks=[];
      recStream=await navigator.mediaDevices.getUserMedia({audio:true});
      mediaRecorder=new MediaRecorder(recStream);
      mediaRecorder.ondataavailable=e=>{ if(e.data.size) recChunks.push(e.data); };
      mediaRecorder.onstop=()=>{
        const blob=new Blob(recChunks,{type:"audio/webm"});
        const url=URL.createObjectURL(blob);
        const a=$("recPlayback"); if(a){ a.src=url; a.classList.remove("hidden"); }
        try{ recStream.getTracks().forEach(t=>t.stop()); }catch(_){}
        recStream=null;
      };
      mediaRecorder.start();
      $("btnRecStart").disabled=true; $("btnRecStop").disabled=false;
      toast("Rekaman dimulai");
    }catch(e){
      toast("Mikrofon tidak tersedia — lanjut pakai checklist saja");
    }
  };
  $("btnRecStop").onclick=()=>{
    try{ if(mediaRecorder && mediaRecorder.state==="recording") mediaRecorder.stop(); }catch(_){}
    $("btnRecStart").disabled=false; $("btnRecStop").disabled=true;
  };

  $("btnSpSubmitPart").onclick=()=>{
    const boxes=[...document.querySelectorAll(".sp-check")];
    if(!boxes.length){ toast("Checklist kosong"); return; }
    const ok=boxes.filter(b=>b.checked).length;
    const score=Math.round(ok/boxes.length*100);
    sprechenScores.push({partId:part.id, score, ok, total:boxes.length});
    toast(`Bagian ini: ${score}% (${ok}/${boxes.length})`);
    $("btnSprechenNext").classList.remove("hidden");
    $("btnSpSubmitPart").disabled=true;
    boxes.forEach(b=>b.disabled=true);
  };
}

function finishSprechen(){
  stopRecordingOnly(); clearMockTimer();
  const scores=sprechenScores.map(s=>s.score);
  const score=scores.length?Math.round(scores.reduce((a,b)=>a+b,0)/scores.length):0;
  const sid=sprechenData && sprechenData.id;
  if(sid){
    if(!progress[sid]) progress[sid]={};
    progress[sid].sprechen=score;
    progress[sid].lastSprechen=Date.now();
    if(score>=90) progress[sid].sprechenPassed=true;
    saveLocal();
    api("saveProgress",{name:currentUser.name,sessionId:sid,type:"sprechen",score}).catch(()=>{});
  }
  const stars=score===100?5:score>=90?4:score>=70?3:score>=50?2:1;
  $("resultScore").textContent=score;
  $("resultStars").textContent="⭐".repeat(stars);
  $("resultMsg").textContent=score>=90?"Sprechen solid — siap ujian lisan!":`Skor Sprechen ${score}% (target 90%). Latihan lagi ya.`;
  $("resultDetail").textContent=(sprechenScores.map((s,i)=>`Bagian ${i+1}: ${s.score}%`).join(" · "))||"Tidak ada skor";
  $("btnContinue").textContent="Kembali ke Beranda";
  $("btnContinue").onclick=()=>{ page("home"); renderLevels(); renderMocks(); };
  page("result");
}




/* ========== PRONUNCIATION PRACTICE (Web Speech Recognition + local only) ========== */
let pronRec = null;
let pronActive = false;
let pronCountdownTimer = null;
let pronAnalyser = null;
let pronAudioCtx = null;
let pronAnimFrame = null;
let pronTargetText = "";
let pronMaxSec = 12;
let pronOnResult = null;

function pronSessionId(text){
  const n = normalizeDe(text).replace(/\s+/g,"-").slice(0,48);
  let h = 0;
  for(let i=0;i<n.length;i++){ h = ((h<<5)-h) + n.charCodeAt(i); h |= 0; }
  return "pron-" + Math.abs(h).toString(36) + "-" + n.slice(0,20);
}

function normalizeDe(s){
  return String(s||"")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g,"") // strip combining marks for compare
    .replace(/[ä]/g,"ae").replace(/[ö]/g,"oe").replace(/[ü]/g,"ue").replace(/[ß]/g,"ss")
    .replace(/[^a-z0-9\s]/g," ")
    .replace(/\s+/g," ")
    .trim();
}

function tokenizeDe(s){
  return normalizeDe(s).split(" ").filter(Boolean);
}

/** Word-level match: exact after normalize, report wrong words */
function comparePronunciation(target, spoken){
  const tWords = tokenizeDe(target);
  const sWords = tokenizeDe(spoken);
  if(!tWords.length) return {pct:0, correct:[], wrong:tWords, spoken:spoken||"", matched:0, total:0};
  // greedy sequential match
  let si = 0, matched = 0;
  const correct = [], wrong = [];
  for(const tw of tWords){
    let found = false;
    // look ahead a few tokens for minor reordering
    for(let j=si; j<Math.min(si+3, sWords.length); j++){
      if(sWords[j] === tw || (tw.length>3 && sWords[j].startsWith(tw.slice(0,3)))){
        found = true; matched++; correct.push(tw);
        si = j+1;
        break;
      }
    }
    if(!found) wrong.push(tw);
  }
  const pct = Math.round(matched / tWords.length * 100);
  return {pct, correct, wrong, spoken: spoken||"", matched, total: tWords.length};
}

function stopPronounceEngine(){
  pronActive = false;
  if(pronCountdownTimer){ clearInterval(pronCountdownTimer); pronCountdownTimer=null; }
  if(pronAnimFrame){ cancelAnimationFrame(pronAnimFrame); pronAnimFrame=null; }
  try{ if(pronRec){ pronRec.onresult=null; pronRec.onerror=null; pronRec.onend=null; pronRec.stop(); } }catch(_){}
  pronRec = null;
  try{ if(pronAudioCtx){ pronAudioCtx.close(); } }catch(_){}
  pronAudioCtx = null; pronAnalyser = null;
}

function drawWaveform(canvas, analyser){
  if(!canvas || !analyser) return;
  const ctx = canvas.getContext("2d");
  const buf = new Uint8Array(analyser.fftSize);
  const draw = ()=>{
    if(!pronActive) return;
    pronAnimFrame = requestAnimationFrame(draw);
    analyser.getByteTimeDomainData(buf);
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#22c55e";
    ctx.beginPath();
    const slice = canvas.width / buf.length;
    let x = 0;
    for(let i=0;i<buf.length;i++){
      const v = buf[i] / 128.0;
      const y = v * canvas.height / 2;
      if(i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
      x += slice;
    }
    ctx.stroke();
  };
  draw();
}

function openPronouncePractice(text, opts={}){
  const raw = String(text||"").trim();
  if(!raw){ toast("Tidak ada teks untuk dilatih"); return; }
  const words = raw.split(/\s+/).filter(Boolean);
  if(words.length > 25){
    toast("Teks terlalu panjang (maks 25 kata). Dipotong otomatis.");
  }
  const target = words.slice(0,25).join(" ");
  pronTargetText = target;
  window._pronChallengeId = opts.challengeId || null;
  // waktu wajar: ~0.45s/kata, min 5s, max 18s
  pronMaxSec = Math.min(18, Math.max(5, Math.round(words.slice(0,25).length * 0.5) + 3));

  const modal = $("pronounceModal");
  if(!modal){ toast("UI latihan pengucapan belum siap"); return; }
  $("pronTargetText").textContent = target;
  $("pronTargetId").textContent = opts.hintId || "";
  $("pronResultBox").classList.add("hidden");
  $("pronResultBox").innerHTML = "";
  $("pronCountdown").textContent = pronMaxSec + "s";
  $("pronProgressFill").style.width = "0%";
  $("btnPronStart").disabled = false;
  $("btnPronStop").disabled = true;
  $("btnPronRetry").classList.add("hidden");
  // tampilkan skor terbaik sebelumnya (motivasi)
  try{
    const sid = window._pronChallengeId || pronSessionId(target);
    const prev = (progress[sid]||{}).pronounce;
    const passed = !!(progress[sid]||{}).pronouncePassed;
    if(prev!=null && $("pronPrevScore")){
      $("pronPrevScore").innerHTML = passed
        ? `<span style="color:var(--success);font-weight:700">✅ Rekor kamu: ${prev}%</span>`
        : `<span style="color:#b45309">Rekor sebelumnya: ${prev}% · target ≥90%</span>`;
      $("pronPrevScore").classList.remove("hidden");
    } else if($("pronPrevScore")){
      $("pronPrevScore").classList.add("hidden");
      $("pronPrevScore").innerHTML = "";
    }
  }catch(_){}
  modal.classList.remove("hidden");
  modal.style.display = "flex";
  document.body.style.overflow = "hidden";
  stopPronounceEngine();
}

function closePronounceModal(){
  stopPronounceEngine();
  const modal = $("pronounceModal");
  if(modal){ modal.classList.add("hidden"); modal.style.display=""; }
  document.body.style.overflow = "";
}

async function startPronounceRecording(){
  stopPronounceEngine();
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if(!SR){
    toast("Browser tidak mendukung Speech Recognition. Pakai Chrome/Edge terbaru.");
    return;
  }
  // waveform via mic
  try{
    const stream = await navigator.mediaDevices.getUserMedia({audio:true});
    pronAudioCtx = new (window.AudioContext||window.webkitAudioContext)();
    const src = pronAudioCtx.createMediaStreamSource(stream);
    pronAnalyser = pronAudioCtx.createAnalyser();
    pronAnalyser.fftSize = 256;
    src.connect(pronAnalyser);
    const canvas = $("pronWaveCanvas");
    if(canvas){ canvas.width = canvas.clientWidth||300; canvas.height=60; drawWaveform(canvas, pronAnalyser); }
    // keep stream ref to stop later
    window._pronStream = stream;
  }catch(e){
    toast("Mikrofon tidak tersedia");
    return;
  }

  pronRec = new SR();
  pronRec.lang = "de-DE";
  pronRec.interimResults = true;
  pronRec.continuous = true;
  pronRec.maxAlternatives = 1;

  let finalTranscript = "";
  pronRec.onresult = (ev)=>{
    let interim = "";
    for(let i=ev.resultIndex; i<ev.results.length; i++){
      const t = ev.results[i][0].transcript;
      if(ev.results[i].isFinal) finalTranscript += t + " ";
      else interim += t;
    }
    const live = (finalTranscript + " " + interim).trim();
    if($("pronLiveText")) $("pronLiveText").textContent = live || "…mendengarkan";
  };
  pronRec.onerror = (ev)=>{
    console.warn("pron error", ev.error);
    if(ev.error === "not-allowed") toast("Izin mikrofon ditolak");
  };
  pronRec.onend = ()=>{
    // auto-finish if still active (browser stopped)
    if(pronActive) finishPronounceRecording(finalTranscript);
  };

  pronActive = true;
  finalTranscript = "";
  if($("pronLiveText")) $("pronLiveText").textContent = "…mendengarkan";
  $("btnPronStart").disabled = true;
  $("btnPronStop").disabled = false;
  $("pronResultBox").classList.add("hidden");

  let left = pronMaxSec;
  $("pronCountdown").textContent = left + "s";
  $("pronProgressFill").style.width = "0%";
  pronCountdownTimer = setInterval(()=>{
    left--;
    const pct = Math.round((pronMaxSec-left)/pronMaxSec*100);
    $("pronCountdown").textContent = Math.max(0,left) + "s";
    $("pronProgressFill").style.width = pct + "%";
    if(left<=0){
      clearInterval(pronCountdownTimer); pronCountdownTimer=null;
      try{ pronRec && pronRec.stop(); }catch(_){}
    }
  }, 1000);

  try{ pronRec.start(); toast("Silakan ucapkan sekarang"); }
  catch(e){ toast("Gagal mulai recognition"); stopPronounceEngine(); }
}

function finishPronounceRecording(forcedText){
  if(!pronActive && forcedText==null) return;
  pronActive = false;
  if(pronCountdownTimer){ clearInterval(pronCountdownTimer); pronCountdownTimer=null; }
  if(pronAnimFrame){ cancelAnimationFrame(pronAnimFrame); pronAnimFrame=null; }
  $("btnPronStart").disabled = false;
  $("btnPronStop").disabled = true;
  $("pronProgressFill").style.width = "100%";

  let spoken = forcedText || "";
  try{
    // last live text as fallback
    if(!spoken && $("pronLiveText")) spoken = $("pronLiveText").textContent||"";
    if(spoken === "…mendengarkan") spoken = "";
  }catch(_){}
  try{ if(pronRec) pronRec.stop(); }catch(_){}
  try{ if(window._pronStream){ window._pronStream.getTracks().forEach(t=>t.stop()); window._pronStream=null; } }catch(_){}

  const result = comparePronunciation(pronTargetText, spoken);
  showPronResult(result);
}

function showPronResult(result){
  const box = $("pronResultBox");
  if(!box) return;
  box.classList.remove("hidden");
  const color = result.pct>=90 ? "var(--success)" : result.pct>=70 ? "#f59e0b" : "#dc2626";
  const wrongHtml = result.wrong.length
    ? `<p style="margin:8px 0 4px;font-weight:600">Kata yang masih kurang tepat:</p>
       <div class="pron-wrong-list">${result.wrong.map(w=>`<span class="pron-wrong-word">${w}</span>`).join("")}</div>`
    : `<p style="color:var(--success);margin:8px 0">Semua kata terdeteksi dengan baik! 🎉</p>`;
  const savedNote = result.pct>=90
    ? `<p class="offline-note" style="margin-top:10px;color:var(--success)">✅ Skor ≥90% disimpan ke database. Besok kamu bisa lihat lagi di sini.</p>`
    : `<p class="offline-note" style="margin-top:10px">Skor disimpan lokal. Capai ≥90% agar tercatat di database sebagai lulus pengucapan.</p>`;
  box.innerHTML = `
    <div style="text-align:center;margin-bottom:8px">
      <div style="font-size:2rem;font-weight:800;color:${color}">${result.pct}%</div>
      <div style="font-size:.9rem;color:var(--muted)">${result.matched}/${result.total} kata cocok</div>
    </div>
    <p style="font-size:.85rem"><strong>Yang terdengar:</strong> <em>${result.spoken || "(tidak terdeteksi)"}</em></p>
    <p style="font-size:.85rem"><strong>Target:</strong> ${pronTargetText}</p>
    ${wrongHtml}
    ${savedNote}
  `;
  $("btnPronRetry").classList.remove("hidden");

  // Simpan skor pengucapan (lokal + database)
  try{
    const sid = (window._pronChallengeId) || pronSessionId(pronTargetText);
    if(!progress[sid]) progress[sid] = {};
    const prev = progress[sid].pronounce;
    // simpan skor terbaik
    if(prev==null || result.pct > prev){
      progress[sid].pronounce = result.pct;
      progress[sid].pronounceText = pronTargetText;
      progress[sid].lastPronounce = Date.now();
    }
    if(result.pct >= 90) progress[sid].pronouncePassed = true;
    saveLocal();
    if(currentUser && currentUser.name){
      api("saveProgress",{
        name: currentUser.name,
        sessionId: sid,
        type: "pronounce",
        score: result.pct
      }).catch(()=>{});
    }
  }catch(_){}

  if(result.pct>=90) toast("Pengucapan bagus! Skor disimpan 🎉");
  else toast("Coba lagi — fokus ke kata yang masih salah");
}

/* Challenges menu */
async function renderPronounceChallenges(){
  const box = $("pronounceChallengeList");
  if(!box) return;
  try{
    const res = await fetch("data/pronunciation-challenges.json");
    if(!res.ok) throw 0;
    const data = await res.json();
    box.innerHTML = (data.levels||[]).map(lv=>{
      const items = (lv.items||[]).map((it,idx)=>{
        const cid = it.cid || (`pron-${lv.id}-${idx}`);
        const p = progress[cid] || progress[pronSessionId(it.de)] || {};
        const sc = p.pronounce;
        const passed = p.pronouncePassed || (sc!=null && sc>=90);
        const badge = sc==null ? "" : (passed
          ? `<span class="badge-pass">✅ ${sc}%</span>`
          : `<span class="badge-fail">${sc}%</span>`);
        return `
        <div class="pron-challenge-item ${passed?"pron-passed":""}">
          <div class="de">${it.de}</div>
          ${it.id?`<div class="id" style="font-size:.8rem;margin-top:2px">${it.id}</div>`:""}
          <div style="display:flex;gap:8px;margin-top:8px;align-items:center;flex-wrap:wrap">
            <button type="button" class="btn btn-primary btn-sm btn-chal-start" data-cid="${cid}" data-text="${String(it.de).replace(/"/g,"&quot;")}" data-hint="${String(it.id||"").replace(/"/g,"&quot;")}">🎤 Latih</button>
            <span class="muted-sm">${(String(it.de).split(/\s+/).filter(Boolean).length)} kata</span>
            ${badge}
          </div>
        </div>`;
      }).join("");
      return `<div class="card"><h3>${lv.emoji||""} ${lv.name}</h3><p class="muted-sm">${lv.desc||""}</p>${items}</div>`;
    }).join("");
    box.querySelectorAll(".btn-chal-start").forEach(btn=>{
      btn.onclick = ()=> openPronouncePractice(btn.dataset.text, {hintId: btn.dataset.hint||"", challengeId: btn.dataset.cid||null});
    });
  }catch(e){
    box.innerHTML = "<p style='color:var(--muted)'>Gagal memuat challenge. Pastikan data/pronunciation-challenges.json ada.</p>";
  }
}


/* ========== SOUND + FEEDBACK ANIMATION (style from ayahelang/tes) ========== */
function tone(kind){
  if(!soundOn) return;
  try{
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if(audioCtx.state==="suspended") audioCtx.resume();
    let seq, peak, gap, dur;
    // Peak maksimal (1.0) + master gain ekstra agar lebih nyaring di HP
    if(kind==="yes"){ seq=[523,659,784]; peak=1.0; gap=0.10; dur=0.28; }
    else if(kind==="win"){ seq=[523,659,784,1046]; peak=1.0; gap=0.11; dur=0.32; }
    else if(kind==="no"){ seq=[392,330]; peak=1.0; gap=0.12; dur=0.26; }
    else { seq=[440,554]; peak=1.0; gap=0.10; dur=0.24; }
    const master = audioCtx.createGain();
    master.gain.value = 1.8; // boost di atas oscillator peak (browser akan soft-limit)
    master.connect(audioCtx.destination);
    seq.forEach((f,i)=>{
      const o=audioCtx.createOscillator(), g=audioCtx.createGain();
      const t=audioCtx.currentTime + i*gap;
      o.frequency.value=f;
      o.type = kind==="no" ? "square" : "square"; // square lebih "keras" dari sine di speaker kecil
      g.gain.setValueAtTime(0.001,t);
      g.gain.exponentialRampToValueAtTime(peak, t+0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t+dur);
      o.connect(g); g.connect(master);
      o.start(t); o.stop(t+dur+0.02);
    });
  }catch(e){}
}

function spawnConfettiPieces(box, icons, count){
  if(!box) return;
  box.innerHTML="";
  if(box._clearTimer){ clearTimeout(box._clearTimer); box._clearTimer=null; }
  let longest=0;
  for(let i=0;i<count;i++){
    const s=document.createElement("span");
    s.className="piece";
    s.textContent=icons[Math.random()*icons.length|0];
    s.style.left=(Math.random()*100)+"%";
    const size=12+Math.random()*24;
    s.style.fontSize=size+"px";
    const base=1.4+(size-12)/24*3.2;
    const duration=Math.max(1.1, base*(0.65+Math.random()*0.75));
    const delay=Math.random()*1.15;
    s.style.animationDuration=duration+"s";
    s.style.animationDelay=delay+"s";
    const drift=(Math.random()*140-70)|0;
    const spin=((Math.random()>0.5?1:-1)*(240+Math.random()*480))|0;
    s.style.setProperty("--drift", drift+"px");
    s.style.setProperty("--spin", spin+"deg");
    longest=Math.max(longest, (duration+delay)*1000);
    box.appendChild(s);
  }
  box._clearTimer=setTimeout(()=>{ box.innerHTML=""; box._clearTimer=null; }, longest+120);
}

function miniConfetti(isWin){
  const box=$("confetti");
  const icons=isWin
    ? ["🎉","⭐","✨","🌟","💚","🏆","🎈"]
    : ["💪","🌱","✨","💚","🌟","🙌"];
  spawnConfettiPieces(box, icons, isWin?36:18);
}

function showReactOverlay(emoji, textMsg, kind){
  let el=$("reactOverlay");
  if(!el) return;
  el.innerHTML=`<div class="react-bubble ${kind}"><span class="react-emoji">${emoji}</span><span class="react-text">${textMsg}</span></div>`;
  el.classList.add("show");
  setTimeout(()=>el.classList.remove("show"), 1800);
}

function playCelebration(){
  miniConfetti(true);
  showReactOverlay("🎉","Hebat sekali!","correct");
  setTimeout(()=>tone("win"), 180);
}

function playEncouragement(){
  showReactOverlay("💪","Semangat! Coba lagi ya","encourage");
}

function feedbackAnswer(ok){
  tone(ok?"yes":"no");
  if(ok) playCelebration();
  else playEncouragement();
}


/** Acak opsi MC; kunci jawaban ikut pindah. Dipakai tiap mulai tes / mock. */
function shuffleArray(arr){
  const a = arr.slice();
  for(let i=a.length-1;i>0;i--){
    const j = Math.floor(Math.random()*(i+1));
    const t=a[i]; a[i]=a[j]; a[j]=t;
  }
  return a;
}
function shuffleQuestionOptions(q){
  if(!q || !Array.isArray(q.options) || q.options.length < 2) return q;
  // clone supaya bank asli di memory tidak "lengket" antar attempt (kita clone set di prepare)
  const opts = q.options.map(o => o);
  let ans = q.answer;
  if(typeof ans === "boolean") ans = ans ? 0 : 1;
  if(typeof ans !== "number" || ans < 0 || ans >= opts.length) return q;
  const pairs = opts.map((opt,i)=>({opt, correct: i===ans}));
  const shuffled = shuffleArray(pairs);
  q.options = shuffled.map(p=>p.opt);
  q.answer = shuffled.findIndex(p=>p.correct);
  return q;
}
/** Clone + acak semua soal MC/listening/rf di set (setiap attempt baru) */
function prepareQuizSet(questions){
  return (questions||[]).map(raw=>{
    const q = JSON.parse(JSON.stringify(raw)); // deep clone
    const t = (q.type||"mc");
    if(t==="mc" || t==="listening" || !q.type){
      shuffleQuestionOptions(q);
    } else if(t==="rf"){
      // pastikan options ada lalu acak (Richtig/Falsch juga bisa bertukar posisi)
      if(!q.options || !q.options.length) q.options = ["Richtig","Falsch"];
      if(typeof q.answer==="boolean") q.answer = q.answer ? 0 : 1;
      shuffleQuestionOptions(q);
    } else if(t==="matching"){
      // acak kolom kanan saja agar pasangan tidak dihafal posisi
      const right = q.right || (q.pairs||[]).map(p=>p.right);
      if(right && right.length>1){
        // bangun kunci dari pairs jika perlu
        let key = q.answer;
        if(!key && q.pairs){
          key = q.pairs.map(p=> right.indexOf(p.right));
        }
        if(Array.isArray(key)){
          const pairsR = right.map((txt,i)=>({txt, orig:i}));
          const sh = shuffleArray(pairsR);
          q.right = sh.map(p=>p.txt);
          // remap answer: left i -> new index of same original right
          const origToNew = {};
          sh.forEach((p,ni)=>{ origToNew[p.orig]=ni; });
          q.answer = key.map(oi => origToNew[oi]);
        } else {
          q.right = shuffleArray(right);
        }
      }
    }
    return q;
  });
}

async function startQuiz(sid,type){
  isMock=false; mockMeta=null; clearMockTimer();
  quizRetryMeta=null;
  stopAllTts();
  quizType=type;quizPos=0;quizAnswers=[];
  const file=type==="pretest"?`data/questions-${sid}-pre.json`:`data/questions-${sid}.json`;
  try{
    const res=await fetch(file);if(!res.ok)throw 0;
    const data=await res.json();
    // Acak opsi tiap attempt — siswa hafal isi jawaban, bukan posisi A/B/C/D
    quizSet=prepareQuizSet(data.questions||[]);
    $("quizTitle").textContent=data.title||(type==="pretest"?"Pre-Test":"Post-Test");
  }catch(e){toast("Soal belum tersedia");return}
  if(!quizSet.length)return toast("Soal kosong");
  renderQuestion();page("quiz");
}
function qType(q){ return (q && q.type) ? q.type : "mc"; }

function showNavAfterAnswer(){
  if(quizPos<quizSet.length-1)$("btnNextQ").classList.remove("hidden");
  else $("btnFinishQ").classList.remove("hidden");
}

function renderQuestion(){
  // Hentikan TTS soal sebelumnya agar tidak "nyangkut" ke soal berikutnya
  stopAllTts();
  const q=quizSet[quizPos];
  const type=qType(q);
  const totalLabel = (typeof quizRetryMeta!=="undefined" && quizRetryMeta)
    ? `${quizPos+1} / ${quizSet.length} (soal salah)`
    : `${quizPos+1} / ${quizSet.length}`;
  $("quizProgress").textContent=totalLabel;
  // module banner + timer switch for mock
  if(isMock && mockMeta){
    const mod=currentMockModule();
    const extra0=$("questionExtra");
    // timer when entering new module
    if(mod && mod.timeMin){
      const key="mod-"+mod.name+"-"+mod.from;
      if(renderQuestion._modKey!==key){ renderQuestion._modKey=key; startModuleTimer(mod.timeMin); }
    }
  } else {
    renderQuestion._modKey=null;
  }

  $("feedback").className="feedback";$("feedback").textContent="";
  $("btnNextQ").classList.add("hidden");$("btnFinishQ").classList.add("hidden");
  const extra=$("questionExtra"); if(extra) extra.innerHTML="";
  const opts=$("options"); opts.innerHTML="";
  const qEl=$("questionText");
  // Reset TTS state so re-render wraps again
  if(qEl){
    qEl.removeAttribute("data-tts-ready");
    qEl.classList.remove("tts-sentence");
    qEl.textContent=q.q||"";
    // Bungkus kata (termasuk umlaut ä ö ü ß) untuk TTS per-kata / per-kalimat
    wrapGermanText(qEl);
  }
  if(extra && isMock){
    const mod=currentMockModule();
    if(mod){ const b=document.createElement("div"); b.className="module-banner"; b.textContent="Modul: "+mod.name+(mod.timeMin?` · timer ${mod.timeMin} mnt`:""); extra.appendChild(b); }
  }


  const badge=(label)=>{
    if(!extra) return;
    const b=document.createElement("div");
    b.className="q-type-badge"; b.textContent=label;
    extra.appendChild(b);
  };

  if(type==="listening"){
    badge("Hören · Listening (TTS)");
    const box=document.createElement("div"); box.className="listen-box";
    box.innerHTML=`<div class="listen-hint">Teks disembunyikan. Jika dialog (A/B), TTS membacakan bergantian. Boleh putar ulang.</div>
      <div class="listen-controls">
        <button type="button" class="btn btn-primary btn-sm" id="btnPlayListen">🔊 Putar audio</button>
        <button type="button" class="btn btn-outline btn-sm" id="btnReplayListen">Ulangi</button>
      </div>`;
    extra.appendChild(box);
    const play=()=>speakDialogue(q.audioText||q.text||"");
    setTimeout(()=>{
      const a=$("btnPlayListen"), b=$("btnReplayListen");
      if(a) a.onclick=play; if(b) b.onclick=play;
    },0);
    renderMcOptions(q, opts);
    return;
  }

  if(type==="rf"){
    badge("Lesen · Richtig / Falsch");
    if(q.text){
      const box=document.createElement("div"); box.className="rf-text";
      box.innerHTML=`<div class="de">${q.text}</div>`+(q.textId?`<div class="id" style="margin-top:6px">${q.textId}</div>`:"");
      extra.appendChild(box);
      makeGermanSpeakable(box);
    }
    // options & answer sudah diacak di prepareQuizSet; fallback jika belum
    let options = q.options && q.options.length ? q.options.slice() : ["Richtig", "Falsch"];
    let answerIdx = (typeof q.answer==="boolean") ? (q.answer?0:1) : q.answer;
    if(typeof answerIdx!=="number") answerIdx = 0;
    const q2=Object.assign({}, q, {options, answer:answerIdx});
    renderMcOptions(q2, opts);
    return;
  }

  if(type==="matching"){
    badge("Zuordnung · Matching");
    const left = q.left || (q.pairs||[]).map(p=>p.left);
    const right = q.right || (q.pairs||[]).map(p=>p.right);
    // correct map: index in left -> index in right
    let key = q.answer;
    if(!key && q.pairs){
      key = q.pairs.map(p=> right.indexOf(p.right));
    }
    const box=document.createElement("div"); box.className="match-box";
    let html="";
    left.forEach((L,i)=>{
      html+=`<div class="match-row">
        <div class="match-left de">${L}</div>
        <span>→</span>
        <select data-mi="${i}"><option value="">— pilih —</option>`+
        right.map((R,ri)=>`<option value="${ri}">${R}</option>`).join("")+
        `</select></div>`;
    });
    html+=`<button type="button" class="btn btn-primary btn-block" id="btnCheckMatch" style="margin-top:8px">Periksa jawaban</button>`;
    box.innerHTML=html;
    extra.appendChild(box);
    makeGermanSpeakable(box);
    $("questionText").textContent=q.q||"Pasangkan kolom kiri dengan yang tepat di kanan.";
    setTimeout(()=>{
      const btn=$("btnCheckMatch");
      if(!btn) return;
      btn.onclick=()=>{
        const sels=box.querySelectorAll("select");
        let ok=true; const choices=[];
        sels.forEach((sel,i)=>{
          const v=sel.value===""? -1 : Number(sel.value);
          choices.push(v);
          const correct=Array.isArray(key)? key[i] : key;
          if(v!==correct) ok=false;
          sel.style.borderColor = v===correct ? "#16a34a" : "#dc2626";
          sel.disabled=true;
        });
        quizAnswers.push({q, choice:choices, ok});
        const fb=$("feedback");
        fb.className="feedback show "+(ok?"correct":"wrong");
        fb.innerHTML=(ok?"✅ Semua pasangan benar! ":"❌ Ada yang belum tepat. ")+(q.explain||"");
        btn.disabled=true;
        showNavAfterAnswer();
      };
    },0);
    return;
  }

  if(type==="schreiben"){
    badge("Schreiben · Menulis singkat");
    const box=document.createElement("div"); box.className="schreib-box";
    const points=(q.promptPoints||[]).map(p=>`<li>${p}</li>`).join("");
    box.innerHTML=`${points?`<p style="margin:0 0 6px;font-weight:600">Poin yang harus ada:</p><ul style="margin:0 0 10px;padding-left:18px">${points}</ul>`:""}
      <textarea id="schreibInput" placeholder="Tulis jawabanmu dalam bahasa Jerman di sini..."></textarea>
      <p class="listen-hint" style="margin-top:6px">Minimal sekitar ${q.minWords||40} kata. Setelah kirim, bandingkan dengan contoh jawaban.</p>
      <button type="button" class="btn btn-primary btn-block" id="btnSubmitSchreib" style="margin-top:8px">Kirim & lihat contoh</button>`;
    extra.appendChild(box);
    $("questionText").textContent=q.q||"Tulis teks singkat sesuai instruksi.";
    setTimeout(()=>{
      const btn=$("btnSubmitSchreib");
      if(!btn) return;
      btn.onclick=()=>{
        const val=($("schreibInput")?.value||"").trim();
        const words=val? val.split(/\s+/).filter(Boolean).length : 0;
        const min=q.minWords||40;
        const ok=words>=Math.max(15, Math.floor(min*0.5)); // half threshold = attempted
        quizAnswers.push({q, choice:val, ok, words});
        const fb=$("feedback");
        fb.className="feedback show "+(ok?"correct":"wrong");
        let msg = ok
          ? `✅ Terima kasih! (${words} kata). Bandingkan dengan contoh di bawah.`
          : `❌ Terlalu pendek (${words} kata). Coba kembangkan lagi — contoh jawaban tetap ditampilkan.`;
        msg += (q.explain? " "+q.explain : "");
        if(q.modelAnswer){
          msg += `<div class="model-answer"><strong>Contoh jawaban:</strong><div class="de" style="margin-top:4px">${q.modelAnswer}</div>`+
            (q.modelAnswerId?`<div class="id" style="margin-top:4px">${q.modelAnswerId}</div>`:"")+`</div>`;
        }
        fb.innerHTML=msg;
        makeGermanSpeakable(fb);
        if($("schreibInput")) $("schreibInput").disabled=true;
        btn.disabled=true;
        feedbackAnswer(ok);
        showNavAfterAnswer();
      };
    },0);
    return;
  }

  // default MC
  badge(type==="mc"?"Multiple Choice":"Soal");
  renderMcOptions(q, opts);
}

function renderMcOptions(q, opts){
  opts.innerHTML="";
  // reset multi-click state
  if(optionClickTimer){ clearTimeout(optionClickTimer); optionClickTimer=null; }
  optionClickCount=0; optionClickIdx=-1; optionClickBtn=null;

  (q.options||[]).forEach((opt,i)=>{
    const btn=document.createElement("button");
    btn.className="option";
    btn.type="button";
    btn.dataset.i=String(i);
    btn.dataset.fullOpt=String(opt);

    // Label + German text as speakable words
    const label=document.createElement("span");
    label.className="opt-label";
    label.textContent=String.fromCharCode(65+i)+". ";
    btn.appendChild(label);

    const body=document.createElement("span");
    body.className="opt-body tts-sentence";
    body.dataset.fullText=String(opt);
    // wrap words for per-word TTS
    const parts=String(opt).split(/(\s+)/);
    parts.forEach(part=>{
      if(/^\s+$/.test(part) || !part){ body.appendChild(document.createTextNode(part||"")); return; }
      const m=part.match(/^([^A-Za-zÄÖÜäöüß]*)(.*?)([^A-Za-zÄÖÜäöüß]*)$/);
      if(m && m[2]){
        if(m[1]) body.appendChild(document.createTextNode(m[1]));
        const sp=document.createElement("span");
        sp.className="tts-word";
        sp.textContent=m[2];
        body.appendChild(sp);
        if(m[3]) body.appendChild(document.createTextNode(m[3]));
      } else {
        const sp=document.createElement("span");
        sp.className="tts-word";
        sp.textContent=part;
        body.appendChild(sp);
      }
    });
    btn.appendChild(body);

    // Multi-tap logic: 1=answer, 2=word TTS, 3=sentence TTS
    btn.addEventListener("click", (e)=>{
      if(btn.classList.contains("correct")||btn.classList.contains("wrong")||btn.style.pointerEvents==="none") return;
      e.preventDefault();
      e.stopPropagation();

      const wordEl = e.target.closest(".tts-word");
      const now = Date.now();

      // same option continuing a multi-click sequence?
      if(optionClickIdx===i && optionClickBtn===btn && (now - (btn._lastClickAt||0)) < 420){
        optionClickCount++;
      } else {
        if(optionClickTimer){ clearTimeout(optionClickTimer); optionClickTimer=null; }
        optionClickCount=1;
        optionClickIdx=i;
        optionClickBtn=btn;
      }
      btn._lastClickAt = now;
      btn._lastWordEl = wordEl;

      if(optionClickTimer) clearTimeout(optionClickTimer);
      optionClickTimer = setTimeout(()=>{
        const count = optionClickCount;
        const wEl = btn._lastWordEl;
        optionClickTimer=null;
        optionClickCount=0;
        optionClickIdx=-1;

        if(count >= 3){
          // triple → full option / sentence
          const full = btn.dataset.fullOpt || body.dataset.fullText || "";
          clearHighlights(btn);
          body.classList.add("tts-active");
          speak(full, true);
          setTimeout(()=>body.classList.remove("tts-active"), 1200);
        } else if(count === 2){
          // double → the specific word (or whole option if no word target)
          const w = wEl ? wEl.textContent : (btn.dataset.fullOpt||"");
          clearHighlights(btn);
          if(wEl) wEl.classList.add("tts-active");
          speak(w, false);
          setTimeout(()=>{ if(wEl) wEl.classList.remove("tts-active"); }, 800);
        } else {
          // single → jawab
          selectOption(i, btn);
        }
      }, 320);
    });

    opts.appendChild(btn);
  });
}

function selectOption(idx,btn){
  if(btn.classList.contains("correct")||btn.classList.contains("wrong"))return;
  const q=quizSet[quizPos], correct=idx===q.answer;
  quizAnswers.push({q,choice:idx,ok:correct});
  $$("#options .option").forEach((b,i)=>{
    b.style.pointerEvents="none";
    if(i===q.answer) b.classList.add("correct");
    else if(i===idx && !correct) b.classList.add("wrong");
  });
  btn.classList.add("selected");
  if(correct) btn.classList.add("pop-correct");
  else btn.classList.add("shake-wrong");

  const fb=$("feedback");
  fb.className="feedback show "+(correct?"correct":"wrong");
  fb.innerHTML=(correct?"✅ Benar! ":"❌ Belum tepat. ")+(q.explain||"");
  // make explain German speakable if any
  makeGermanSpeakable(fb);

  // suara + animasi (mirip ayahelang/tes)
  feedbackAnswer(correct);

  showNavAfterAnswer();
}
function nextQuestion(){ stopAllTts(); quizPos++; renderQuestion(); }

/* Retry-only-wrong: setelah ≥2 kali coba, skor 80–89 */
let quizRetryMeta = null; // { baseCorrect, baseTotal, fullSetLen }

async function finishQuiz(){
  clearMockTimer();
  stopAllTts();
  let good=quizAnswers.filter(a=>a.ok).length;
  let total=quizAnswers.length;
  let score=total?Math.round(good/total*100):0;

  // Jika ini mode retry soal salah: akumulasi dengan skor sebelumnya
  if(quizRetryMeta){
    const accCorrect = (quizRetryMeta.baseCorrect||0) + good;
    const accTotal = quizRetryMeta.baseTotal || total;
    good = accCorrect;
    total = accTotal;
    score = accTotal ? Math.round(accCorrect/accTotal*100) : 0;
  }

  const stars=score===100?5:score>=90?4:score>=70?3:score>=50?2:1;
  const sid = isMock && mockMeta ? mockMeta.id : (currentSession && currentSession.id);
  const qtype = isMock ? "mock" : quizType;

  // Simpan attempt + daftar soal salah (untuk tawaran retry)
  if(sid && qtype==="posttest" && !quizRetryMeta){
    if(!progress[sid]) progress[sid]={};
    progress[sid].postAttempts = (progress[sid].postAttempts||0) + 1;
    progress[sid].lastWrongQs = quizAnswers.filter(a=>!a.ok).map(a=>a.q);
    progress[sid].lastCorrectCount = quizAnswers.filter(a=>a.ok).length;
    progress[sid].lastTotalCount = quizAnswers.length;
  }

  if(sid){
    if(!progress[sid]) progress[sid]={};
    if(qtype==="pretest") progress[sid].pretest=score;
    else if(qtype==="mock"){
      progress[sid].mock=score;
      progress[sid].lastMock=Date.now();
      if(score>=90) progress[sid].mockPassed=true;
    } else {
      progress[sid].posttest=score;
      if(score>=CONFIG.PASS_SCORE) progress[sid].completed=true;
    }
    saveLocal();
    api("saveProgress",{name:currentUser.name,sessionId:sid,type:qtype,score}).catch(()=>{});
  }

  $("resultScore").textContent=score;$("resultStars").textContent="⭐".repeat(stars);
  const target = isMock ? 90 : CONFIG.PASS_SCORE;
  const shortName = shortDisplayName(currentUser.fullName, currentUser.name);
  $("resultMsg").textContent=score>=90?`Luar biasa, ${shortName}!`:score>=target?`Bagus target ${target}%.`:`Skor ${score}% (target latihan ${target}%). Semangat!`;
  $("resultDetail").textContent=`${good} benar dari ${total} soal`+(isMock?` · ${mockMeta?mockMeta.title: "Mock"}`:"")+(quizRetryMeta?" · (akumulasi retry)":"");

  // reset retry meta setelah hasil
  const wasRetry = !!quizRetryMeta;
  quizRetryMeta = null;

  if(isMock){
    $("btnContinue").textContent="Kembali ke Beranda";
    $("btnContinue").onclick=()=>{ isMock=false; mockMeta=null; page("home"); renderLevels(); renderMocks(); };
  } else {
    const pass=score>=CONFIG.PASS_SCORE;
    $("btnContinue").textContent=quizType==="pretest"?"Lanjut ke Materi →":pass?"Sesi Selesai ✓":"Ulangi Post-Test (semua soal)";
    $("btnContinue").onclick=()=>{
      if(quizType==="pretest")openSession(currentSession.id);
      else if(pass){const lv=curriculum.levels.find(l=>l.sessions.some(s=>s.id===currentSession.id));if(lv)openLevel(lv.id);else page("home")}
      else startQuiz(currentSession.id,"posttest");
    };
    if(quizType==="posttest"&&!pass){
      let extra = `<br><br><button class="btn btn-outline btn-sm" id="btnTryUnlock">Punya password unlock dari admin?</button>`;
      // Tawaran retry hanya soal salah: ≥2 percobaan, skor 80–89
      const attempts = (progress[sid]&&progress[sid].postAttempts)||0;
      const wrongQs = (progress[sid]&&progress[sid].lastWrongQs)||[];
      if(!wasRetry && attempts>=2 && score>=80 && score<90 && wrongQs.length>0){
        extra = `<br><br><div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:12px;padding:12px;margin-top:8px;text-align:left">
          <p style="margin:0 0 8px;font-size:.9rem">Kamu sudah coba <strong>${attempts}×</strong> dan skor <strong>${score}%</strong> (di atas 80). Mau coba lagi <em>hanya soal yang belum benar</em>? Skor akan diakumulasi agar bisa tembus 90.</p>
          <button class="btn btn-primary btn-sm" id="btnRetryWrong">Ya, kerjakan hanya yang salah</button>
        </div>` + extra;
      }
      $("resultDetail").innerHTML += extra;
      setTimeout(()=>{
        const b=$("btnTryUnlock"); if(b)b.onclick=()=>showUnlockModal(currentSession.id);
        const r=$("btnRetryWrong"); if(r)r.onclick=()=>startQuizRetryWrong(sid);
      },50);
    }
  }
  page("result");
}

function startQuizRetryWrong(sid){
  const p = progress[sid]||{};
  const wrong = p.lastWrongQs||[];
  if(!wrong.length){ toast("Tidak ada soal salah tersimpan"); return; }
  quizRetryMeta = {
    baseCorrect: p.lastCorrectCount||0,
    baseTotal: p.lastTotalCount||wrong.length,
    fullSetLen: p.lastTotalCount||wrong.length
  };
  quizType = "posttest";
  quizPos = 0;
  quizAnswers = [];
  isMock = false;
  quizSet = prepareQuizSet(wrong.map(q=>JSON.parse(JSON.stringify(q))));
  $("quizTitle").textContent = "Post-Test · Soal yang belum benar";
  renderQuestion();
  page("quiz");
  toast("Fokus ke soal yang belum benar. Semangat!");
}

/* ========== PROGRESS & PROFILE ========== */
function renderProgress(){
  if(!curriculum)return;
  let total=0,done=0,html="";
  curriculum.levels.forEach(lv=>{
    html+=`<div class="card"><h3>${lv.emoji} ${lv.nameId}</h3>`;
    lv.sessions.forEach(s=>{total++;const p=progress[s.id]||{};if(p.completed)done++;
      html+=`<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border);font-size:.9rem">
        <span>${s.titleId}</span><span>${p.completed?"✅ "+(p.posttest??"")+"%":p.pretest!=null?"Pre: "+p.pretest+"%":p.read?"📖 dibaca":"—"}</span></div>`});
    html+=`</div>`;
  });

  // --- Mock & Sprechen scores ---
  const mockIds = ["mock-a1","mock-a2","mock-b1","mock-b2"];
  const sprechenIds = ["sprechen-a1","sprechen-a2","sprechen-b1","sprechen-b2"];
  const labels = {
    "mock-a1":"Mock A1","mock-a2":"Mock A2","mock-b1":"Mock B1","mock-b2":"Mock B2",
    "sprechen-a1":"Sprechen A1","sprechen-a2":"Sprechen A2","sprechen-b1":"Sprechen B1","sprechen-b2":"Sprechen B2"
  };

  let mockHtml = "";
  let mockPassCount = 0, mockTotalDone = 0;
  mockIds.forEach(id=>{
    const p = progress[id]||{};
    if(p.mock!=null){
      mockTotalDone++;
      const passed = p.mock>=90 || p.mockPassed;
      if(passed) mockPassCount++;
      const badge = passed ? `<span class="badge-pass">≥90% ✅</span>` : `<span class="badge-fail">${p.mock}%</span>`;
      mockHtml += `<div class="progress-row">
        <span>${labels[id]||id}</span>
        <span>${badge} <strong>${p.mock}%</strong></span>
      </div>`;
    }
  });

  let spHtml = "";
  let spPassCount = 0, spTotalDone = 0;
  sprechenIds.forEach(id=>{
    const p = progress[id]||{};
    if(p.sprechen!=null){
      spTotalDone++;
      const passed = p.sprechen>=90 || p.sprechenPassed;
      if(passed) spPassCount++;
      const badge = passed ? `<span class="badge-pass">≥90% ✅</span>` : `<span class="badge-fail">${p.sprechen}%</span>`;
      spHtml += `<div class="progress-row">
        <span>${labels[id]||id}</span>
        <span>${badge} <strong>${p.sprechen}%</strong></span>
      </div>`;
    }
  });

  html += `<div class="card mock-progress-card">
    <h3>🎯 Simulasi Mock Exam</h3>
    <p class="muted-sm">Target latihan ≥ 90%. Skor tersimpan di database.</p>
    ${mockHtml || "<p class='empty-note'>Belum ada skor mock. Kerjakan simulasi di beranda.</p>"}
    ${mockTotalDone ? `<p class="pass-summary">${mockPassCount}/${mockTotalDone} mock ≥90%</p>` : ""}
  </div>`;

  html += `<div class="card sprechen-progress-card">
    <h3>🗣️ Sprechen (Latihan Lisan)</h3>
    <p class="muted-sm">Checklist skor per modul. Target ≥ 90%.</p>
    ${spHtml || "<p class='empty-note'>Belum ada skor Sprechen. Coba modul lisan di beranda.</p>"}
    ${spTotalDone ? `<p class="pass-summary">${spPassCount}/${spTotalDone} Sprechen ≥90%</p>` : ""}
  </div>`;

  // --- Pengucapan (pronounce) ---
  let pronHtml = "", pronPass = 0, pronDone = 0;
  Object.keys(progress).filter(k=>k.startsWith("pron-")).forEach(k=>{
    const p = progress[k]||{};
    if(p.pronounce==null) return;
    pronDone++;
    const passed = p.pronouncePassed || p.pronounce>=90;
    if(passed) pronPass++;
    const label = p.pronounceText || k;
    const badge = passed ? `<span class="badge-pass">✅ ${p.pronounce}%</span>` : `<span class="badge-fail">${p.pronounce}%</span>`;
    pronHtml += `<div class="progress-row">
      <span style="max-width:70%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${String(label).replace(/"/g,"&quot;")}">${label}</span>
      <span>${badge}</span>
    </div>`;
  });
  html += `<div class="card">
    <h3>🎤 Latihan Pengucapan</h3>
    <p class="muted-sm">Skor terbaik per frasa. Target ≥ 90% agar tercatat lulus.</p>
    ${pronHtml || "<p class='empty-note'>Belum ada skor pengucapan. Coba menu Ucap atau tombol Latih di Redemittel.</p>"}
    ${pronDone ? `<p class="pass-summary">${pronPass}/${pronDone} frasa ≥90%</p>` : ""}
  </div>`;

  $("progressSummary").textContent=`${done} / ${total} sesi selesai · Mock ≥90%: ${mockPassCount} · Sprechen ≥90%: ${spPassCount} · Ucap ≥90%: ${pronPass}`;
  $("progressContent").innerHTML=html;
}

function renderProfile(){
  if(!currentUser)return;
  $("profileName").value=currentUser.name;
  $("profileFullName").value=currentUser.fullName||currentUser.name;
  $("profileNewPass").value="";
  // history — tampilkan dulu dari progress lokal, lalu overwrite dengan data lengkap dari server (ada tanggal/jam)
  let hist="";
  if(!curriculum){ $("profileHistory").innerHTML="<p>Belum ada data</p>"; return; }
  curriculum.levels.forEach(lv=>{
    lv.sessions.forEach(s=>{
      const p=progress[s.id]||{};
      if(p.posttest!=null||p.pretest!=null||p.read){
        hist+=`<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border);font-size:.9rem">
          <span>${s.titleId}</span>
          <span>${p.posttest!=null?`Post: ${p.posttest}%`:""}${p.pretest!=null?` · Pre: ${p.pretest}%`:""}${p.read&&p.posttest==null?" · dibaca":""}</span>
        </div>`;
      }
    });
  });
  // also append mock & sprechen history
  const extra = [
    ["mock-a1","Mock A1","mock"],["mock-a2","Mock A2","mock"],["mock-b1","Mock B1","mock"],["mock-b2","Mock B2","mock"],
    ["sprechen-a1","Sprechen A1","sprechen"],["sprechen-a2","Sprechen A2","sprechen"],
    ["sprechen-b1","Sprechen B1","sprechen"],["sprechen-b2","Sprechen B2","sprechen"]
  ];
  extra.forEach(([id,label,key])=>{
    const p=progress[id]||{};
    if(p[key]!=null){
      const score=p[key];
      const mark = score>=90 ? " ✅" : "";
      hist+=`<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border);font-size:.9rem">
        <span>${label}</span><span>${score}%${mark}</span>
      </div>`;
    }
  });
  $("profileHistory").innerHTML=hist||"<p style='color:var(--muted)'>Belum ada histori skor.</p>";

  // Enrich with full score history (timestamp) from database
  api("getMyScores",{name:currentUser.name}).then(r=>{
    if(!r || !r.ok || !Array.isArray(r.scores) || !r.scores.length) return;
    const rows = r.scores.slice().sort((a,b)=> String(b.date||"").localeCompare(String(a.date||"")));
    let html = `<p style="font-size:.85rem;color:var(--muted);margin:0 0 8px">Histori skor lengkap (terbaru di atas)</p>`;
    rows.forEach(s=>{
      const mark = Number(s.score)>=90 ? " ✅" : "";
      html += `<div style="display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid var(--border);font-size:.88rem">
        <span><strong>${escHtml(s.sessionId)}</strong> · ${escHtml(s.type)} · <b>${s.score}%</b>${mark}</span>
        <span style="color:var(--muted);white-space:nowrap;font-size:.8rem">${formatScoreDate(s.date)}</span>
      </div>`;
    });
    $("profileHistory").innerHTML = html;
  }).catch(()=>{});
}

async function saveProfile(){
  const fullName=$("profileFullName").value.trim();
  const newPass=$("profileNewPass").value;
  if(fullName.length<2)return toast("Nama lengkap minimal 2 karakter");
  if(newPass&&newPass.length<4)return toast("Password baru minimal 4 karakter");
  const res=await api("updateProfile",{name:currentUser.name,fullName,newPass:newPass||undefined});
  if(!res.ok)return toast(res.msg||"Gagal simpan");
  currentUser.fullName=fullName;
  if(newPass)$("profileNewPass").value="";
  saveLocal();
  updateUserChip(false);
  toast("Profil disimpan ✅");
}

/* ========== ADMIN ========== */
async function doAdminLogin(){
  const pass=$("adminPassInput").value;
  if(!pass)return toast("Isi password admin");
  $("adminLoginBtn").disabled=true;
  const res=await api("adminLogin",{password:pass});
  $("adminLoginBtn").disabled=false;
  if(!res.ok)return toast(res.msg||"Gagal");
  adminToken=res.adminToken;page("admin");loadAdminUsers();loadAdminUnlockCodes();loadDbStatus();
  toast("Admin login berhasil");
}
async function loadDbStatus(){
  const res=await api("dbStatus",{adminToken});
  let statusEl=document.getElementById("dbStatusBox");
  if(!statusEl){
    statusEl=document.createElement("div");
    statusEl.id="dbStatusBox";
    statusEl.style.cssText="background:#f0f9ff;border:1px solid #bae6fd;border-radius:8px;padding:10px 12px;margin-bottom:14px;font-size:.85rem;color:#0369a1";
    const adminSection=document.getElementById("admin");
    if(adminSection) adminSection.insertBefore(statusEl, adminSection.querySelector(".tabs")||adminSection.firstChild.nextSibling);
  }
  if(!res||!res.ok){
    statusEl.innerHTML="⚠️ Status database: tidak bisa di-query ("+(res&&res.msg||"error")+")";
    return;
  }
  statusEl.innerHTML=`📊 Database terhubung<br>
    <strong>${res.userCount}</strong> peserta · <strong>${res.progressRows}</strong> progress · <strong>${res.scoreRows}</strong> skor<br>
    <span style="font-size:.75rem;opacity:.8">Database: aktif</span>
    ${res.userCount===0?'<br><span style="color:#b45309">Belum ada user di database. Hubungi admin jika data seharusnya sudah ada.</span>':''}`;
}

async function loadAdminUsers(){
  const res=await api("adminListUsers",{adminToken});
  if(!res.ok)return toast(res.msg||"Gagal muat user");
  const list=$("usersList");
  if(!res.users||!res.users.length){list.innerHTML="<p style='color:var(--muted)'>Belum ada peserta.</p>";return}
  list.innerHTML=`<table class="admin-table"><thead><tr><th>Nama / Nama Lengkap</th><th>Aksi</th></tr></thead><tbody>`+
    res.users.map(u=>`<tr><td><strong>${u.name}</strong><br><span style="font-size:.75rem;color:var(--muted)">${u.fullName||""} · ${u.created?new Date(u.created).toLocaleDateString("id"):""}</span></td>
      <td class="admin-actions">
        <button class="btn btn-sm btn-outline" data-edit="${u.name}">Edit</button>
        <button class="btn btn-sm btn-danger" data-del="${u.name}">Hapus</button>
      </td></tr>`).join("")+`</tbody></table>`;
  list.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>editUser(b.dataset.edit));
  list.querySelectorAll("[data-del]").forEach(b=>b.onclick=()=>deleteUser(b.dataset.del));
}
async function editUser(oldName){
  const newName=prompt("Username baru (kosongkan jika tidak diubah):",oldName);
  if(newName===null)return;
  const fullName=prompt("Nama lengkap:","");
  const newPass=prompt("Password baru (kosongkan jika tidak diubah, min 4):","");
  if(newPass===null)return;
  const res=await api("adminUpdateUser",{adminToken,oldName,newName:newName.trim()||oldName,newPass:newPass.trim(),fullName:fullName||undefined});
  if(!res.ok)return toast(res.msg||"Gagal");
  toast("User diperbarui");loadAdminUsers();
}
async function deleteUser(name){
  if(!confirm(`Hapus peserta "${name}"?`))return;
  const res=await api("adminDeleteUser",{adminToken,name});
  if(!res.ok)return toast(res.msg||"Gagal");
  toast("Dihapus");loadAdminUsers();
}
async function createUser(){
  const name=$("newUserName").value.trim(), pass=$("newUserPass").value, fullName=$("newUserFullName")?$("newUserFullName").value.trim():name;
  if(name.length<2||pass.length<4)return toast("Nama min 2, password min 4");
  const res=await api("adminCreateUser",{adminToken,name,pass,fullName});
  if(!res.ok)return toast(res.msg||"Gagal");
  toast("Peserta dibuat");$("newUserName").value="";$("newUserPass").value="";if($("newUserFullName"))$("newUserFullName").value="";
  document.querySelector('.tab[data-tab="users"]').click();loadAdminUsers();
}
let _adminScoresCache = [];

function escHtml(str){
  return String(str??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}
function formatScoreDate(iso){
  if(!iso) return "—";
  try{
    const d = new Date(iso);
    if(isNaN(d.getTime())) return String(iso).slice(0,19);
    return d.toLocaleString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit", month: "short", year: "numeric",
      hour: "2-digit", minute: "2-digit"
    });
  }catch(_){ return String(iso).slice(0,19); }
}
let _scoreSortKey = "date";
let _scoreSortDir = -1; // -1 = desc, 1 = asc

function sortAdminScores(rows){
  const key = _scoreSortKey;
  const dir = _scoreSortDir;
  return rows.slice().sort((a,b)=>{
    let va = a[key], vb = b[key];
    if(key === "score"){ va = Number(va)||0; vb = Number(vb)||0; return (va-vb)*dir; }
    va = String(va||"").toLowerCase();
    vb = String(vb||"").toLowerCase();
    if(va < vb) return -1*dir;
    if(va > vb) return 1*dir;
    return 0;
  });
}

function renderAdminScoresTable(rows){
  const box=$("scoresList");
  if(!box) return;
  if(!rows.length){
    box.innerHTML="<p style='color:var(--muted)'>Tidak ada data yang cocok dengan filter.</p>";
    return;
  }
  const sorted = sortAdminScores(rows);
  const arrow = (k)=> _scoreSortKey===k ? `<span class="sort-arrow">${_scoreSortDir===1?"▲":"▼"}</span>` : "";
  box.innerHTML=`<div style="overflow-x:auto"><table class="admin-table admin-scores-table">
    <thead><tr>
      <th data-sort="name" style="cursor:pointer;user-select:none;white-space:nowrap">Nama${arrow("name")}</th>
      <th data-sort="sessionId" style="cursor:pointer;user-select:none;white-space:nowrap">Sesi${arrow("sessionId")}</th>
      <th data-sort="score" style="cursor:pointer;user-select:none;white-space:nowrap">Skor${arrow("score")}</th>
      <th data-sort="type" style="cursor:pointer;user-select:none;white-space:nowrap">Tipe${arrow("type")}</th>
      <th data-sort="date" style="cursor:pointer;user-select:none;white-space:nowrap">Tanggal${arrow("date")}</th>
    </tr></thead>
    <tbody>`+
    sorted.map(s=>`<tr>
      <td>${escHtml(s.name)}</td>
      <td style="white-space:nowrap">${escHtml(s.sessionId)}</td>
      <td><strong>${s.score}%</strong></td>
      <td>${escHtml(s.type)}</td>
      <td style="white-space:nowrap;font-size:.8rem">${formatScoreDate(s.date)}</td>
    </tr>`).join("")+
    `</tbody></table></div>
    <p style="font-size:.8rem;color:var(--muted);margin-top:8px">${sorted.length} baris · klik judul kolom untuk sort</p>`;

  box.querySelectorAll("th[data-sort]").forEach(th=>{
    th.onclick = ()=>{
      const k = th.dataset.sort;
      if(_scoreSortKey === k) _scoreSortDir *= -1;
      else { _scoreSortKey = k; _scoreSortDir = (k==="date"||k==="score") ? -1 : 1; }
      applyScoreFilter();
    };
  });
}
function applyScoreFilter(){
  const q = ($("scoreSearch")?.value || "").trim().toLowerCase();
  const tipe = ($("scoreFilterType")?.value || "").toLowerCase();
  let list = _adminScoresCache.slice();
  if(tipe) list = list.filter(s => String(s.type||"").toLowerCase() === tipe);
  if(q){
    list = list.filter(s =>
      String(s.name||"").toLowerCase().includes(q) ||
      String(s.sessionId||"").toLowerCase().includes(q) ||
      String(s.type||"").toLowerCase().includes(q) ||
      String(s.score||"").includes(q)
    );
  }
  renderAdminScoresTable(list);
}
async function loadAdminScores(){
  const res=await api("adminGetScores",{adminToken});
  const box=$("scoresList");
  if(!res.ok||!res.scores||!res.scores.length){
    box.innerHTML="<p style='color:var(--muted)'>Belum ada skor di database atau masih kosong.</p>";
    _adminScoresCache = [];
    return;
  }
  // newest first
  _adminScoresCache = res.scores.slice().sort((a,b)=> String(b.date||"").localeCompare(String(a.date||"")));
  renderAdminScoresTable(_adminScoresCache);

  const search = $("scoreSearch");
  const filter = $("scoreFilterType");
  if(search && !search.dataset.bound){
    search.dataset.bound = "1";
    search.oninput = () => applyScoreFilter();
  }
  if(filter && !filter.dataset.bound){
    filter.dataset.bound = "1";
    filter.onchange = () => applyScoreFilter();
  }
}

/* Unlock codes admin */
async function loadAdminUnlockCodes(){
  const res=await api("adminListUnlockCodes",{adminToken});
  const box=$("unlockCodesList");
  if(!box)return;
  if(!res.ok){box.innerHTML="<p style='color:var(--muted)'>Gagal muat kode.</p>";return}
  const codes=res.codes||[];
  if(!codes.length){box.innerHTML="<p style='color:var(--muted)'>Belum ada password unlock. Buat di form bawah.</p>";return}
  box.innerHTML=`<table class="admin-table"><thead><tr><th>Kode</th><th>Catatan</th><th>Digunakan</th><th>Aksi</th></tr></thead><tbody>`+
    codes.map(c=>`<tr><td><code>${c.code}</code></td><td>${c.note||"—"}</td><td>${(c.usedBy||[]).length}</td>
      <td><button class="btn btn-sm btn-danger" data-delcode="${c.code}">Hapus</button></td></tr>`).join("")+`</tbody></table>`;
  box.querySelectorAll("[data-delcode]").forEach(b=>b.onclick=async()=>{
    if(!confirm("Hapus kode ini?"))return;
    const r=await api("adminDeleteUnlockCode",{adminToken,code:b.dataset.delcode});
    if(r.ok){toast("Kode dihapus");loadAdminUnlockCodes()}else toast(r.msg||"Gagal");
  });
}
async function createUnlockCode(){
  const code=$("newUnlockCode").value.trim();
  const note=$("newUnlockNote").value.trim();
  if(code.length<4)return toast("Kode minimal 4 karakter");
  const res=await api("adminCreateUnlockCode",{adminToken,code,note});
  if(!res.ok)return toast(res.msg||"Gagal");
  toast("Kode unlock dibuat ✅");
  $("newUnlockCode").value="";$("newUnlockNote").value="";
  loadAdminUnlockCodes();
}

/* ========== INIT ========== */

/* ========== VISITS & DONATION STATS ========== */
function todayKey(){
  const d=new Date();
  return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
}
function yesterdayKey(){
  const d=new Date(); d.setDate(d.getDate()-1);
  return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
}
function getLocalStats(){
  try{ return JSON.parse(localStorage.getItem("adp_stats")||"{}"); }catch(e){ return {}; }
}
function saveLocalStats(s){ localStorage.setItem("adp_stats", JSON.stringify(s)); }
function trackVisitOncePerDay(){
  const key="adp_visit_"+todayKey();
  if(localStorage.getItem(key)) return; // already counted today on this device
  localStorage.setItem(key,"1");
  const s=getLocalStats();
  s.visits = s.visits || {};
  s.visits[todayKey()] = (s.visits[todayKey()]||0)+1;
  s.totalVisits = (s.totalVisits||0)+1;
  saveLocalStats(s);
  // fire-and-forget ke server (agar admin panel melihat data)
  api("trackVisit",{date:todayKey()}).catch(()=>{});
}

/** Paksa kirim ulang visit hari ini ke server (untuk recovery jika sebelumnya gagal) */
function syncVisitToServer(){
  const key="adp_visit_"+todayKey();
  // jika belum pernah dihitung hari ini di device ini, hitung dulu
  if(!localStorage.getItem(key)){
    trackVisitOncePerDay();
    return;
  }
  // sudah dihitung lokal → pastikan server juga dapat (idempotent di server per-date row)
  api("trackVisit",{date:todayKey()}).catch(()=>{});
}
function trackDonateOpen(){
  const s=getLocalStats();
  s.donateOpens = (s.donateOpens||0)+1;
  saveLocalStats(s);
  api("trackDonateOpen",{date:todayKey()}).catch(()=>{});
}
function openDonateModal(){
  const m=$("donateModal"); if(!m) return;
  m.classList.remove("hidden");
  m.style.display = "flex";
  // kunci scroll body saat modal terbuka
  document.body.style.overflow = "hidden";
  trackDonateOpen();
}
function closeDonateModal(){
  const m=$("donateModal"); if(!m) return;
  m.classList.add("hidden");
  m.style.display = "";
  document.body.style.overflow = "";
}
async function loadAdminStats(){
  // pastikan visit hari ini ikut terkirim ke database sebelum baca
  syncVisitToServer();
  const res=await api("adminGetStats",{adminToken});
  const local=getLocalStats();
  let today=0, yest=0, total=0, donate=0;
  const localToday = (local.visits||{})[todayKey()]||0;
  const localYest = (local.visits||{})[yesterdayKey()]||0;
  const localTotal = local.totalVisits||0;
  const localDonate = local.donateOpens||0;
  if(res && res.ok){
    // ambil nilai terbesar antara server & lokal (agar tidak "hilang" jika sync tertunda)
    today = Math.max(Number(res.today)||0, localToday);
    yest = Math.max(Number(res.yesterday)||0, localYest);
    total = Math.max(Number(res.total)||0, localTotal);
    donate = Math.max(Number(res.donateOpens)||0, localDonate);
  } else {
    today = localToday; yest = localYest; total = localTotal; donate = localDonate;
  }
  if($("statToday")) $("statToday").textContent = today;
  if($("statYesterday")) $("statYesterday").textContent = yest;
  if($("statTotal")) $("statTotal").textContent = total;
  if($("statDonate")) $("statDonate").textContent = donate;
}


async function init(){
  initTTS();
  loadTtsSettings(); // volume & rate preferensi user
  try{
    const res=await fetch("data/curriculum.json");
    curriculum=await res.json();
  }catch(e){console.error(e);toast("Gagal muat kurikulum")}

  // Hitung kunjungan (sekali per hari per perangkat) → simpan ke database
  trackVisitOncePerDay();

  // restore session
  try{
    const saved=JSON.parse(localStorage.getItem("adp_user")||"null");
    if(saved && saved.name){currentUser=saved;loadLocalProgress();enterApp()}
    else page("auth");
  }catch(e){ page("auth"); }

  // events
  $("authBtn").onclick=()=>doAuth($("authMode").value==="register");
  $("authToggle").onclick=e=>{
    e.preventDefault();
    const mode=$("authMode");
    if(mode.value==="login"){mode.value="register";$("authTitle").textContent="Daftar";$("authBtn").textContent="Daftar";$("authToggle").textContent="Sudah punya akun? Masuk";if($("fullNameGroup"))$("fullNameGroup").classList.remove("hidden")}
    else{mode.value="login";$("authTitle").textContent="Masuk";$("authBtn").textContent="Masuk";$("authToggle").textContent="Belum punya akun? Daftar";if($("fullNameGroup"))$("fullNameGroup").classList.add("hidden")}
  };
  $("linkAdminLogin").onclick=e=>{e.preventDefault();page("adminAuth")};
  $("backFromAdminAuth").onclick=e=>{e.preventDefault();page("auth")};
  $("adminLoginBtn").onclick=doAdminLogin;
  
  $("btnAdminLogout").onclick=()=>{adminToken=null;page("auth")};
  // Donate UI
  const openD = ()=>openDonateModal();
  if($("btnOpenDonate")) $("btnOpenDonate").onclick=openD;
  if($("fabDonate")) $("fabDonate").onclick=openD;
  if($("btnCloseDonate")) $("btnCloseDonate").onclick=closeDonateModal;
  if($("btnCloseDonate2")) $("btnCloseDonate2").onclick=closeDonateModal;
  const dm=$("donateModal");
  if(dm) dm.addEventListener("click",e=>{ if(e.target===dm) closeDonateModal(); });
  document.querySelectorAll(".btn-copy").forEach(b=>{
    b.onclick=async()=>{
      const v=b.dataset.copy||"";
      try{ await navigator.clipboard.writeText(v); toast("Disalin: "+v); }
      catch(_){ toast("Salin manual: "+v); }
    };
  });
  if($("btnRefreshStats")) $("btnRefreshStats").onclick=()=>loadAdminStats();

  // TTS settings UI
  if($("btnTtsSettings")) $("btnTtsSettings").onclick=openTtsSettings;
  if($("btnCloseTtsSettings")) $("btnCloseTtsSettings").onclick=closeTtsSettings;
  if($("btnCloseTtsSettings2")) $("btnCloseTtsSettings2").onclick=closeTtsSettings;
  const ttsModal=$("ttsSettingsModal");
  if(ttsModal) ttsModal.addEventListener("click",e=>{ if(e.target===ttsModal) closeTtsSettings(); });
  const volSlider=$("ttsVolSlider"), rateSlider=$("ttsRateSlider");
  if(volSlider){
    volSlider.oninput=()=>{
      ttsUserVol = Number(volSlider.value)/100;
      if($("ttsVolLabel")) $("ttsVolLabel").textContent = volSlider.value+"%";
      saveTtsSettings();
    };
  }
  if(rateSlider){
    rateSlider.oninput=()=>{
      ttsUserRate = Number(rateSlider.value)/100;
      if($("ttsRateLabel")) $("ttsRateLabel").textContent = ttsUserRate.toFixed(2)+"x";
      saveTtsSettings();
    };
  }
  const repSlider=$("ttsRepeatSlider");
  if(repSlider){
    repSlider.oninput=()=>{
      ttsUserRepeat = Math.min(3, Math.max(1, Number(repSlider.value)||1));
      if($("ttsRepeatLabel")) $("ttsRepeatLabel").textContent = ttsUserRepeat + "×";
      saveTtsSettings();
    };
  }
  if($("btnTestTts")) $("btnTestTts").onclick=()=> speak("Guten Tag! Ich heiße Tomas. Wie geht es dir?", true);

  if($("btnSprechenBack")) $("btnSprechenBack").onclick=()=>{ stopRecordingOnly(); clearMockTimer(); page("home"); renderMocks(); };
  if($("btnSprechenNext")) $("btnSprechenNext").onclick=()=>{
    sprechenPos++;
    if(sprechenData && sprechenPos < (sprechenData.parts||[]).length) renderSprechenPart();
    else finishSprechen();
  };


  $("btnCreateUser").onclick=createUser;
  $("btnCreateUnlock").onclick=createUnlockCode;
  $("btnBackLevel").onclick=()=>{ stopKaraoke(); page("home"); };
  $("btnBackSession").onclick=()=>{ stopKaraoke(); const lv=curriculum.levels.find(l=>l.sessions.some(s=>s.id===currentSession?.id));if(lv)openLevel(lv.id);else page("home")};

  // Sequential bilingual karaoke play/pause
  if($("btnPlayLesson")) $("btnPlayLesson").onclick = ()=> playLessonPage();
  if($("btnPauseLesson")) $("btnPauseLesson").onclick = ()=> { pauseKaraoke(); toast("TTS di-pause / stop"); };
  if($("btnPlayCompleteModule")) $("btnPlayCompleteModule").onclick = ()=> playCompleteModule();
  if($("btnPauseCompleteModule")) $("btnPauseCompleteModule").onclick = ()=> { pauseKaraoke(); toast("TTS di-pause / stop"); };
  $("btnNextQ").onclick=nextQuestion;
  $("btnFinishQ").onclick=finishQuiz;
  $("btnLogout").onclick=logout;
  $("btnShare").onclick=()=>{
    const text=encodeURIComponent(CONFIG.SHARE_TEXT);
    window.open("https://wa.me/?text="+text,"_blank");
  };
  $("btnSaveProfile").onclick=saveProfile;

  // tabs admin
  $$(".tab").forEach(t=>t.onclick=()=>{
    $$(".tab").forEach(x=>x.classList.remove("active"));
    t.classList.add("active");
    ["users","scores","add","unlock","stats"].forEach(id=>{
      const el=$("admin"+id.charAt(0).toUpperCase()+id.slice(1));
      if(el)el.classList.toggle("hidden",t.dataset.tab!==id);
    });
    if(t.dataset.tab==="scores")loadAdminScores();
    if(t.dataset.tab==="unlock")loadAdminUnlockCodes();
    if(t.dataset.tab==="stats")loadAdminStats();
  });

  // password visibility toggles
  // Pronunciation modal
  if($("btnPronStart")) $("btnPronStart").onclick = ()=> startPronounceRecording();
  if($("btnPronStop")) $("btnPronStop").onclick = ()=>{ try{ if(pronRec) pronRec.stop(); }catch(_){ finishPronounceRecording(); } };
  if($("btnPronRetry")) $("btnPronRetry").onclick = ()=> openPronouncePractice(pronTargetText);
  if($("btnPronClose")) $("btnPronClose").onclick = ()=> closePronounceModal();
  if($("pronounceModal")) $("pronounceModal").addEventListener("click", e=>{ if(e.target.id==="pronounceModal") closePronounceModal(); });

  initPasswordToggles();

  // draggable traktir kopi button
  initDraggableFab();

  // Nama chip: tap = toggle singkat ↔ lengkap
  const chip = $("userChip");
  if(chip){
    chip.onclick = ()=>{
      if(!currentUser) return;
      updateUserChip(!nameExpanded);
    };
  }

  // Focus mode (sembunyikan header + bottom nav) — mobile only
  initFocusMode();

  // bottom nav
  $$(".nav-item").forEach(n=>n.onclick=()=>{
    const p=n.dataset.page;
    if(p==="progress"){renderProgress();page("progress")}
    else if(p==="profile"){renderProfile();page("profile")}
    else if(p==="about")page("about")
    else if(p==="pronounce"){renderPronounceChallenges();page("pronounce")}
    else if(p==="home"){renderLevels();renderMocks();refreshHomeExtras();page("home")}
  });
}

/* ========== FOCUS MODE (mobile: hide header + bottom nav) ========== */
function initFocusMode(){
  // Tombol kecil mengambang untuk toggle (selalu bisa diakses)
  if(!$("btnFocusMode")){
    const b = document.createElement("button");
    b.id = "btnFocusMode";
    b.type = "button";
    b.className = "btn-focus-mode";
    b.title = "Mode fokus (sembunyikan bar)";
    b.setAttribute("aria-label","Mode fokus");
    b.textContent = "⛶";
    b.onclick = ()=> toggleFocusMode();
    document.body.appendChild(b);
  }
  // Swipe 2 jari dari tepi atas ke bawah atau bawah ke atas (mobile)
  let touches = [];
  let startY = null;
  document.addEventListener("touchstart", e=>{
    if(e.touches.length===2){
      touches = [...e.touches];
      startY = (e.touches[0].clientY + e.touches[1].clientY)/2;
    }
  }, {passive:true});
  document.addEventListener("touchend", e=>{
    if(startY==null || touches.length<2) { startY=null; return; }
    // hanya di mobile viewport
    if(window.innerWidth > 768){ startY=null; return; }
    const t = e.changedTouches[0];
    if(!t){ startY=null; return; }
    // approximate end with remaining or changed
    const endY = t.clientY;
    const dy = endY - startY;
    // swipe cukup panjang
    if(Math.abs(dy) > 80){
      toggleFocusMode(dy > 0); // swipe down → focus on, up → could toggle
    }
    startY = null;
    touches = [];
  }, {passive:true});
}
function toggleFocusMode(force){
  const on = typeof force === "boolean" ? force : !document.body.classList.contains("focus-mode");
  document.body.classList.toggle("focus-mode", on);
  const b = $("btnFocusMode");
  if(b){
    b.textContent = on ? "☰" : "⛶";
    b.title = on ? "Tampilkan bar" : "Mode fokus (sembunyikan bar)";
  }
  try{ localStorage.setItem("adp_focus_mode", on ? "1":"0"); }catch(_){}
}

/* ========== DRAGGABLE FAB (Traktir Kopi) ========== */
function initDraggableFab(){
  const fab = $("fabDonate");
  if(!fab || fab.dataset.dragReady) return;
  fab.dataset.dragReady = "1";

  // restore saved position
  try{
    const saved = JSON.parse(localStorage.getItem("adp_fab_pos")||"null");
    if(saved && typeof saved.x==="number" && typeof saved.y==="number"){
      fab.style.left = saved.x + "px";
      fab.style.top  = saved.y + "px";
      fab.style.right = "auto";
      fab.style.bottom = "auto";
    }
  }catch(_){}

  let dragging = false, moved = false, startX=0, startY=0, origX=0, origY=0;
  let pointerId = null;

  const getPoint = (e)=>{
    if(e.touches && e.touches[0]) return {x:e.touches[0].clientX, y:e.touches[0].clientY};
    if(e.changedTouches && e.changedTouches[0]) return {x:e.changedTouches[0].clientX, y:e.changedTouches[0].clientY};
    return {x:e.clientX, y:e.clientY};
  };

  const onStart = (e)=>{
    const p = getPoint(e);
    dragging = true; moved = false;
    startX = p.x; startY = p.y;
    const rect = fab.getBoundingClientRect();
    origX = rect.left; origY = rect.top;
    fab.classList.add("dragging");
    fab.style.transition = "none";
    // Jangan preventDefault di start — biar tap masih bisa jadi click di beberapa browser.
    // Scroll dicegah hanya saat benar-benar drag (onMove).
  };

  const onMove = (e)=>{
    if(!dragging) return;
    const p = getPoint(e);
    const dx = p.x - startX, dy = p.y - startY;
    if(Math.abs(dx)>8 || Math.abs(dy)>8) moved = true;
    if(!moved) return;
    let nx = origX + dx, ny = origY + dy;
    const maxX = window.innerWidth - fab.offsetWidth;
    const maxY = window.innerHeight - fab.offsetHeight;
    nx = Math.max(0, Math.min(maxX, nx));
    ny = Math.max(0, Math.min(maxY, ny));
    fab.style.left = nx + "px";
    fab.style.top  = ny + "px";
    fab.style.right = "auto";
    fab.style.bottom = "auto";
    if(e.cancelable) e.preventDefault();
  };

  const onEnd = (e)=>{
    if(!dragging) return;
    dragging = false;
    fab.classList.remove("dragging");
    fab.style.transition = "";
    const rect = fab.getBoundingClientRect();
    try{ localStorage.setItem("adp_fab_pos", JSON.stringify({x:rect.left, y:rect.top})); }catch(_){}

    // Tap murni (tidak digeser) → buka modal di sini (andalkan, jangan menunggu click)
    if(!moved){
      // cegah double-open dari event click susulan
      fab.dataset.suppressClick = "1";
      setTimeout(()=>{ delete fab.dataset.suppressClick; }, 400);
      openDonateModal();
    }
  };

  fab.addEventListener("mousedown", onStart);
  fab.addEventListener("touchstart", onStart, {passive:true});
  window.addEventListener("mousemove", onMove, {passive:false});
  window.addEventListener("touchmove", onMove, {passive:false});
  window.addEventListener("mouseup", onEnd);
  window.addEventListener("touchend", onEnd);

  fab.addEventListener("click", (e)=>{
    if(fab.dataset.suppressClick){ e.preventDefault(); e.stopPropagation(); return; }
    // fallback desktop jika onEnd tidak terpanggil
    openDonateModal();
  });
}

function initPasswordToggles(){
  document.querySelectorAll('input[type="password"]').forEach(input=>{
    if(input.dataset.toggleReady) return;
    input.dataset.toggleReady = "1";
    const wrap = document.createElement("div");
    wrap.className = "password-wrap";
    wrap.style.cssText = "position:relative;display:flex;align-items:center;";
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    input.style.paddingRight = "42px";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pwd-toggle";
    btn.innerHTML = "👁️";
    btn.title = "Tampilkan/sembunyikan password";
    btn.style.cssText = "position:absolute;right:10px;background:none;border:none;cursor:pointer;font-size:1.1rem;padding:4px;color:var(--muted);line-height:1;";
    btn.onclick = (e)=>{
      e.preventDefault();
      const isText = input.type === "text";
      input.type = isText ? "password" : "text";
      btn.innerHTML = isText ? "👁️" : "🙈";
    };
    wrap.appendChild(btn);
  });
}

document.addEventListener("DOMContentLoaded",init);
})();


/* ========== BAHAN RECOMMENDED + PDF DRIVE ========== */
async function renderRecommended(){
  const box = document.getElementById("recommendedBox");
  if(!box) return;
  try{
    const res = await fetch("data/recommended-links.json");
    if(!res.ok) throw 0;
    const data = await res.json();
    let html = `<div class="card"><h3>📚 Bahan Belajar dan Tes Recommended</h3>
      <p class="muted-sm">Sumber resmi Goethe, DW, dan platform latihan berkualitas.</p>
      <h4 style="margin:12px 0 6px">Umum</h4>`;
    data.general.forEach(g=>{
      html += `<a class="btn btn-outline btn-sm" style="margin:4px 6px 4px 0;display:inline-block" href="${g.url}" target="_blank" rel="noopener">${g.name}</a>`;
    });
    ["A1","A2","B1","B2"].forEach(lv=>{
      html += `<h4 style="margin:16px 0 6px">${lv}</h4>`;
      (data.levels[lv]||[]).forEach(item=>{
        html += `<a class="btn btn-primary btn-sm" style="margin:4px 6px 4px 0;display:inline-block" href="${item.url}" target="_blank" rel="noopener">${item.skill}</a>`;
      });
    });
    html += `</div>`;
    box.innerHTML = html;
  }catch(e){
    box.innerHTML = `<div class="card"><p style="color:var(--muted)">Gagal memuat daftar recommended.</p></div>`;
  }
}

async function renderPdfList(){
  const box = document.getElementById("pdfBox");
  if(!box) return;
  try{
    const res = await fetch("data/pdf-list.json");
    if(!res.ok) throw 0;
    const data = await res.json();
    let html = `<div class="card"><h3>📄 Materi PDF Rujukan</h3>
      <p class="muted-sm">${data.note||"Klik untuk buka full screen"}</p>`;
    data.files.forEach(f=>{
      html += `<button class="btn btn-outline btn-sm btn-open-pdf" data-url="${f.url}" data-name="${f.name}" style="margin:4px 6px 4px 0">${f.level||""} · ${f.name}</button>`;
    });
    html += `</div>`;
    box.innerHTML = html;
    box.querySelectorAll(".btn-open-pdf").forEach(btn=>{
      btn.onclick = ()=> openPdfFullscreen(btn.dataset.url, btn.dataset.name);
    });
  }catch(e){
    box.innerHTML = `<div class="card"><p class="muted-sm">Belum ada daftar PDF.</p></div>`;
  }
}

function openPdfFullscreen(url, name){
  let embed = url;
  if(url.includes("drive.google.com/file/d/")){
    const m = url.match(/\/d\/([^\/]+)/);
    if(m) embed = "https://drive.google.com/file/d/" + m[1] + "/preview";
  }
  const modal = document.getElementById("pdfViewerModal");
  const frame = document.getElementById("pdfViewerFrame");
  const title = document.getElementById("pdfViewerTitle");
  if(!modal || !frame) return;
  title.textContent = name || "PDF";
  frame.src = embed;
  modal.classList.remove("hidden");
  modal.style.display = "flex";
  document.body.style.overflow = "hidden";
  // pastikan tombol close selalu aktif
  const btn = document.getElementById("btnClosePdf");
  if(btn) btn.onclick = closePdfViewer;
}

function closePdfViewer(){
  const modal = document.getElementById("pdfViewerModal");
  const frame = document.getElementById("pdfViewerFrame");
  if(modal){
    modal.classList.add("hidden");
    modal.style.display = "none";
  }
  if(frame) frame.src = "about:blank";
  document.body.style.overflow = "";
}

function refreshHomeExtras(){
  renderRecommended();
  renderPdfList();
}

// Tutup dengan tombol X atau tekan Escape
document.addEventListener("click", function(e){
  if(e.target && (e.target.id === "btnClosePdf" || e.target.closest("#btnClosePdf"))){
    e.preventDefault();
    closePdfViewer();
  }
});
document.addEventListener("keydown", function(e){
  if(e.key === "Escape") closePdfViewer();
});

// Auto-call when home is shown
const _origPage = window.page;
if(typeof page === "function"){
  window.page = function(p){
    _origPage(p);
    if(p === "home") setTimeout(refreshHomeExtras, 50);
  };
}
