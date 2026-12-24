

/* =========================================================
   CẤU HÌNH
========================================================= */

const TARGET_W = 900;

const TARGET_H = 1600;


/*
  TABLE TRỰC TIẾP SUPABASE
*/

const TABLE_CUSTOMER =
  'nv_checkin_khach_hang';

// Check-in giao hàng được lưu trực tiếp bằng RPC Supabase.
const DELIVERY_CHECKIN_RPC = 'save_delivery_checkin_direct';


/*
  Mỗi lần mở trang mặc định 50m.
*/

let NEAR_RADIUS_M =
  50;


/*
  CACHE TRONG RAM CỦA TRANG.
*/

let CUSTOMER_POINTS =
  [];


const SESSION_IMG_KEY =
  'CHECKIN_IMAGE_PAYLOAD';



/* =========================================================
   DOM HELPER
========================================================= */

const $ =
  id =>
    document.getElementById(id);


const video =
  $('video');

const canvas =
  $('canvas');

const btnStart =
  $('btnStart');

const btnShot =
  $('btnShot');

const btnTorch =
  $('btnTorch');

const btnSound =
  $('btnSound');

const btnZoomIn =
  $('btnZoomIn');

const btnZoomOut =
  $('btnZoomOut');

const btnMenu =
  $('btnMenu');

const toastEl =
  $('toast');

const tagInfo =
  $('tagInfo');

const stage =
  $('stage');

const nearbyWrap =
  $('nearbyWrap');

const nearbyList =
  $('nearbyList');

const nearbyStatus =
  $('nearbyStatus');

const nearbyGPS =
  $('nearbyGPS');

const btnCloseNearby =
  $('btnCloseNearby');

const btnScanAgain =
  $('btnScanAgain');

const btnContinueNoCustomer =
  $('btnContinueNoCustomer');

const btnSendImageWithGPS =
  $('btnSendImageWithGPS');


if(video){

  video.style.objectFit =
    'cover';

  video.setAttribute(
    'playsinline',
    ''
  );

  video.muted =
    true;
}



/* =========================================================
   STORAGE
========================================================= */

const lsGet =
  key => {

    try{

      return JSON.parse(
        localStorage.getItem(key) ||
        'null'
      );

    }catch{

      return null;
    }

  };



/* =========================================================
   STRING
========================================================= */

function cleanString(value){

  if(
    value === null ||
    value === undefined
  ){

    return '';
  }


  if(
    typeof value === 'string' ||
    typeof value === 'number'
  ){

    return String(value).trim();
  }


  return '';
}



