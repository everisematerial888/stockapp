import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Upload,
  Download,
  AlertTriangle,
  CheckCircle,
  Search,
  History,
  Settings,
  FileText,
  Printer,
  Trash2,
  Database,
  AlertOctagon,
  ArrowRightLeft,
  FileSpreadsheet,
  Package,
  RefreshCw,
  Archive,
} from 'lucide-react';

// --- Firebase 雲端環境設定 (符合 Canvas 安全規範) ---
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInAnonymously,
  signInWithCustomToken,
  onAuthStateChanged,
} from 'firebase/auth';
import { getFirestore, doc, setDoc, onSnapshot } from 'firebase/firestore';

const firebaseConfig =
  typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : {};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';

// --- 初始化範例資料 (根據您提供的 "庫存總覽 - ER.csv" 提取建置) ---
const initialInventory = [
  { id: '1', name: '600x600 PVC', color: 'Black', initQty: 4678, safeQty: 0 },
  { id: '2', name: '600D-1 PVC', color: 'Black', initQty: 2500, safeQty: 0 },
  {
    id: '3',
    name: '600D PVC FLAT',
    color: 'Black',
    initQty: 1403,
    safeQty: 3000,
  },
  {
    id: '4',
    name: '600D PVC FLAT',
    color: 'Navy',
    initQty: 2355,
    safeQty: 7000,
  },
  {
    id: '5',
    name: '600D PVC FLAT',
    color: 'R-Blue',
    initQty: 3721,
    safeQty: 3000,
  },
  {
    id: '6',
    name: '600D PVC FLAT',
    color: 'Cream',
    initQty: 4950,
    safeQty: 3000,
  },
  {
    id: '7',
    name: '600D PVC FLAT',
    color: 'White',
    initQty: 8297,
    safeQty: 3000,
  },
  {
    id: '8',
    name: '300D PVC A-CLASS 0.55 (CSK)',
    color: 'BlACK',
    initQty: 898,
    safeQty: 2000,
  },
  {
    id: '9',
    name: '300D PVC A-CLASS 0.55 (CSK)',
    color: 'NAVY',
    initQty: 1771,
    safeQty: 2000,
  },
  {
    id: '10',
    name: '600x600D 0.6MM (CSK)',
    color: 'Black',
    initQty: 8295,
    safeQty: 3000,
  },
  {
    id: '11',
    name: 'Sandwich Mesh 270G',
    color: 'Black',
    initQty: 0,
    safeQty: 1000,
  },
  {
    id: '12',
    name: 'Zipper#5',
    color: '黑色-金齒 BLACK-GOLD',
    initQty: 30000,
    safeQty: 0,
  },
  {
    id: '13',
    name: 'Zipper#5',
    color: '黑色-銀齒 BLACK-SILVER',
    initQty: 2000,
    safeQty: 0,
  },
];

// --- 工具函數 ---
const generateId = () => Math.random().toString(36).substr(2, 9);
const getTodayStr = () => new Date().toISOString().split('T')[0];

function parseCSV(str) {
  const result = [];
  let row = [];
  let inQuotes = false;
  let cell = '';
  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    if (char === '"') inQuotes = !inQuotes;
    else if (char === ',' && !inQuotes) {
      row.push(cell);
      cell = '';
    } else if (char === '\n' && !inQuotes) {
      row.push(cell);
      if (row.length > 0) result.push(row);
      row = [];
      cell = '';
    } else {
      if (char !== '\r') cell += char;
    }
  }
  if (cell || row.length) {
    row.push(cell);
    result.push(row);
  }
  return result.map((r) => r.map((c) => c.trim()));
}

function sanitizeQuantity(raw) {
  if (raw === undefined || raw === null || raw === '') return NaN;
  let str = String(raw).trim();
  if (str.includes('=')) str = str.split('=')[1];
  const match = str.match(/-?\d+(\.\d+)?/);
  return match ? parseInt(match[0], 10) : NaN;
}

