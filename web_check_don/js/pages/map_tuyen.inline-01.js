
'use strict';

/* ===================================================
   OPENSTREETMAP V11
   Không dùng CARTO
   Không cần API KEY
   Không gọi map_tuyen.js cũ
=================================================== */

console.log(
  '✅ ĐANG CHẠY OPENSTREETMAP V14_AUTO_HEADING'
);

/* ================= CONFIG ================= */

const MAP_TABLE = 'sql_nv_checkin_khach_hang';

const STYLE_URLS = Object.freeze({ liberty: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png' });

const VN_BOX = {
  minLat: 7,
  maxLat: 25,
  minLng: 100,
  maxLng: 112
};

const DEFAULT = {
  theme: 'liberty',
  markerSize: 'medium',
  cluster: true,
  autoFit: true,
  color: true,
  labels: true,
  voice: true,
  routes: false,
  radius: false,
  radiusKm: 5
};

const CFG_KEY = 'MAP_TUYEN_CONFIG_V2';

const $ = id => document.getElementById(id);

const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c])
  );

const norm = s =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();

const contains = (value, q) =>
  norm(value).includes(norm(q));

const inVN = (lat, lng) =>
  lat >= VN_BOX.minLat &&
  lat <= VN_BOX.maxLat &&
  lng >= VN_BOX.minLng &&
  lng <= VN_BOX.maxLng;

/* ================= STATE ================= */

const state = {
  map: null,
  base: null,
  points: [],
  shown: [],
  group: null,
  routes: null,
  nearLabels: null,
  myMarker: null,
  myCircle: null,
  radius: null,
  watch: null,
  lastSave: 0,
  checkinAbort: null,
  lastNearKey: '',
  lastNearBand: null,
  lastVoiceAt: 0,

  cfg: (() => {
    try {
      return {
        ...DEFAULT,
        ...JSON.parse(
          localStorage.getItem(CFG_KEY) || '{}'
        )
      };
    } catch {
      return { ...DEFAULT };
    }
  })()
};

const setStatus = txt => {
  $('filterInfo').textContent = txt;
};

function mapError(message) {
  console.error('[OpenStreetMap]', message);

  $('mapError').textContent = message;

  $('mapError').classList.add('visible');
}

/* ================= DISTANCE ================= */

function distance(a, b) {
  const rad = x => x * Math.PI / 180;

  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);

  const v =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) *
    Math.cos(rad(b.lat)) *
    Math.sin(dLng / 2) ** 2;

  return 12742000 *
    Math.atan2(
      Math.sqrt(v),
      Math.sqrt(Math.max(0, 1 - v))
    );
}

/* ================= TỌA ĐỘ ================= */

function num(x) {
  if (typeof x === 'number') return x;

  let s = String(x ?? '').trim();

  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.');
  }

  s = s.replace(/[^\d.,-]/g, '');

  if (s.includes('.') && s.includes(',')) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.')
      ? s.replace(/\./g, '').replace(',', '.')
      : s.replace(/,/g, '');
  } else {
    s = s.replace(',', '.');
  }

  const n = Number(s);

  return s && Number.isFinite(n)
    ? n
    : NaN;
}

function fixCoords(a, b) {
  const x = num(a);
  const y = num(b);
  const list = [];

  for (const k of [1, 1e5, 1e6, 1e7]) {
    for (const [lat, lng] of [
      [x / k, y / k],
      [y / k, x / k]
    ]) {
      if (
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        Math.abs(lat) <= 90 &&
        Math.abs(lng) <= 180 &&
        lat !== 0 &&
        lng !== 0
      ) {
        list.push({
          lat,
          lng,
          inside: inVN(lat, lng),
          diff:
            (lat - 16.05) ** 2 +
            (lng - 108.2) ** 2
        });
      }
    }
  }

  list.sort(
    (a, b) =>
      Number(b.inside) -
      Number(a.inside) ||
      a.diff - b.diff
  );

  return list[0] || null;
}

/* ================= CỘT CSV ================= */

function getKey(row, alternatives) {
  const keys = Object.keys(row);
  const candidates = alternatives.map(norm);

  for (const s of candidates) {
    const key = keys.find(
      k => norm(k) === s
    );

    if (key) return key;
  }

  for (const s of candidates) {
    const key = keys.find(
      k => norm(k).includes(s)
    );

    if (key) return key;
  }

  return null;
}

function getColumns(row) {
  return {
    lat: getKey(row, [
      'lat', 'latitude', 'vi_do',
      'vido', 'vĩ độ'
    ]),

    lng: getKey(row, [
      'lng', 'lon', 'longitude',
      'kinh_do', 'kinhdo', 'kinh độ'
    ]),

    code: getKey(row, [
      'ma_kh', 'makh', 'mã kh',
      'customer_code'
    ]),

    name: getKey(row, [
      'ten_kh', 'tenkh', 'ten',
      'tên', 'khach_hang', 'name'
    ]),

    address: getKey(row, [
      'dia_chi', 'diachi',
      'địa chỉ', 'address'
    ]),

    phone: getKey(row, [
      'dien_thoai', 'sdt',
      'phone', 'so_dt',
      'contactnumber'
    ]),

    staff: getKey(row, [
      'ten_nv', 'nv_giao_hang',
      'nhan_vien', 'nhanvien',
      'ma_nv', 'nv_giao', 'nv'
    ]),

    status: getKey(row, [
      'trang_thai', 'trangthai',
      'status', 'tinh_trang'
    ])
  };
}

