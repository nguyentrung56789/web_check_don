
    const CFG_CACHE_KEY = 'nv_checkin_cfg_v5';



    let supa = null;

    let nhanVienOptions = [];
    let selectedMaNvList = [];

    let analysisRows = null;
    let analysisStats = [];


    const $ = (selector) =>
      document.querySelector(selector);

    const maNvMulti =
      $('#maNvMulti');

    const maNvMultiBtn =
      $('#maNvMultiBtn');

    const maNvMultiMenu =
      $('#maNvMultiMenu');

    const maNvAllCheck =
      $('#maNvAllCheck');

    const maNvOptionList =
      $('#maNvOptionList');

    const analysisTypeEl =
      $('#analysisType');

    const analysisDaysEl =
      $('#analysisDays');

    const analysisCustomerEl =
      $('#analysisCustomer');

    const analysisCustomerListEl =
      $('#analysisCustomerList');

    const analysisStatusEl =
      $('#analysisStatus');

    const analysisResultEl =
      $('#analysisResult');



    const btnCopyAnalysis =
      $('#btnCopyAnalysis');

    const btnReloadAnalysis =
      $('#btnReloadAnalysis');
const kpiCustomers =
      $('#kpiCustomers');

    const kpiRecent30 =
      $('#kpiRecent30');

    const kpiInactive60 =
      $('#kpiInactive60');

    const kpiRisk =
      $('#kpiRisk');


    function escapeHtml(value) {
      return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
    }


    function normalizeText(value) {
      return String(value || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(
          /[\u0300-\u036f]/g,
          ''
        );
    }


    /*
      Chỉ kiểm tra đã đăng nhập.
      Không kiểm tra role / quyền riêng.
    */
    async function checkCurrentLogin() {

      if (
        typeof window.checkLogin !==
        'function'
      ) {
        throw new Error(
          'Không tìm thấy check_login.js'
        );
      }

      const loginOk =
        await window.checkLogin();

      if (!loginOk) {
        throw new Error(
          'Not logged in'
        );
      }

      return loginOk;
    }


    async function getSbConfig() {

      try {
        const raw =
          localStorage.getItem(
            CFG_CACHE_KEY
          );

        if (raw) {
          const cached =
            JSON.parse(raw);

          if (
            cached &&
            cached.url &&
            (
              cached.anon ||
              cached.role
            )
          ) {
            return cached;
          }
        }
      } catch (_) {}


      const internalKey =
        typeof window.getInternalKey ===
        'function'
          ? window.getInternalKey()
          : '';


      const response =
        await fetch(
          '/api/getConfig',
          {
            headers: {
              'x-internal-key':
                internalKey
            }
          }
        );


      if (!response.ok) {
        throw new Error(
          'Không lấy được config hệ thống'
        );
      }


      const cfg =
        await response.json();


      const result = {
        url: cfg.url,
        anon: cfg.anon,
        role: cfg.role || null
      };


      if (
        !result.url ||
        !(
          result.anon ||
          result.role
        )
      ) {
        throw new Error(
          'Config thiếu url / apiKey'
        );
      }


      try {
        localStorage.setItem(
          CFG_CACHE_KEY,
          JSON.stringify(result)
        );
      } catch (_) {}


      return result;
    }


    async function ensureSupa() {

      if (supa) {
        return supa;
      }

      const cfg =
        await getSbConfig();

      const apiKey =
        cfg.role ||
        cfg.anon;

      supa =
        window.supabase.createClient(
          cfg.url,
          apiKey,
          {
            auth: {
              persistSession: false
            }
          }
        );

      return supa;
    }


    function parseCheckinDate(raw) {

      const value =
        String(raw || '')
          .trim();

      if (!value) {
        return null;
      }


      const match =
        value.match(
          /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/
        );


      if (match) {

        const date =
          new Date(
            Number(match[3]),
            Number(match[2]) - 1,
            Number(match[1]),
            Number(match[4] || 0),
            Number(match[5] || 0),
            Number(match[6] || 0)
          );

        return isNaN(date.getTime())
          ? null
          : date;
      }


      const date =
        new Date(value);

      return isNaN(date.getTime())
        ? null
        : date;
    }


    function formatDateVN(date) {

      if (!date) {
        return '';
      }

      return date.toLocaleDateString(
        'vi-VN'
      );
    }


    function renderNhanVien() {

      maNvOptionList.innerHTML =
        '';


      nhanVienOptions.forEach(
        (nv) => {

          const label =
            document.createElement(
              'label'
            );

          label.className =
            'multi-option';


          const checked =
            selectedMaNvList.includes(
              nv.ma_nv
            )
              ? 'checked'
              : '';


          label.innerHTML = `
            <input
              type="checkbox"
              class="ma-nv-check"
              value="${escapeHtml(nv.ma_nv)}"
              ${checked}
            />

            <span>
              ${escapeHtml(
                nv.ten_nv ||
                nv.ma_nv
              )}
            </span>
          `;


          maNvOptionList.appendChild(
            label
          );
        }
      );


      maNvAllCheck.checked =
        selectedMaNvList.length ===
        0;


      updateNhanVienText();
    }


    function updateNhanVienText() {

      if (
        selectedMaNvList.length ===
        0
      ) {
        maNvMultiBtn.textContent =
          'Tất cả nhân viên';

        return;
      }


      const names =
        selectedMaNvList.map(
          (ma) => {

            const nv =
              nhanVienOptions.find(
                x =>
                  x.ma_nv === ma
              );

            return nv
              ? (
                  nv.ten_nv ||
                  ma
                )
              : ma;
          }
        );


      maNvMultiBtn.textContent =
        names.join(', ');
    }


    const owners=new Map(), profiles=new Map(), staffNames=new Map();
let canTransfer=false, allVisits=[], loaded=false, busy=false, saving=false;
const clean=v=>String(v??'').trim();
const staffName=code=>staffNames.get(code)||code||'Chưa gán';
const apiCall=async(action,args)=>(await import('/js/session_client.js?v=20261220-session')).sessionApi(action,args);

async function pageRows(table,columns,by){
  const sb=await ensureSupa(), rows=[];
  for(let start=0;;start+=1000){
    let query=sb.from(table).select(columns);
    for(const col of by)query=query.order(col,{ascending:true});
    const {data,error}=await query.range(start,start+999);
    if(error)throw error;
    rows.push(...data);
    if(data.length<1000)return rows;
  }
}
async function reloadData(){
  if(busy||saving)return;
  busy=true;
  btnReloadAnalysis.disabled=true;
  analysisStatusEl.textContent='Đang tải hồ sơ và lượt ghé…';
  try{
    const [visits,customers,employees,assign]=await Promise.all([
      pageRows('nv_checkin','ma_kh,ten_kh,dia_chi,ma_nv,ten_nv,ngay',['ma_kh','ngay','ma_nv']),
      pageRows('sql_nv_checkin_khach_hang','ma_kh,ten_kh,ma_nv,ten_nhan_vien,dien_thoai,dia_chi,lat,lng',['ma_kh']),
      pageRows('kv_nhan_vien','ma_nv,ten_nv,hoat_dong',['ten_nv','ma_nv']),
      apiCall('salon_owners')
    ]);
    if(!Array.isArray(assign.rows))throw Error('Chưa nhận được phân công');
    owners.clear();profiles.clear();staffNames.clear();
    nhanVienOptions=employees.filter(e=>clean(e.ma_nv));
    for(const e of nhanVienOptions)staffNames.set(clean(e.ma_nv),clean(e.ten_nv));
    for(const c of customers){
      const code=clean(c.ma_kh);
      profiles.set(code,c);owners.set(code,clean(c.ma_nv));
    }
    for(const a of assign.rows)owners.set(clean(a.ma_kh),clean(a.ma_nv));
    canTransfer=assign.canTransfer===true;
    allVisits=visits;
    loaded=true;
    renderNhanVien();
    recalculate();
  } catch(error){
    analysisStatusEl.textContent='Không tải được dữ liệu. '+error.message;
    if(!loaded)analysisResultEl.innerHTML='<div class="empty">Hãy bấm Tải lại dữ liệu.</div>';
  } finally {busy=false;btnReloadAnalysis.disabled=false;}
}
function recalculate(){
  if(!loaded)return;
  const selected=new Set(selectedMaNvList);
  analysisRows=allVisits.filter(r=>!selected.size||selected.has(clean(r.ma_nv)));
  analysisStats=buildAnalysisStats(analysisRows);
  fillCustomerList();runAnalysis();
}
function dayVN(){
  const d=new Date(Date.now()+7*3600000);
  return Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate());
}
function diffDays(date){
  return Math.round((dayVN()-Date.UTC(date.getFullYear(),date.getMonth(),date.getDate()))/86400000);
}
function buildAnalysisStats(rows){
  const groups=new Map();
  for(const r of rows){
    const date=parseCheckinDate(r.ngay),key=customerKey(r);
    if(!date||diffDays(date)<0||key==='TEN:|')continue;
    const code=clean(r.ma_kh),c=profiles.get(code)||{};
    if(!groups.has(key))groups.set(key,{ma_kh:code,ten_kh:c.ten_kh||r.ten_kh,dia_chi:c.dia_chi||r.dia_chi,dien_thoai:c.dien_thoai||'',visits:[]});
    const item=groups.get(key);
    item.ten_kh ||= r.ten_kh;item.dia_chi ||= r.dia_chi;
    item.visits.push({date,code:clean(r.ma_nv),name:clean(r.ten_nv),age:diffDays(date)});
  }
  return [...groups.values()].map(item=>{
    const v=item.visits.sort((a,b)=>b.date-a.date),counts=new Map(),gaps=[];
    v.forEach((x,i)=>{
      const name=x.name||staffName(x.code);
      counts.set(name,(counts.get(name)||0)+1);
      if(i&&x.age>v[i-1].age)gaps.push(x.age-v[i-1].age);
    });
    const avgGap=gaps.length?gaps.reduce((s,n)=>s+n,0)/gaps.length:null;
    const daysSinceLast=v[0].age;
    return {...item,avgGap,daysSinceLast,count:v.length,lastDate:v[0].date,
      topEmployee:[...counts].sort((a,b)=>b[1]-a[1])[0][0],
      isRisk:v.length>=3&&daysSinceLast>=30&&(avgGap?daysSinceLast>2*avgGap:daysSinceLast>=60)};
  });
}
function customerKey(row) {

      const ma =
        String(
          row.ma_kh || ''
        ).trim();


      if (ma) {
        return (
          'MA:' +
          ma
        );
      }


      return (
        'TEN:' +
        String(
          row.ten_kh || ''
        ).trim() +
        '|' +
        String(
          row.dia_chi || ''
        ).trim()
      );
    }


    function updateKPIs() {
      const period=Number(analysisDaysEl.value);
      if(kpiRecent30.previousElementSibling)kpiRecent30.previousElementSibling.textContent='Có ghé trong '+period+' ngày';
      if(kpiInactive60.previousElementSibling)kpiInactive60.previousElementSibling.textContent='≥ '+period+' ngày chưa ghé';

      kpiCustomers.textContent =
        analysisStats
          .length
          .toLocaleString(
            'vi-VN'
          );


      kpiRecent30.textContent =
        analysisStats
          .filter(
            x =>
              x.daysSinceLast < period
          )
          .length
          .toLocaleString(
            'vi-VN'
          );


      kpiInactive60.textContent =
        analysisStats
          .filter(
            x =>
              x.daysSinceLast >= period
          )
          .length
          .toLocaleString(
            'vi-VN'
          );


      kpiRisk.textContent =
        analysisStats
          .filter(
            x =>
              x.isRisk
          )
          .length
          .toLocaleString(
            'vi-VN'
          );
    }


    function fillCustomerList() {

      analysisCustomerListEl.innerHTML =
        '';


      analysisStats
        .slice()
        .sort(
          (a, b) =>
            String(
              a.ten_kh ||
              a.ma_kh
            )
            .localeCompare(
              String(
                b.ten_kh ||
                b.ma_kh
              ),
              'vi'
            )
        )
        .forEach(
          (item) => {

            const option =
              document.createElement(
                'option'
              );


            option.value =
              [
                item.ma_kh,
                item.ten_kh
              ]
              .filter(Boolean)
              .join(' - ');


            analysisCustomerListEl
              .appendChild(
                option
              );
          }
        );
    }


    let display=[],fields=[],page=0,sortKey='',direction=1;