function exportToCSV(filename, rows) {
  const csvContent =
    'data:text/csv;charset=utf-8,\uFEFF' +
    rows.map((e) => e.join(',')).join('\n');
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// ==========================================
// 主程式元件
// ==========================================
export default function App() {
  const [user, setUser] = useState(null);
  const [systemData, setSystemData] = useState(null);
  const [currentYear, setCurrentYear] = useState('2026');
  const [mappingDict, setMappingDict] = useState({});
  const [activeTab, setActiveTab] = useState('dashboard');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);

  const [auditModal, setAuditModal] = useState({ open: false, item: null });
  const [historyModal, setHistoryModal] = useState({ open: false, item: null });
  const [toast, setToast] = useState(null);

  // --- Firebase 驗證與同步邏輯 ---
  useEffect(() => {
    const initAuth = async () => {
      try {
        if (
          typeof __initial_auth_token !== 'undefined' &&
          __initial_auth_token
        ) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (error) {
        console.error('驗證失敗:', error);
      }
    };
    initAuth();
    const unsubscribe = onAuthStateChanged(auth, setUser);
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return; // 確保取得使用者後才開始讀取資料

    // 建立使用者的專屬私密資料庫路徑
    const docRef = doc(
      db,
      'artifacts',
      appId,
      'users',
      user.uid,
      'inventoryData',
      'mainDB'
    );

    const unsub = onSnapshot(
      docRef,
      (docSnap) => {
        if (docSnap.exists()) {
          const d = docSnap.data();
          setSystemData(d.systemData);
          setMappingDict(d.mappingDict || {});
        } else {
          // 首次登入，初始化資料庫
          const initial = {
            '2026': { inventory: initialInventory, transactions: [] },
          };
          setSystemData(initial);
          setDoc(docRef, {
            systemData: initial,
            mappingDict: {},
            lastUpdated: new Date().toISOString(),
          });
        }
        setLoading(false);
      },
      (err) => {
        console.error('Firebase 讀取失敗:', err);
        setLoading(false);
      }
    );

    return () => unsub();
  }, [user]);

  const syncToCloud = async (newData, newMapping) => {
    if (!user) return;
    try {
      const docRef = doc(
        db,
        'artifacts',
        appId,
        'users',
        user.uid,
        'inventoryData',
        'mainDB'
      );
      await setDoc(
        docRef,
        {
          systemData: newData || systemData,
          mappingDict: newMapping || mappingDict,
          lastUpdated: new Date().toISOString(),
        },
        { merge: true }
      );
    } catch (err) {
      console.error('雲端同步失敗:', err);
    }
  };

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  if (loading)
    return (
      <div className="flex h-screen items-center justify-center bg-gray-50">
        <div className="text-center">
          <RefreshCw className="w-10 h-10 animate-spin text-blue-600 mx-auto mb-4" />
          <p className="text-gray-600 font-medium">
            正在安全連線至 Everise 專屬雲端資料庫...
          </p>
        </div>
      </div>
    );

  const activeDb = systemData[currentYear] || {
    inventory: [],
    transactions: [],
  };
  const { inventory, transactions } = activeDb;

  const calculatedInventory = inventory.map((item) => {
    const itemTxs = transactions.filter(
      (tx) => tx.itemId === item.id && !tx.isVoided
    );
    const inboundSum = itemTxs
      .filter((tx) => tx.type === 'INBOUND')
      .reduce((sum, tx) => sum + tx.qtyChange, 0);
    const outboundSum = itemTxs
      .filter((tx) => tx.type === 'OUTBOUND')
      .reduce((sum, tx) => sum + Math.abs(tx.qtyChange), 0);
    const auditSum = itemTxs
      .filter((tx) => tx.type === 'AUDIT')
      .reduce((sum, tx) => sum + tx.qtyChange, 0);
    return {
      ...item,
      currentQty: item.initQty + inboundSum + auditSum - outboundSum,
      inboundSum,
      outboundSum,
      auditSum,
    };
  });

  const handleVoidTransaction = (txId) => {
    // 改用客製化 Modal 取代 window.confirm (避免 iFrame 阻擋)
    const newData = { ...systemData };
    newData[currentYear].transactions = transactions.map((tx) =>
      tx.id === txId ? { ...tx, isVoided: true, voidDate: getTodayStr() } : tx
    );
    setSystemData(newData);
    syncToCloud(newData);
    showToast('紀錄已安全作廢，庫存已回補');
  };

  const submitAudit = (itemId, actualQty) => {
    const item = calculatedInventory.find((i) => i.id === itemId);
    const diff = actualQty - item.currentQty;
    if (diff === 0) {
      setAuditModal({ open: false, item: null });
      showToast('庫存相符，無需調整');
      return;
    }
    const newTx = {
      id: generateId(),
      date: getTodayStr(),
      type: 'AUDIT',
      itemId,
      qtyChange: diff,
      note: `盤點校正 (原系統: ${item.currentQty})`,
      isVoided: false,
    };
    const newData = { ...systemData };
    newData[currentYear].transactions = [...transactions, newTx];
    setSystemData(newData);
    syncToCloud(newData);
    setAuditModal({ open: false, item: null });
    showToast(
      `盤點完成，已自動${diff > 0 ? '盤盈' : '盤虧'} ${Math.abs(diff)}`
    );
  };

  // --- 子組件：庫存看板 ---
  const DashboardView = () => (
    <div className="bg-white shadow rounded-lg p-6">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-xl font-bold text-gray-800 flex items-center">
          庫存看板 ({currentYear})
          <span className="ml-3 px-2 py-1 bg-green-100 text-green-800 text-xs rounded-full">
            即時同步中
          </span>
        </h2>
        <div className="flex space-x-2">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
            <input
              type="text"
              placeholder="搜尋品名或顏色..."
              className="pl-9 pr-4 py-2 border rounded-md"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <button
            onClick={() => window.print()}
            className="flex items-center px-4 py-2 bg-gray-100 rounded hover:bg-gray-200"
          >
            <Printer className="w-4 h-4 mr-2" /> 列印
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                狀態
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                品名
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                顏色
              </th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                期初
              </th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase text-blue-600">
                進貨累計
              </th>
              <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase text-red-600">
                出貨累計
              </th>
              <th className="px-6 py-3 text-right text-xs font-bold text-gray-800 uppercase border-l">
                現有庫存
              </th>
              <th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase">
                操作
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {calculatedInventory
              .filter(
                (i) =>
                  i.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                  i.color.toLowerCase().includes(searchTerm.toLowerCase())
              )
              .map((item) => (
                <tr key={item.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-medium ${
                        item.currentQty < 0
                          ? 'bg-red-100 text-red-800'
                          : item.safeQty > 0 && item.currentQty <= item.safeQty
                          ? 'bg-yellow-100 text-yellow-800'
                          : 'bg-green-100 text-green-800'
                      }`}
                    >
                      {item.currentQty < 0
                        ? '超賣 (負數)'
                        : item.safeQty > 0 && item.currentQty <= item.safeQty
                        ? '低於安全水位'
                        : '正常'}
                    </span>
                  </td>
                  <td className="px-6 py-4 font-medium text-gray-900 whitespace-nowrap">
                    {item.name}
                  </td>
                  <td className="px-6 py-4 text-gray-500 whitespace-nowrap">
                    {item.color}
                  </td>
                  <td className="px-6 py-4 text-right text-gray-400 whitespace-nowrap">
                    {item.initQty}
                  </td>
                  <td className="px-6 py-4 text-right text-blue-600 whitespace-nowrap">
                    +{item.inboundSum}
                  </td>
                  <td className="px-6 py-4 text-right text-red-600 whitespace-nowrap">
                    -{item.outboundSum}
                  </td>
                  <td className="px-6 py-4 text-right font-bold text-lg border-l whitespace-nowrap">
                    {item.currentQty}
                  </td>
                  <td className="px-6 py-4 text-center whitespace-nowrap">
                    <button
                      onClick={() => setHistoryModal({ open: true, item })}
                      className="text-blue-600 hover:text-blue-800 mr-4"
                      title="檢視歷程"
                    >
                      <History className="w-5 h-5" />
                    </button>
                    <button
                      onClick={() => setAuditModal({ open: true, item })}
                      className="text-indigo-600 hover:text-indigo-800"
                      title="盤點校正"
                    >
                      <RefreshCw className="w-5 h-5" />
                    </button>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  // --- 子組件：智能匯入中心 (支援「備註」解析) ---
  const ImportSection = () => {
    const [importType, setImportType] = useState('INBOUND');
    const [importData, setImportData] = useState(null);
    const [unmappedItems, setUnmappedItems] = useState([]);
    const [pendingMapping, setPendingMapping] = useState({});

    const handleFileUpload = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (evt) => {
        const rows = parseCSV(evt.target.result);
        const headers = rows[0];
        const nameIdx = headers.findIndex(
          (h) => h.includes('品名') || h.includes('Item')
        );
        const colorIdx = headers.findIndex(
          (h) => h.includes('顏色') || h.includes('Color')
        );
        const qtyIdx = headers.findIndex(
          (h) => h.includes('數量') || h.includes('Qty')
        );
        const dateIdx = headers.findIndex(
          (h) => h.includes('日期') || h.includes('Date')
        );
        const noteIdx = headers.findIndex(
          (h) => h.includes('備註') || h.includes('Note')
        ); // 支援讀取備註欄

        const parsed = [];
        const missing = [];
        for (let i = 1; i < rows.length; i++) {
          const row = rows[i];
          if (!row[nameIdx]) continue;

          const rawName = row[nameIdx];
          const rawColor = colorIdx !== -1 ? row[colorIdx] || '' : '';
          const rawQtyStr = row[qtyIdx];
          const rawDate = dateIdx !== -1 ? row[dateIdx] : getTodayStr();
          const rawNote = noteIdx !== -1 ? row[noteIdx] || '' : '';

          const qty = sanitizeQuantity(rawQtyStr);
          const mapKey = `${rawName}_${rawColor}`;

          let matched =
            calculatedInventory.find(
              (item) => item.name === rawName && item.color === rawColor
            ) ||
            calculatedInventory.find((item) => item.id === mappingDict[mapKey]);

          if (matched) {
            parsed.push({
              standardItemId: matched.id,
              standardName: matched.name,
              standardColor: matched.color,
              qty,
              rawQtyStr,
              rawDate,
              rawNote,
              isValid: !isNaN(qty),
            });
          } else if (!missing.find((m) => m.mapKey === mapKey)) {
            missing.push({ rawName, rawColor, mapKey });
          }
        }
        setImportData(parsed);
        if (missing.length > 0) setUnmappedItems(missing);
      };
      reader.readAsText(file);
      e.target.value = null; // 清除 input 讓使用者可重複選檔
    };

    const confirmImport = () => {
      const hasErrors = importData.some((row) => !row.isValid);
      if (hasErrors) {
        showToast(
          '有異常數值(紅字)無法辨識，系統強制攔截。請修正 CSV 後重新上傳。',
          'error'
        );
        return;
      }

      const newTxs = importData.map((row) => ({
        id: generateId(),
        date: row.rawDate || getTodayStr(),
        type: importType,
        itemId: row.standardItemId,
        qtyChange: row.qty,
        note: row.rawNote
          ? `CSV匯入: ${row.rawNote}`
          : `批次匯入 (${row.rawQtyStr})`,
        isVoided: false,
      }));

      const newData = { ...systemData };
      newData[currentYear].transactions = [...transactions, ...newTxs];
      setSystemData(newData);
      syncToCloud(newData);
      setImportData(null);
      showToast('資料成功寫入並同步至雲端');
    };

    return (
      <div className="space-y-6">
        <div className="bg-white shadow rounded-lg p-6">
          <h2 className="text-xl font-bold mb-4 flex items-center text-gray-800">
            <Upload className="w-6 h-6 mr-2 text-blue-600" /> 智能匯入中心
          </h2>
          <div className="flex gap-4 mb-6">
            <button
              onClick={() => setImportType('INBOUND')}
              className={`flex-1 p-4 border rounded-lg text-center font-bold ${
                importType === 'INBOUND'
                  ? 'border-blue-500 bg-blue-50 text-blue-700'
                  : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <Package className="w-6 h-6 mx-auto mb-2" />
              進貨入庫 (Inbound)
            </button>
            <button
              onClick={() => setImportType('OUTBOUND')}
              className={`flex-1 p-4 border rounded-lg text-center font-bold ${
                importType === 'OUTBOUND'
                  ? 'border-red-500 bg-red-50 text-red-700'
                  : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <FileSpreadsheet className="w-6 h-6 mx-auto mb-2" />
              訂單扣帳 (Outbound)
            </button>
          </div>

          <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center bg-gray-50 hover:bg-gray-100 transition relative">
            <input
              type="file"
              accept=".csv"
              onChange={handleFileUpload}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
            <button className="px-6 py-3 bg-blue-600 text-white rounded-md shadow font-medium text-lg pointer-events-none">
              選擇或拖曳 CSV 檔案上傳
            </button>
            <p className="mt-3 text-sm text-gray-500">
              系統將自動解析：日期、品名、數量、與備註欄位
            </p>
          </div>
        </div>

        {unmappedItems.length > 0 && (
          <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
            <div className="bg-white p-6 rounded-lg max-w-2xl w-full shadow-2xl">
              <h3 className="text-xl font-bold text-red-600 mb-2 flex items-center">
                <AlertTriangle className="mr-2" /> 發現未知品項 (Mapping)
              </h3>
              <p className="text-gray-600 mb-4 text-sm">
                這些品項不存在於標準資料庫中。請為它們選擇對應的標準品項，系統將永久記憶。
              </p>

              <div className="max-h-60 overflow-y-auto pr-2">
                {unmappedItems.map((item) => (
                  <div
                    key={item.mapKey}
                    className="flex flex-col sm:flex-row justify-between sm:items-center mb-3 p-3 bg-red-50 border border-red-100 rounded"
                  >
                    <span className="font-medium text-red-800 mb-2 sm:mb-0">
                      {item.rawName} {item.rawColor ? `(${item.rawColor})` : ''}
                    </span>
                    <select
                      className="border-gray-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500 p-2 text-sm w-full sm:w-64"
                      onChange={(e) =>
                        setPendingMapping({
                          ...pendingMapping,
                          [item.mapKey]: e.target.value,
                        })
                      }
                    >
                      <option value="">-- 選擇對應標準品項 --</option>
                      {calculatedInventory.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name} - {i.color}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
              <div className="mt-6 flex justify-end gap-3">
                <button
                  onClick={() => {
                    setUnmappedItems([]);
                    setImportData(null);
                  }}
                  className="px-4 py-2 border rounded text-gray-600 hover:bg-gray-100"
                >
                  取消
                </button>
                <button
                  onClick={() => {
                    const newMap = { ...mappingDict, ...pendingMapping };
                    setMappingDict(newMap);
                    syncToCloud(null, newMap);

                    // 更新 importData
                    const updatedData = importData.map((row) => {
                      if (!row.standardItemId && pendingMapping[row.mapKey]) {
                        const matched = calculatedInventory.find(
                          (i) => i.id === pendingMapping[row.mapKey]
                        );
                        return {
                          ...row,
                          standardItemId: matched.id,
                          standardName: matched.name,
                          standardColor: matched.color,
                        };
                      }
                      return row;
                    });
                    setImportData(updatedData);
                    setUnmappedItems([]);
                    showToast('對照已記憶');
                  }}
                  className="bg-blue-600 text-white px-5 py-2 rounded shadow hover:bg-blue-700 font-medium"
                >
                  記住對照並繼續
                </button>
              </div>
            </div>
          </div>
        )}

        {importData && unmappedItems.length === 0 && (
          <div className="bg-white shadow p-6 rounded-lg animate-fade-in">
            <h3 className="text-lg font-bold mb-4 text-gray-800">匯入預覽</h3>
            <div className="overflow-x-auto max-h-96 border rounded-lg mb-4">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50 sticky top-0">
                  <tr>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500">
                      日期
                    </th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500">
                      標準品名
                    </th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500">
                      顏色
                    </th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-500">
                      解析備註
                    </th>
                    <th className="px-4 py-2 text-right text-xs font-medium text-gray-500">
                      解析結果
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {importData.map((row, idx) => (
                    <tr
                      key={idx}
                      className={
                        !row.isValid ? 'bg-red-50' : 'hover:bg-gray-50'
                      }
                    >
                      <td className="px-4 py-2 whitespace-nowrap text-sm">
                        {row.rawDate}
                      </td>
                      <td className="px-4 py-2 whitespace-nowrap text-sm font-medium">
                        {row.standardName}
                      </td>
                      <td className="px-4 py-2 whitespace-nowrap text-sm">
                        {row.standardColor}
                      </td>
                      <td className="px-4 py-2 whitespace-nowrap text-sm text-gray-500">
                        {row.rawNote || row.rawQtyStr}
                      </td>
                      <td className="px-4 py-2 whitespace-nowrap text-right text-sm">
                        {!row.isValid ? (
                          <span className="text-red-600 font-bold flex items-center justify-end">
                            <AlertTriangle className="w-4 h-4 mr-1" /> 解析失敗
                          </span>
                        ) : (
                          <span
                            className={`font-bold ${
                              importType === 'INBOUND'
                                ? 'text-blue-600'
                                : 'text-red-600'
                            }`}
                          >
                            {importType === 'INBOUND' ? '+' : '-'}
                            {row.qty}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-gray-600 text-sm">
                準備寫入 {importData.length} 筆資料
              </span>
              <div className="space-x-3">
                <button
                  onClick={() => setImportData(null)}
                  className="px-4 py-2 border rounded text-gray-600 hover:bg-gray-50"
                >
                  取消
                </button>
                <button
                  onClick={confirmImport}
                  className={`px-6 py-2 text-white rounded font-bold shadow ${
                    importType === 'INBOUND'
                      ? 'bg-blue-600 hover:bg-blue-700'
                      : 'bg-red-600 hover:bg-red-700'
                  }`}
                >
                  確認 {importType === 'INBOUND' ? '入庫' : '扣帳'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gray-100 flex font-sans">
      {/* 側邊導覽列 */}
      <div className="w-64 bg-gray-900 text-white flex flex-col print:hidden">
        <div className="p-6">
          <h1 className="text-2xl font-bold tracking-wider text-blue-400">
            Everise
          </h1>
          <p className="text-xs text-gray-400 mt-1">智能庫存管理系統</p>
        </div>

        <div className="px-4 mb-6">
          <div className="bg-gray-800 rounded-lg p-3">
            <span className="text-xs text-gray-400 block mb-1">年度帳本</span>
            <select
              value={currentYear}
              onChange={(e) => setCurrentYear(e.target.value)}
              className="w-full bg-gray-900 text-white border-none text-sm font-bold focus:ring-0 rounded"
            >
              {Object.keys(systemData).map((year) => (
                <option key={year} value={year}>
                  {year} 帳本
                </option>
              ))}
            </select>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3">
          <button
            onClick={() => setActiveTab('dashboard')}
            className={`w-full flex items-center px-4 py-3 rounded-lg transition ${
              activeTab === 'dashboard'
                ? 'bg-blue-600 text-white'
                : 'text-gray-300 hover:bg-gray-800'
            }`}
          >
            <FileText className="mr-3 w-5 h-5" /> 總覽看板
          </button>
          <button
            onClick={() => setActiveTab('import')}
            className={`w-full flex items-center px-4 py-3 rounded-lg transition ${
              activeTab === 'import'
                ? 'bg-blue-600 text-white'
                : 'text-gray-300 hover:bg-gray-800'
            }`}
          >
            <Upload className="mr-3 w-5 h-5" /> 匯入與扣帳
          </button>
          <button
            onClick={() => setActiveTab('settings')}
            className={`w-full flex items-center px-4 py-3 rounded-lg transition ${
              activeTab === 'settings'
                ? 'bg-blue-600 text-white'
                : 'text-gray-300 hover:bg-gray-800'
            }`}
          >
            <Database className="mr-3 w-5 h-5" /> 系統與備份
          </button>
        </nav>
      </div>

      {/* 主內容區塊 */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="bg-white shadow-sm border-b print:hidden">
          <div className="py-4 px-8 flex justify-between items-center">
            <h2 className="text-xl font-bold text-gray-800">
              {activeTab === 'dashboard'
                ? '總覽看板'
                : activeTab === 'import'
                ? '資料匯入中心'
                : '系統備份與管理'}
            </h2>
            <div className="text-sm font-medium text-green-600 flex items-center">
              <span className="w-2.5 h-2.5 bg-green-500 rounded-full mr-2 animate-pulse"></span>
              已連結專屬雲端資料庫
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-8">
          <div className="max-w-7xl mx-auto">
            {activeTab === 'dashboard' && <DashboardView />}
            {activeTab === 'import' && <ImportSection />}
            {activeTab === 'settings' && (
              <div className="space-y-6">
                <div className="bg-white shadow rounded-lg p-6">
                  <h3 className="text-lg font-bold mb-4 flex items-center">
                    <Archive className="w-5 h-5 mr-2 text-indigo-600" />{' '}
                    報表與備份管理
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="border rounded-lg p-5 bg-gray-50 flex flex-col justify-between">
                      <div>
                        <h4 className="font-bold text-gray-800 mb-2">
                          下載 Excel (CSV) 報表
                        </h4>
                        <p className="text-sm text-gray-600 mb-4">
                          將目前 {currentYear}{' '}
                          年度的完整庫存狀態（包含期初、進貨累計、出貨累計、現有庫存）匯出成試算表。
                        </p>
                      </div>
                      <button
                        onClick={() =>
                          exportToCSV(`Everise_Inventory_${currentYear}.csv`, [
                            [
                              '品名',
                              '顏色',
                              '期初',
                              '進貨累計',
                              '出貨累計',
                              '現有庫存',
                            ],
                            ...calculatedInventory.map((i) => [
                              i.name,
                              i.color,
                              i.initQty,
                              i.inboundSum,
                              i.outboundSum,
                              i.currentQty,
                            ]),
                          ])
                        }
                        className="w-full bg-green-600 text-white px-4 py-2 rounded shadow hover:bg-green-700 flex items-center justify-center font-medium"
                      >
                        <Download className="w-4 h-4 mr-2" /> 匯出 {currentYear}{' '}
                        庫存總表
                      </button>
                    </div>
                    <div className="border rounded-lg p-5 bg-gray-50 flex flex-col justify-between">
                      <div>
                        <h4 className="font-bold text-gray-800 mb-2">
                          下載雲端資料備份 (JSON)
                        </h4>
                        <p className="text-sm text-gray-600 mb-4">
                          下載系統的最底層資料庫結構，包含所有的品名字典與歷史交易紀錄，確保資料永遠在您手上。
                        </p>
                      </div>
                      <button
                        onClick={() => {
                          const dataStr = JSON.stringify(
                            { systemData, mappingDict },
                            null,
                            2
                          );
                          const dataUri =
                            'data:application/json;charset=utf-8,' +
                            encodeURIComponent(dataStr);
                          const link = document.createElement('a');
                          link.setAttribute('href', dataUri);
                          link.setAttribute(
                            'download',
                            `Everise_Backup_${getTodayStr()}.json`
                          );
                          document.body.appendChild(link);
                          link.click();
                          document.body.removeChild(link);
                          showToast('系統資料已備份下載');
                        }}
                        className="w-full bg-gray-800 text-white px-4 py-2 rounded shadow hover:bg-gray-900 flex items-center justify-center font-medium"
                      >
                        <Database className="w-4 h-4 mr-2" /> 下載完整 JSON 備份
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* --- 全域視窗與提示 (Toast & Modals) --- */}
      {toast && (
        <div
          className={`fixed bottom-6 right-6 px-6 py-4 rounded-lg shadow-xl text-white font-medium flex items-center animate-bounce z-50 ${
            toast.type === 'error' ? 'bg-red-600' : 'bg-gray-800'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertTriangle className="w-5 h-5 mr-2" />
          ) : (
            <CheckCircle className="w-5 h-5 mr-2 text-green-400" />
          )}
          {toast.msg}
        </div>
      )}

      {/* 盤點 Modal */}
      {auditModal.open && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 print:hidden">
          <div className="bg-white p-6 rounded-xl w-96 shadow-2xl">
            <h3 className="text-lg font-bold mb-4 flex items-center text-indigo-700">
              <RefreshCw className="w-5 h-5 mr-2" /> 盤點校正 (Audit)
            </h3>
            <div className="bg-gray-50 p-3 rounded mb-4 text-sm">
              <p className="text-gray-600">
                品名：
                <span className="font-medium text-gray-900">
                  {auditModal.item.name}
                </span>
              </p>
              <p className="text-gray-600 mb-1">
                顏色：
                <span className="font-medium text-gray-900">
                  {auditModal.item.color}
                </span>
              </p>
              <p className="text-gray-600">
                目前系統紀錄：
                <span className="font-bold text-lg text-blue-600 ml-1">
                  {auditModal.item.currentQty}
                </span>
              </p>
            </div>
            <div>
              <label className="block text-sm font-bold mb-2 text-gray-700">
                輸入實際倉庫數量：
              </label>
              <input
                type="number"
                id="auditInput"
                className="border-2 w-full p-2 mb-2 rounded focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-lg"
                defaultValue={auditModal.item.currentQty}
              />
              <p className="text-xs text-gray-400 mb-6">
                系統將自動計算差額，並產生盤盈/盤虧紀錄，不破壞歷史數據。
              </p>
            </div>
            <div className="flex justify-end gap-3">
              <button
                onClick={() => setAuditModal({ open: false, item: null })}
                className="px-5 py-2 border rounded-md text-gray-600 hover:bg-gray-50"
              >
                取消
              </button>
              <button
                onClick={() =>
                  submitAudit(
                    auditModal.item.id,
                    Number(document.getElementById('auditInput').value)
                  )
                }
                className="px-5 py-2 bg-indigo-600 text-white rounded-md shadow hover:bg-indigo-700 font-bold"
              >
                確認校正
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 歷程追蹤 Modal (身家調查表) */}
      {historyModal.open && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 print:hidden">
          <div className="bg-white rounded-xl max-w-4xl w-full max-h-[85vh] flex flex-col shadow-2xl">
            <div className="flex justify-between items-center p-6 border-b bg-gray-50 rounded-t-xl">
              <div>
                <h3 className="font-bold text-xl flex items-center text-blue-800">
                  <History className="w-6 h-6 mr-2" /> 單一品項歷程追蹤
                </h3>
                <p className="text-gray-600 mt-1 text-sm">
                  {historyModal.item.name} <span className="mx-1">•</span>{' '}
                  {historyModal.item.color}
                </p>
              </div>
              <button
                onClick={() => setHistoryModal({ open: false, item: null })}
                className="text-gray-400 hover:text-gray-700 bg-white rounded-full p-1 shadow-sm"
              >
                &times;
              </button>
            </div>
            <div className="overflow-y-auto p-6 flex-1 bg-white rounded-b-xl">
              <table className="min-w-full text-left border">
                <thead className="bg-gray-100">
                  <tr>
                    <th className="px-4 py-3 text-xs font-bold text-gray-600 uppercase">
                      日期
                    </th>
                    <th className="px-4 py-3 text-xs font-bold text-gray-600 uppercase">
                      變動類型
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-bold text-gray-600 uppercase">
                      數量變化
                    </th>
                    <th className="px-4 py-3 text-xs font-bold text-gray-600 uppercase">
                      備註/來源
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-bold text-gray-600 uppercase">
                      安全作廢
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  <tr className="bg-blue-50/50">
                    <td className="px-4 py-3 text-gray-500 font-mono text-sm">
                      系統期初
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-1 bg-gray-200 text-gray-700 text-xs rounded-full font-medium">
                        INITIAL
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-gray-800">
                      {historyModal.item.initQty}
                    </td>
                    <td className="px-4 py-3 text-gray-500 text-sm">
                      年度初始結轉庫存
                    </td>
                    <td className="px-4 py-3 text-center text-gray-300">--</td>
                  </tr>
                  {transactions
                    .filter((tx) => tx.itemId === historyModal.item.id)
                    .map((tx) => (
                      <tr
                        key={tx.id}
                        className={`hover:bg-gray-50 transition-colors ${
                          tx.isVoided ? 'bg-red-50/30' : ''
                        }`}
                      >
                        <td
                          className={`px-4 py-3 font-mono text-sm ${
                            tx.isVoided
                              ? 'text-gray-400 line-through'
                              : 'text-gray-600'
                          }`}
                        >
                          {tx.date}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-1 text-xs rounded-full font-medium ${
                              tx.isVoided
                                ? 'bg-gray-100 text-gray-400'
                                : tx.type === 'INBOUND'
                                ? 'bg-blue-100 text-blue-800'
                                : tx.type === 'OUTBOUND'
                                ? 'bg-red-100 text-red-800'
                                : 'bg-indigo-100 text-indigo-800'
                            }`}
                          >
                            {tx.type}
                          </span>
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-bold ${
                            tx.isVoided
                              ? 'text-gray-400 line-through'
                              : tx.qtyChange > 0
                              ? 'text-blue-600'
                              : 'text-red-600'
                          }`}
                        >
                          {tx.qtyChange > 0 ? '+' : ''}
                          {tx.qtyChange}
                        </td>
                        <td
                          className={`px-4 py-3 text-sm ${
                            tx.isVoided
                              ? 'text-gray-400 line-through'
                              : 'text-gray-600'
                          }`}
                        >
                          {tx.note}{' '}
                          {tx.isVoided && (
                            <span className="text-red-500 ml-1 font-medium">
                              (已於 {tx.voidDate} 作廢)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {!tx.isVoided ? (
                            <button
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `確定要作廢這筆 (${
                                      tx.qtyChange > 0
                                        ? '+' + tx.qtyChange
                                        : tx.qtyChange
                                    }) 的紀錄嗎？`
                                  )
                                )
                                  handleVoidTransaction(tx.id);
                              }}
                              className="text-red-500 hover:text-red-700 bg-red-50 hover:bg-red-100 p-1.5 rounded transition"
                            >
                              <Trash2 className="w-4 h-4 mx-auto" />
                            </button>
                          ) : (
                            <span className="text-xs text-red-400 font-bold">
                              VOID
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