function escapeHtml(value){

  return String(value ?? '')

    .replace(/&/g,'&amp;')

    .replace(/</g,'&lt;')

    .replace(/>/g,'&gt;')

    .replace(/"/g,'&quot;')

    .replace(/'/g,'&#039;');
}



/* =========================================================
   PARAMS
========================================================= */

const qp =
  new URLSearchParams(
    location.search
  );


const MA_KH =
  qp.get('ma_kh') ||
  '';


const MA_HD =
  qp.get('ma_hd') ||
  '';



/* =========================================================
   LOGIN
========================================================= */

function getLoggedNV(){

  const nv =
    lsGet('nv');


  if(
    nv &&
    nv.ma_nv
  ){

    return nv;
  }


  try{

    const ctx =
      JSON.parse(
        sessionStorage.getItem(
          'nv_ctx'
        ) ||
        'null'
      );


    if(
      ctx &&
      ctx.ma_nv
    ){

      return ctx;
    }

  }catch{}


  return null;
}


const LOGGED_NV =
  getLoggedNV();


const MA_NV =
  (
    qp.get('ma_nv') ||
    LOGGED_NV?.ma_nv ||
    ''
  ).trim();


const TEN_NV =
  (
    qp.get('ten_nv') ||
    LOGGED_NV?.ten_nv ||
    ''
  ).trim();


if(!MA_NV){

  try{

    alert(
      'Thiếu mã nhân viên. Vui lòng vào từ Trang chính.'
    );

  }catch{}


  location.replace(
    './main.html'
  );


  throw new Error(
    'Missing ma_nv'
  );
}


if(
  !LOGGED_NV ||
  !LOGGED_NV.ma_nv ||
  LOGGED_NV.hoat_dong === false
){

  try{

    alert(
      'Bạn chưa đăng nhập.'
    );

  }catch{}


  location.replace(
    './login.html'
  );


  throw new Error(
    'Not logged in'
  );
}


if(
  String(
    LOGGED_NV.ma_nv
  ) !==
  String(MA_NV)
){

  try{

    alert(
      'Mã nhân viên không khớp tài khoản đăng nhập.'
    );

  }catch{}


  location.replace(
    './main.html'
  );


  throw new Error(
    'ma_nv mismatch'
  );
}



/* =========================================================
   TOAST
========================================================= */

function toast(
  text,
  type='info',
  ms=2400
){

  if(!toastEl){
    return;
  }


  toastEl.textContent =
    text;


  if(type === 'err'){

    toastEl.style.background =
      '#fee2e2';

    toastEl.style.color =
      '#991b1b';

    toastEl.style.borderColor =
      '#ef4444';

  }

  else if(type === 'ok'){

    toastEl.style.background =
      '#dcfce7';

    toastEl.style.color =
      '#166534';

    toastEl.style.borderColor =
      '#22c55e';

  }

  else{

    toastEl.style.background =
      '#e0f2fe';

    toastEl.style.color =
      '#075985';

    toastEl.style.borderColor =
      '#38bdf8';
  }


  toastEl.style.opacity =
    '1';


  toastEl.style.transform =
    'translate(-50%,10px)';


  clearTimeout(
    toast._t
  );


  toast._t =
    setTimeout(
      () => {

        toastEl.style.opacity =
          '0';


        toastEl.style.transform =
          'translate(-50%,-120%)';

      },
      ms
    );

}



/* =========================================================
   BÁN KÍNH CỐ ĐỊNH 50M
========================================================= */

NEAR_RADIUS_M = 50;

if(tagInfo){

  tagInfo.textContent =
    [

      MA_NV &&
        `NV:${MA_NV}`,

      MA_KH &&
        `KH:${MA_KH}`,

      MA_HD &&
        `HD:${MA_HD}`,

      '📍50m'

    ]
    .filter(Boolean)
    .join(' · ');
}


/* =========================================================
   ĐỌC CONFIG SUPABASE
========================================================= */

function findConfigString(
  value,
  possibleKeys=[]
){

  const direct =
    cleanString(value);


  if(direct){

    return direct;
  }


  if(
    value &&
    typeof value ===
      'object'
  ){

    for(
      const key
      of possibleKeys
    ){

      const found =
        cleanString(
          value[key]
        );


      if(found){

        return found;
      }

    }


    /*
      Thử sâu thêm 1 cấp.
    */

    for(
      const child
      of Object.values(value)
    ){

      if(
        child &&
        typeof child ===
          'object'
      ){

        for(
          const key
          of possibleKeys
        ){

          const found =
            cleanString(
              child[key]
            );


          if(found){

            return found;
          }

        }

      }

    }

  }


  return '';
}



async function resolveSupabaseConfig(){

  let url =
    '';

  let key =
    '';


  /*
    CHỜ CONFIG
  */

  try{

    if(
      window.configReady &&
      typeof window.configReady.then ===
        'function'
    ){

      await window.configReady;
    }

  }catch{}



  /*
    1. getConfig()
  */

  try{

    if(
      typeof window.getConfig ===
        'function'
    ){

      url =
        findConfigString(

          window.getConfig(
            'url'
          ),

          [
            'url',
            'value',
            'SUPABASE_URL',
            'supabaseUrl',
            'supabase_url'
          ]

        );


      key =
        findConfigString(

          window.getConfig(
            'anon'
          ),

          [
            'anon',
            'key',
            'value',
            'SUPABASE_ANON',
            'SUPABASE_ANON_KEY',
            'supabaseAnon',
            'supabaseKey',
            'supabase_anon_key'
          ]

        );

    }

  }catch(error){

    console.warn(
      '[CHECKIN] getConfig lỗi:',
      error
    );
  }



  /*
    2. Các object config
  */

  const configObjects =
    [
      window.COD_CONFIG,
      window.CONFIG,
      window.APP_CONFIG
    ];


  for(
    const cfg
    of configObjects
  ){

    if(
      !cfg ||
      typeof cfg !==
        'object'
    ){

      continue;
    }


    if(!url){

      url =
        findConfigString(

          cfg,

          [
            'url',
            'SUPABASE_URL',
            'supabaseUrl',
            'supabase_url'
          ]

        );

    }


    if(!key){

      key =
        findConfigString(

          cfg,

          [
            'anon',
            'key',
            'SUPABASE_ANON',
            'SUPABASE_ANON_KEY',
            'supabaseAnon',
            'supabaseKey',
            'supabase_anon_key'
          ]

        );

    }

  }



  /*
    3. Nếu trang đang mở trong iframe,
       thử đọc config trang cha.
  */

  if(
    (!url || !key) &&
    window.parent &&
    window.parent !== window
  ){

    try{

      if(
        typeof window.parent.getConfig ===
          'function'
      ){

        if(!url){

          url =
            findConfigString(

              window.parent.getConfig(
                'url'
              ),

              [
                'url',
                'value',
                'SUPABASE_URL',
                'supabaseUrl'
              ]

            );

        }


        if(!key){

          key =
            findConfigString(

              window.parent.getConfig(
                'anon'
              ),

              [
                'anon',
                'key',
                'value',
                'SUPABASE_ANON',
                'SUPABASE_ANON_KEY'
              ]

            );

        }

      }

    }catch(error){

      console.warn(
        '[CHECKIN] Parent config lỗi:',
        error
      );
    }

  }



  /*
    4. /api/getConfig
  */

  if(
    !url ||
    !key
  ){

    try{

      let internalKey =
        '';


      if(
        typeof window.getInternalKey ===
          'function'
      ){

        internalKey =
          cleanString(
            window.getInternalKey()
          );
      }


      if(
        !internalKey &&
        window.parent &&
        window.parent !== window
      ){

        try{

          if(
            typeof window.parent.getInternalKey ===
              'function'
          ){

            internalKey =
              cleanString(
                window.parent.getInternalKey()
              );
          }

        }catch{}

      }


      const headers = {

        Accept:
          'application/json'

      };


      if(internalKey){

        headers[
          'x-internal-key'
        ] =
          internalKey;
      }


      const response =
        await fetch(

          '/api/getConfig',

          {
            method:'GET',
            headers,
            cache:'no-store'
          }

        );


      if(response.ok){

        const config =
          await response.json();


        if(!url){

          url =
            findConfigString(

              config,

              [
                'url',
                'SUPABASE_URL',
                'supabaseUrl',
                'supabase_url'
              ]

            );

        }


        if(!key){

          key =
            findConfigString(

              config,

              [
                'anon',
                'key',
                'SUPABASE_ANON',
                'SUPABASE_ANON_KEY',
                'supabaseAnon',
                'supabaseKey'
              ]

            );

        }

      }

    }catch(error){

      console.warn(
        '[CHECKIN] /api/getConfig lỗi:',
        error
      );
    }

  }



  url =
    cleanString(url)
      .replace(
        /\/+$/,
        ''
      );


  key =
    cleanString(key);


  if(
    !url ||
    !/^https?:\/\/.+/i.test(url)
  ){

    throw new Error(
      'Không lấy được URL Supabase hợp lệ'
    );
  }


  if(!key){

    throw new Error(
      'Không lấy được Supabase anon key'
    );
  }


  console.log(
    '[CHECKIN] Supabase OK:',
    url
  );


  return {
    url,
    key
  };
}



/* =========================================================
   CHUYỂN GPS TEXT → NUMBER
========================================================= */

function parseGPSNumber(value){

  if(
    value === null ||
    value === undefined
  ){

    return NaN;
  }


  let text =
    String(value)
      .trim();


  if(!text){

    return NaN;
  }


  /*
    Hỗ trợ:
    20.82608
    20,82608
  */

  if(
    !text.includes('.') &&
    text.includes(',')
  ){

    text =
      text.replace(
        ',',
        '.'
      );
  }


  return Number(text);
}



/* =========================================================
   ĐỌC TOÀN BỘ TABLE

   DÙNG PHÂN TRANG 1000 DÒNG
   ĐỂ KHÔNG BỊ THIẾU KHÁCH.
========================================================= */

async function loadCustomerPoints(
  force=false
){

  if(
    CUSTOMER_POINTS.length &&
    !force
  ){

    return CUSTOMER_POINTS;
  }


  const {
    url,
    key
  } =
    await resolveSupabaseConfig();


  const PAGE_SIZE =
    1000;


  let offset =
    0;


  let allRows =
    [];


  while(true){

    const query =
      new URLSearchParams();


    /*
      SELECT * để nếu dia_chi chưa có
      hoặc table có thêm cột thì không bị lỗi.
    */

    query.set(
      'select',
      '*'
    );


    query.set(
      'limit',
      String(
        PAGE_SIZE
      )
    );


    query.set(
      'offset',
      String(
        offset
      )
    );


    const response =
      await fetch(

        `${url}/rest/v1/${TABLE_CUSTOMER}?${query.toString()}`,

        {
          method:'GET',

          headers:{

            apikey:
              key,

            Authorization:
              `Bearer ${key}`,

            Accept:
              'application/json'

          },

          cache:
            'no-store'
        }

      );


    if(
      !response.ok
    ){

      const errorText =
        await response.text();


      throw new Error(

        `Không đọc được ${TABLE_CUSTOMER}: HTTP ${response.status} ${errorText}`

      );
    }


    const rows =
      await response.json();


    if(
      !Array.isArray(rows)
    ){

      break;
    }


    allRows.push(
      ...rows
    );


    console.log(
      '[CHECKIN] Đã tải:',
      allRows.length
    );


    if(
      rows.length <
      PAGE_SIZE
    ){

      break;
    }


    offset +=
      PAGE_SIZE;


    /*
      Giới hạn an toàn.
    */

    if(
      offset >=
      50000
    ){

      break;
    }

  }


  console.log(
    '[CHECKIN] Tổng dòng table:',
    allRows.length
  );


  CUSTOMER_POINTS =
    allRows

      .map(
        row => {

          const lat =
            parseGPSNumber(
              row.lat
            );


          const lng =
            parseGPSNumber(
              row.lng
            );


          return {

            ...row,

            ma_kh:
              cleanString(
                row.ma_kh
              ),

            ma_nv:
              cleanString(
                row.ma_nv
              ),

            ten_kh:
              cleanString(
                row.ten_kh
              ),

            dia_chi:
              cleanString(
                row.dia_chi
              ),

            dien_thoai:
              cleanString(
                row.dien_thoai
              ),

            lat,

            lng

          };

        }
      )

      .filter(
        row => {

          return (

            Number.isFinite(
              row.lat
            )

            &&

            Number.isFinite(
              row.lng
            )

            &&

            row.lat >= -90

            &&

            row.lat <= 90

            &&

            row.lng >= -180

            &&

            row.lng <= 180

          );

        }
      );


  console.log(
    '[CHECKIN] GPS hợp lệ:',
    CUSTOMER_POINTS.length
  );


  return CUSTOMER_POINTS;
}



/* =========================================================
   KHOẢNG CÁCH HAVERSINE
========================================================= */

function distanceMeters(
  a,
  b
){

  const toRad =
    degree =>
      degree *
      Math.PI /
      180;


  const R =
    6371000;


  const dLat =
    toRad(
      b.lat -
      a.lat
    );


  const dLng =
    toRad(
      b.lng -
      a.lng
    );


  const s1 =
    Math.sin(
      dLat / 2
    );


  const s2 =
    Math.sin(
      dLng / 2
    );


  const aa =

    s1*s1

    +

    Math.cos(
      toRad(
        a.lat
      )
    )

    *

    Math.cos(
      toRad(
        b.lat
      )
    )

    *

    s2*s2;


  return (

    2 *

    R *

    Math.atan2(

      Math.sqrt(aa),

      Math.sqrt(
        1-aa
      )

    )

  );
}



/* =========================================================
   TÍNH TẤT CẢ KHÁCH + KHOẢNG CÁCH
========================================================= */

function getAllCustomersWithDistance(
  lat,
  lng,
  points
){

  const result =
    [];


  for(
    const customer
    of points
  ){

    const distance =
      distanceMeters(

        {
          lat:
            Number(lat),

          lng:
            Number(lng)
        },

        {
          lat:
            customer.lat,

          lng:
            customer.lng
        }

      );


    if(
      !Number.isFinite(
        distance
      )
    ){

      continue;
    }


    result.push({

      ...customer,

      distance,

      dist:
        Math.round(
          distance
        )

    });

  }


  result.sort(
    (a,b) =>
      a.distance -
      b.distance
  );


  return result;
}



/* =========================================================
   NEARBY
========================================================= */

function findNearbyAll(
  lat,
  lng,
  points,
  radiusM
){

  return getAllCustomersWithDistance(
    lat,
    lng,
    points
  )
  .filter(
    row =>
      row.distance <=
      radiusM
  );

}



/* =========================================================
   GPS
========================================================= */

function openGeoHelp(){

  const msg =
`⚠️ Bạn đã chặn quyền vị trí.

Cách bật lại:

• Chrome/Edge:
Bấm biểu tượng cạnh thanh địa chỉ
→ Cài đặt trang web
→ Vị trí = Cho phép.

• Điện thoại:
Bật GPS/Vị trí
và cho phép trình duyệt truy cập vị trí.

Sau đó thử lại.`;


  try{

    alert(msg);

  }catch{}

}



function getGPSOnce(
  timeoutMs=15000
){

  return new Promise(
    resolve => {

      if(
        !(
          'geolocation'
          in navigator
        )
      ){

        resolve(null);

        return;
      }


      navigator.geolocation
        .getCurrentPosition(

          position => {

            resolve({

              lat:
                position
                  .coords
                  .latitude,

              lng:
                position
                  .coords
                  .longitude,

              acc:
                position
                  .coords
                  .accuracy

            });

          },


          err => {

            resolve({
              err
            });

          },


          {

            enableHighAccuracy:
              true,

            timeout:
              timeoutMs,

            maximumAge:
              0

          }

        );

    }
  );

}



/* =========================================================
   AUDIO
========================================================= */

let audioCtx =
  null;


let compressor =
  null;


const SHUTTER_GAIN =
  .9;


async function ensureAudioCtx(){

  if(!audioCtx){

    const AC =
      window.AudioContext ||
      window.webkitAudioContext;


    audioCtx =
      new AC();


    compressor =
      audioCtx.createDynamicsCompressor();


    compressor.threshold
      .setValueAtTime(
        -24,
        audioCtx.currentTime
      );


    compressor.knee
      .setValueAtTime(
        30,
        audioCtx.currentTime
      );


    compressor.ratio
      .setValueAtTime(
        12,
        audioCtx.currentTime
      );


    compressor.attack
      .setValueAtTime(
        .002,
        audioCtx.currentTime
      );


    compressor.release
      .setValueAtTime(
        .1,
        audioCtx.currentTime
      );


    compressor.connect(
      audioCtx.destination
    );

  }


  if(
    audioCtx.state ===
    'suspended'
  ){

    await audioCtx.resume();
  }

}



function noiseBurst(
  ctx,
  t0,
  dur=.03
){

  const len =
    Math.floor(
      ctx.sampleRate *
      dur
    );


  const buf =
    ctx.createBuffer(
      1,
      len,
      ctx.sampleRate
    );


  const data =
    buf.getChannelData(0);


  for(
    let i=0;
    i<len;
    i++
  ){

    data[i] =
      (
        Math.random()*2-1
      ) * .6;
  }


  const src =
    ctx.createBufferSource();


  src.buffer =
    buf;


  const gain =
    ctx.createGain();


  gain.gain.setValueAtTime(
    0,
    t0
  );


  gain.gain.linearRampToValueAtTime(
    SHUTTER_GAIN,
    t0+.005
  );


  gain.gain.exponentialRampToValueAtTime(
    .0008,
    t0+dur
  );


  const lp =
    ctx.createBiquadFilter();


  lp.type =
    'lowpass';


  lp.frequency
    .setValueAtTime(
      4500,
      t0
    );


  src.connect(lp);

  lp.connect(gain);

  gain.connect(
    compressor
  );


  src.start(t0);

  src.stop(
    t0 +
    dur +
    .01
  );

}



let soundEnabled =
  (
    localStorage.getItem(
      'soundEnabled'
    ) ?? '1'
  ) === '1';



function renderSoundBtn(){

  if(!btnSound){
    return;
  }


  btnSound.classList.toggle(
    'btn-on',
    soundEnabled
  );


  btnSound.textContent =
    soundEnabled
      ? '🔊'
      : '🔇';

}


renderSoundBtn();



btnSound.onclick =
  () => {

    soundEnabled =
      !soundEnabled;


    localStorage.setItem(
      'soundEnabled',
      soundEnabled
        ? '1'
        : '0'
    );


    renderSoundBtn();


    toast(
      soundEnabled
        ? 'Đã bật tiếng chụp'
        : 'Đã tắt tiếng chụp'
    );

  };



async function playShutter(){

  if(
    !soundEnabled
  ){

    return;
  }


  await ensureAudioCtx();


  const ctx =
    audioCtx;


  const now =
    ctx.currentTime;


  noiseBurst(
    ctx,
    now,
    .035
  );


  if(
    navigator.vibrate
  ){

    navigator.vibrate(
      30
    );
  }

}



/* =========================================================
   CAMERA
========================================================= */

const CSS_DIGITAL_ZOOM_MAX =
  5;


let stream =
  null;


let videoTrack =
  null;


let torchOn =
  false;


let zoomSupported =
  false;


let cssZoomFallback =
  false;


let zoomMin =
  1;


let zoomMax =
  1;


let zoomStep =
  .1;


let zoomVal =
  1;



function stopCam(){

  if(stream){

    try{

      stream
        .getTracks()
        .forEach(
          track =>
            track.stop()
        );

    }catch{}

  }


  stream =
    null;


  videoTrack =
    null;


  if(video){

    video.srcObject =
      null;
  }

}



async function startCam(){

  try{

    stopCam();


    stage
      ?.classList
      .remove(
        'ready'
      );


    if(
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ){

      throw new Error(
        'Trình duyệt không hỗ trợ camera'
      );
    }


    const constraints = {

      video:{

        width:{
          ideal:1080
        },

        height:{
          ideal:1920
        },

        facingMode:{
          ideal:'environment'
        }

      },

      audio:false

    };


    stream =
      await navigator
        .mediaDevices
        .getUserMedia(
          constraints
        );


    video.srcObject =
      stream;


    video.setAttribute(
      'playsinline',
      ''
    );


    video.muted =
      true;


    await new Promise(
      resolve => {

        if(
          video.readyState >=
          1
        ){

          resolve();

        }else{

          video.onloadedmetadata =
            resolve;
        }

      }
    );


    try{

      await video.play();

    }catch(error){

      console.warn(
        'Không play được video:',
        error
      );
    }


    videoTrack =
      stream
        .getVideoTracks()[0]
      ||
      null;


    stage
      ?.classList
      .add(
        'ready'
      );


    btnShot.disabled =
      false;


    await initZoom();


    await setZoom(
      zoomMin
    );


    await tryApplyTorch(
      false
    );


    toast(
      `Camera sẵn sàng • bán kính ${NEAR_RADIUS_M}m`,
      'ok'
    );


  }catch(error){

    console.error(
      error
    );


    btnShot.disabled =
      true;


    stage
      ?.classList
      .remove(
        'ready'
      );


    toast(
      'Lỗi camera: ' +
      (
        error.message ||
        error
      ),
      'err',
      4200
    );

  }

}



/* =========================================================
   ZOOM
========================================================= */

function renderCssZoom(){

  if(!video){
    return;
  }


  video.style.transformOrigin =
    'center center';


  video.style.transform =
    `scale(${zoomVal})`;

}



async function initZoom(){

  zoomSupported =
    false;


  cssZoomFallback =
    false;


  zoomMin =
    1;


  zoomMax =
    1;


  zoomStep =
    .1;


  zoomVal =
    1;


  try{

    const caps =
      videoTrack
        ?.getCapabilities
        ?.()
      ||
      {};


    const hasZoom =
      caps &&
      typeof caps.zoom ===
        'object';


    if(
      hasZoom &&
      typeof caps.zoom.min ===
        'number'
    ){

      zoomSupported =
        true;


      zoomMin =
        caps.zoom.min;


      zoomMax =
        caps.zoom.max ||
        caps.zoom.min;


      zoomStep =
        caps.zoom.step ||
        .1;


      zoomVal =
        zoomMin;


      await videoTrack
        .applyConstraints({

          advanced:[
            {
              zoom:
                zoomVal
            }
          ]

        });

    }else{

      cssZoomFallback =
        true;


      zoomMin =
        1;


      zoomMax =
        CSS_DIGITAL_ZOOM_MAX;


      zoomStep =
        .2;


      zoomVal =
        1;


      renderCssZoom();

    }

  }catch{

    cssZoomFallback =
      true;


    zoomSupported =
      false;


    zoomMin =
      1;


    zoomMax =
      CSS_DIGITAL_ZOOM_MAX;


    zoomStep =
      .2;


    zoomVal =
      1;


    renderCssZoom();

  }


  btnZoomIn.disabled =
    zoomVal >=
    zoomMax;


  btnZoomOut.disabled =
    zoomVal <=
    zoomMin;

}



async function setZoom(next){

  next =
    Number(next) ||
    1;


  next =
    Math.max(
      zoomMin,
      Math.min(
        zoomMax,
        next
      )
    );


  if(
    Math.abs(
      next -
      zoomVal
    ) <
    .001
  ){

    return;
  }


  zoomVal =
    next;


  try{

    if(
      zoomSupported
    ){

      await videoTrack
        .applyConstraints({

          advanced:[
            {
              zoom:
                zoomVal
            }
          ]

        });

    }

    else if(
      cssZoomFallback
    ){

      renderCssZoom();
    }

  }catch{

    cssZoomFallback =
      true;


    zoomSupported =
      false;


    renderCssZoom();
  }


  btnZoomOut.disabled =
    zoomVal <=
    zoomMin;


  btnZoomIn.disabled =
    zoomVal >=
    zoomMax;

}



btnZoomIn.onclick =
  () =>
    setZoom(
      (
        zoomVal +
        zoomStep
      ).toFixed(2)
    );


btnZoomOut.onclick =
  () =>
    setZoom(
      (
        zoomVal -
        zoomStep
      ).toFixed(2)
    );



/* =========================================================
   TORCH
========================================================= */

async function tryApplyTorch(turnOn){

  try{

    if(!videoTrack){

      return false;
    }


    const capabilities =
      videoTrack
        .getCapabilities
        ?.()
      ||
      {};


    if(
      !(
        'torch'
        in capabilities
      )
    ){

      btnTorch.disabled =
        true;


      return false;
    }


    await videoTrack
      .applyConstraints({

        advanced:[
          {
            torch:
              !!turnOn
          }
        ]

      });


    torchOn =
      !!turnOn;


    btnTorch.classList.toggle(
      'btn-on',
      torchOn
    );


    return true;

  }catch{

    btnTorch.disabled =
      true;


    return false;
  }

}



btnTorch.onclick =
  async () => {

    const ok =
      await tryApplyTorch(
        !torchOn
      );


    if(!ok){

      toast(
        'Thiết bị không hỗ trợ đèn',
        'err'
      );
    }

  };



/* =========================================================
   CANVAS
========================================================= */

function drawToCanvas(){

  if(
    !video ||
    !canvas
  ){

    return false;
  }


  const fw =
    video.videoWidth;


  const fh =
    video.videoHeight;


  if(
    !fw ||
    !fh
  ){

    return false;
  }


  const desired =
    TARGET_W /
    TARGET_H;


  const ar =
    fw /
    fh;


  let sx =
    0;


  let sy =
    0;


  let sw =
    fw;


  let sh =
    fh;


  if(
    ar >
    desired
  ){

    sw =
      fh *
      desired;


    sx =
      (
        fw -
        sw
      ) /
      2;

  }else{

    sh =
      fw /
      desired;


    sy =
      (
        fh -
        sh
      ) /
      2;

  }


  if(
    cssZoomFallback &&
    zoomVal >
    1
  ){

    const cx =
      sx +
      sw/2;


    const cy =
      sy +
      sh/2;


    const newSw =
      sw /
      zoomVal;


    const newSh =
      sh /
      zoomVal;


    sx =
      cx -
      newSw/2;


    sy =
      cy -
      newSh/2;


    sw =
      newSw;


    sh =
      newSh;

  }


  canvas.width =
    TARGET_W;


  canvas.height =
    TARGET_H;


  canvas
    .getContext('2d')
    .drawImage(

      video,

      sx,
      sy,
      sw,
      sh,

      0,
      0,
      TARGET_W,
      TARGET_H

    );


  return true;
}



/* =========================================================
   NEARBY UI
========================================================= */

let LAST_GPS =
  null;


let LAST_NEARBY =
  [];


function openNearby(){

  nearbyWrap
    .classList
    .add(
      'open'
    );

}



function closeNearby(){

  nearbyWrap
    .classList
    .remove(
      'open'
    );

}



btnCloseNearby.onclick =
  closeNearby;



function renderNearby(
  rows,
  gps,
  nearestAll=[]
){

  LAST_NEARBY =
    rows;


  nearbyStatus.textContent =

    `Tìm thấy ${rows.length} khách trong ${NEAR_RADIUS_M}m`

    +

    (
      gps?.acc
        ? ` • GPS ±${Math.round(gps.acc)}m`
        : ''
    );


  nearbyGPS.textContent =

    `GPS: ${Number(gps.lat).toFixed(6)}, ${Number(gps.lng).toFixed(6)}`;


  if(
    !rows.length
  ){

    const nearest =
      nearestAll
        .slice(
          0,
          5
        );


    nearbyList.innerHTML = `

      <div class="nearby-empty">

        <div
          style="
            font-size:36px;
            margin-bottom:8px
          "
        >
          📍
        </div>


        <strong>
          Không có khách trong ${NEAR_RADIUS_M}m
        </strong>


        <div
          style="
            margin-top:7px;
            font-size:13px
          "
        >
          GPS sai số ±${Math.round(gps.acc || 0)}m
        </div>


        ${
          nearest.length
            ?
            `

            <div class="debug-nearest">

              <b>5 khách gần nhất để kiểm tra:</b>

              ${

                nearest.map(
                  row => `

                    <div
                      style="
                        margin-top:6px;
                        border-top:1px solid #e2e8f0;
                        padding-top:5px
                      "
                    >

                      ${escapeHtml(
                        row.ten_kh ||
                        row.ma_kh ||
                        'Khách'
                      )}

                      —
                      <b>${row.dist}m</b>

                    </div>

                  `
                ).join('')

              }

            </div>

            `
            :
            ''
        }

      </div>

    `;


    return;
  }


  nearbyList.innerHTML =
    '';


  rows.forEach(
    (
      row,
      index
    ) => {

      const button =
        document.createElement(
          'button'
        );


      button.type =
        'button';


      button.className =
        'customer-item';


      const name =
        row.ten_kh ||
        row.ma_kh ||
        'Khách hàng';


      const address =
        row.dia_chi ||
        'Chưa có địa chỉ';


      const phone =
        row.dien_thoai ||
        'Chưa có điện thoại';


      button.innerHTML = `

        <div class="customer-name">

          ${index+1}.
          ${escapeHtml(name)}

        </div>


        <div class="customer-code">

          ${escapeHtml(
            row.ma_kh || ''
          )}

        </div>


        <div class="customer-address">

          📍
          ${escapeHtml(address)}

        </div>


        <div class="customer-phone">

          📞
          ${escapeHtml(phone)}

        </div>


        <div class="customer-bottom">

          <span class="customer-distance">

            Cách ${row.dist}m

          </span>


          <span class="customer-select">

            Chọn khách ›

          </span>

        </div>

      `;


      button.onclick =
        () => {

          sendSelectedCustomerWithImage(
            row
          );

        };


      nearbyList.appendChild(
        button
      );

    }
  );

}



/* =========================================================
   RENDER LẠI THEO 20/50
========================================================= */

function renderNearbyFromLoadedPoints(){

  if(
    !LAST_GPS ||
    !CUSTOMER_POINTS.length
  ){

    return;
  }


  const allWithDistance =
    getAllCustomersWithDistance(

      LAST_GPS.lat,

      LAST_GPS.lng,

      CUSTOMER_POINTS

    );


  const nearby =
    allWithDistance.filter(
      row =>
        row.distance <=
        NEAR_RADIUS_M
    );


  renderNearby(

    nearby,

    LAST_GPS,

    allWithDistance

  );

}



/* =========================================================
   QUÉT TABLE
========================================================= */

async function scanNearbyCustomers(
  force=false
){

  if(!LAST_GPS){

    toast(
      'Chưa có GPS hiện tại',
      'err'
    );

    return;
  }


  openNearby();


  nearbyStatus.textContent =
    `Đang tìm khách trong ${NEAR_RADIUS_M}m...`;


  nearbyGPS.textContent =
    `GPS: ${LAST_GPS.lat}, ${LAST_GPS.lng}`;


  nearbyList.innerHTML = `

    <div class="nearby-loading">

      📍 Đang đọc table
      nv_checkin_khach_hang...

    </div>

  `;


  try{

    const points =
      await loadCustomerPoints(
        force
      );


    console.log(
      '[CHECKIN] GPS điện thoại:',
      LAST_GPS
    );


    console.log(
      '[CHECKIN] Tổng khách có GPS:',
      points.length
    );


    const allWithDistance =
      getAllCustomersWithDistance(

        LAST_GPS.lat,

        LAST_GPS.lng,

        points

      );


    const nearby =
      allWithDistance.filter(
        row =>
          row.distance <=
          NEAR_RADIUS_M
      );


    console.log(
      `[CHECKIN] Khách <= ${NEAR_RADIUS_M}m:`,
      nearby
    );


    console.log(
      '[CHECKIN] 10 khách gần nhất:',
      allWithDistance.slice(
        0,
        10
      )
    );


    renderNearby(

      nearby,

      LAST_GPS,

      allWithDistance

    );


  }catch(error){

    console.error(
      '[CHECKIN] Lỗi tìm khách:',
      error
    );


    nearbyStatus.textContent =
      'Không đọc được danh sách vị trí';


    nearbyList.innerHTML = `

      <div class="nearby-empty">

        <div
          style="
            font-size:32px;
            margin-bottom:8px
          "
        >
          ⚠️
        </div>


        <strong>
          Không tìm được vị trí
        </strong>


        <div
          style="
            margin-top:8px;
            font-size:13px;
            line-height:1.45
          "
        >

          ${escapeHtml(
            error.message ||
            String(error)
          )}

        </div>

      </div>

    `;

  }

}



btnScanAgain.onclick =
  async () => {

    /*
      Quét lại GPS luôn,
      không chỉ reload database.
    */

    nearbyStatus.textContent =
      'Đang lấy lại GPS...';


    const gps =
      await getGPSOnce(
        15000
      );


    if(
      gps?.err ||
      !gps?.lat ||
      !gps?.lng
    ){

      toast(
        'Không lấy lại được GPS',
        'err'
      );


      return;
    }


    LAST_GPS = {

      lat:
        Number(
          gps.lat
        ),

      lng:
        Number(
          gps.lng
        ),

      acc:
        Number(
          gps.acc ||
          0
        )

    };


    /*
      Force reload table.
    */

    await scanNearbyCustomers(
      true
    );

  };



/* =========================================================
   ĐI TIẾP
========================================================= */

function continueToCheckin(
  selectedCustomer=null
){

  if(!LAST_GPS){

    toast(
      'Chưa có GPS',
      'err'
    );


    return;
  }


  const selectedMaKh =

    selectedCustomer?.ma_kh

    ||

    MA_KH

    ||

    '';


  if(
    selectedCustomer
  ){

    try{

      sessionStorage.setItem(

        'CHECKIN_SELECTED_CUSTOMER',

        JSON.stringify(
          selectedCustomer
        )

      );

    }catch{}

  }else{

    try{

      sessionStorage.removeItem(
        'CHECKIN_SELECTED_CUSTOMER'
      );

    }catch{}

  }


  /*
    Cập nhật ma_kh trong payload ảnh
    bằng khách vừa chọn.
  */

  try{

    const oldPayload =
      JSON.parse(
        sessionStorage.getItem(
          SESSION_IMG_KEY
        ) ||
        '{}'
      );


    oldPayload.ma_kh =
      selectedMaKh;


    oldPayload.ten_kh =
      selectedCustomer?.ten_kh ||
      '';


    oldPayload.dia_chi =
      selectedCustomer?.dia_chi ||
      '';


    oldPayload.dien_thoai =
      selectedCustomer?.dien_thoai ||
      '';


    oldPayload.distance =
      selectedCustomer?.dist ??
      null;


    oldPayload.radius_m =
      NEAR_RADIUS_M;


    oldPayload.gps_lat =
      LAST_GPS.lat;


    oldPayload.gps_lng =
      LAST_GPS.lng;


    oldPayload.gps_accuracy =
      LAST_GPS.acc;


    sessionStorage.setItem(

      SESSION_IMG_KEY,

      JSON.stringify(
        oldPayload
      )

    );

  }catch(error){

    console.warn(
      '[CHECKIN] Không cập nhật payload:',
      error
    );

  }


  const targetUrl =
    new URL(

      '/checkin_khach_hang.html',

      location.origin

    );


  targetUrl.searchParams.set(
    'lat',
    String(
      LAST_GPS.lat
    )
  );


  targetUrl.searchParams.set(
    'lng',
    String(
      LAST_GPS.lng
    )
  );


  /*
    GIỮ lag THEO CODE CŨ.
  */

  targetUrl.searchParams.set(
    'lag',
    String(
      LAST_GPS.lat
    )
  );


  targetUrl.searchParams.set(
    'ma_nv',
    MA_NV
  );


  targetUrl.searchParams.set(
    'ten_nv',
    TEN_NV
  );


  targetUrl.searchParams.set(
    'radius',
    String(
      NEAR_RADIUS_M
    )
  );


  if(selectedMaKh){

    targetUrl.searchParams.set(
      'ma_kh',
      selectedMaKh
    );
  }


  if(MA_HD){

    targetUrl.searchParams.set(
      'ma_hd',
      MA_HD
    );
  }


  if(selectedCustomer){

    if(
      selectedCustomer.ten_kh
    ){

      targetUrl.searchParams.set(
        'ten_kh',
        selectedCustomer.ten_kh
      );
    }


    if(
      selectedCustomer.dia_chi
    ){

      targetUrl.searchParams.set(
        'dia_chi',
        selectedCustomer.dia_chi
      );
    }


    if(
      selectedCustomer.dien_thoai
    ){

      targetUrl.searchParams.set(
        'dien_thoai',
        selectedCustomer.dien_thoai
      );
    }


    targetUrl.searchParams.set(
      'distance',
      String(
        selectedCustomer.dist
      )
    );

  }


  targetUrl.searchParams.set(
    'img',
    'session'
  );


  const shotId =
    String(
      Date.now()
    );


  targetUrl.searchParams.set(
    'shot_id',
    shotId
  );


  sessionStorage.setItem(
    'CHECKIN_CURRENT_SHOT_ID',
    shotId
  );


  sessionStorage.removeItem(
    'CLICKED_CHECKIN_BROWSER_V1'
  );


  sessionStorage.removeItem(
    'CHECKIN_BROWSER_DONE_V1'
  );


  location.assign(
    targetUrl.toString()
  );

}




/* =========================================================
   GỬI ẢNH + VỊ TRÍ
========================================================= */

let sendingCheckinPayload = false;


/*
  Lưu vị trí và lượt check-in trực tiếp vào Supabase.
  Trạng thái giao thành công (18) đã được app_giao_hang ghi trước khi mở form.
*/
async function saveDeliveryCheckinDirect(payload){
  const maHd = cleanString(payload.ma_hd);
  const maKh = cleanString(payload.ma_kh);
  const maNv = cleanString(payload.ma_nv);
  if(!maHd || !maKh || !maNv) throw new Error('Thiếu mã hóa đơn, khách hàng hoặc nhân viên');
  if(maHd !== cleanString(MA_HD) || maNv !== cleanString(MA_NV)){
    throw new Error('Mã hóa đơn hoặc nhân viên không khớp. Vui lòng mở lại check-in.');
  }
  const lat = Number(payload.lat);
  const lng = Number(payload.lng);
  if(payload.lat == null || payload.lng == null || !Number.isFinite(lat) ||
     !Number.isFinite(lng) || Math.abs(lat)>90 || Math.abs(lng)>180){
    throw new Error('Tọa độ check-in không hợp lệ');
  }

  const {url,key} = await resolveSupabaseConfig();
  const response = await fetch(
    `${url}/rest/v1/rpc/${DELIVERY_CHECKIN_RPC}`,
    {
      method:'POST',
      headers:{
        apikey:key,
        Authorization:`Bearer ${key}`,
        'Content-Type':'application/json',
        Accept:'application/json'
      },
      body:JSON.stringify({
        p_ma_hd:maHd,
        p_ma_kh:maKh,
        p_ma_nv:maNv,
        p_lat:lat,
        p_lng:lng,
        p_loaivitri:payload.loaivitri
      })
    }
  );
  const result = await response.json().catch(()=>null);
  if(!response.ok){
    throw new Error(result?.message || `Supabase HTTP ${response.status}`);
  }
  if(!result?.saved){
    throw new Error('Supabase chưa xác nhận lưu check-in');
  }
  return result;
}

/*
  BẤM "CHỌN KHÁCH"

  → lấy vị trí lat/lng của CHÍNH KHÁCH ĐÓ trong table
  → lưu trực tiếp vị trí khách và lượt check-in vào Supabase.
*/
async function sendSelectedCustomerWithImage(customer){

  if(sendingCheckinPayload){

    toast(
      'Đang gửi...',
      'info',
      1500
    );

    return;
  }


  if(!customer){

    toast(
      'Không có dữ liệu khách hàng',
      'err',
      2200
    );

    return;
  }


  const customerLat =
    Number(
      customer.lat
    );


  const customerLng =
    Number(
      customer.lng
    );


  if(
    !Number.isFinite(customerLat) ||
    !Number.isFinite(customerLng)
  ){

    toast(
      'Khách hàng chưa có vị trí hợp lệ',
      'err',
      2600
    );

    return;
  }


  let saved = null;


  try{

    saved =
      JSON.parse(
        sessionStorage.getItem(
          SESSION_IMG_KEY
        ) ||
        'null'
      );

  }catch{}


  if(
    !saved ||
    !saved.image_b64
  ){

    toast(
      'Chưa có ảnh để gửi',
      'err',
      2200
    );

    return;
  }


  const payload = {

    action:
      'giaohangthanhcong',

    ma_kh:
      customer.ma_kh ||
      saved.ma_kh ||
      MA_KH ||
      '',

    ma_hd:
      saved.ma_hd ||
      MA_HD ||
      '',

    image_mime:
      saved.image_mime ||
      'image/jpeg',

    image_b64:
      saved.image_b64,

    ts:
      new Date().toISOString(),

    source:
      'browser-checkin',

    ma_nv:
      saved.ma_nv ||
      MA_NV ||
      '',

    ten_nv:
      saved.ten_nv ||
      TEN_NV ||
      '',

    /*
      QUAN TRỌNG:
      Dùng vị trí của KHÁCH được chọn,
      không dùng GPS điện thoại.
    */
    lat:
      customerLat,

    lng:
      customerLng,

    /*
      Không phải accuracy GPS điện thoại.
    */
    acc:
      0,

    ten_kh:
      customer.ten_kh ||
      '',

    dia_chi:
      customer.dia_chi ||
      '',

    dien_thoai:
      customer.dien_thoai ||
      '',

    distance:
      customer.dist ??
      null,

    selected_customer:
      true,

    /*
      ID đúng dòng khách trong table nv_checkin_khach_hang
    */
    id_checkin_khach_hang:
      customer.id ?? null,

    /*
      Loại vị trí:
      chọn khách có sẵn trong table.
    */
    loaivitri:
      'vitricosan'

  };


  console.log(
    '[CHECKIN] Chọn khách -> gửi vị trí khách + ảnh:',
    {
      ...payload,
      image_b64:
        `[base64 ${payload.image_b64.length} ký tự]`
    }
  );


  sendingCheckinPayload =
    true;


  toast(
    `Đang gửi ${customer.ten_kh || customer.ma_kh || 'khách hàng'}...`,
    'info',
    1800
  );


  try{

    await saveDeliveryCheckinDirect(
      payload
    );


    toast(
      `✅ Đã lưu check-in ${customer.ten_kh || customer.ma_kh || 'khách hàng'}`,
      'ok',
      1800
    );


    closeNearby();


    try{

      sessionStorage.removeItem(
        SESSION_IMG_KEY
      );

    }catch{}


    try{

      stopCam();

    }catch{}


    try{
          if(
            window.parent &&
            window.parent !== window
          ){

            window.parent.postMessage(
              {
                type:
                  'CHECKIN_GIAO_HANG_THANH_CONG',

                ma_kh:
                  payload.ma_kh,

                ma_hd:
                  payload.ma_hd,

                image_b64:
                  payload.image_b64,

                lat:
                  payload.lat,

                lng:
                  payload.lng,

                selected_customer:
                  true,

                id_checkin_khach_hang:
                  customer.id ?? null,

                loaivitri:
                  'vitricosan'
              },
              location.origin
            );

          }


    }catch(error){console.warn('Delivery photo message:',error);}

    setTimeout(
      () => {
        try{
          if(
            history.length >
            1
          ){

            history.back();

          }

        }catch{}

      },
      900
    );


  }catch(error){

    console.error(
      '[CHECKIN] Gửi khách đã chọn lỗi:',
      error
    );


    toast(
      'Gửi thất bại: ' +
      (
        error.message ||
        error
      ),
      'err',
      3500
    );

  }finally{

    sendingCheckinPayload =
      false;

  }

}


/*
  BẤM "GỬI VỊ TRÍ KÈM ẢNH"

  → dùng GPS điện thoại hiện tại
  → action giaohangthanhcong
  → gửi kèm ảnh vừa chụp.
*/
async function sendImageWithGPSNow(){

  if(sendingCheckinPayload){

    toast(
      'Đang gửi...',
      'info',
      1500
    );

    return;
  }


  if(!LAST_GPS){

    toast(
      'Chưa có vị trí GPS',
      'err',
      2200
    );

    return;
  }


  let saved = null;


  try{

    saved =
      JSON.parse(
        sessionStorage.getItem(
          SESSION_IMG_KEY
        ) ||
        'null'
      );

  }catch{}


  if(
    !saved ||
    !saved.image_b64
  ){

    toast(
      'Chưa có ảnh để gửi',
      'err',
      2200
    );

    return;
  }


  const payload = {

    action:
      'giaohangthanhcong',

    ma_kh:
      saved.ma_kh ||
      MA_KH ||
      '',

    ma_hd:
      saved.ma_hd ||
      MA_HD ||
      '',

    image_mime:
      saved.image_mime ||
      'image/jpeg',

    image_b64:
      saved.image_b64,

    ts:
      new Date().toISOString(),

    source:
      'browser-checkin',

    ma_nv:
      saved.ma_nv ||
      MA_NV ||
      '',

    ten_nv:
      saved.ten_nv ||
      TEN_NV ||
      '',

    /*
      Nút này dùng GPS điện thoại.
    */
    lat:
      Number(
        LAST_GPS.lat
      ),

    lng:
      Number(
        LAST_GPS.lng
      ),

    acc:
      Number(
        LAST_GPS.acc ||
        0
      ),

    selected_customer:
      false,

    /*
      Gửi vị trí trực tiếp không chọn dòng khách có sẵn
    */
    id_checkin_khach_hang:
      null,

    /*
      Loại vị trí:
      gửi trực tiếp GPS điện thoại.
    */
    loaivitri:
      'guitructiep'

  };


  sendingCheckinPayload =
    true;


  if(btnSendImageWithGPS){

    btnSendImageWithGPS.disabled =
      true;

    btnSendImageWithGPS.textContent =
      '⏳ Đang gửi...';

  }


  toast(
    'Đang lưu vị trí check-in...',
    'info',
    1800
  );


  try{

    await saveDeliveryCheckinDirect(
      payload
    );


    toast(
      '✅ Đã lưu vị trí check-in',
      'ok',
      1800
    );


    closeNearby();


    try{

      sessionStorage.removeItem(
        SESSION_IMG_KEY
      );

    }catch{}


    try{

      stopCam();

    }catch{}


    try{
          if(
            window.parent &&
            window.parent !== window
          ){

            window.parent.postMessage(
              {
                type:
                  'CHECKIN_GIAO_HANG_THANH_CONG',

                ma_kh:
                  payload.ma_kh,

                ma_hd:
                  payload.ma_hd,

                image_b64:
                  payload.image_b64,

                lat:
                  payload.lat,

                lng:
                  payload.lng,

                selected_customer:
                  false,

                id_checkin_khach_hang:
                  null,

                loaivitri:
                  'guitructiep'
              },
              location.origin
            );

          }


    }catch(error){console.warn('Delivery photo message:',error);}

    setTimeout(
      () => {
        try{
          if(
            history.length >
            1
          ){

            history.back();

          }

        }catch{}

      },
      900
    );


  }catch(error){

    console.error(
      '[CHECKIN] Lưu vị trí lỗi:',
      error
    );


    toast(
      'Gửi thất bại: ' +
      (
        error.message ||
        error
      ),
      'err',
      3500
    );

  }finally{

    sendingCheckinPayload =
      false;


    if(btnSendImageWithGPS){

      btnSendImageWithGPS.disabled =
        false;

      btnSendImageWithGPS.textContent =
        '📍 Lưu vị trí check-in';

    }

  }

}


btnSendImageWithGPS &&
(
  btnSendImageWithGPS.onclick =
    sendImageWithGPSNow
);



btnContinueNoCustomer.onclick = () => {

  // Đóng popup khách xung quanh
  closeNearby();

  // Không chuyển sang checkin_khach_hang.html
  // Giữ nguyên ảnh + GPS đã chụp để tiếp tục gửi vị trí
  toast(
    'Không chọn khách hàng',
    'info',
    1500
  );

};



/* =========================================================
   CHỤP ẢNH
========================================================= */

btnStart.onclick =
  startCam;


let shooting =
  false;



btnShot.onclick =
  async () => {

    if(
      !stream ||
      shooting
    ){

      toast(
        'Đang xử lý...',
        'info'
      );


      return;
    }


    shooting =
      true;


    btnShot.disabled =
      true;


    try{

      await ensureAudioCtx();


      await playShutter();


      const drawOK =
        drawToCanvas();


      if(
        !drawOK
      ){

        throw new Error(
          'Camera chưa sẵn sàng để chụp'
        );
      }


      toast(
        'Đang lấy vị trí GPS...',
        'info',
        1800
      );


      const gps =
        await getGPSOnce(
          15000
        );


      if(
        gps &&
        gps.err
      ){

        if(
          gps.err.code ===
          1
        ){

          toast(
            '⚠️ Bạn đã chặn quyền vị trí.',
            'err',
            4200
          );


          openGeoHelp();


          return;
        }


        toast(
          '⚠️ Không lấy được GPS. Hãy bật vị trí rồi chụp lại.',
          'err',
          3500
        );


        return;
      }


      const lat =
        Number(
          gps?.lat ||
          0
        );


      const lng =
        Number(
          gps?.lng ||
          0
        );


      if(
        !lat ||
        !lng
      ){

        toast(
          '⚠️ Chưa có vị trí GPS.',
          'err',
          3500
        );


        return;
      }


      LAST_GPS = {

        lat,

        lng,

        acc:
          Number(
            gps?.acc ||
            0
          )

      };


      window.__myLatLng = {

        lat,

        lng

      };


      console.log(
        '[CHECKIN] GPS chụp:',
        LAST_GPS
      );


      /*
        LƯU ẢNH GIỐNG CODE CŨ.
      */

      const mime =
        'image/jpeg';


      const dataUrl =
        canvas.toDataURL(
          mime,
          .85
        );


      const payload = {

        image_mime:
          mime,

        image_b64:
          (
            dataUrl
              .split(',')[1]
            ||
            ''
          ),

        ma_nv:
          MA_NV,

        ten_nv:
          TEN_NV,

        ma_kh:
          MA_KH ||
          '',

        ma_hd:
          MA_HD ||
          '',

        gps_lat:
          LAST_GPS.lat,

        gps_lng:
          LAST_GPS.lng,

        gps_accuracy:
          LAST_GPS.acc,

        radius_m:
          NEAR_RADIUS_M

      };


      sessionStorage.setItem(

        SESSION_IMG_KEY,

        JSON.stringify(
          payload
        )

      );


      /*
        KHÔNG CHUYỂN TRANG NGAY.

        BÂY GIỜ:
        → lấy nv_checkin_khach_hang
        → tính khoảng cách
        → hiện khách trong 20/50m.
      */

      await scanNearbyCustomers(
        false
      );


    }catch(error){

      console.error(
        error
      );


      toast(
        'Lỗi: ' +
        (
          error.message ||
          error
        ),
        'err',
        4200
      );


    }finally{

      shooting =
        false;


      btnShot.disabled =
        !stream;
    }

  };



/* =========================================================
   MENU
========================================================= */

btnMenu.onclick =
  () => {

    location.assign(
      'main.html'
    );

  };



/* =========================================================
   AUTO BOOT
========================================================= */

function showStage(){

  if(
    stage &&
    !stage.classList.contains(
      'ready'
    )
  ){

    stage
      .classList
      .add(
        'ready'
      );
  }

}



async function getPermState(name){

  try{

    if(
      !navigator.permissions?.query
    ){

      return null;
    }


    const permission =
      await navigator
        .permissions
        .query({
          name
        });


    return permission.state;

  }catch{

    return null;
  }

}



(async () => {

  showStage();


  btnShot.disabled =
    true;


  const camState =
    await getPermState(
      'camera'
    );


  if(
    camState ===
    'granted'
  ){

    toast(
      'Đang mở camera...',
      'info',
      1200
    );


    await startCam();


    return;
  }


  toast(
    'Bấm "Cam" để mở camera • mặc định tìm trong 50m',
    'info',
    2600
  );

})();



/* =========================================================
   TAB ẨN / HIỆN
========================================================= */

document.addEventListener(
  'visibilitychange',
  () => {

    if(
      document.hidden
    ){

      stopCam();

    }else{

      showStage();


      if(
        !stream
      ){

        btnShot.disabled =
          true;


        toast(
          'Bấm "Cam" để mở lại camera.',
          'info',
          2200
        );

      }

    }

  }
);