const limit=50,esc=escapeHtml;
function customerNameWithMap(item){
  const code=clean(item.ma_kh);
  const name=esc(item.ten_kh||code||'—');
  const profile=code&&profiles.get(code);
  if(!profile)return name;
  const lat=Number(profile.lat),lng=Number(profile.lng);
  if(!Number.isFinite(lat)||!Number.isFinite(lng)||lat<7||lat>25||lng<100||lng>112)return name;
  const href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(lat+','+lng);
  return `<span class="customer-with-map"><a class="customer-map-pin" href="${href}" target="_blank" rel="noopener noreferrer" title="Mở Google Maps" aria-label="Mở vị trí ${name} trên Google Maps"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 5.2-8 12-8 12S4 15.2 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.7"/></svg></a><span>${name}</span></span>`;
}
function ownerPicker(item){
  const code=owners.get(item.ma_kh)||'';
  if(!item.ma_kh)return 'Thiếu mã KH';
  const label=staffName(code);
  if(!canTransfer)return '<span class="owner">'+esc(label)+'</span>';
  return '<select class="owner" aria-label="Chuyển nhân viên cho '+esc(item.ten_kh||item.ma_kh)+'" '+(saving?'disabled':'')+'>'+
    '<option selected disabled value="'+esc(code)+'">'+esc(label)+'</option>'+
    nhanVienOptions.filter(e=>e.hoat_dong===true&&e.ma_nv!==code).map(e=>'<option value="'+esc(e.ma_nv)+'">'+esc(e.ten_nv||e.ma_nv)+'</option>').join('')+'</select>';
}
function historyHTML(item){
  const visits=item.periodVisits ?? item.visits;
  const days=Number(analysisDaysEl.value);
  const title=visits.length+' lượt · '+new Set(visits.map(x=>x.age)).size+' ngày ghé'+
    (item.periodVisits?' trong '+days+' ngày qua':'');
  return '<div class="timeline"><b>'+title+'</b><ol>'+
    visits.map(v=>'<li><time>'+formatDateVN(v.date)+' <strong>'+v.date.toTimeString().slice(0,5)+'</strong></time> <span>'+esc(v.name||staffName(v.code))+'</span></li>').join('')+'</ol></div>';
}
async function transfer(el,item){
  const previous=owners.get(item.ma_kh)||'',to=el.value;
  el.value=previous;
  if(!canTransfer||saving||busy||!to||previous===to)return;
  if(!confirm('Chuyển '+(item.ten_kh||item.ma_kh)+' ('+item.ma_kh+') từ '+staffName(previous)+' sang '+staffName(to)+'?'))return;
  saving=true;
  analysisResultEl.querySelectorAll('select.owner').forEach(e=>e.disabled=true);
  analysisStatusEl.textContent='Đang lưu phân công…';
  try{
    const result=await apiCall('salon_transfer',{previous,to,customer:item.ma_kh});
    if(!result.ok&&!result.conflict)throw Error('Chưa nhận được xác nhận lưu.');
    owners.set(item.ma_kh,result.owner);
    analysisStatusEl.textContent=result.conflict?'Người phụ trách đã thay đổi. Vui lòng chọn lại.':'Đã chuyển '+item.ten_kh+' sang '+staffName(result.owner)+'.';
  }catch(err){analysisStatusEl.textContent='Chưa xác nhận được thay đổi. '+err.message;}
  finally{
    saving=false;
    analysisResultEl.querySelectorAll('select.owner').forEach(e=>{
      e.disabled=false;
      if(e.closest('[data-customer]')?.dataset.customer===item.ma_kh)e.outerHTML=ownerPicker(item);
    });
  }
}
function drawPage(){
  if(!display.length){analysisResultEl.innerHTML='<div class="empty">Không có khách phù hợp.</div>';return;}
  const start=page*limit, subset=display.slice(start,start+limit);
  const head=fields.map(([k,title])=>'<th><button data-sort="'+k+'">'+esc(title)+(sortKey===k?(direction>0?' ↑':' ↓'):' ↕')+'</button></th>').join('');
  const body=subset.map((item,i)=>{
    const cells=fields.map(([key,title,value,html])=>'<td data-label="'+esc(title)+'">'+(html?html(item):esc(value(item)??'—'))+'</td>').join('');
    return '<tr data-index="'+(start+i)+'" data-customer="'+esc(item.ma_kh)+'"><td><button class="expand" aria-expanded="false" aria-label="Lịch sử '+esc(item.ten_kh)+'">›</button> '+(start+i+1)+'</td>'+cells+'</tr>';
  }).join('');
  analysisResultEl.innerHTML='<table id="analysisTable"><thead><tr><th>#</th>'+head+'</tr></thead><tbody>'+body+'</tbody></table>';
  const pager=document.getElementById('reportPager');
  pager.innerHTML='<span>'+(start+1)+'–'+(start+subset.length)+' / '+display.length+' khách</span><button data-p="-1" '+(!page?'disabled':'')+'>‹ Trước</button><button data-p="1" '+(start+limit>=display.length?'disabled':'')+'>Sau ›</button>';
  analysisResultEl.scrollTop=0;
  analysisResultEl.scrollLeft=0;
}
function report(type){
  const days=Number(analysisDaysEl.value);
  fields=[['name','Khách',i=>i.ten_kh,customerNameWithMap],['code','Mã KH',i=>i.ma_kh],['owner','NV phụ trách',i=>staffName(owners.get(i.ma_kh)),ownerPicker],
    ['tel','Điện thoại',i=>i.dien_thoai||'—'],['address','Địa chỉ',i=>i.dia_chi]];
  const last=['last','Lần gần nhất',i=>i.lastDate.getTime(),i=>formatDateVN(i.lastDate)];
  const gap=['gap','Chưa ghé',i=>i.daysSinceLast,i=>i.daysSinceLast+' ngày'];
  const total=['total','Tổng lần',i=>i.count];
  if(type==='all'){
    display=analysisStats.slice().sort((a,b)=>b.count-a.count);fields.push(total,last,['most','NV ghé nhiều',i=>i.topEmployee]);
  }else if(type==='frequent'){
    display=analysisStats.map(i=>{
      const periodVisits=i.visits.filter(v=>v.age>=0&&v.age<days);
      return {...i,periodVisits,period:periodVisits.length};
    }).filter(i=>i.period).sort((a,b)=>b.period-a.period||b.count-a.count);
    fields.push(['period',days+' ngày',i=>i.period],total,last,['most','NV ghé nhiều',i=>i.topEmployee]);
  }else{
    display=analysisStats.filter(i=>type==='risk'?i.isRisk:i.daysSinceLast>=days).sort((a,b)=>b.daysSinceLast-a.daysSinceLast);
    if(type==='inactive')fields.push(last,gap,total);
    else fields.push(gap,['avg','Nhịp TB',i=>i.avgGap||0,i=>i.avgGap?Math.round(i.avgGap)+' ngày':'—'],total,
      ['risk','Mức',i=>riskLevel(i).text,i=>'<span class="'+riskLevel(i).cls+'">'+riskLevel(i).text+'</span>']);
  }
  if(type==='frequent'){
    const n=display.reduce((sum,i)=>sum+i.period,0);
    analysisStatusEl.textContent=days+' ngày qua · '+display.length.toLocaleString('vi-VN')+' khách · '+n.toLocaleString('vi-VN')+' lượt ghé';
  }
  page=0;sortKey='';drawPage();
}
function riskLevel(item) {

      if (!item.isRisk) {

        return {
          text:
            'Bình thường',

          cls:
            'risk-ok'
        };
      }


      if (
        item.daysSinceLast >=
          90 ||
        (
          item.avgGap &&
          item.daysSinceLast >
            item.avgGap * 4
        )
      ) {

        return {
          text:
            'Cao',

          cls:
            'risk-high'
        };
      }


      return {
        text:
          'Cần chú ý',

        cls:
          'risk-mid'
      };
    }


    function findCustomer() {

      const query =
        normalizeText(
          analysisCustomerEl.value
        );


      if (!query) {
        return null;
      }


      let found =
        analysisStats.find(
          item =>
            normalizeText(
              item.ma_kh
            ) === query
        );


      if (found) {
        return found;
      }


      found =
        analysisStats.find(
          item =>
            normalizeText(
              item.ten_kh
            ) === query
        );


      if (found) {
        return found;
      }


      return (
        analysisStats.find(
          item =>
            normalizeText(
              item.ma_kh
            ).includes(query) ||

            normalizeText(
              item.ten_kh
            ).includes(query) ||

            normalizeText(
              `${item.ma_kh} - ${item.ten_kh}`
            ).includes(query)
        ) ||
        null
      );
    }


    function followupMessage(
      item
    ) {

      const name =
        item.ten_kh
          ? (
              ' ' +
              item.ten_kh
            )
          : '';


      if (
        item.isRisk ||
        item.daysSinceLast >=
          90
      ) {

        return (
          `Anh/chị${name} ơi, ` +
          `lâu rồi bên em chưa có dịp ghé thăm. ` +
          `Dạo này công việc bên mình thế nào ạ? ` +
          `Có gì cần bên em hỗ trợ anh/chị cứ nhắn em nhé.`
        );
      }


      if (
        item.daysSinceLast >=
        60
      ) {

        return (
          `Anh/chị${name} ơi, ` +
          `dạo này bên mình công việc ổn không ạ? ` +
          `Cũng một thời gian rồi em chưa ghé nên em hỏi thăm anh/chị một chút.`
        );
      }


      if (
        item.daysSinceLast >=
        30
      ) {

        return (
          `Anh/chị${name} ơi, ` +
          `dạo này bên mình làm ăn thế nào ạ? ` +
          `Em hỏi thăm xem gần đây có gì bên em hỗ trợ được cho anh/chị không.`
        );
      }


      return (
        `Anh/chị${name} ơi, ` +
        `dạo này công việc bên mình ổn chứ ạ? ` +
        `Có gì cần bên em hỗ trợ anh/chị cứ nhắn em nhé.`
      );
    }


    function renderCustomer(
      withFollowup = false
    ) {

      const item =
        findCustomer();


      if (!item) {

        analysisResultEl.innerHTML = `
          <div class="empty">
            Không tìm thấy khách.
            Hãy nhập mã KH hoặc tên khách.
          </div>
        `;

        return;
      }


      const risk =
        riskLevel(
          item
        );


      let assessment =
        'Tần suất chăm sóc đang ở mức bình thường.';


      if (item.isRisk) {

        assessment =
          'Khách có dấu hiệu giảm tần suất chăm sóc và có nguy cơ mất khách.';

      } else if (
        item.daysSinceLast >=
        60
      ) {

        assessment =
          'Đã khá lâu chưa được ghé, nên ưu tiên hỏi thăm.';

      } else if (
        item.daysSinceLast <=
        30
      ) {

        assessment =
          'Khách đang được chăm sóc khá gần đây.';
      }


      analysisResultEl.innerHTML = `
        <div class="customer-card">

          <h3>${customerNameWithMap(item)}</h3>

          <div data-customer="${esc(item.ma_kh)}">Nhân viên phụ trách ${ownerPicker(item)}</div>${historyHTML(item)}<div class="customer-grid">

            <div class="customer-item">
              <span>Mã KH</span>
              <strong>
                ${escapeHtml(
                  item.ma_kh ||
                  '—'
                )}
              </strong>
            </div>

            <div class="customer-item">
              <span>Điện thoại</span>
              <strong>
                ${escapeHtml(
                  item.dien_thoai ||
                  '—'
                )}
              </strong>
            </div>

            <div class="customer-item">
              <span>Địa chỉ</span>
              <strong>
                ${escapeHtml(
                  item.dia_chi ||
                  '—'
                )}
              </strong>
            </div>

            <div class="customer-item">
              <span>Tổng lượt check-in</span>
              <strong>
                ${item.count}
              </strong>
            </div>

            <div class="customer-item">
              <span>Lần gần nhất</span>
              <strong>
                ${formatDateVN(
                  item.lastDate
                )}
              </strong>
            </div>

            <div class="customer-item">
              <span>Số ngày chưa ghé</span>
              <strong>
                ${item.daysSinceLast}
              </strong>
            </div>

            <div class="customer-item">
              <span>Nhịp ghé trung bình</span>
              <strong>
                ${
                  item.avgGap
                    ? (
                        Math.round(
                          item.avgGap
                        ) +
                        ' ngày'
                      )
                    : 'Chưa đủ dữ liệu'
                }
              </strong>
            </div>

            <div class="customer-item">
              <span>Mức nguy cơ</span>
              <strong
                class="${risk.cls}"
              >
                ${risk.text}
              </strong>
            </div>

          </div>


          <div class="followup">

            ${escapeHtml(
              assessment
            )}

            ${
              withFollowup
                ? `

Gợi ý hỏi thăm:
${escapeHtml(
  followupMessage(item)
)}
                `
                : ''
            }

          </div>

        </div>
      `;
    }


    