/* ================= KHỞI TẠO MAP ================= */

function makeMap() {
  if (!window.L) throw Error('Không tải được Leaflet.');
  state.map = L.map('map', {
    preferCanvas: false,
    rotate: true,
    bearing: 0,
    rotateControl: false,
    touchRotate: false,
    shiftKeyRotate: false,
    compassBearing: false,
    zoomControl: false,
    attributionControl: true,
    minZoom: 1,
    maxZoom: 19
  }).setView([20.84, 106.68], 11);

  state.routes = L.layerGroup().addTo(state.map);

  state.nearLabels = L.layerGroup().addTo(state.map);

  setTheme();
  resetGroup();

  state.map.on(
    'moveend zoomend',
    () => {
      updateLabels();
      updateRadius();
    }
  );

  window.addEventListener(
    'resize',
    () => state.map.invalidateSize()
  );
}

/* ================= OPENFREEMAP ================= */

function setTheme() {
  if (state.base) state.map.removeLayer(state.base);
  state.cfg.theme = 'liberty';
  state.base = L.tileLayer(STYLE_URLS.liberty, {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
  }).addTo(state.map);
  state.base.on('tileerror', () => mapError('Không tải được một số ô bản đồ OpenStreetMap.'));
  state.base.on('tileload', () => $('mapError').classList.remove('visible'));
}

/* ================= CLUSTER ================= */

function resetGroup() {
  if (state.group) {
    state.map.removeLayer(state.group);
  }

  if (
    state.cfg.cluster &&
    typeof L.markerClusterGroup === 'function'
  ) {
    state.group = L.markerClusterGroup({
      chunkedLoading: true,
      showCoverageOnHover: false,
      spiderfyOnMaxZoom: true,
      maxClusterRadius: 44,
      disableClusteringAtZoom: 17,

      iconCreateFunction: c =>
        L.divIcon({
          className: '',
          html:
            `<div class="clusterPin">` +
            `${c.getChildCount()}` +
            `</div>`,
          iconSize: [42, 42],
          iconAnchor: [21, 21]
        })
    });
  } else {
    state.group = L.layerGroup();
  }

  state.group.addTo(state.map);
}

/* ================= MÀU MARKER ================= */

function markerColor(p) {
  if (!state.cfg.color) return '#8854ee';

  const v = norm(p.status);

  if (!v) return '#8854ee';

  if (/huy|tra|loi|cancel/.test(v)) {
    return '#ef4444';
  }

  if (/dang|giao|cho|pending/.test(v)) {
    return '#f59e0b';
  }

  if (/xong|hoan|thanh|done/.test(v)) {
    return '#22a566';
  }

  return [
    '#8854ee',
    '#f59e0b',
    '#ef4444'
  ][
    [...v].reduce(
      (a, c) => a + c.charCodeAt(0),
      0
    ) % 3
  ];
}

function pinIcon(text, color) {
  const size =
    state.cfg.markerSize === 'small'
      ? 25
      : state.cfg.markerSize === 'large'
        ? 38
        : 31;

  return L.divIcon({
    className: '',

    html:
      `<div class="poi" style="` +
      `width:${size}px;` +
      `height:${size}px;` +
      `background:${color};` +
      `font-size:${size < 30 ? 11 : 13}px` +
      `">${esc(text)}</div>`,

    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2]
  });
}

/* ================= POPUP KHÁCH ================= */

function popupHTML(p) {
  const formURL = './map_tuyen_checkin_salon.html?ma_kh=' + encodeURIComponent(p.code || '') + '&v=5';
  const directionsURL = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(p.lat + ',' + p.lng);
  const buttonStyle = 'display:block;width:100%;box-sizing:border-box;padding:10px 12px;border-radius:8px;color:white;text-align:center;text-decoration:none;font-weight:700;';
  return `<div style="min-width:180px;overflow-wrap:anywhere;line-height:1.45">
    <b style="font-size:15px">${esc(p.name || 'Khách hàng')}</b>
    <div>Địa chỉ: ${esc(p.address || '—')}</div>
    <div>ĐT: ${p.phone ? `<a href="tel:${encodeURIComponent(p.phone)}">${esc(p.phone)}</a>` : '—'}</div>
    <div style="margin-top:12px;display:grid;gap:8px">
      ${p.code ? `<a href="${esc(formURL)}" target="_blank" rel="noopener noreferrer" style="${buttonStyle}background:#16a34a">Mở form khách hàng</a>` : ''}
      <a href="${esc(directionsURL)}" target="_blank" rel="noopener noreferrer" style="${buttonStyle}background:#2563eb">📍 Chỉ đường Google Map</a>
    </div>
  </div>`;
}


/* ================= ĐÁNH SỐ KHÁCH ================= */

function getReferencePoint() {
  return (
    rawGPS || state.myMarker?.getLatLng() ||
    state.map.getCenter()
  );
}

function rankMarkers() {
  const ref = getReferencePoint();

  const ordered = loadedRouteOrder || [...state.shown].sort(
    (a, b) =>
      distance(ref, a) -
      distance(ref, b)
  );

  ordered.forEach((p, index) => {
    p.rank = index + 1;

    if (p.marker) {
      p.marker.setIcon(
        pinIcon(
          p.rank,
          index === 0
            ? '#22c55e'
            : markerColor(p)
        )
      );
    }
  });
}

