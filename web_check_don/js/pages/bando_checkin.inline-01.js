
const ROW_CACHE_KEY = 'nv_checkin_last_rows';

(function init(){
  let rawRows = [];
  try{
    rawRows = JSON.parse(localStorage.getItem(ROW_CACHE_KEY)) || [];
  }catch(_){}

  if(!Array.isArray(rawRows)) rawRows = [];

  // Nền bản đồ OpenStreetMap: tải ô bản đồ khi người dùng xem.
  const map = L.map('map', {zoomControl:false}).setView([20.85,106.68], 12);
  L.control.zoom({position:'bottomright'}).addTo(map);
  const tileStatus = document.getElementById('tileStatus');
  const baseLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxNativeZoom:19,
    maxZoom:19,
    attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  });
  let tilesLoaded = 0;
  baseLayer.on('loading', ()=>{ tilesLoaded = 0; });
  baseLayer.on('tileload', ()=>{ tilesLoaded++; tileStatus.hidden=true; });
  baseLayer.on('tileerror', ()=>{ if(tilesLoaded===0) tileStatus.hidden=false; });
  baseLayer.on('load', ()=>{ if(tilesLoaded>0) tileStatus.hidden=true; });
  baseLayer.addTo(map);

  const shiftFilter  = document.getElementById('shiftFilter');
  const nvFilter     = document.getElementById('nvFilter');
  const countBadge   = document.getElementById('countBadge');

  // Parse ngày dd/MM/yyyy HH:mm
  function parseNgay(ngayRaw){
    if(!ngayRaw) return { ymd:null, hour:null };
    const match = String(ngayRaw).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):\d{2})?/);
    if(!match) return {ymd:null,hour:null};
    const [,d,m,y,h] = match;
    const ymd = `${y}-${m.padStart(2,"0")}-${d.padStart(2,"0")}`;
    const hour = h===undefined ? null : Number(h);
    return { ymd, hour };
  }

  const points = [];
  const markers = [];

  // ==========================
  //  CHUẨN BỊ ĐO KHOẢNG CÁCH
  // ==========================
  let measurePoints = [];          // [{latlng, index}]
  let measureLine = null;

  const resultDiv = L.control({ position: "topright" });
  resultDiv.onAdd = function () {
    this._div = L.DomUtil.create("div", "measure-result");
    this._div.style =
      "background: rgba(255,255,255,0.9); padding:8px 12px; border-radius:8px; font-size:13px; box-shadow:0 2px 6px rgba(0,0,0,0.2); display:none;";
    this._div.innerHTML = "";
    return this._div;
  };
  resultDiv.addTo(map);

  function updateMeasureUI(text) {
    resultDiv._div.style.display = "block";
    resultDiv._div.innerHTML = "<b>" + text + "</b>";
  }

  function resetMeasure() {
    measurePoints = [];
    if (measureLine) {
      map.removeLayer(measureLine);
      measureLine = null;
    }
    resultDiv._div.style.display = "none";
  }
  // ==========================

  function esc(value){
    return String(value ?? '').replace(/[&<>"']/g, ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  }
  rawRows.forEach((r, idx)=>{
    if(!r || typeof r!=='object') return;
    if(!r.lat || !r.lng) return;
    const lat = parseFloat(r.lat);
    const lng = parseFloat(r.lng);
    if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180) return;

    const { hour } = parseNgay(r.ngay);
    const stt = idx + 1;

    const icon = L.divIcon({
      html: `<div class="num-marker">${stt}</div>`,
      className:'num-marker-wrap',
      iconSize:[26,26],
      iconAnchor:[13,13]
    });

    const mk = L.marker([lat,lng], {icon}).bindPopup(`
      <b>${stt}. ${esc(r.ten_kh || r.ma_kh)}</b><br>
      Ngày: ${esc(r.ngay)}<br>
      Địa chỉ: ${esc(r.dia_chi)}<br>
      NV: ${esc(r.ten_nv || r.ma_nv)}
    `);

    mk.addTo(map);

    // 👉 CLICK VÀO MARKER ĐỂ ĐO KHOẢNG CÁCH
    mk.on("click", function () {
      const latlng = mk.getLatLng();

      // Nếu đã chọn 2 điểm rồi thì reset và bắt đầu lại
      if (measurePoints.length === 2) {
        resetMeasure();
      }

      measurePoints.push({ latlng, index: stt });

      if (measurePoints.length === 1) {
        // Mới chọn điểm đầu
        updateMeasureUI("Đã chọn điểm đầu: #" + stt);
      } else if (measurePoints.length === 2) {
        // Đã có 2 điểm → tính khoảng cách
        const a = measurePoints[0];
        const b = measurePoints[1];

        if (measureLine) {
          map.removeLayer(measureLine);
        }
        measureLine = L.polyline([a.latlng, b.latlng], {
          color: "#111",
          weight: 3,
          dashArray: "6,4"
        }).addTo(map);

        const km = a.latlng.distanceTo(b.latlng) / 1000;
        const kmText = km.toFixed(2) + " km";

        updateMeasureUI(
          "Từ điểm #" + a.index + " → #" + b.index + ": " + kmText
        );
      }
    });

    markers.push(mk);
    points.push({
      row:r, marker:mk,
      hour,
      ma_nv:r.ma_nv || "",
      stt
    });
  });

  // Fit map khi load
  if(markers.length){
    const grp = L.featureGroup(markers);
    map.fitBounds(grp.getBounds(), {padding:[40,40], maxZoom:17});
  }

  // Danh sách NV
  const nvSet = new Map();
  points.forEach(p=>{
    if(p.ma_nv && !nvSet.has(p.ma_nv)) nvSet.set(p.ma_nv, p.row.ten_nv || "");
  });
  nvSet.forEach((ten,ma)=>{
    const opt=document.createElement("option");
    opt.value=ma;
    opt.textContent=ten?`${ma} - ${ten}`:ma;
    nvFilter.appendChild(opt);
  });

  function applyFilter(){
    const fShift= shiftFilter.value;
    const fNv   = nvFilter.value;

    const visible = [];

    points.forEach(p=>{
      let ok=true;

      if(ok && fShift){
        if(p.hour!=null){
          if(fShift==="morning" && p.hour>=12) ok=false;
          if(fShift==="afternoon" && p.hour<12) ok=false;
        }
      }

      if(ok && fNv){
        if(p.ma_nv!==fNv) ok=false;
      }

      if(ok){
        if(!map.hasLayer(p.marker)) p.marker.addTo(map);
        visible.push(p.marker);
      }else{
        if(map.hasLayer(p.marker)) map.removeLayer(p.marker);
      }
    });

    countBadge.textContent = visible.length;

    if(visible.length){
      const grp = L.featureGroup(visible);
      map.fitBounds(grp.getBounds(), {padding:[40,40], maxZoom:17});
    }

    // Khi lọc lại nên reset đo khoảng cách
    resetMeasure();
  }

  shiftFilter.addEventListener("change", applyFilter);
  nvFilter.addEventListener("change", applyFilter);

  countBadge.textContent = markers.length;
})();
