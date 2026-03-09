import { initializeApp, getApps } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, setDoc, onSnapshot } from 'firebase/firestore';

// --- Firebase 雲端環境設定 (Everise 專屬) ---
const firebaseConfig = {
  apiKey: "AIzaSyBUOCPJ2fIjnNeLhvpxne4yNHws_m1amqY",
  authDomain: "everise-stock-system.firebaseapp.com",
  projectId: "everise-stock-system",
  storageBucket: "everise-stock-system.firebasestorage.app",
  messagingSenderId: "1062183135527",
  appId: "1:1062183135527:web:a60ac99dbf32126c8ee102",
  measurementId: "G-SE1WFF67PQ"
};

// 防止在 React 嚴格模式下重複初始化
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
const auth = getAuth(app);
const db = getFirestore(app);
const appId = 'everise-inventory-v1';