/* ================= QUERY ================= */

function getQuery() {
  const q = norm($('q').value);

  const fields = {
    ma: [],
    ten: [],
    sdt: [],
    dc: [],
    nv: [],
    tt: [],
    free: []
  };

  const tokens = q.split(/\s+/).filter(Boolean);

  let active = 'free';

  for (const t of tokens) {
    const match = t.match(
      /^(ma|ten|sdt|dc|nv|tt|status):(.*)$/
    );

    if (match) {
      active =
        match[1] === 'status'
          ? 'tt'
          : match[1];

      if (match[2]) {
        fields[active].push(match[2]);
      }
    } else {
      fields[active].push(t);
    }
  }

  return fields;
}

function passesQuery(p, q) {
  const check = (words, text) =>
    words.length === 0 ||
    words.some(w => contains(text, w));

  return (
    (q.ma.length === 0 || q.ma.some(w => norm(p.code) === norm(w))) &&
    check(q.ten, p.name) &&
    check(q.sdt, p.phone) &&
    check(q.dc, p.address) &&
    check(q.nv, p.staff) &&
    check(q.tt, p.status) &&

    q.free.every(w =>
      [
        p.code,
        p.name,
        p.phone,
        p.address,
        p.staff,
        p.status
      ].some(v => contains(v, w))
    )
  );
}

/* ================= LỌC VÀ HIỂN THỊ ================= */

function filterAndDraw(autoFit = true) {
  cancelLoadedRoute();
  state.group.clearLayers();
  state.routes.clearLayers();
  state.nearLabels.clearLayers();

  const status = $('filterStatus').value;

  const staff =
    $('filterStaff').value.trim();

  const addr =
    $('filterAddress').value.trim();

  const q = getQuery();

  state.shown = state.points.filter(p =>
    (!status || p.status === status) &&
    (!staff || contains(p.staff, staff)) &&
    (!addr || contains(p.address, addr)) &&
    passesQuery(p, q) &&
    inVN(p.lat, p.lng)
  );

  const bounds = L.latLngBounds([]);
  const addMarkers = [];

  for (const p of state.shown) {
    const m = L.marker(
      [p.lat, p.lng],
      {
        icon: pinIcon('', markerColor(p)),
        title: p.name
      }
    );

    m.bindPopup(popupHTML(p));

    m.on('click', () => speak(p.name));

    m.bindTooltip(
      esc(
        [
          p.name,
          p.address,
          p.phone
        ].filter(Boolean).join(' • ')
      ),
      {
        sticky: true
      }
    );

    p.marker = m;

    addMarkers.push(m);

    bounds.extend([p.lat, p.lng]);
  }

  if (typeof state.group.addLayers === 'function') {
    state.group.addLayers(addMarkers);
  } else {
    addMarkers.forEach(
      m => state.group.addLayer(m)
    );
  }

  rankMarkers();
  if (state.myMarker) bounds.extend(state.myMarker.getLatLng());

  if (
    autoFit &&
    state.cfg.autoFit &&
    bounds.isValid()
  ) {
    state.map.fitBounds(
      bounds.pad(.12),
      {
        maxZoom: 16,
        animate: false
      }
    );
  }

  updateLabels();
  updateRadius();

  setStatus(
    `Đã hiển thị ` +
    `${state.shown.length.toLocaleString('vi-VN')}` +
    ` / ` +
    `${state.points.length.toLocaleString('vi-VN')}` +
    ` khách hàng`
  );
}

/* ================= TÊN KHÁCH GẦN ================= */

function updateLabels() {
  if (!state.nearLabels) return;

  state.nearLabels.clearLayers();

  if (
    !state.cfg.labels ||
    state.map.getZoom() < 15
  ) return;

  const ref = getReferencePoint();

  const visible = state.map.getBounds().pad(.1);

  let rendered = 0;

  for (const p of state.shown) {
    if (rendered >= 35) break;

    if (
      visible.contains([p.lat, p.lng]) &&
      distance(ref, p) <= 650
    ) {
      state.nearLabels.addLayer(
        L.tooltip({
          permanent: true,
          direction: 'right',
          className: 'name-near'
        })
          .setLatLng([p.lat, p.lng])
          .setContent(
            esc(p.name.toLowerCase())
          )
      );

      rendered++;
    }
  }
}

/* ================= BÁN KÍNH ================= */

function updateRadius() {
  if (!state.map) return;

  if (!state.cfg.radius) {
    if (state.radius) {
      state.map.removeLayer(state.radius);
      state.radius = null;
    }

    return;
  }

  const center = getReferencePoint();

  if (!state.radius) {
    state.radius = L.circle(center, {
      radius: state.cfg.radiusKm * 1000,
      color: '#ef4444',
      fillOpacity: .05,
      weight: 1
    }).addTo(state.map);
  } else {
    state.radius
      .setLatLng(center)
      .setRadius(
        state.cfg.radiusKm * 1000
      );
  }
}

/* ================= DANH SÁCH BỘ LỌC ================= */

