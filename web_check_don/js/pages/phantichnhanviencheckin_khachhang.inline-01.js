
    const CFG_CACHE_KEY = 'nv_checkin_cfg_v5';
    const ANALYSIS_FETCH_SIZE = 1000;
    const ANALYSIS_MAX_ROWS = 50000;

    let supa = null;

    let nhanVienOptions = [];
    let selectedMaNvList = [];

    let analysisRows = null;
    let analysisStats = [];
    let analysisEmployeeKey = '';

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

    const btnRunAnalysis =
      $('#btnRunAnalysis');

    const btnCopyAnalysis =
      $('#btnCopyAnalysis');

    const btnReloadAnalysis =
      $('#btnReloadAnalysis');

    const btnBack =
      $('#btnBack');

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


    function diffDays(date) {

      const from =
        new Date(date);

      const now =
        new Date();

      from.setHours(
        0,
        0,
        0,
        0
      );

      now.setHours(
        0,
        0,
        0,
        0
      );

      return Math.max(
        0,
        Math.floor(
          (now - from) /
          86400000
        )
      );
    }


    function formatDateVN(date) {

      if (!date) {
        return '';
      }

      return date.toLocaleDateString(
        'vi-VN'
      );
    }


    async function loadNhanVien() {

      const sb =
        await ensureSupa();


      const {
        data,
        error
      } =
        await sb
          .from('kv_nhan_vien')
          .select('ma_nv,ten_nv')
          .not('ma_nv', 'is', null)
          .order(
            'ten_nv',
            {
              ascending: true
            }
          );


      if (error) {
        throw error;
      }


      const map =
        new Map();


      (data || [])
        .forEach(
          (row) => {

            const ma =
              String(
                row.ma_nv || ''
              ).trim();

            const ten =
              String(
                row.ten_nv || ''
              ).trim();


            if (!ma) {
              return;
            }


            if (!map.has(ma)) {
              map.set(
                ma,
                ten
              );
            }
          }
        );


      nhanVienOptions =
        Array
          .from(
            map.entries()
          )
          .map(
            ([ma_nv, ten_nv]) => ({
              ma_nv,
              ten_nv
            })
          );


      renderNhanVien();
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


    function invalidateAnalysis() {

      analysisRows =
        null;

      analysisStats =
        [];

      analysisEmployeeKey =
        '';
    }


    async function loadAllAnalysisRows(
      force = false
    ) {

      const employeeKey =
        selectedMaNvList
          .slice()
          .sort()
          .join(',');


      if (
        !force &&
        analysisRows &&
        analysisEmployeeKey ===
          employeeKey
      ) {
        return analysisRows;
      }


      const sb =
        await ensureSupa();


      analysisStatusEl.textContent =
        'Đang tải toàn bộ lịch sử check-in...';


      const allRows = [];

      let from =
        0;


      while (
        from <
        ANALYSIS_MAX_ROWS
      ) {

        let query =
          sb
            .from(
              'nv_checkin'
            )
            .select('*')
            .range(
              from,
              from +
                ANALYSIS_FETCH_SIZE -
                1
            );


        if (
          selectedMaNvList.length >
          0
        ) {
          query =
            query.in(
              'ma_nv',
              selectedMaNvList
            );
        }


        const {
          data,
          error
        } =
          await query;


        if (error) {
          throw error;
        }


        const rows =
          data || [];


        allRows.push(
          ...rows
        );


        if (
          rows.length <
          ANALYSIS_FETCH_SIZE
        ) {
          break;
        }


        from +=
          ANALYSIS_FETCH_SIZE;
      }


      analysisRows =
        allRows;

      analysisEmployeeKey =
        employeeKey;


      return allRows;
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


    function buildAnalysisStats(rows) {

      const map =
        new Map();


      (rows || [])
        .forEach(
          (row) => {

            const date =
              parseCheckinDate(
                row.ngay
              );


            if (!date) {
              return;
            }


            const key =
              customerKey(
                row
              );


            if (
              key ===
              'TEN:|'
            ) {
              return;
            }


            if (
              !map.has(key)
            ) {
              map.set(
                key,
                {
                  ma_kh:
                    row.ma_kh ||
                    '',

                  ten_kh:
                    row.ten_kh ||
                    '',

                  dia_chi:
                    row.dia_chi ||
                    '',

                  dien_thoai:
                    row.dien_thoai ||
                    '',

                  visits: [],

                  employeeMap:
                    new Map()
                }
              );
            }


            const item =
              map.get(key);


            /*
              Nếu bản ghi đầu chưa có địa chỉ / điện thoại
              nhưng bản ghi sau có thì lấy bổ sung.
            */
            if (
              !item.dia_chi &&
              row.dia_chi
            ) {
              item.dia_chi =
                row.dia_chi;
            }


            if (
              !item.dien_thoai &&
              row.dien_thoai
            ) {
              item.dien_thoai =
                row.dien_thoai;
            }


            if (
              !item.ten_kh &&
              row.ten_kh
            ) {
              item.ten_kh =
                row.ten_kh;
            }


            item.visits.push(
              date
            );


            const maNv =
              String(
                row.ma_nv ||
                ''
              ).trim();


            if (maNv) {
              item.employeeMap.set(
                maNv,
                (
                  item.employeeMap.get(
                    maNv
                  ) || 0
                ) + 1
              );
            }
          }
        );


      const today =
        new Date();

      today.setHours(
        0,
        0,
        0,
        0
      );


      return Array
        .from(
          map.values()
        )
        .map(
          (item) => {

            item.visits.sort(
              (a, b) =>
                a - b
            );


            const count =
              item.visits.length;


            const lastDate =
              item.visits[
                count - 1
              ];


            const daysSinceLast =
              diffDays(
                lastDate
              );


            const gaps =
              [];


            for (
              let i = 1;
              i < count;
              i++
            ) {

              const gap =
                Math.round(
                  (
                    item.visits[i] -
                    item.visits[i - 1]
                  ) /
                  86400000
                );


              if (gap > 0) {
                gaps.push(
                  gap
                );
              }
            }


            const avgGap =
              gaps.length
                ? (
                    gaps.reduce(
                      (a, b) =>
                        a + b,
                      0
                    ) /
                    gaps.length
                  )
                : null;


            const countWithin =
              (days) => {

                const start =
                  new Date(
                    today
                  );

                start.setDate(
                  start.getDate() -
                  days
                );


                return item.visits
                  .filter(
                    d =>
                      d >= start &&
                      d <= today
                  )
                  .length;
              };


            let topEmployee =
              '';

            let topEmployeeCount =
              0;


            item.employeeMap
              .forEach(
                (
                  number,
                  ma
                ) => {

                  if (
                    number >
                    topEmployeeCount
                  ) {
                    topEmployeeCount =
                      number;

                    topEmployee =
                      ma;
                  }
                }
              );


            const isRisk =
              count >= 3 &&
              daysSinceLast >=
                30 &&
              (
                avgGap
                  ? (
                      daysSinceLast >
                      avgGap * 2
                    )
                  : (
                      daysSinceLast >=
                      60
                    )
              );


            return {
              ...item,

              count,

              lastDate,

              daysSinceLast,

              avgGap,

              count30:
                countWithin(30),

              count60:
                countWithin(60),

              count90:
                countWithin(90),

              count180:
                countWithin(180),

              count365:
                countWithin(365),

              topEmployee,

              isRisk
            };
          }
        );
    }


    function updateKPIs() {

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
              x.daysSinceLast <=
              30
          )
          .length
          .toLocaleString(
            'vi-VN'
          );


      kpiInactive60.textContent =
        analysisStats
          .filter(
            x =>
              x.daysSinceLast >=
              60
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


    function getCountPeriod(
      item,
      days
    ) {

      if (days === 30) {
        return item.count30;
      }

      if (days === 60) {
        return item.count60;
      }

      if (days === 90) {
        return item.count90;
      }

      if (days === 180) {
        return item.count180;
      }

      if (days === 365) {
        return item.count365;
      }

      return item.count;
    }


    function renderTable(
      headers,
      rows
    ) {

      if (!rows.length) {

        analysisResultEl.innerHTML = `
          <div class="empty">
            Không có khách phù hợp.
          </div>
        `;

        return;
      }


      analysisResultEl.innerHTML = `
        <table id="analysisTable">

          <thead>
            <tr>
              ${headers
                .map(
                  (header, index) => `
                    <th
                      class="sortable"
                      data-column="${index}"
                      title="Bấm để sắp xếp"
                    >
                      ${escapeHtml(header)}
                    </th>
                  `
                )
                .join('')
              }
            </tr>
          </thead>

          <tbody>
            ${rows
              .map(
                row => `
                  <tr>
                    ${row
                      .map(
                        cell =>
                          `<td>${cell}</td>`
                      )
                      .join('')
                    }
                  </tr>
                `
              )
              .join('')
            }
          </tbody>

        </table>
      `;


      enableTableSorting();
    }


    function getCellSortValue(cell) {

      if (!cell) {
        return {
          type: 'text',
          value: ''
        };
      }


      const text =
        cell.innerText
          .trim();


      /*
        Ngày dd/mm/yyyy
      */
      const dateMatch =
        text.match(
          /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/
        );


      if (dateMatch) {

        const timestamp =
          new Date(
            Number(dateMatch[3]),
            Number(dateMatch[2]) - 1,
            Number(dateMatch[1])
          ).getTime();


        return {
          type: 'number',
          value: timestamp
        };
      }


      /*
        Dạng: 60 ngày, 5 lần...
      */
      const numberMatch =
        text.match(
          /^-?[\d.,]+/
        );


      if (numberMatch) {

        let numericText =
          numberMatch[0];


        if (
          numericText.includes(',') &&
          numericText.includes('.')
        ) {
          numericText =
            numericText
              .replace(/\./g, '')
              .replace(',', '.');

        } else if (
          numericText.includes(',')
        ) {
          numericText =
            numericText.replace(
              ',',
              '.'
            );
        }


        const number =
          Number(
            numericText
          );


        if (!isNaN(number)) {
          return {
            type: 'number',
            value: number
          };
        }
      }


      return {
        type: 'text',
        value:
          normalizeText(
            text
          )
      };
    }


    function enableTableSorting() {

      const table =
        document.getElementById(
          'analysisTable'
        );


      if (!table) {
        return;
      }


      const tbody =
        table.querySelector(
          'tbody'
        );


      const headers =
        table.querySelectorAll(
          'th.sortable'
        );


      headers.forEach(
        (header) => {

          header.addEventListener(
            'click',
            () => {

              const columnIndex =
                Number(
                  header.dataset.column
                );


              const previousAsc =
                header.classList.contains(
                  'sort-asc'
                );


              headers.forEach(
                item => {
                  item.classList.remove(
                    'sort-asc',
                    'sort-desc'
                  );
                }
              );


              const direction =
                previousAsc
                  ? 'desc'
                  : 'asc';


              header.classList.add(
                direction === 'asc'
                  ? 'sort-asc'
                  : 'sort-desc'
              );


              const tableRows =
                Array.from(
                  tbody.querySelectorAll(
                    'tr'
                  )
                );


              tableRows.sort(
                (rowA, rowB) => {

                  const cellA =
                    rowA.children[
                      columnIndex
                    ];


                  const cellB =
                    rowB.children[
                      columnIndex
                    ];


                  const a =
                    getCellSortValue(
                      cellA
                    );


                  const b =
                    getCellSortValue(
                      cellB
                    );


                  let result =
                    0;


                  if (
                    a.type ===
                      'number' &&
                    b.type ===
                      'number'
                  ) {

                    result =
                      a.value -
                      b.value;

                  } else {

                    result =
                      String(a.value)
                        .localeCompare(
                          String(b.value),
                          'vi',
                          {
                            numeric: true,
                            sensitivity: 'base'
                          }
                        );
                  }


                  return direction ===
                    'asc'
                    ? result
                    : -result;
                }
              );


              tableRows.forEach(
                row =>
                  tbody.appendChild(
                    row
                  )
              );
            }
          );
        }
      );
    }


    function renderFrequent() {

      const days =
        Number(
          analysisDaysEl.value ||
          60
        );


      const data =
        analysisStats
          .map(
            item => ({
              ...item,

              period:
                getCountPeriod(
                  item,
                  days
                )
            })
          )
          .filter(
            item =>
              item.period > 0
          )
          .sort(
            (a, b) =>
              b.period -
                a.period ||
              b.count -
                a.count
          )
          .slice(
            0,
            500
          );


      renderTable(
        [
          '#',
          'Mã KH',
          'Khách',
          'Điện thoại',
          'Địa chỉ',
          `${days} ngày`,
          'Tổng lần',
          'Lần gần nhất',
          'NV ghé nhiều'
        ],

        data.map(
          (item, index) => [

            index + 1,

            escapeHtml(
              item.ten_kh ||
              ''
            ),

            escapeHtml(
              item.ma_kh ||
              ''
            ),

            `<span class="phone-cell">
              ${escapeHtml(
                item.dien_thoai ||
                ''
              )}
            </span>`,

            `<span class="address-cell">
              ${escapeHtml(
                item.dia_chi ||
                ''
              )}
            </span>`,

            item.period,

            item.count,

            formatDateVN(
              item.lastDate
            ),

            escapeHtml(
              item.topEmployee ||
              ''
            )
          ]
        )
      );
    }


    function renderInactive() {

      const days =
        Number(
          analysisDaysEl.value ||
          60
        );


      const data =
        analysisStats
          .filter(
            item =>
              item.daysSinceLast >=
              days
          )
          .sort(
            (a, b) =>
              b.daysSinceLast -
              a.daysSinceLast
          )
          .slice(
            0,
            500
          );


      renderTable(
        [
          '#',
          'Khách',
          'Mã KH',
          'Điện thoại',
          'Địa chỉ',
          'Lần gần nhất',
          'Chưa ghé',
          'Tổng lần'
        ],

        data.map(
          (item, index) => [

            index + 1,

            escapeHtml(
              item.ten_kh ||
              ''
            ),

            escapeHtml(
              item.ma_kh ||
              ''
            ),

            `<span class="phone-cell">
              ${escapeHtml(
                item.dien_thoai ||
                ''
              )}
            </span>`,

            `<span class="address-cell">
              ${escapeHtml(
                item.dia_chi ||
                ''
              )}
            </span>`,

            formatDateVN(
              item.lastDate
            ),

            `${item.daysSinceLast} ngày`,

            item.count
          ]
        )
      );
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


    function renderRisk() {

      const data =
        analysisStats
          .filter(
            item =>
              item.isRisk
          )
          .sort(
            (a, b) =>
              b.daysSinceLast -
              a.daysSinceLast
          );


      renderTable(
        [
          '#',
          'Khách',
          'Mã KH',
          'Điện thoại',
          'Địa chỉ',
          'Chưa ghé',
          'Nhịp TB',
          'Tổng lần',
          'Mức'
        ],

        data.map(
          (item, index) => {

            const risk =
              riskLevel(
                item
              );


            return [

              index + 1,

              escapeHtml(
                item.ten_kh ||
                ''
              ),

              escapeHtml(
                item.ma_kh ||
                ''
              ),

              `<span class="phone-cell">
                ${escapeHtml(
                  item.dien_thoai ||
                  ''
                )}
              </span>`,

              `<span class="address-cell">
                ${escapeHtml(
                  item.dia_chi ||
                  ''
                )}
              </span>`,

              `${item.daysSinceLast} ngày`,

              item.avgGap
                ? (
                    Math.round(
                      item.avgGap
                    ) +
                    ' ngày'
                  )
                : '—',

              item.count,

              `<span class="${risk.cls}">
                ${risk.text}
              </span>`
            ];
          }
        )
      );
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

          <h3>
            ${escapeHtml(
              item.ten_kh ||
              item.ma_kh
            )}
          </h3>

          <div class="customer-grid">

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


    async function ensureAnalysis(
      force = false
    ) {

      const rows =
        await loadAllAnalysisRows(
          force
        );


      analysisStats =
        buildAnalysisStats(
          rows
        );


      updateKPIs();

      fillCustomerList();


      analysisStatusEl.textContent =
        `Đã phân tích ${analysisStats.length.toLocaleString('vi-VN')} khách từ ${rows.length.toLocaleString('vi-VN')} lượt check-in.`;
    }


    async function runAnalysis() {

      btnRunAnalysis.disabled =
        true;


      try {

        await ensureAnalysis(
          false
        );


        const type =
          analysisTypeEl.value;


        if (
          type ===
          'frequent'
        ) {
          renderFrequent();
        }

        else if (
          type ===
          'inactive'
        ) {
          renderInactive();
        }

        else if (
          type ===
          'risk'
        ) {
          renderRisk();
        }

        else if (
          type ===
          'customer'
        ) {
          renderCustomer(
            false
          );
        }

        else if (
          type ===
          'followup'
        ) {
          renderCustomer(
            true
          );
        }

      } catch (error) {

        console.error(
          error
        );


        analysisStatusEl.textContent =
          'Lỗi: ' +
          (
            error.message ||
            error
          );


        analysisResultEl.innerHTML = `
          <div class="empty">
            ❌ ${escapeHtml(
              error.message ||
              error
            )}
          </div>
        `;

      } finally {

        btnRunAnalysis.disabled =
          false;
      }
    }


    async function copyAnalysis() {

      const text =
        analysisResultEl
          .innerText
          .trim();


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


      analysisDaysEl.disabled =
        type ===
          'risk' ||
        needCustomer;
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

            invalidateAnalysis();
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

          invalidateAnalysis();
        }
      );


      analysisTypeEl.addEventListener(
        'change',
        updateControlState
      );


      btnRunAnalysis.addEventListener(
        'click',
        runAnalysis
      );


      btnReloadAnalysis.addEventListener(
        'click',
        async () => {

          btnReloadAnalysis.disabled =
            true;


          try {

            invalidateAnalysis();

            await ensureAnalysis(
              true
            );


            analysisStatusEl.textContent =
              '✅ Đã tải lại dữ liệu mới nhất.';

          } catch (error) {

            analysisStatusEl.textContent =
              'Lỗi: ' +
              (
                error.message ||
                error
              );

          } finally {

            btnReloadAnalysis.disabled =
              false;
          }
        }
      );


      btnCopyAnalysis.addEventListener(
        'click',
        copyAnalysis
      );


      analysisCustomerEl.addEventListener(
        'keydown',
        event => {

          if (
            event.key ===
            'Enter'
          ) {
            runAnalysis();
          }
        }
      );


      btnBack.addEventListener(
        'click',
        () => {

          if (
            document.referrer &&
            history.length > 1
          ) {
            history.back();

            return;
          }


          location.href =
            './checkin_nhanvien.html';
        }
      );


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


        await ensureSupa();

        await loadNhanVien();

        bindEvents();


        analysisStatusEl.textContent =
          '✅ Supabase sẵn sàng. Chọn nhân viên và loại phân tích.';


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
  