function runAnalysis(){
  updateControlState();
  if(!loaded)return;
  const expanded=analysisTypeEl.value==='frequent'
    ? new Set(Array.from(analysisResultEl.querySelectorAll('tr.open[data-customer]'),tr=>tr.dataset.customer).filter(Boolean))
    : new Set();
  updateKPIs();
  document.getElementById('reportPager').innerHTML='';
  analysisStatusEl.textContent=analysisStats.length.toLocaleString('vi-VN')+' khách có lịch sử · '+analysisRows.length.toLocaleString('vi-VN')+' lượt check-in';
  const type=analysisTypeEl.value;
  if(['customer','followup'].includes(type)){
    display=[];renderCustomer(type==='followup');
  }else {
    report(type);
    if(expanded.size) for(const row of analysisResultEl.querySelectorAll('tr[data-customer]')){
      if(expanded.has(row.dataset.customer))row.querySelector('.expand').click();
    }
  }
}
function bindReport(){
  const pager=document.getElementById('reportPager');
  pager.onclick=e=>{if(e.target.dataset.p){page+=Number(e.target.dataset.p);drawPage();}};
  analysisResultEl.addEventListener('change',e=>{
    if(!e.target.matches('select.owner'))return;
    const code=e.target.closest('[data-customer]').dataset.customer;
    const item=analysisStats.find(i=>i.ma_kh===code);
    if(item)void transfer(e.target,item);
  });
  analysisResultEl.addEventListener('click',e=>{
    const sort=e.target.closest('[data-sort]');
    if(sort){
      const key=sort.dataset.sort;
      direction=key===sortKey?-direction:1; sortKey=key;
      const value=fields.find(f=>f[0]===key)[2];
      const collator=new Intl.Collator('vi',{numeric:true,sensitivity:'base'});
      display.sort((a,b)=>direction*collator.compare(value(a)??'',value(b)??''));
      page=0;drawPage();return;
    }
    const row=e.target.closest('tr[data-index]');
    if(!row||e.target.closest('select,option,a'))return;
    const btn=row.querySelector('.expand');
    if(row.nextElementSibling?.classList.contains('history')){
      row.nextElementSibling.remove();btn.setAttribute('aria-expanded','false');row.classList.remove('open');return;
    }
    const details=document.createElement('tr');
    details.className='history';
    details.innerHTML='<td colspan="'+(fields.length+1)+'">'+historyHTML(display[Number(row.dataset.index)])+'</td>';
    row.after(details);btn.setAttribute('aria-expanded','true');row.classList.add('open');
  });
  document.querySelectorAll('.kpi').forEach((el,i)=>{
    el.setAttribute('role','button');el.tabIndex=0;
    el.onclick=()=>{
      analysisTypeEl.value=['frequent','frequent','inactive','risk'][i];
      if(i===0){analysisTypeEl.value='all';runAnalysis();return;}
      
      runAnalysis();
    };
    el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();el.click();}};
  });
}
async function copyAnalysis() {

      const text=display.length?[fields.map(f=>f[1]).join('\t'),...display.map(item=>fields.map(([k,,get])=>k==='last'?formatDateVN(item.lastDate):get(item)).join('\t'))].join('\n'):analysisResultEl.innerText.trim();


      if (!text) {
        return;
      }


      try {

        await navigator.clipboard
          .writeText(
            text
          );


        analysisStatusEl.textContent =
          '✅ Đã sao chép kết quả.';

      } catch (_) {

        const textarea =
          document.createElement(
            'textarea'
          );


        textarea.value =
          text;


        document.body
          .appendChild(
            textarea
          );


        textarea.select();


        document.execCommand(
          'copy'
        );


        textarea.remove();


        analysisStatusEl.textContent =
          '✅ Đã sao chép kết quả.';
      }
    }


    function updateControlState() {

      const type =
        analysisTypeEl.value;


      const needCustomer =
        type ===
          'customer' ||
        type ===
          'followup';


      analysisCustomerEl.disabled =
        !needCustomer;


      analysisDaysEl.disabled = needCustomer || type==='risk' || type==='all';
      analysisDaysEl.hidden = analysisDaysEl.disabled;
      const hint = document.getElementById('periodHint');
      if(hint){
        hint.hidden = !['risk','all'].includes(type);
        hint.textContent = type==='risk'?'Theo nhịp ghé và mốc 30 ngày':'Toàn bộ lịch sử';
      }
    }


    function bindEvents() {

      maNvMultiBtn.addEventListener(
        'click',
        event => {

          event.stopPropagation();

          maNvMulti.classList
            .toggle(
              'open'
            );
        }
      );


      maNvMultiMenu.addEventListener(
        'click',
        event => {

          event.stopPropagation();
        }
      );


      document.addEventListener(
        'click',
        () => {

          maNvMulti.classList
            .remove(
              'open'
            );
        }
      );


      maNvAllCheck.addEventListener(
        'change',
        () => {

          if (
            maNvAllCheck.checked
          ) {

            selectedMaNvList =
              [];


            document
              .querySelectorAll(
                '.ma-nv-check'
              )
              .forEach(
                checkbox => {

                  checkbox.checked =
                    false;
                }
              );


            updateNhanVienText();

            recalculate();
          }
        }
      );


      maNvOptionList.addEventListener(
        'change',
        event => {

          const target =
            event.target;


          if (
            !(
              target instanceof
              HTMLInputElement
            ) ||
            !target.classList.contains(
              'ma-nv-check'
            )
          ) {
            return;
          }


          const ma =
            String(
              target.value ||
              ''
            ).trim();


          if (target.checked) {

            if (
              !selectedMaNvList.includes(
                ma
              )
            ) {
              selectedMaNvList.push(
                ma
              );
            }

          } else {

            selectedMaNvList =
              selectedMaNvList.filter(
                x =>
                  x !== ma
              );
          }


          maNvAllCheck.checked =
            selectedMaNvList.length ===
            0;


          updateNhanVienText();

          recalculate();
        }
      );


      
  bindReport();
  analysisTypeEl.onchange=runAnalysis;
  analysisDaysEl.onchange=runAnalysis;
  btnReloadAnalysis.onclick=reloadData;
  btnCopyAnalysis.onclick=copyAnalysis;
  let timer;
  analysisCustomerEl.oninput=()=>{clearTimeout(timer);timer=setTimeout(runAnalysis,160);};
  analysisCustomerEl.onchange=runAnalysis;
  updateControlState();
}
async function init() {

      let authenticated =
        false;


      try {

        const login =
          await checkCurrentLogin();


        if (!login) {
          return;
        }


        authenticated =
          true;


        document.body
          .classList
          .add(
            'ready'
          );


        bindEvents(); await reloadData();


      } catch (error) {

        console.error(
          '[PHAN_TICH_CHECKIN]',
          error
        );


        if (!authenticated) {

          if (
            typeof window.logoutCheck ===
            'function'
          ) {

            window.logoutCheck(
              error?.message ||
              'Không kiểm tra được đăng nhập'
            );

          } else {

            location.replace(
              './login.html'
            );
          }


          return;
        }


        document.body
          .classList
          .add(
            'ready'
          );


        analysisStatusEl.textContent =
          '❌ ' +
          (
            error.message ||
            error
          );
      }
    }


    init();
  