function fillSelects() {
  const statuses = [
    ...new Set(
      state.points
        .map(p => p.status)
        .filter(Boolean)
    )
  ].sort((a, b) => a.localeCompare(b, 'vi'));

  const staff = [
    ...new Set(
      state.points
        .map(p => p.staff)
        .filter(Boolean)
    )
  ].sort((a, b) => a.localeCompare(b, 'vi'));

  const old = $('filterStatus').value;

  $('filterStatus').replaceChildren(
    new Option('Tất cả', ''),
    ...statuses.map(
      s => new Option(s, s)
    )
  );

  if (statuses.includes(old)) {
    $('filterStatus').value = old;
  }

  $('staffOptions').replaceChildren(
    ...staff.map(s => {
      const item =
        document.createElement('option');

      item.value = s;

      return item;
    })
  );
}

/* ================= SUPABASE: SQL_NV_CHECKIN_KHACH_HANG ================= */
async function loadCheckins() {
  state.checkinAbort?.abort();
  const ctrl = new AbortController();
  state.checkinAbort = ctrl;
  setStatus('Đang tải khách hàng…');
  try {
    const params = new URLSearchParams(location.search);
    let rawIds;
    const pendingKey=params.get('pending_key');
    if(pendingKey!==null){
      // A delivery map must never fall back to the entire customer directory.
      if(!/^nc_delivery_pending_map_[a-z0-9_]+$/i.test(pendingKey))throw new Error('Bộ lọc đơn chưa giao không hợp lệ.');
      try{rawIds=JSON.parse(sessionStorage.getItem(pendingKey)||'null');}catch{}
      if(!Array.isArray(rawIds)||!rawIds.length||rawIds.some(x=>typeof x!=='string'||!x.trim()))
        throw new Error('Bộ lọc đơn chưa giao đã hết hiệu lực. Đóng và mở lại bản đồ.');
    }else rawIds=(params.get('ids')||params.get('ma_kh')||'').split(',');
    const ids=[...new Set(rawIds.map(x=>x.trim()).filter(Boolean))];
    const result = [];
    const seen = new Set();
    const batches = ids.length ? Array.from({length:Math.ceil(ids.length/100)},(_,i)=>ids.slice(i*100,i*100+100)) : [[]];
    for (const batch of batches) {
      let offset = 0;
      while (true) {
        let query = supa.from(MAP_TABLE).select('ma_kh,ten_kh,lat,lng,dien_thoai,dia_chi,phuong_xa,thanh_pho,ma_nv,ten_nhan_vien,Da_mua_hang,checkin_thang,con_hoat_dong').eq('con_hoat_dong',true).not('lat','is',null).not('lng','is',null).order('ma_kh',{ascending:true}).range(offset,offset+499).abortSignal(ctrl.signal);
        if (batch.length) query = query.in('ma_kh',batch);
        const {data,error} = await query;
        if (error) throw error;
        if (!data?.length) break;
        for (const r of data) {
          const geo = fixCoords(r.lat ?? r.latitude ?? r.vi_do, r.lng ?? r.longitude ?? r.kinh_do);
          if (!geo || !geo.inside || !String(r.ma_kh ?? '').trim()) continue;
          const code = String(r.ma_kh).trim();
          if (seen.has(code)) continue;
          seen.add(code);
          result.push({lat:geo.lat,lng:geo.lng,code:String(r.ma_kh).trim(),name:String(r.ten_kh ?? r.ma_kh),phone:String(r.dien_thoai ?? r.sdt ?? ''),address:String(r.dia_chi ?? ''),staff:String(r.ten_nhan_vien ?? r.ma_nv ?? ''),status:r.Da_mua_hang === true ? 'Đã mua hàng' : r.Da_mua_hang === false ? 'Chưa mua hàng' : '',marker:null,rank:0});
        }
        offset += data.length;
      }
    }
    if (ctrl.signal.aborted) return;
    state.points = result;
    fillSelects();
    filterAndDraw(true);
    return true;
  } catch (err) {
    if (!ctrl.signal.aborted) { setStatus('Không tải được sql_nv_checkin_khach_hang: '+err.message); console.error(err); }
  }
}

/* ================= GIỌNG NÓI ================= */

function speak(text) {
  if (
    !state.cfg.voice ||
    !text ||
    !('speechSynthesis' in window)
  ) return;

  try {
    speechSynthesis.cancel();

    const u = new SpeechSynthesisUtterance(
      String(text)
    );

    u.lang = 'vi-VN';
    u.rate = .9;

    const voices =
      speechSynthesis.getVoices();

    const vi = voices.find(
      v => /^vi[-_]/i.test(v.lang)
    );

    if (vi) u.voice = vi;

    speechSynthesis.speak(u);

  } catch (err) {
    console.warn(
      'Giọng nói:',
      err
    );
  }
}

/* ================= KHÁCH GẦN NHẤT ================= */

function nearest() {
  if (!state.shown.length) return null;

  const ref = rawGPS || state.myMarker?.getLatLng();

  if (!ref) return null;

  let best = null;
  let bestD = Infinity;

  for (const p of state.shown) {
    const d = distance(ref, p);

    if (d < bestD) {
      best = p;
      bestD = d;
    }
  }

  return best
    ? {
        p: best,
        d: bestD
      }
    : null;
}

function gotoNearestCustomer() {
  if (!state.myMarker) {
    alert(
      'Hãy bấm 📍 để lấy vị trí của bạn trước.'
    );
    return;
  }

  const item = nearest();

  if (!item) {
    alert(
      'Không có khách phù hợp bộ lọc.'
    );
    return;
  }

  const open = () => {
    state.map.flyTo(
      [item.p.lat, item.p.lng],
      Math.max(
        16,
        state.map.getZoom()
      ),
      {
        duration: .6
      }
    );

    item.p.marker.openPopup();

    speak(
      `${item.p.name}, còn ${Math.round(item.d)} mét`
    );
  };

  if (state.group.zoomToShowLayer) {
    state.group.zoomToShowLayer(
      item.p.marker,
      open
    );
  } else {
    open();
  }
}

/* ================= NHẮC KHÁCH GẦN ================= */

function announceNearCustomer() {
  if (
    !state.cfg.voice ||
    !state.myMarker ||
    !state.shown.length
  ) return;

  const item = nearest();

  if (!item) return;

  const p = item.p;
  const d = item.d;

  const key =
    p.code ||
    `${p.lat},${p.lng}`;

  const bands = [
    5, 10, 20, 30, 50,
    70, 100, 150, 200,
    300, 500
  ];

  const band =
    bands.find(n => d <= n) || null;

  if (key !== state.lastNearKey) {
    state.lastNearKey = key;
    state.lastNearBand = null;
  }

  if (
    band !== null &&
    band !== state.lastNearBand &&
    Date.now() - state.lastVoiceAt > 6000
  ) {
    state.lastNearBand = band;
    state.lastVoiceAt = Date.now();

    speak(
      d <= 5
        ? `Đến nơi, ${p.name}`
        : `Khách hàng ${p.name}, còn khoảng ${Math.round(d)} mét`
    );
  }
}

/* ================= HEADING-UP GPS ================= */
let lastHeading = null;
let headingReference = null;
let lastHeadingTimestamp = 0;
function gpsBearing(a,b){
  const rad = Math.PI/180;
  const dlon = (b.lng-a.lng)*rad;
  const lat1 = a.lat*rad, lat2 = b.lat*rad;
  return (Math.atan2(Math.sin(dlon)*Math.cos(lat2),
    Math.cos(lat1)*Math.sin(lat2)-Math.sin(lat1)*Math.cos(lat2)*Math.cos(dlon))/rad+360)%360;
}
function headingDelta(a,b){return ((b-a+540)%360)-180;}
function applyHeadingGPS(pos){
  const c=pos.coords;
  const ts=pos.timestamp || Date.now();
  if(ts<=lastHeadingTimestamp) return;
  lastHeadingTimestamp=ts;
  const current={lat:c.latitude,lng:c.longitude,accuracy:c.accuracy,t:ts};
  let h=null;
  if(Number.isFinite(c.accuracy) && c.accuracy<=35){
    if(Number.isFinite(c.heading) && c.heading>=0 && c.heading<360 &&
       (!Number.isFinite(c.speed) || c.speed>=1.2)){
      h=c.heading;
      headingReference=current;
    }else if(!headingReference || ts-headingReference.t>45000){
      headingReference=current;
    }else{
      const d=distance(headingReference,current);
      const threshold=Math.max(12, Math.min(45,(headingReference.accuracy+c.accuracy)*0.8));
      const elapsed=(ts-headingReference.t)/1000;
      if(d>=threshold && elapsed>0 && d/elapsed>=1.2 && (!Number.isFinite(c.speed)||c.speed>=0.8)){
        h=gpsBearing(headingReference,current);
        headingReference=current;
      }
    }
  }
  if(h!==null){
    const delta=lastHeading===null?0:headingDelta(lastHeading,h);
    if(lastHeading===null || Math.abs(delta)>=100)lastHeading=h;
    else if(Math.abs(delta)>=4)lastHeading=(lastHeading+delta*0.7+360)%360;
  }
  if(lastHeading===null || typeof state.map.setBearing!=='function')return;
  state.map.stop();
  state.map.setBearing((360-lastHeading)%360);
  state.map.panTo(state.myMarker?.getLatLng() || [current.lat,current.lng],{animate:false});
}
/* ================= SNAP TO ROUTE (chỉ hiển thị, không sửa GPS gốc) ================= */
let routeSnapSegments = [];
let rawGPS = null;
let snapInfo = null;
function setSnapRoute(coords) {
  routeSnapSegments = [];
  for (let i=1; i<coords.length; i++) {
    const a=coords[i-1], b=coords[i];
    if (![...a.slice(0,2),...b.slice(0,2)].every(Number.isFinite)) continue;
    if(a[0]===b[0] && a[1]===b[1]) continue;
    routeSnapSegments.push({a,b});
  }
}
function snapGPS(lat,lng,accuracy) {
  const raw={lat,lng,snapped:false,offset:null};
  if(!routeSnapSegments.length || !Number.isFinite(accuracy) || accuracy>35) return raw;
  // Hệ tọa độ mét cục bộ quanh GPS: chiếu vuông góc lên từng đoạn tuyến.
  const sy=111195, sx=sy*Math.cos(lat*Math.PI/180);
  if(Math.abs(sx)<1) return raw;
  const limit=Math.max(12,Math.min(30,accuracy+5));
  let best=null;
  for(const {a,b} of routeSnapSegments) {
    const ax=(a[0]-lng)*sx, ay=(a[1]-lat)*sy;
    const bx=(b[0]-lng)*sx, by=(b[1]-lat)*sy;
    if(Math.min(ax,bx)>limit || Math.max(ax,bx)<-limit || Math.min(ay,by)>limit || Math.max(ay,by)<-limit) continue;
    const dx=bx-ax, dy=by-ay, len2=dx*dx+dy*dy;
    if(!len2) continue;
    const t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/len2));
    const x=ax+t*dx, y=ay+t*dy, d=Math.hypot(x,y);
    if(d<=limit && (!best || d<best.offset)) best={lat:lat+y/sy,lng:lng+x/sx,snapped:true,offset:d};
  }
  return best || raw;
}
function refreshSnappedMarker(){
  if(!rawGPS || !state.myMarker) return;
  snapInfo=snapGPS(rawGPS.lat,rawGPS.lng,rawGPS.accuracy);
  state.myMarker.setLatLng([snapInfo.lat,snapInfo.lng]);
}

/* ================= VỊ TRÍ GPS ================= */

function drawMyLocation(lat, lng, accuracy) {
  rawGPS = {lat,lng,accuracy};
  snapInfo = snapGPS(lat,lng,accuracy);
  const pos = [snapInfo.lat, snapInfo.lng];
  const rawPos = [lat,lng];

  if (!state.myMarker) {
    state.myMarker = L.marker(pos, {
      icon: L.divIcon({className:'gps-arrow',iconSize:[38,38],iconAnchor:[19,19],
        html:'<svg xmlns="http://www.w3.org/2000/svg" width="38" height="38" viewBox="0 0 38 38"><circle cx="19" cy="19" r="18" fill="#2563eb" fill-opacity=".15"/><path d="M19 3 L33 33 L19 25 L5 33 Z" fill="#2563eb" stroke="white" stroke-width="2.5" stroke-linejoin="round"/></svg>'}),
      rotation: 0,
      rotateWithView: false,
      zIndexOffset: 2000,
      interactive: false
    }).addTo(state.map);

  } else {
    state.myMarker.setLatLng(pos);
  }

  if (!state.myCircle) {
    state.myCircle = L.circle(
      rawPos,
      {
        radius: Math.max(
          accuracy || 30,
          30
        ),
        color: '#ef4444',
        weight: 1,
        fillOpacity: .06
      }
    ).addTo(state.map);

  } else {
    state.myCircle
      .setLatLng(rawPos)
      .setRadius(
        Math.max(
          accuracy || 30,
          30
        )
      );
  }

  window.__myLatLng = { lat, lng };

  updateRadius();
}

/* ================= MÃ NHÂN VIÊN ================= */

function getEmployee() {
  try {
    const n = JSON.parse(
      localStorage.getItem('nv') || '{}'
    );

    if (n?.ma_nv) {
      return String(n.ma_nv);
    }
  } catch {}

  return (
    localStorage.getItem('ma_nv') ||
    new URLSearchParams(
      location.search
    ).get('ma_nv') ||
    ''
  );
}

/* ================= SUPABASE ================= */

let supa = null;

async function saveLocation(
  lat,
  lng,
  accuracy
) {
  if (
    Date.now() - state.lastSave < 20000
  ) return;

  state.lastSave = Date.now();

  const ma_nv = getEmployee();

  if (
    !ma_nv ||
    !window.supabase
  ) return;

  try {
    if (!supa) {
      const key =
        typeof window.getInternalKey === 'function'
          ? window.getInternalKey()
          : '';

      const res = await fetch(
        '/api/getConfig',
        {
          headers: {
            'x-internal-key': key
          }
        }
      );

      if (!res.ok) return;

      const cfg = await res.json();

      if (
        !cfg.url ||
        !cfg.anon
      ) return;

      supa = window.supabase.createClient(
        cfg.url,
        cfg.anon
      );
    }

    const { error } = await supa
      .from('kv_nhan_vien')
      .update({
        lat,
        lng,
        accuracy,
        updated_at:
          new Date().toISOString()
      })
      .eq('ma_nv', ma_nv);

    if (error) {
      console.warn(
        'Lưu GPS không thành công:',
        error.message
      );
    }

  } catch (err) {
    console.warn(
      'Không gửi được GPS:',
      err
    );
  }
}

/* ================= BẮT ĐẦU GPS ================= */

function startMyLocation(fitCombined = false) {
  fitCombined = fitCombined === true;
  let fitPending = true;
  if (!navigator.geolocation) {
    alert(
      'Trình duyệt không hỗ trợ GPS'
    );
    return;
  }

  if (!window.isSecureContext) {
    alert(
      'GPS cần trang HTTPS hoặc localhost.'
    );
    return;
  }

  const handle = pos => {
    const {
      latitude: lat,
      longitude: lng,
      accuracy
    } = pos.coords;


    drawMyLocation(
      lat,
      lng,
      accuracy
    );

    if (fitPending) {
      fitPending = false;
      if (fitCombined) fitAllLocations();
      else state.map.flyTo([lat,lng],16);
    }

    applyHeadingGPS(pos);
    rankMarkers();
    updateLabels();
    saveLocation(lat, lng, accuracy);
    announceNearCustomer();

    setStatus(
      `📍 GPS chính xác khoảng ` +
      `${Math.round(accuracy)} m` +
      (routeSnapSegments.length ? (snapInfo?.snapped ? ` · Bám tuyến (${Math.round(snapInfo.offset)} m)` : ` · GPS thực (chưa bám tuyến)`) : "") +
      ` · Hiển thị ${state.shown.length} khách`
    );
  };

  const error = e => {
    setStatus(
      '⚠️ GPS: ' +
      (
        e.message ||
        'Không thể lấy vị trí'
      )
    );
  };

  if (state.watch !== null) {
    navigator.geolocation.clearWatch(
      state.watch
    );
  }

  navigator.geolocation.getCurrentPosition(
    handle,
    error,
    {
      enableHighAccuracy: true,
      timeout: 30000,
      maximumAge: 0
    }
  );

  state.watch =
    navigator.geolocation.watchPosition(
      handle,
      error,
      {
        enableHighAccuracy: true,
        timeout: 30000,
        maximumAge: 2000
      }
    );

  localStorage.setItem(
    'my_loc_auto',
    '1'
  );
}

/* ================= CẤU HÌNH UI ================= */

function readUI() {
  return {
    theme:
      $('cfgTheme').value,

    markerSize:
      $('cfgMarkerSize').value,

    cluster:
      $('cfgCluster').checked,

    autoFit:
      $('cfgAutoFit').checked,

    color:
      $('cfgColor').checked,

    labels:
      $('cfgLabels').checked,

    voice:
      $('cfgVoice').checked,

    routes: false,

    radius:
      $('cfgRadius').checked,

    radiusKm: Math.max(
      1,
      Math.min(
        200,
        Number(
          $('cfgRadiusKm').value
        ) || 5
      )
    )
  };
}

function updateUI() {
  $('cfgTheme').value =
    STYLE_URLS[state.cfg.theme]
      ? state.cfg.theme
      : 'liberty';

  $('cfgMarkerSize').value =
    state.cfg.markerSize;

  for (const [ui, key] of [
    ['cfgCluster', 'cluster'],
    ['cfgAutoFit', 'autoFit'],
    ['cfgColor', 'color'],
    ['cfgLabels', 'labels'],
    ['cfgVoice', 'voice'],
    ['cfgRadius', 'radius']
  ]) {
    $(ui).checked = !!state.cfg[key];
  }

  $('cfgRadiusKm').value =
    state.cfg.radiusKm;
}

/* ================= GẮN SỰ KIỆN ================= */


/* Hiển thị GPS và toàn bộ khách hàng đang lọc trong cùng khung bản đồ. */
function fitAllLocations() {
  const bounds = L.latLngBounds(state.shown.map(p => [p.lat,p.lng]));
  if (state.myMarker) bounds.extend(state.myMarker.getLatLng());
  if (bounds.isValid()) state.map.fitBounds(bounds, {padding:[30,65],maxZoom:16,animate:false});
}
let routeVersion=0, routeController=null, loadedRouteOrder=null;
function cancelLoadedRoute(){
  routeVersion++;
  routeController?.abort(); routeController=null;
  loadedRouteOrder=null;
  routeSnapSegments=[];
  refreshSnappedMarker();
  state.routes?.clearLayers();
  $('routeSummary').hidden=true;
}
function routeSummary(text){ $('routeSummary').textContent=text; $('routeSummary').hidden=false; }
function getFreshGPS(){
  return new Promise((resolve,reject)=>{
    if(!navigator.geolocation || !window.isSecureContext) return reject(new Error('GPS cần HTTPS và quyền vị trí.'));
    navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:20000,maximumAge:0});
  });
}
async function reloadLocations() {
  const btn=$('routeOpen');
  if(btn.disabled)return;
  btn.disabled=true;
  cancelLoadedRoute();
  let version, timer;
  try {
    if(!await loadCheckins()){routeSummary('Không tải được dữ liệu khách hàng.');return;}
    fitAllLocations();
    version=routeVersion;
    routeSummary('Đang lấy GPS hiện tại…');
    const pos=await getFreshGPS();
    if(version!==routeVersion)return;
    const origin={lat:pos.coords.latitude,lng:pos.coords.longitude};
    drawMyLocation(origin.lat,origin.lng,pos.coords.accuracy);
    fitAllLocations();
    if(state.watch===null)startMyLocation(true);
    const pending=[...state.shown], ordered=[];
    if(!pending.length){routeSummary('Không có khách hàng để chỉ đường.');return;}
    if(pending.length>99){routeSummary('Vui lòng lọc tối đa 99 khách để tính tuyến.');return;}
    let current=origin;
    while(pending.length){
      let best=0;
      for(let i=1;i<pending.length;i++)if(distance(current,pending[i])<distance(current,pending[best]))best=i;
      current=pending.splice(best,1)[0];ordered.push(current);
    }
    routeSummary('Đang tính đường đi thực tế…');
    const ctrl=new AbortController();routeController=ctrl;
    timer=setTimeout(()=>ctrl.abort(),25000);
    const coords=[origin,...ordered].map(p=>`${p.lng},${p.lat}`).join(';');
    const response=await fetch(`https://routing.openstreetmap.de/routed-car/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=false`,{signal:ctrl.signal,credentials:'omit',referrerPolicy:'no-referrer'});
    if(!response.ok)throw new Error('HTTP '+response.status);
    const result=await response.json();
    if(version!==routeVersion)return;
    const route=result.routes?.[0];
    if(result.code!=='Ok'||!route?.geometry?.coordinates?.length)throw new Error('Không tìm được tuyến đường');
    const line=L.geoJSON(route.geometry,{style:{color:'#2563eb',weight:5,opacity:.9},interactive:false}).addTo(state.routes);
    setSnapRoute(route.geometry.coordinates);
    refreshSnappedMarker();
    loadedRouteOrder=ordered;rankMarkers();
    const bounds=line.getBounds().extend([origin.lat,origin.lng]);
    ordered.forEach(p=>bounds.extend([p.lat,p.lng]));
    if(state.myMarker)bounds.extend(state.myMarker.getLatLng());
    state.map.fitBounds(bounds,{padding:[35,75],maxZoom:16,animate:false});
    routeSummary(`${ordered.length} khách · ${(route.distance/1000).toFixed(1)} km · khoảng ${Math.round(route.duration/60)} phút (ô tô)`);
  }catch(err){
    if(version===undefined||version===routeVersion)routeSummary('Không tính được tuyến: '+(err.name==='AbortError'?'quá thời gian chờ':err.message||'Không lấy được GPS')+'. Bấm Load vị trí để thử lại.');
  }finally{clearTimeout(timer);routeController=null;btn.disabled=false;}
}
function bindUI() {
  $('routeOpen').onclick=reloadLocations;
  const debounce = (fn, ms = 250) => {
    let t;

    return () => {
      clearTimeout(t);
      t = setTimeout(fn, ms);
    };
  };

  $('filterStatus').addEventListener(
    'change',
    () => filterAndDraw(true)
  );

  for (const id of [
    'filterStaff',
    'q',
    'filterAddress'
  ]) {
    $(id).addEventListener(
      'input',
      debounce(
        () => filterAndDraw(true)
      )
    );
  }

  $('reload').addEventListener(
    'click',
    loadCheckins
  );

  $('btnMyLocation').addEventListener(
    'click',
    startMyLocation
  );

  $('btnNearest').addEventListener(
    'click',
    gotoNearestCustomer
  );

  $('btnSettings').addEventListener(
    'click',
    () => {
      $('mapConfigPanel').hidden =
        !$('mapConfigPanel').hidden;
    }
  );

  $('cfgSave').addEventListener(
    'click',
    () => {
      const previous = state.cfg;

      state.cfg = readUI();

      localStorage.setItem(
        CFG_KEY,
        JSON.stringify(state.cfg)
      );

      if (
        previous.theme !== state.cfg.theme
      ) {
        setTheme();
      }

      resetGroup();
      filterAndDraw(false);

      $('mapConfigPanel').hidden = true;

      setStatus(
        '✅ Đã lưu cấu hình · ' +
        state.shown.length +
        ' khách hàng'
      );
    }
  );

  window.locateMe = startMyLocation;

  window._fallbackLocate =
    startMyLocation;

  window.gotoNearestCustomer =
    gotoNearestCustomer;
}

/* ================= QUERY TỪ URL ================= */

function applyURL() {
  const p = new URLSearchParams(
    location.search
  );

  let q = p.get('q') || '';

  if (
    !q &&
    location.hash.includes('use_session=1')
  ) {
    try {
      q =
        sessionStorage.getItem(
          'map_query'
        ) || '';
    } catch {}
  }

  if (!q && (p.get('ids') || p.get('ma_kh'))) {
    q =
      'ma: ' +
      (p.get('ids') || p.get('ma_kh'))
        .split(',')
        .join(' ');
  }

  if (q) {
    $('q').value = q;
  }

  $('q').addEventListener(
    'input',
    () => {
      try {
        sessionStorage.setItem(
          'map_query',
          $('q').value
        );
      } catch {}
    }
  );
}

/* ================= KHỞI ĐỘNG ================= */

document.addEventListener(
  'DOMContentLoaded',
  async () => {
    try {
      if (!window.L) {
        throw Error(
          'Không tải được Leaflet'
        );
      }

      if (typeof window.checkLogin !== 'function') throw Error('Thiếu check_login.js');
      const loginOk = await window.checkLogin();
      if (!loginOk) throw Error('Phiên đăng nhập không hợp lệ.');
      const nv = typeof loginOk === 'object' ? loginOk : JSON.parse(localStorage.getItem('nv') || '{}');
      const maNv = String(nv.ma_nv || '').trim();
      if (!maNv) throw Error('Thiếu mã nhân viên đã đăng nhập.');
      const response = await fetch('/api/getConfig', {headers:{'x-internal-key': typeof window.getInternalKey === 'function' ? window.getInternalKey() : ''},cache:'no-store'});
      if (!response.ok) throw Error('Không tải được cấu hình xác thực: HTTP '+response.status);
      const config = await response.json();
      if (!config.url || !config.anon) throw Error('Thiếu cấu hình Supabase.');
      supa = window.supabase.createClient(config.url, config.anon);
      const {data: permissions,error: permissionError} = await supa.from('sql_phan_quyen_nhan_vien').select('duoc_xem').eq('ma_nv',maNv).eq('duong_dan','main.html').eq('id_chucnang','mapview').limit(2);
      if (permissionError) throw Error('Không kiểm tra được quyền bản đồ: '+permissionError.message);
      if (!permissions?.length || !permissions.every(p=>p.duoc_xem===true)) throw Error('Nhân viên chưa được cấp quyền mapview trong main.html.');
      makeMap();

      bindUI();

      updateUI();

      applyURL();

      if (window.configReady?.then) {
        try {
          await window.configReady;
        } catch (err) {
          console.warn(
            'ConfigReady:',
            err
          );
        }
      }

      await loadCheckins();

      fitAllLocations();
      startMyLocation(true);

    } catch (err) {
      setStatus(
        '❌ ' + err.message
      );

      mapError(
        err.message
      );
    }
  }
);

